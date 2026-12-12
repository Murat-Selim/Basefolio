import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { verifyTypedData, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { derisk, riskAgent, strategyAgent, type AgentContext } from "../src/lib/agents";
import { validateAllocation, type Policy } from "../src/lib/domain";
import type { WalletSnapshot } from "../src/lib/holdings";
import {
  HEADER_REQUIRED, HEADER_RESPONSE, HEADER_SIGNATURE, authorizationFor, decodeHeader, encodeHeader,
  paymentPayloadSchema, paymentRequiredSchema, settleResponseSchema, typedData, type PaymentPayload, type PaymentRequired,
} from "../src/lib/x402";
import type { Facilitator } from "../src/lib/server/agents";
import type { MainnetReader } from "../src/lib/server/wallet";
import { fakeReader } from "./fake-mainnet";

const balanced: Policy = { risk: "Balanced", minUsdc: 3000, maxAsset: 4000 };
const nonce = (n: number) => `0x${n.toString(16).padStart(64, "0")}` as Hex;
const snap = (o: Partial<WalletSnapshot>): WalletSnapshot => ({
  address: "0x0", chainId: 8453, block: "1", readAt: "", positions: [], prices: [], exposure: [],
  netValue: "0", strategyValue: "0", otherValue: "0", debtValue: "0", warnings: [], ...o,
});
const price = (asset: string, usd: number, stale = false) => ({ asset: asset as never, usd8: String(usd * 1e8), updatedAt: 0, stale });

async function sign(account: PrivateKeyAccount, required: PaymentRequired, n: number, now = Math.floor(Date.now() / 1000)): Promise<PaymentPayload> {
  const req = required.accepts[0], authorization = authorizationFor(req, account.address, nonce(n), now);
  const signature = await account.signTypedData(typedData(req, authorization));
  return { x402Version: 2, resource: required.resource, accepted: req, payload: { signature, authorization } };
}

test("x402 headers round-trip and the EIP-3009 signature recovers to the payer", async () => {
  const { requirements } = await import("../src/lib/server/agents");
  const req = requirements(), account = privateKeyToAccount(generatePrivateKey());
  assert.deepEqual([req.network, req.amount, req.asset, req.extra.name, req.extra.version], ["eip155:8453", "100000", "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", "USD Coin", "2"], "0.10 USDC on Base mainnet by default");
  assert.equal(req.payTo, "0xf0E1D5A1Aa4DdA4E24115831f887a95064d8cF8A");
  const pr: PaymentRequired = { x402Version: 2, resource: { url: "http://x/api/agents/risk/run" }, accepts: [req] };
  assert.deepEqual(decodeHeader(encodeHeader(pr), paymentRequiredSchema), pr);
  const p = await sign(account, pr, 1);
  assert.deepEqual(decodeHeader(encodeHeader(p), paymentPayloadSchema), p);
  assert.ok(await verifyTypedData({ address: account.address, ...typedData(req, p.payload.authorization), signature: p.payload.signature as Hex }));
  assert.throws(() => decodeHeader(encodeHeader({ ...p, x402Version: 1 }), paymentPayloadSchema));
});

test("payment checks: exact amount, our recipient, the signed-in payer, a short validity window", async () => {
  const { checkPayment, requirements } = await import("../src/lib/server/agents");
  const req = requirements(), a = privateKeyToAccount(generatePrivateKey()), now = 1_800_000_000;
  const pr: PaymentRequired = { x402Version: 2, resource: { url: "u" }, accepts: [req] };
  const ok = await sign(a, pr, 2, now);
  assert.equal(checkPayment(ok, req, a.address.toLowerCase(), now), null);
  assert.match(checkPayment(ok, req, "0x0000000000000000000000000000000000000001", now)!, /signed in with/);
  assert.match(checkPayment({ ...ok, accepted: { ...req, amount: "1" } }, req, a.address, now)!, /price or recipient/);
  assert.match(checkPayment({ ...ok, payload: { ...ok.payload, authorization: { ...ok.payload.authorization, to: a.address } } }, req, a.address, now)!, /amount or recipient/);
  assert.match(checkPayment(ok, req, a.address, now + 400)!, /expired/);
  assert.match(checkPayment({ ...ok, payload: { ...ok.payload, authorization: { ...ok.payload.authorization, validBefore: String(now + 86400) } } }, req, a.address, now)!, /too long/);
});

test("strategy agent: follows the user's strategies, applies the policy and plans only wallet trades", () => {
  const s = snap({ exposure: [{ asset: "USDC", units: "1000000000", movableUnits: "1000000000", value: "1000000000", movableValue: "1000000000" }], prices: [price("USDC", 1), price("NVDAc", 100), price("AAPLc", 200)], strategyValue: "1000000000", netValue: "1000000000" });
  const followed: AgentContext["portfolios"] = [
    { id: "p1", name: "A", allocation: [{ token: "USDC", bps: 4000 }, { token: "NVDAc", bps: 6000 }], policy: { risk: "Growth", minUsdc: 1000, maxAsset: 6000 }, value: "300000000", driftBps: 600, maxDrawdownBps: 0, currentDrawdownBps: 0, returnBps: 0 },
    { id: "p2", name: "B", allocation: [{ token: "USDC", bps: 4000 }, { token: "AAPLc", bps: 6000 }], policy: { risk: "Growth", minUsdc: 1000, maxAsset: 6000 }, value: "100000000", driftBps: 100, maxDrawdownBps: 0, currentDrawdownBps: 0, returnBps: 0 },
  ];
  const r = strategyAgent({ snapshot: s, policy: balanced, portfolios: followed });
  assert.deepEqual(validateAllocation(r.allocation, balanced), []);
  const w = Object.fromEntries(r.allocation.map(a => [a.token, a.bps]));
  assert.ok(w.NVDAc > w.AAPLc && w.NVDAc <= 4000 && w.USDC >= 3000, "blend weighted by paper value, then capped");
  assert.ok(r.walletPlan.trades.every(t => t.side === "buy"), "all cash: the plan only buys");
  assert.match(r.explanation, /2 strategies you follow/);
  assert.deepEqual(r.suggestions.map(x => x.portfolioId), ["p1"], "only the drifted portfolio gets a rebalance suggestion");
  const empty = strategyAgent({ snapshot: s, policy: balanced, portfolios: [] });
  assert.match(empty.explanation, /core basket/);
  assert.deepEqual(validateAllocation(empty.allocation, balanced), []);
});

test("risk agent: health factor, leverage, concentration, negative cash and out-of-range pools", () => {
  const s = snap({
    strategyValue: "100000000", netValue: "100000000", debtValue: "150000000",
    exposure: [
      { asset: "USDC", units: "-50000000", movableUnits: "0", value: "-50000000", movableValue: "0" },
      { asset: "NVDAc", units: "150000000", movableUnits: "0", value: "150000000", movableValue: "0" },
    ],
    prices: [price("USDC", 1), price("NVDAc", 100), price("TSLAc", 300, true)],
    positions: [
      { protocol: "morpho", kind: "collateral", label: "Morpho NVDAc", assets: [], debt: [], value: "0", healthFactorBps: 11500 },
      { protocol: "aerodrome", kind: "lp", label: "NVDAc/USDC", assets: [], debt: [], value: "0", inRange: false },
    ],
  });
  const portfolios: AgentContext["portfolios"] = [{ id: "p", name: "Hot", allocation: [{ token: "USDC", bps: 6000 }, { token: "NVDAc", bps: 4000 }], policy: balanced, value: "1", driftBps: 0, maxDrawdownBps: 2000, currentDrawdownBps: 1600, returnBps: -1600 }];
  const r = riskAgent({ snapshot: s, policy: balanced, portfolios });
  const titles = r.findings.map(f => `${f.severity}:${f.title}`);
  assert.ok(titles.some(t => /^high:Morpho NVDAc: health 1.15/.test(t)), titles.join(" | "));
  assert.match(r.findings[0].detail + r.findings.map(f => f.detail).join(), /13\.0% would allow liquidation/);
  assert.ok(titles.some(t => /^high:Borrowed 60\.0%/.test(t)));
  assert.ok(titles.some(t => /^high:NVDAc is 150\.0%/.test(t)));
  assert.ok(titles.some(t => /^high:Net USDC is negative/.test(t)));
  assert.ok(titles.some(t => /^medium:1 pool position is out of range/.test(t)));
  assert.ok(titles.some(t => /^low:Old prices/.test(t)));
  assert.ok(titles.some(t => /^medium:Hot: 16\.0% below its peak/.test(t)));
  assert.equal(r.findings[0].severity, "high", "most severe first");
  assert.equal(r.level, "High"); assert.ok(r.score! < 50);
  assert.deepEqual(validateAllocation(r.allocation, balanced), []);
  assert.equal(r.allocation.find(a => a.token === "USDC")!.bps, 6500, "one more step of cash than the 30% floor (+10) after a 35% cap");
  assert.deepEqual(r.suggestions.map(x => [x.portfolioId, x.kind]), [["p", "derisk"]]);
  assert.deepEqual(r.suggestions[0].allocation, derisk(portfolios[0].allocation, balanced));
  assert.deepEqual(validateAllocation(r.suggestions[0].allocation, balanced), []);
});

test("API: x402 run flow settles only after the report, rejects reuse, and applies a suggestion with approval", async () => {
  process.env.APP_MODE = "mainnet"; process.env.DATA_DIR = await mkdtemp(path.join(os.tmpdir(), "basefolio-agents-"));
  delete process.env.TURSO_DATABASE_URL; delete process.env.AI_ENDPOINT;
  const wallet = privateKeyToAccount(generatePrivateKey()), other = privateKeyToAccount(generatePrivateKey());
  const g = globalThis as { basefolioMainnetReader?: MainnetReader; basefolioFacilitator?: Facilitator };
  const calls: string[] = [];
  let settleOk = true;
  g.basefolioMainnetReader = fakeReader(wallet.address);
  g.basefolioFacilitator = {
    async verify(p) { calls.push("verify"); return { isValid: true, payer: p.payload.authorization.from }; },
    async settle(p) { calls.push("settle"); return settleOk ? { success: true, payer: p.payload.authorization.from, transaction: `0x${"ab".repeat(32)}`, network: "eip155:8453" } : { success: false, errorReason: "insufficient_funds", transaction: "", network: "eip155:8453" }; },
  };
  try {
    const { GET, POST } = await import("../src/app/api/[...path]/route");
    const { transact } = await import("../src/lib/server/store");
    const call = (route: string, body?: unknown, cookie = "", headers: Record<string, string> = {}) => (body === undefined ? GET : POST)(new NextRequest(`http://localhost:3000/api/${route}`, { method: body === undefined ? "GET" : "POST", headers: { origin: "http://localhost:3000", cookie, "Content-Type": "application/json", ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }));
    const challenge = await (await call("auth/challenge", { address: wallet.address })).json();
    const cookie = `bf-session=${(await call("auth/verify", { id: challenge.id, signature: await wallet.signMessage({ message: challenge.message }) })).cookies.get("bf-session")!.value}`;
    const boot = await (await call("bootstrap", undefined, cookie)).json();
    assert.deepEqual(boot.agents, { network: "Base mainnet", price: "100000", payTo: "0xf0E1D5A1Aa4DdA4E24115831f887a95064d8cF8A", ready: true });
    // A paper portfolio at the concentration cap, so the risk agent suggests a lower-risk version.
    await transact(s => { s.portfolios.push({ id: "pf1", user: wallet.address.toLowerCase(), strategyId: "sample-1", version: 1, allocation: [{ token: "USDC", bps: 6000 }, { token: "NVDAc", bps: 4000 }], policy: balanced, amount: "1000000000", createdAt: new Date().toISOString() }); });

    const first = await call("agents/risk/run", { policy: balanced }, cookie);
    assert.equal(first.status, 402);
    const required = decodeHeader(first.headers.get(HEADER_REQUIRED)!, paymentRequiredSchema);
    assert.equal(required.resource.url, "http://localhost:3000/api/agents/risk/run");
    assert.deepEqual(calls, [], "no facilitator call without a payment");
    assert.equal((await call("agents/nope/run", { policy: balanced }, cookie)).status, 404);

    const wrong = await call("agents/risk/run", { policy: balanced }, cookie, { [HEADER_SIGNATURE]: encodeHeader(await sign(other, required, 3)) });
    assert.equal(wrong.status, 402); assert.match((await wrong.json()).error, /signed in with/);
    assert.deepEqual(calls, []);

    const header = encodeHeader(await sign(wallet, required, 4));
    const paid = await call("agents/risk/run", { policy: balanced }, cookie, { [HEADER_SIGNATURE]: header });
    assert.equal(paid.status, 200);
    assert.deepEqual(calls, ["verify", "settle"]);
    assert.equal(decodeHeader(paid.headers.get(HEADER_RESPONSE)!, settleResponseSchema).success, true);
    const { run } = await paid.json();
    assert.equal(run.status, "paid"); assert.equal(run.amount, "100000");
    assert.ok(run.report.findings.some((f: { title: string }) => /health 1\.25/.test(f.title)), "Morpho position from the fake chain");
    const suggestion = run.report.suggestions.find((x: { portfolioId: string }) => x.portfolioId === "pf1");
    assert.ok(suggestion, "the capped paper portfolio gets a suggestion");

    assert.equal((await call("agents/risk/run", { policy: balanced }, cookie, { [HEADER_SIGNATURE]: header })).status, 409, "a payment authorization works once");

    settleOk = false; calls.length = 0;
    const failed = await call("agents/strategy/run", { policy: balanced }, cookie, { [HEADER_SIGNATURE]: encodeHeader(await sign(wallet, { ...required, accepts: required.accepts }, 5)) });
    assert.equal(failed.status, 402); assert.match((await failed.json()).error, /not settled/);
    assert.equal(failed.headers.get(HEADER_RESPONSE) !== null, true);
    assert.equal((await failed.json().catch(() => ({}))).run, undefined, "no report without settlement");

    g.basefolioMainnetReader = { getBlockNumber: async () => { throw new Error("rpc down"); }, multicall: async () => { throw new Error("rpc down"); } };
    settleOk = true; calls.length = 0;
    const broken = await call("agents/strategy/run", { policy: balanced }, cookie, { [HEADER_SIGNATURE]: encodeHeader(await sign(wallet, required, 6)) });
    assert.ok(broken.status >= 500); assert.deepEqual(calls, ["verify"], "the agent failed, so nothing was settled");

    const runs = (await (await call("agents/runs", undefined, cookie)).json()).runs;
    assert.deepEqual(runs.map((r: { status: string }) => r.status), ["failed", "failed", "paid"]);
    assert.ok(runs.every((r: Record<string, unknown>) => !("nonce" in r)), "nonces stay on the server");

    const day = (await (await call("bootstrap", undefined, cookie)).json()).paper.day;
    assert.equal((await call("portfolios/pf1/apply-suggestion", { runId: run.id, suggestionId: suggestion.id, approved: false, expectedDay: day }, cookie)).status, 400);
    const applied = await call("portfolios/pf1/apply-suggestion", { runId: run.id, suggestionId: suggestion.id, approved: true, expectedDay: day }, cookie);
    assert.equal(applied.status, 200);
    assert.deepEqual((await applied.json()).portfolio.allocation, suggestion.allocation);
    assert.equal((await call("portfolios/pf1/apply-suggestion", { runId: run.id, suggestionId: suggestion.id, approved: true, expectedDay: day }, cookie)).status, 409);
  } finally { delete g.basefolioMainnetReader; delete g.basefolioFacilitator; }
});
