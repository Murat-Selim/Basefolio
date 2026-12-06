import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import type { Client } from "@libsql/client";
import type { State } from "../domain";
import { seedState } from "../seed";
import { ConfigError } from "../errors";

export function appMode(): "demo" | "testnet" {
  const mode = process.env.APP_MODE ?? (process.env.NODE_ENV === "production" ? "testnet" : "demo");
  if (mode !== "demo" && mode !== "testnet") throw new ConfigError("APP_MODE must be demo or testnet.");
  return mode;
}
const globalStore = globalThis as unknown as { basefolioQueue?: Promise<unknown>; basefolioRemote?: Promise<Client> };

// Storage: a hosted libSQL/Turso database when TURSO_DATABASE_URL is set (serverless hosts such as
// Netlify or Vercel), otherwise a local SQLite file under DATA_DIR. Both keep one JSON snapshot per mode.
// Requests in one process are serialized; across serverless instances the remote store uses
// optimistic concurrency (a version column) and re-runs the action on conflict.
export async function transact<T>(action: (state: State) => T | Promise<T>): Promise<T> {
  const work = (globalStore.basefolioQueue ?? Promise.resolve()).then(() =>
    process.env.TURSO_DATABASE_URL ? remoteTransact(remoteClient(), appMode(), action) : localTransact(action));
  globalStore.basefolioQueue = work.catch(() => undefined);
  return work;
}

function remoteClient(): Promise<Client> {
  globalStore.basefolioRemote ??= (async () => {
    // Pasted values often carry quotes or a trailing newline.
    const clean = (v?: string) => v?.trim().replace(/^["']|["']$/g, "") || undefined;
    const url = clean(process.env.TURSO_DATABASE_URL)!, authToken = clean(process.env.TURSO_AUTH_TOKEN);
    if (!/^(libsql|https?|file):/i.test(url)) throw new ConfigError("TURSO_DATABASE_URL must start with libsql:// (copy the database URL from Turso).");
    if (!authToken && !url.startsWith("file:"))
      throw new ConfigError("TURSO_AUTH_TOKEN is not available to the server. In Netlify, check that the variable exists and that its scopes include Functions, then redeploy.");
    // The web client needs no native binary, which suits serverless bundles; file: URLs (tests) need the Node client.
    const { createClient } = url.startsWith("file:") ? await import("@libsql/client") : await import("@libsql/client/web");
    return createClient({ url, authToken });
  })();
  return globalStore.basefolioRemote;
}

// Explains a failed connection without echoing the URL or token.
export function tursoProblem(e: unknown): string {
  const parts: { status?: number; code?: string; message?: string }[] = [];
  for (let x = e as { cause?: unknown } | undefined, i = 0; x && i < 6; x = x.cause as { cause?: unknown } | undefined, i++) parts.push(x as never);
  const text = parts.map(p => `${p.code ?? ""} ${p.message ?? ""}`).join(" ");
  const status = parts.find(p => typeof p.status === "number")?.status ?? Number(/HTTP status (\d{3})/.exec(text)?.[1] ?? 0);
  if (status === 401 || /unauthori[sz]ed|invalid token|jwt/i.test(text)) return "Turso rejected the token (HTTP 401). Create a new token for this database and update TURSO_AUTH_TOKEN.";
  if (status === 403 || /read.?only|SQLITE_READONLY|forbidden/i.test(text)) return "The Turso token cannot write (HTTP 403 / read-only). Create a full-access token for this database.";
  if (status === 404 || /not found/i.test(text)) return "Turso could not find this database (HTTP 404). Check TURSO_DATABASE_URL.";
  if (/ENOTFOUND|EAI_AGAIN|getaddrinfo|fetch failed|ECONNREFUSED|ETIMEDOUT/i.test(text)) return "The Turso host could not be reached. Check TURSO_DATABASE_URL (it should look like libsql://<db>-<org>.turso.io).";
  if (/URL_INVALID|Invalid URL|URL_SCHEME/i.test(text)) return "TURSO_DATABASE_URL is not a valid database URL.";
  // Turso's own explanation, with anything token- or URL-like removed.
  const detail = parts.map(p => p.message ?? "").find(m => m && !/^Server returned HTTP status \d+$/.test(m)) ?? "";
  const safe = detail.replace(/eyJ[\w-]*\.[\w-]*\.?[\w-]*/g, "[token]").replace(/\b(?:libsql|https?|wss?):\/\/\S+/gi, "[url]").replace(/\b[\w.-]+\.turso\.io\b/gi, "[host]").replace(/\s+/g, " ").trim().slice(0, 200);
  return `The Turso database is not reachable${status ? ` (HTTP ${status})` : ""}${safe ? `: ${safe}` : ""}. Check TURSO_DATABASE_URL and TURSO_AUTH_TOKEN.`;
}

const MAX_ATTEMPTS = 8;
export async function remoteTransact<T>(clientPromise: Promise<Client>, mode: "demo" | "testnet", action: (state: State) => T | Promise<T>): Promise<T> {
  let client: Client;
  try {
    client = await clientPromise;
    await client.execute("CREATE TABLE IF NOT EXISTS app_state (mode TEXT PRIMARY KEY, data TEXT NOT NULL, version INTEGER NOT NULL)");
  } catch (e) {
    globalStore.basefolioRemote = undefined;
    if (e instanceof ConfigError) throw e;
    console.error("Remote storage unavailable", (e as Error).message);
    throw new ConfigError(tursoProblem(e));
  }
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const row = (await client.execute({ sql: "SELECT data, version FROM app_state WHERE mode = ?", args: [mode] })).rows[0];
    if (!row) {
      // Concurrent first requests may both seed; only one insert wins and both re-read it.
      await client.execute({ sql: "INSERT OR IGNORE INTO app_state (mode, data, version) VALUES (?, ?, 0)", args: [mode, JSON.stringify(seedState(mode === "demo"))] });
      continue;
    }
    const state = JSON.parse(String(row.data)) as State;
    const result = await action(state);
    const update = await client.execute({ sql: "UPDATE app_state SET data = ?, version = version + 1 WHERE mode = ? AND version = ?", args: [JSON.stringify(state), mode, Number(row.version)] });
    if (update.rowsAffected === 1) return result;
    await new Promise(r => setTimeout(r, 20 + Math.random() * 80 * (attempt + 1)));
  }
  throw new Error("Storage stayed busy after several attempts.");
}

async function localTransact<T>(action: (state: State) => T | Promise<T>): Promise<T> {
  {
    const dir = path.resolve(/* turbopackIgnore: true */ process.env.DATA_DIR ?? ".data");
    const mode = appMode();
    let db: DatabaseSync;
    try {
      await mkdir(dir, { recursive: true });
      // Loaded lazily so hosts without node:sqlite can still use the remote store.
      const { DatabaseSync } = await import("node:sqlite");
      db = new DatabaseSync(path.join(dir, `${mode}.sqlite`));
      db.exec("PRAGMA user_version");
    } catch (e) {
      console.error("Storage unavailable", (e as NodeJS.ErrnoException).code ?? (e as Error).message);
      throw new ConfigError("Server storage is not writable. Run Basefolio on a server with a persistent disk and set DATA_DIR to a writable directory; serverless hosts such as Netlify or Vercel have no persistent disk; set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN there instead.");
    }
    try {
      db.exec("PRAGMA busy_timeout=3000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;");
      db.exec("CREATE TABLE IF NOT EXISTS app_state (id INTEGER PRIMARY KEY CHECK (id = 1), data TEXT NOT NULL)");
      db.exec("BEGIN IMMEDIATE");
      let row = db.prepare("SELECT data FROM app_state WHERE id = 1").get() as { data: string } | undefined;
      if (!row) {
        let state = seedState(mode === "demo");
        // Import the initial prototype without deleting the original data.
        if (mode === "demo") {
          try { state = JSON.parse(await readFile(path.join(dir, "demo.json"), "utf8")); }
          catch(e) { if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e; }
        }
        row = { data: JSON.stringify(state) };
        db.prepare("INSERT INTO app_state VALUES (1, ?)").run(row.data);
      }
      const state = JSON.parse(row.data) as State;
      const result = await action(state);
      db.prepare("UPDATE app_state SET data = ? WHERE id = 1").run(JSON.stringify(state));
      db.exec("COMMIT");
      return result;
    } catch(e) {
      if (db.isTransaction) db.exec("ROLLBACK");
      throw e;
    } finally { db.close(); }
  }
}
