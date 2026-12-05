import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { State } from "../domain";
import { seedState } from "../seed";

export function appMode(): "demo" | "testnet" {
  const mode = process.env.APP_MODE ?? (process.env.NODE_ENV === "production" ? "testnet" : "demo");
  if (mode !== "demo" && mode !== "testnet") throw new Error("APP_MODE demo veya testnet olmalı.");
  return mode;
}
const globalStore = globalThis as unknown as { basefolioQueue?: Promise<unknown> };

// Serialize local requests; SQLite transactions protect the durable snapshot.
export async function transact<T>(action: (state: State) => T | Promise<T>): Promise<T> {
  const work = (globalStore.basefolioQueue ?? Promise.resolve()).then(async () => {
    const dir = path.resolve(/* turbopackIgnore: true */ process.env.DATA_DIR ?? ".data");
    await mkdir(dir, { recursive: true });
    const mode = appMode();
    const db = new DatabaseSync(path.join(dir, `${mode}.sqlite`));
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
  });
  globalStore.basefolioQueue = work.catch(() => undefined);
  return work;
}
