import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createClient } from "@libsql/client";
import { NextRequest } from "next/server";
import { remoteTransact, tursoProblem } from "../src/lib/server/store";
import type { State } from "../src/lib/domain";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { GET, POST } from "../src/app/api/[...path]/route";

// The Turso path, exercised against a local libSQL file (same SQL, no network). Not a hosted Turso run.
const fileUrl = async () => pathToFileURL(path.join(await mkdtemp(path.join(os.tmpdir(), "basefolio-libsql-")), "db.sqlite")).href;

test("remote store: concurrent instances never lose an update", async () => {
  const url = await fileUrl();
  // Two clients stand in for two serverless instances with no shared in-process queue.
  const a = Promise.resolve(createClient({ url })), b = Promise.resolve(createClient({ url }));
  const bump = async (s: State) => { const v = s.sessions.length; await new Promise(r => setTimeout(r, 15)); s.sessions = [...s.sessions.slice(0, v), { token: String(v), user: "u", expires: 0 }]; return v; };
  await Promise.all(Array.from({ length: 6 }, (_, i) => remoteTransact(i % 2 ? a : b, "demo", bump)));
  assert.equal(await remoteTransact(a, "demo", s => s.sessions.length), 6);
  // Modes are separate rows; a failing action writes nothing.
  assert.equal(await remoteTransact(a, "testnet", s => s.sessions.length), 0, "testnet has its own row");
  await assert.rejects(remoteTransact(a, "demo", s => { s.sessions = []; throw new Error("rejected"); }));
  assert.equal(await remoteTransact(b, "demo", s => s.sessions.length), 6);
});

test("API uses TURSO_DATABASE_URL when set and reports an unreachable database clearly", async () => {
  Object.assign(process.env, { APP_MODE: "demo", TURSO_DATABASE_URL: await fileUrl(), DATA_DIR: path.join(os.tmpdir(), "basefolio-unused", "x") });
  const ok = await GET(new NextRequest("http://localhost:3000/api/bootstrap"));
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).mode, "demo");
  // Reading writes nothing, and the database holds only a hash of the session cookie.
  const db = createClient({ url: process.env.TURSO_DATABASE_URL! }), row = async () => (await db.execute("SELECT data, version FROM app_state WHERE mode = 'demo'")).rows[0];
  const signIn = await POST(new NextRequest("http://localhost:3000/api/auth/demo", { method: "POST", body: "{}", headers: { origin: "http://localhost:3000", host: "localhost:3000" } }));
  const cookie = signIn.cookies.get("bf-session")!.value, before = await row();
  assert.ok(!String(before.data).includes(cookie), "the raw cookie is not stored");
  const user = async (value: string) => (await (await GET(new NextRequest("http://localhost:3000/api/bootstrap", { headers: { cookie: `bf-session=${value}` } }))).json()).user;
  assert.equal(await user(cookie), "demo:guest");
  assert.equal(await user((JSON.parse(String(before.data)) as State).sessions[0].token), null, "a stored hash cannot be used as a cookie");
  assert.equal((await row()).version, before.version, "reads do not rewrite the state");
  db.close();
  const reset = () => { (globalThis as { basefolioRemote?: unknown }).basefolioRemote = undefined; };
  const error = async () => { reset(); const r = await GET(new NextRequest("http://localhost:3000/api/bootstrap")); assert.equal(r.status, 503); return (await r.json()).error as string; };
  // Missing token (e.g. a Netlify variable not scoped to Functions) is named, not guessed.
  Object.assign(process.env, { TURSO_DATABASE_URL: "libsql://basefolio-example.turso.io", TURSO_AUTH_TOKEN: "" });
  assert.match(await error(), /TURSO_AUTH_TOKEN is not available.*Functions/);
  process.env.TURSO_AUTH_TOKEN = "not-a-real-token";
  process.env.TURSO_DATABASE_URL = "postgres://wrong";
  assert.match(await error(), /must start with libsql:\/\//);
  process.env.TURSO_DATABASE_URL = " \"http://127.0.0.1:9\"\n";
  assert.match(await error(), /could not be reached/, "quotes and whitespace are stripped before connecting");
  // A server that rejects the token, like Turso does for a wrong or expired token.
  const server = createServer((_, res) => { res.writeHead(401, { "content-type": "text/plain" }); res.end("Unauthorized"); });
  await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
  try {
    process.env.TURSO_DATABASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const message = await error();
    assert.match(message, /rejected the token \(HTTP 401\)/);
    assert.ok(!message.includes("not-a-real-token") && !message.includes("127.0.0.1"), "the message never echoes the token or URL");
  } finally { server.close(); reset(); }
});

test("Turso errors are explained without secrets", () => {
  assert.match(tursoProblem({ message: "x", cause: { status: 403 } }), /cannot write/);
  assert.match(tursoProblem(new Error("Server returned HTTP status 404")), /could not find this database/);
  assert.match(tursoProblem(new Error("SQLITE_READONLY: attempt to write a readonly database")), /cannot write/);
  assert.match(tursoProblem(new Error("boom")), /not reachable: boom/);
  const leaky = tursoProblem({ message: "Server returned HTTP status 400", status: 400, cause: { message: "bad request for libsql://db-org.aws-us-east-2.turso.io with eyJhbGciOi.eyJzdWIi.sig" } });
  assert.match(leaky, /HTTP 400\): bad request for \[url\] with \[token\]/);
  assert.ok(!/turso\.io|eyJ/.test(leaky));
});
