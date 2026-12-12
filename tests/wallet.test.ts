import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { positionAmounts, sqrtRatioAtTick } from "../src/lib/clmath";
import { planRebalance, summarize, valueOf, type Exposure, type Price } from "../src/lib/holdings";
import { STOCKS } from "../src/lib/assets";
import { AAVE_V4, AERODROME, MORPHO_BLUE } from "../src/lib/defi-contracts";
import { AAVE_V4_RESERVES, AERODROME_CL_GAUGES, AERODROME_V2_POOLS, MORPHO_MARKETS } from "../src/lib/defi-registry";
import type { MainnetReader } from "../src/lib/server/wallet";
import { fakeReader } from "./fake-mainnet";

const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const stock = (t: string) => STOCKS.find(s => s.token === t)!;
const price = (asset: Price["asset"], usd: number, stale = false): Price => ({ asset, usd8: String(BigInt(Math.round(usd * 1e8))), updatedAt: 0, stale });

test("concentrated liquidity math matches Uniswap TickMath bounds and position cases", () => {
  assert.equal(sqrtRatioAtTick(0), 1n << 96n);
  assert.equal(sqrtRatioAtTick(-887272), 4295128739n);
  assert.equal(sqrtRatioAtTick(887272), 1461446703485210103287273052203988822378723970342n);
  assert.throws(() => sqrtRatioAtTick(887273));
  const L = 10n ** 18n, mid = sqrtRatioAtTick(0);
  const inside = positionAmounts(mid, -100, 100, L);
  assert.ok(inside.inRange && inside.amount0 > 0n && inside.amount1 > 0n);
  assert.ok(inside.amount0 - inside.amount1 <= 1n && inside.amount1 - inside.amount0 <= 1n, "symmetric range at price 1 holds equal amounts");
  const below = positionAmounts(sqrtRatioAtTick(-200), -100, 100, L), above = positionAmounts(sqrtRatioAtTick(200), -100, 100, L);
  assert.ok(!below.inRange && below.amount1 === 0n && below.amount0 > 0n, "price below the range: all token0");
  assert.ok(!above.inRange && above.amount0 === 0n && above.amount1 > 0n, "price above the range: all token1");
  // Same values the onchain Aerodrome SugarHelper returned for a live NVDAc/USDC position (2026-12-12).
  assert.deepEqual(positionAmounts(70006812132565891175061125684n, -19450, -19210, 1146027372013970548507n).amount0, 0n);
});

test("valuation uses integer NAV math; summarize nets debt and only counts the wallet as movable", () => {
  const prices = new Map([["NVDAc", 12800000000n]] as const);
  assert.equal(valueOf("NVDAc", 150000000n, prices as never), 192000000n, "1.5 NVDAc at $128 = $192");
  assert.equal(valueOf("USDC", 5n, prices as never), 5n);
  const s = summarize([
    { protocol: "wallet", kind: "balance", label: "Wallet", assets: [{ asset: "USDC", units: "100000000" }, { asset: "NVDAc", units: "100000000" }], debt: [] },
    { protocol: "morpho", kind: "collateral", label: "m", assets: [{ asset: "NVDAc", units: "100000000" }], debt: [{ asset: "USDC", units: "50000000" }] },
    { protocol: "aerodrome", kind: "lp", label: "p", assets: [{ asset: "WETH", units: "1000000000000000000" }], debt: [] },
  ], [price("USDC", 1), price("NVDAc", 128), price("WETH", 2000)]);
  const by = Object.fromEntries(s.exposure.map(e => [e.asset, e]));
  assert.equal(by.NVDAc.units, "200000000"); assert.equal(by.NVDAc.movableUnits, "100000000");
  assert.equal(by.USDC.units, "50000000", "debt reduces net USDC");
  assert.equal(s.debtValue, "50000000"); assert.equal(s.otherValue, "2000000000"); assert.equal(s.strategyValue, "306000000");
  assert.equal(s.positions[1].value, "78000000");
});

test("rebalance plan: wallet-only trades toward the target, conserving value, with locked and stale assets left alone", () => {
  const prices = [price("USDC", 1), price("NVDAc", 100), price("AAPLc", 200), price("MSFTc", 400, true)];
  const e = (asset: Exposure["asset"], value: number, movable: number): Exposure => ({ asset, units: "0", movableUnits: "0", value: String(value * 1e6), movableValue: String(movable * 1e6) });
  const plan = planRebalance({ target: [{ token: "USDC", bps: 3000 }, { token: "NVDAc", bps: 4000 }, { token: "AAPLc", bps: 3000 }], exposure: [e("USDC", 500, 500), e("NVDAc", 500, 200)], prices });
  // Total $1000: target USDC 300, NVDAc 400, AAPLc 300. NVDAc sells 100 from the wallet; AAPLc buys 300.
  assert.deepEqual(plan.trades.map(t => [t.side, t.token, t.value]), [["sell", "NVDAc", "100000000"], ["buy", "AAPLc", "300000000"]]);
  assert.equal(plan.trades[1].units, "150000000", "$300 of AAPLc at $200 = 1.5 tokens");
  assert.equal(plan.usdcAfter, "300000000");
  assert.equal(plan.rows.reduce((s, r) => s + BigInt(r.afterValue), 0n), 1000000000n, "the plan moves value between assets, never creates it");
  assert.deepEqual(plan.rows.map(r => r.afterBps), [3000, 4000, 3000]);

  const locked = planRebalance({ target: [{ token: "USDC", bps: 10000 }], exposure: [e("USDC", 0, 0), e("NVDAc", 1000, 100)], prices });
  assert.deepEqual(locked.trades.map(t => [t.side, t.token, t.value]), [["sell", "NVDAc", "100000000"]], "only the wallet part can be sold");
  assert.ok(locked.warnings.some(w => /pool or lending/.test(w)));

  const short = planRebalance({ target: [{ token: "USDC", bps: 0 }, { token: "NVDAc", bps: 5000 }, { token: "AAPLc", bps: 5000 }], exposure: [e("USDC", 100, 100), e("NVDAc", 900, 0)], prices });
  // Wants: NVDAc -400 (locked, cannot sell), AAPLc +500; only $100 cash: the buy is scaled to $100.
  assert.deepEqual(short.trades.map(t => [t.side, t.token, t.value]), [["buy", "AAPLc", "100000000"]]);
  assert.equal(short.usdcAfter, "0"); assert.ok(short.warnings.some(w => /scaled down/.test(w)));

  const stale = planRebalance({ target: [{ token: "USDC", bps: 5000 }, { token: "MSFTc", bps: 5000 }], exposure: [e("USDC", 1000, 1000)], prices });
  assert.equal(stale.trades.length, 0); assert.ok(stale.warnings.some(w => /MSFTc.*older than 4 days/.test(w)));

  const dust = planRebalance({ target: [{ token: "USDC", bps: 5000 }, { token: "NVDAc", bps: 5000 }], exposure: [e("USDC", 500.5, 500.5), e("NVDAc", 499.5, 499.5)], prices });
  assert.equal(dust.trades.length, 0, "trades under $1 are skipped");
  assert.equal(planRebalance({ target: [{ token: "USDC", bps: 10000 }], exposure: [], prices }).warnings[0], "No USDC or stock value was found in this wallet or its positions.");
});

test("wallet reader finds wallet, Aerodrome v2 + staked Slipstream, Morpho and Aave V4 positions", async () => {
  const user = privateKeyToAccount(generatePrivateKey()).address;
  (globalThis as { basefolioMainnetReader?: MainnetReader }).basefolioMainnetReader = fakeReader(user);
  try {
    const { readWallet } = await import("../src/lib/server/wallet");
    const s = await readWallet(user);
    const kinds = s.positions.map(p => `${p.protocol}/${p.kind}`);
    assert.deepEqual(kinds.sort(), ["aave/collateral", "aave/supply", "aerodrome/lp", "aerodrome/lp-staked", "morpho/collateral", "wallet/balance"].sort());
    const lp = s.positions.find(p => p.kind === "lp")!;
    assert.deepEqual(lp.assets, [{ asset: "AAPLc", units: "100000000" }, { asset: "USDC", units: "200000000" }], "10% of reserves");
    const staked = s.positions.find(p => p.kind === "lp-staked")!;
    assert.ok(staked.inRange && staked.label.includes("NVDAc/USDC") && staked.assets.length === 2);
    const m = s.positions.find(p => p.protocol === "morpho")!;
    assert.equal(m.debt[0].units, "100000000"); assert.equal(m.healthFactorBps, 12500, "$200 x 62.5% / $100");
    assert.equal(s.positions.find(p => p.kind === "supply")!.assets[0].units, "41000000");
    assert.ok(s.warnings.some(w => /Prices older/.test(w)), "stale NAV feeds are reported");
    assert.equal(s.prices.find(p => p.asset === "METAc")!.stale, true);
    const nvda = s.exposure.find(e => e.asset === "NVDAc")!;
    assert.equal(nvda.movableUnits, "200000000"); assert.ok(BigInt(nvda.units) > 200000000n, "staked LP adds NVDAc exposure");
  } finally { delete (globalThis as { basefolioMainnetReader?: MainnetReader }).basefolioMainnetReader; }
});

test("API: holdings and wallet plan need a wallet session and a purchased version", async () => {
  process.env.APP_MODE = "demo"; process.env.DATA_DIR = await mkdtemp(path.join(os.tmpdir(), "basefolio-wallet-"));
  delete process.env.TURSO_DATABASE_URL;
  const { GET, POST } = await import("../src/app/api/[...path]/route");
  const call = (route: string, body?: unknown, cookie = "") => (body === undefined ? GET : POST)(new NextRequest(`http://localhost:3000/api/${route}`, { method: body === undefined ? "GET" : "POST", headers: { origin: "http://localhost:3000", cookie, "Content-Type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }));
  const wallet = privateKeyToAccount(generatePrivateKey());
  (globalThis as { basefolioMainnetReader?: MainnetReader }).basefolioMainnetReader = fakeReader(wallet.address);
  try {
    assert.equal((await call("wallet/holdings")).status, 401);
    const demo = `bf-session=${(await call("auth/demo", { role: "copier" })).cookies.get("bf-session")!.value}`;
    assert.equal((await call("wallet/holdings", undefined, demo)).status, 400, "a demo login has no wallet to read");
    const challenge = await (await call("auth/challenge", { address: wallet.address })).json();
    const signed = await call("auth/verify", { id: challenge.id, signature: await wallet.signMessage({ message: challenge.message }) });
    const cookie = `bf-session=${signed.cookies.get("bf-session")!.value}`;
    const holdings = await call("wallet/holdings", undefined, cookie);
    assert.equal(holdings.status, 200);
    assert.ok((await holdings.json()).positions.length >= 5);
    const policy = { risk: "Balanced", minUsdc: 3000, maxAsset: 4000 };
    assert.equal((await call("strategies/sample-1/wallet-plan", { version: 1, policy }, cookie)).status, 403, "the plan needs access to the version");
    const boot = await (await call("bootstrap", undefined, cookie)).json();
    const price = boot.strategies.find((x: { id: string }) => x.id === "sample-1").price;
    assert.equal((await call("strategies/sample-1/purchase", { version: 1, expectedPrice: price }, cookie)).status, 200);
    const r = await call("strategies/sample-1/wallet-plan", { version: 1, policy }, cookie);
    assert.equal(r.status, 200);
    const body = await r.json();
    assert.equal(body.allocation.reduce((s: number, x: { bps: number }) => s + x.bps, 0), 10000);
    assert.ok(body.allocation.find((x: { token: string }) => x.token === "USDC").bps >= 3000, "the target is the policy-validated allocation");
    assert.ok(Array.isArray(body.plan.trades) && body.plan.rows.length > 0);
    assert.equal((await call("strategies/sample-1/wallet-plan", { version: 1, policy: { ...policy, minUsdc: -1 } }, cookie)).status, 400);
  } finally { delete (globalThis as { basefolioMainnetReader?: MainnetReader }).basefolioMainnetReader; }
});

test("rebalance plan keeps wallet cash when net USDC is already below its target (leveraged wallet)", () => {
  const prices = [price("USDC", 1), price("NVDAc", 100), price("AAPLc", 200)];
  const e = (asset: Exposure["asset"], value: number, movable: number): Exposure => ({ asset, units: "0", movableUnits: "0", value: String(value * 1e6), movableValue: String(movable * 1e6) });
  // $5 in the wallet but $50 of USDC debt: net USDC is -$45 against a 30% target.
  const plan = planRebalance({ target: [{ token: "USDC", bps: 3000 }, { token: "NVDAc", bps: 3500 }, { token: "AAPLc", bps: 3500 }], exposure: [e("USDC", -45, 5), e("NVDAc", 100, 0), e("AAPLc", 10, 0)], prices });
  assert.equal(plan.trades.filter(t => t.side === "buy").length, 0, "no buys funded by the last cash");
  assert.equal(plan.usdcAfter, "5000000");
  assert.ok(plan.warnings.some(w => /buys nothing with your wallet cash/.test(w)));
  // With spare cash above the target, buys are limited to the spare part.
  const spare = planRebalance({ target: [{ token: "USDC", bps: 5000 }, { token: "NVDAc", bps: 5000 }], exposure: [e("USDC", 700, 700), e("NVDAc", 300, 0)], prices });
  assert.deepEqual(spare.trades.map(t => [t.side, t.token, t.value]), [["buy", "NVDAc", "200000000"]]);
  assert.equal(spare.usdcAfter, "500000000");
});
