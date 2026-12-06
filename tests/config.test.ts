import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { GET, POST } from "../src/app/api/[...path]/route";
import { contractAddresses } from "../src/lib/chain";
import { ConfigError } from "../src/lib/errors";

// Hosting misconfiguration (e.g. a read-only serverless filesystem) must return a clear 503, not a generic 500.
test("unwritable storage and missing contract addresses return explicit configuration errors", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "basefolio-config-")), blocker = path.join(dir, "file");
  await writeFile(blocker, "not a directory");
  Object.assign(process.env, { APP_MODE: "testnet", DATA_DIR: path.join(blocker, "data") });
  const r = await GET(new NextRequest("http://localhost:3000/api/bootstrap"));
  assert.equal(r.status, 503);
  assert.match((await r.json()).error, /storage is not writable.*DATA_DIR/i);
  const c = await POST(new NextRequest("http://localhost:3000/api/auth/challenge", { method: "POST", headers: { origin: "http://localhost:3000", "Content-Type": "application/json" }, body: JSON.stringify({ address: "0x1111111111111111111111111111111111111111" }) }));
  assert.equal(c.status, 503, "wallet sign-in surfaces the same configuration error");

  delete process.env.NEXT_PUBLIC_REGISTRY_ADDRESS; delete process.env.NEXT_PUBLIC_MARKETPLACE_ADDRESS;
  assert.throws(() => contractAddresses(), (e: unknown) => e instanceof ConfigError && /NEXT_PUBLIC_REGISTRY_ADDRESS/.test(e.message));
});
