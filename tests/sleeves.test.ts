import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { runAgent } from "../src/lib/agents";
import type { Allocation, Policy } from "../src/lib/domain";
import { summarize, type Asset, type WalletSnapshot } from "../src/lib/holdings";
import { freeHoldings, isShort, proposeHoldings, sleevePlan, sleeveSnapshot, viewSleeves, type Sleeve } from "../src/lib/sleeves";
import type { Facilitator } from "../src/lib/server/agents";
import type { MainnetReader } from "../src/lib/server/wallet";
import { HEADER_REQUIRED, HEADER_SIGNATURE, authorizationFor, decodeHeader, encodeHeader, paymentRequiredSchema, typedData } from "../src/lib/x402";
import { fakeReader } from "./fake-mainnet";

const usd = 1_000_000n, policy: Policy = { risk: "Balanced", minUsdc: 3000, maxAsset: 4000 };
const target: Allocation = [{ token: "USDC", bps: 3000 }, { token: "AAPLc", bps: 4000 }, { token: "METAc", bps: 3000 }];
// Every stock costs $100, so 1 token (1e8 units) = $100.
function wallet(dollars: Partial<Record<Asset, number>>, stale: Asset[] = []): WalletSnapshot {
  const prices = (["USDC", "AAPLc", "METAc", "NVDAc"] as Asset[]).map(asset => ({ asset, usd8: asset === "USDC" ? "100000000" : "10000000000", updatedAt: 0, stale: stale.includes(asset) }));
  const assets = Object.entries(dollars).map(([asset, d]) => ({ asset: asset as Asset, units: String(BigInt(d!) * 1_000_000n) })); // $1 = 1e6 units for both USDC and a $100 stock
  return { address: "0x0", chainId: 8453, block: "1", readAt: "", warnings: [], prices, ...summarize([{ protocol: "wallet", kind: "balance", label: "Wallet", assets, debt: [] }], prices) };
}
const dollars = (h: { asset: string; value: string }[]) => Object.fromEntries(h.map(x => [x.asset, Number(BigInt(x.value) / usd)]));
const sleeve = (id: string, holdings: Partial<Record<Asset, number>>): Sleeve => ({ id, user: "u", strategyId: id, version: 1, allocation: target, policy, createdAt: "", updatedAt: "", holdings: Object.entries(holdings).map(([asset, d]) => ({ asset: asset as Asset, units: String(BigInt(d!) * 1_000_000n) })) });

test("linking counts stocks already held, so only the difference is traded", () => {
  const w = wallet({ USDC: 600, AAPLc: 150, NVDAc: 300 });
  const p = proposeHoldings({ allocation: target, amount: 500n * usd, free: freeHoldings(w, []), prices: w.prices, tokens: ["AAPLc", "METAc"] });
  assert.deepEqual(dollars(p.holdings), { AAPLc: 150, USDC: 350 });
  assert.equal(p.shortfall, "0");
  const plan = sleevePlan(target, p.holdings, w.prices);
  assert.deepEqual(plan.trades.map(t => [t.side, t.token, Number(t.value) / 1e6]), [["buy", "AAPLc", 50], ["buy", "METAc", 150]]);
  assert.equal(plan.usdcAfter, String(150n * usd));
  assert.deepEqual(dollars(freeHoldings(w, [{ holdings: p.holdings }])), { USDC: 250, NVDAc: 300 }, "the rest of the wallet stays free");
});

test("surplus and off-strategy stocks are used only when chosen and USDC is short; stale prices are refused", () => {
  const w = wallet({ USDC: 100, AAPLc: 500, NVDAc: 300 }), free = freeHoldings(w, []);
  const propose = (tokens: ("AAPLc" | "NVDAc")[], from = w) => proposeHoldings({ allocation: target, amount: 500n * usd, free, prices: from.prices, tokens });
  assert.deepEqual(dollars(propose(["AAPLc"]).holdings), { AAPLc: 400, USDC: 100 });
  const nvda = propose(["NVDAc"]);
  assert.deepEqual(dollars(nvda.holdings), { USDC: 100, NVDAc: 300 });
  assert.equal(nvda.shortfall, String(100n * usd)); assert.ok(isShort(nvda));
  assert.equal(sleevePlan(target, nvda.holdings, w.prices).trades[0].side === "sell" || sleevePlan(target, nvda.holdings, w.prices).trades.some(t => t.side === "sell" && t.token === "NVDAc"), true);
  const old = propose(["AAPLc"], wallet({ USDC: 100, AAPLc: 500 }, ["AAPLc"]));
  assert.deepEqual(dollars(old.holdings), { USDC: 100 }); assert.match(old.warnings[0], /AAPLc/);
});

test("the onchain balance wins: sleeves shrink together when tokens leave, and never share a unit", () => {
  const a = sleeve("a", { AAPLc: 200, USDC: 100 }), b = sleeve("b", { AAPLc: 100 });
  const [va, vb] = viewSleeves([a, b], wallet({ USDC: 100, AAPLc: 150 }));
  assert.deepEqual(dollars(va.holdings), { AAPLc: 100, USDC: 100 }); assert.deepEqual(dollars(vb.holdings), { AAPLc: 50 });
  assert.deepEqual(va.missing, [{ asset: "AAPLc", units: "100000000" }]);
  assert.deepEqual(freeHoldings(wallet({ USDC: 100, AAPLc: 150 }), [a, b]), [], "nothing is free twice");
  assert.equal(viewSleeves([sleeve("c", { USDC: 30, AAPLc: 40, METAc: 30 })], wallet({ USDC: 30, AAPLc: 40, METAc: 30 }))[0].matchBps, 10000);
  assert.equal(viewSleeves([sleeve("d", { USDC: 100 })], wallet({ USDC: 100 }))[0].matchBps, 3000);
  const gone = viewSleeves([sleeve("e", { AAPLc: 50 })], wallet({}))[0];
  assert.equal(gone.value, "0"); assert.equal(gone.matchBps, 0);
});

test("agents on a linked strategy target that strategy and ignore the rest of the wallet", () => {
  const w = wallet({ USDC: 1000, NVDAc: 5000 }), v = viewSleeves([sleeve("a", { USDC: 500 })], w)[0];
  const ctx = { snapshot: sleeveSnapshot(v, w), policy, portfolios: [], sleeve: { sleeveId: "a", name: "Tech", version: 2, allocation: target } };
  const s = runAgent("strategy", ctx);
  assert.deepEqual(Object.fromEntries(s.allocation.map(x => [x.token, x.bps])), { USDC: 3000, AAPLc: 4000, METAc: 3000 });
  assert.match(s.explanation, /Tech v2/); assert.deepEqual(s.scope, { sleeveId: "a", name: "Tech", version: 2 });
  assert.equal(s.walletPlan.totalValue, String(500n * usd)); assert.ok(!s.walletPlan.rows.some(r => r.token === "NVDAc"));
  const r = runAgent("risk", ctx);
  assert.ok(!r.findings.some(f => /NVDAc/.test(f.title))); assert.match(r.notes.join(), /whole-wallet/);
});

test("API: preview, link, replace, agent scope and unlink, for the owner of a purchased version only", async () => {
  process.env.APP_MODE = "demo"; process.env.DATA_DIR = await mkdtemp(path.join(os.tmpdir(), "basefolio-sleeves-"));
  delete process.env.TURSO_DATABASE_URL; delete process.env.AI_ENDPOINT;
  const g = globalThis as { basefolioMainnetReader?: MainnetReader; basefolioFacilitator?: Facilitator };
  const { GET, POST } = await import("../src/app/api/[...path]/route");
  const { transact } = await import("../src/lib/server/store");
  const call = async (route: string, body?: unknown, cookie = "", headers: Record<string, string> = {}) => {
    const r = await (body === undefined ? GET : POST)(new NextRequest(`http://localhost:3000/api/${route}`, { method: body === undefined ? "GET" : "POST", headers: { origin: "http://localhost:3000", cookie, "Content-Type": "application/json", ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }));
    return { status: r.status, headers: r.headers, cookie: r.cookies.get("bf-session")?.value, body: await r.json() };
  };
  const login = async (w: ReturnType<typeof privateKeyToAccount>) => {
    const c = (await call("auth/challenge", { address: w.address })).body;
    return `bf-session=${(await call("auth/verify", { id: c.id, signature: await w.signMessage({ message: c.message }) })).cookie}`;
  };
  const me = privateKeyToAccount(generatePrivateKey()), other = privateKeyToAccount(generatePrivateKey());
  g.basefolioMainnetReader = fakeReader(me.address); // wallet: $1000 USDC, 2 NVDAc at $100
  try {
    const cookie = await login(me), stranger = await login(other);
    const link = { strategyId: "sample-1", version: 1, policy, amount: "500" };
    assert.equal((await call("sleeves/preview", link)).status, 401);
    assert.equal((await call("sleeves/preview", link, cookie)).status, 403, "not purchased yet");
    const price = (await call("bootstrap", undefined, cookie)).body.strategies.find((x: { id: string }) => x.id === "sample-1").price;
    assert.equal((await call("strategies/sample-1/purchase", { version: 1, expectedPrice: price }, cookie)).status, 200);

    const preview = await call("sleeves/preview", link, cookie);
    assert.equal(preview.status, 200); assert.equal(preview.body.short, false); assert.equal(preview.body.replaces, null);
    assert.equal(preview.body.proposal.value, "500000000");
    assert.deepEqual((await call("wallet/holdings", undefined, cookie)).body.sleeves, [], "a preview saves nothing");

    assert.equal((await call("sleeves", link, cookie)).status, 400, "needs approval");
    assert.equal((await call("sleeves", { ...link, approved: true, amount: "5" }, cookie)).status, 400);
    assert.equal((await call("sleeves", { ...link, approved: true, amount: "5000" }, cookie)).status, 409, "more than the free wallet");
    const saved = await call("sleeves", { ...link, approved: true }, cookie);
    assert.equal(saved.status, 200); assert.equal(saved.body.sleeve.user, undefined);
    const id = saved.body.sleeve.id;
    const again = await call("sleeves", { ...link, approved: true, amount: "900" }, cookie);
    assert.equal(again.body.sleeve.id, id, "one link per strategy: saving again replaces it"); assert.equal(again.body.sleeve.value, "900000000");
    const holdings = (await call("wallet/holdings", undefined, cookie)).body;
    assert.equal(holdings.sleeves.length, 1); assert.ok(holdings.sleeves[0].name && holdings.sleeves[0].latestVersion >= 1);
    assert.equal(holdings.free.reduce((n: number, f: { value: string }) => n + Number(f.value), 0), 300_000000, "$1200 in the wallet minus $900");

    // Agents: the same link seen in mainnet mode, where runs are paid.
    const state = await transact(s => ({ strategies: s.strategies, sleeves: s.sleeves }));
    process.env.APP_MODE = "mainnet";
    await transact(s => { s.strategies = state.strategies; s.sleeves = state.sleeves; });
    let settled = 0;
    g.basefolioFacilitator = {
      async verify(p) { return { isValid: true, payer: p.payload.authorization.from }; },
      async settle(p) { settled++; return { success: true, payer: p.payload.authorization.from, transaction: `0x${"ab".repeat(32)}`, network: "eip155:8453" }; },
    };
    const live = await login(me), liveStranger = await login(other);
    assert.equal((await call("agents/strategy/run", { sleeveId: id }, liveStranger)).status, 404, "another wallet cannot use it");
    const quote = await call("agents/strategy/run", { sleeveId: id }, live);
    assert.equal(quote.status, 402);
    const pay = async (n: number) => {
      const required = decodeHeader(quote.headers.get(HEADER_REQUIRED)!, paymentRequiredSchema), req = required.accepts[0];
      const authorization = authorizationFor(req, me.address, `0x${n.toString(16).padStart(64, "0")}`, Math.floor(Date.now() / 1000));
      return { [HEADER_SIGNATURE]: encodeHeader({ x402Version: 2, resource: required.resource, accepted: req, payload: { signature: await me.signTypedData(typedData(req, authorization)), authorization } }) };
    };
    const run = await call("agents/strategy/run", { sleeveId: id }, live, await pay(1));
    assert.equal(run.status, 200); assert.equal(run.body.run.report.scope.sleeveId, id);
    assert.equal(run.body.run.report.walletPlan.totalValue, "900000000"); assert.equal(settled, 1);
    g.basefolioMainnetReader = fakeReader(other.address); // my wallet is now empty
    assert.equal((await call("agents/strategy/run", { sleeveId: id }, live, await pay(2))).status, 502);
    assert.equal(settled, 1, "an empty link is not charged");

    process.env.APP_MODE = "demo";
    assert.equal((await call(`sleeves/${id}/unlink`, {}, stranger)).status, 404);
    assert.equal((await call(`sleeves/${id}/unlink`, {}, cookie)).status, 200);
    assert.deepEqual((await call("wallet/holdings", undefined, cookie)).body.sleeves, []);
  } finally { delete g.basefolioMainnetReader; delete g.basefolioFacilitator; }
});
