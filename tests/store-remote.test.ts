import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createClient } from "@libsql/client";
import { NextRequest } from "next/server";
import { remoteTransact } from "../src/lib/server/store";
import { GET } from "../src/app/api/[...path]/route";

// The Turso path, exercised against a local libSQL file (same SQL, no network). Not a hosted Turso run.
const fileUrl = async () => pathToFileURL(path.join(await mkdtemp(path.join(os.tmpdir(), "basefolio-libsql-")), "db.sqlite")).href;

test("remote store: concurrent instances never lose an update", async () => {
  const url = await fileUrl();
  // Two clients stand in for two serverless instances with no shared in-process queue.
  const a = Promise.resolve(createClient({ url })), b = Promise.resolve(createClient({ url }));
  const bump = async (s: { paperOffsetDays?: number }) => { const v = s.paperOffsetDays ?? 0; await new Promise(r => setTimeout(r, 15)); s.paperOffsetDays = v + 1; return v; };
  await Promise.all(Array.from({ length: 6 }, (_, i) => remoteTransact(i % 2 ? a : b, "demo", bump)));
  assert.equal(await remoteTransact(a, "demo", s => s.paperOffsetDays), 6);
  // Modes are separate rows; a failing action writes nothing.
  assert.equal(await remoteTransact(a, "testnet", s => s.strategies.length), 0, "testnet starts without demo seed data");
  await assert.rejects(remoteTransact(a, "demo", s => { s.paperOffsetDays = 999; throw new Error("rejected"); }));
  assert.equal(await remoteTransact(b, "demo", s => s.paperOffsetDays), 6);
});

test("API uses TURSO_DATABASE_URL when set and reports an unreachable database clearly", async () => {
  Object.assign(process.env, { APP_MODE: "demo", TURSO_DATABASE_URL: await fileUrl(), DATA_DIR: path.join(os.tmpdir(), "basefolio-unused", "x") });
  const ok = await GET(new NextRequest("http://localhost:3000/api/bootstrap"));
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).mode, "demo");
  (globalThis as { basefolioRemote?: unknown }).basefolioRemote = undefined;
  process.env.TURSO_DATABASE_URL = "libsql://127.0.0.1:9";
  const bad = await GET(new NextRequest("http://localhost:3000/api/bootstrap"));
  assert.equal(bad.status, 503);
  assert.match((await bad.json()).error, /TURSO_DATABASE_URL/);
});
