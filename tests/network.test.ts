import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { GET, POST } from "../src/app/api/[...path]/route";
import { NETWORKS, appMode, isOnchain, networkFor } from "../src/lib/network";
import { chainClient, usdcAddress } from "../src/lib/chain";
import { ConfigError } from "../src/lib/errors";

test("network table: official Circle USDC per network, mainnet only by explicit choice", () => {
  assert.equal(NETWORKS.testnet.chain.id, 84532);
  assert.equal(NETWORKS.mainnet.chain.id, 8453);
  assert.equal(usdcAddress("testnet"), "0x036CbD53842c5426634e7929541eC2318f3dCF7e");
  assert.equal(usdcAddress("mainnet"), "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913");
  assert.equal(networkFor("demo").chain.id, 84532, "demo shows the testnet network, never mainnet");
  assert.ok(!isOnchain("demo") && isOnchain("testnet") && isOnchain("mainnet"));
  const saved = { mode: process.env.APP_MODE, env: process.env.NODE_ENV };
  try {
    delete process.env.APP_MODE;
    Object.assign(process.env, { NODE_ENV: "production" });
    assert.equal(appMode(), "testnet", "production still defaults to testnet");
    process.env.APP_MODE = "Mainnet";
    assert.throws(() => appMode(), ConfigError, "mode names are exact");
    process.env.APP_MODE = "demo";
    assert.throws(() => chainClient(), ConfigError, "demo mode has no chain client");
  } finally {
    Object.assign(process.env, { NODE_ENV: saved.env });
    if (saved.mode === undefined) delete process.env.APP_MODE; else process.env.APP_MODE = saved.mode;
  }
});

test("mainnet mode: wallet sign-in names chain 8453, demo login is off, storage is separate", async () => {
  process.env.DATA_DIR = await mkdtemp(path.join(os.tmpdir(), "basefolio-mainnet-"));
  delete process.env.TURSO_DATABASE_URL;
  const call = (route: string, body?: unknown, cookie = "") => (body === undefined ? GET : POST)(new NextRequest(`http://localhost:3000/api/${route}`, { method: body === undefined ? "GET" : "POST", headers: { origin: "http://localhost:3000", cookie, "Content-Type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }));
  const wallet = privateKeyToAccount(generatePrivateKey());

  process.env.APP_MODE = "demo";
  assert.equal((await (await call("bootstrap")).json()).strategies.length, 6, "demo has sample strategies");

  process.env.APP_MODE = "mainnet";
  const boot = await (await call("bootstrap")).json();
  assert.equal(boot.mode, "mainnet");
  assert.equal(boot.strategies.length, 0, "mainnet starts empty: no demo or testnet data");
  assert.equal((await call("auth/demo", { role: "creator" })).status, 403);
  const challenge = await (await call("auth/challenge", { address: wallet.address })).json();
  assert.match(challenge.message, /Chain ID: 8453\n/);
  const verified = await call("auth/verify", { id: challenge.id, signature: await wallet.signMessage({ message: challenge.message }) });
  assert.equal(verified.status, 200);
  const cookie = `bf-session=${verified.cookies.get("bf-session")!.value}`;
  assert.equal((await call("paper/advance", { days: 1 }, cookie)).status, 403, "simulation clock is demo only");

  process.env.APP_MODE = "testnet";
  const testnet = await (await call("auth/challenge", { address: wallet.address })).json();
  assert.match(testnet.message, /Chain ID: 84532\n/);
  assert.equal((await call("creator/revenue", undefined, cookie)).status, 401, "a mainnet session is not valid in testnet storage");
});
