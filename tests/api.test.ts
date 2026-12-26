import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { GET, POST } from "../src/app/api/[...path]/route";
import type { ChainClient } from "../src/lib/chain";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { transact } from "../src/lib/server/store";

const call = (route: string, body?: unknown, cookie = "", origin = "http://localhost:3000") => (body === undefined ? GET : POST)(new NextRequest(`http://localhost:3000/api/${route}`, { method: body === undefined ? "GET" : "POST", headers: { origin, cookie, "Content-Type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }));
const target = { name: "Mine", source: "custom", policy: { risk: "Balanced", minUsdc: 3000, maxAsset: 4000 }, allocation: [{ token: "USDC", bps: 6000 }, { token: "AAPLc", bps: 4000 }, { token: "METAc", bps: 0 }] };

test("target: needs a session, is validated, private to its user, replaceable and removable", async () => {
  process.env.APP_MODE = "demo"; process.env.DATA_DIR = await mkdtemp(path.join(os.tmpdir(), "basefolio-test-"));
  delete process.env.TURSO_DATABASE_URL; delete process.env.AI_ENDPOINT;
  assert.equal((await call("target", target)).status, 401);
  assert.equal((await call("auth/demo", {}, "", "https://evil.test")).status, 403);
  // Next can normalize req.url to localhost while the browser uses 127.0.0.1.
  const proxied = await POST(new NextRequest("http://localhost:3000/api/auth/demo", { method: "POST", headers: { host: "127.0.0.1:3000", origin: "http://127.0.0.1:3000", "Content-Type": "application/json" }, body: "{}" }));
  assert.equal(proxied.status, 200);
  const cookie = `bf-session=${(await call("auth/demo", {})).cookies.get("bf-session")!.value}`;
  await transact(s => { s.targets = [{ user: "someone-else", name: "Secret", source: "custom", allocation: [{ token: "USDC", bps: 10000 }], policy: { risk: "Balanced", minUsdc: 0, maxAsset: 1 }, createdAt: "", updatedAt: "" }]; });
  const boot = async () => (await call("bootstrap", undefined, cookie)).json();
  assert.equal((await boot()).target, null, "another user's target never shows");

  assert.equal((await call("target", { ...target, allocation: [{ token: "USDC", bps: 5000 }, { token: "AAPLc", bps: 5000 }] }, cookie)).status, 400, "over the 40% limit");
  assert.equal((await call("target", { ...target, allocation: [{ token: "DOGE", bps: 10000 }] }, cookie)).status, 400);
  assert.equal((await call("target", target, cookie)).status, 200);
  assert.deepEqual((await boot()).target.allocation, target.allocation.slice(0, 2), "zero weights are dropped");
  assert.equal((await call("target", { ...target, name: "Second" }, cookie)).status, 200);
  assert.equal((await boot()).target.name, "Second");
  assert.equal(await transact(s => s.targets!.length), 2, "one target per user");
  assert.equal((await call("target/remove", {}, cookie)).status, 200);
  assert.equal((await boot()).target, null);
  assert.equal(await transact(s => s.targets!.length), 1);
  assert.equal((await call("target/draft", { prompt: "large tech", policy: target.policy }, cookie)).status, 503, "no AI provider: says so instead of inventing a draft");
});

test("marketplace endpoints are gone, but a version bought earlier stays readable for its buyer only", async () => {
  process.env.APP_MODE = "mainnet"; process.env.DATA_DIR = await mkdtemp(path.join(os.tmpdir(), "basefolio-legacy-"));
  const address = "0x1111111111111111111111111111111111111111"; Object.assign(process.env, { NEXT_PUBLIC_REGISTRY_ADDRESS: address, NEXT_PUBLIC_MARKETPLACE_ADDRESS: address });
  const login = async () => { const w = privateKeyToAccount(generatePrivateKey()), c = await (await call("auth/challenge", { address: w.address })).json(); return { user: w.address.toLowerCase(), cookie: `bf-session=${(await call("auth/verify", { id: c.id, signature: await w.signMessage({ message: c.message }) })).cookies.get("bf-session")!.value}` }; };
  const buyer = await login(), stranger = await login();
  await transact(s => {
    s.strategies.push({ id: "old", chainId: "1", creator: "0xc", name: "Old", description: "", risk: "Balanced", versions: [{ version: 1, allocation: [{ token: "USDC", bps: 10000 }], rules: "hold", hash: "0x1", createdAt: "" }] });
    s.purchases.push({ id: "p", user: buyer.user, strategyId: "old", version: 1, price: "100000", mode: "mainnet", createdAt: "" });
  });
  const g = globalThis as { basefolioChainClient?: ChainClient };
  let access = true;
  g.basefolioChainClient = { readContract: async () => access } as unknown as ChainClient;
  try {
    assert.deepEqual((await (await call("bootstrap", undefined, buyer.cookie)).json()).purchases, [{ strategyId: "old", version: 1, name: "Old" }]);
    assert.equal((await (await call("purchases/old/1", undefined, buyer.cookie)).json()).version.rules, "hold");
    assert.equal((await call("purchases/old/1", undefined, stranger.cookie)).status, 403);
    assert.equal((await call("purchases/old/1")).status, 401);
    access = false;
    assert.equal((await call("purchases/old/1", undefined, buyer.cookie)).status, 403, "the chain decides");
    for (const route of ["strategies", "strategies/old/purchase", "sleeves", "paper/advance"]) assert.equal((await call(route, {}, buyer.cookie)).status, 404);
  } finally { delete g.basefolioChainClient; }
});
