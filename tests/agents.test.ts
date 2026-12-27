import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { verifyTypedData, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { derisk, riskAgent, strategyAgent, stressTest } from "../src/lib/agents";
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

test("strategy agent: plans toward the saved target, prices thin pools, and suggests one when there is none", () => {
  const s = snap({ exposure: [{ asset: "USDC", units: "1000000000", movableUnits: "1000000000", value: "1000000000", movableValue: "1000000000" }], prices: [price("USDC", 1), price("NVDAc", 100), price("AAPLc", 200)], strategyValue: "1000000000", netValue: "1000000000" });
  const target = { name: "Mine", allocation: [{ token: "USDC" as const, bps: 4000 }, { token: "NVDAc" as const, bps: 4000 }, { token: "AAPLc" as const, bps: 2000 }] };
  const r = strategyAgent({ snapshot: s, policy: balanced, target, tradeCosts: [{ token: "NVDAc", side: "buy", value: "400000000", costBps: 2271 }, { token: "AAPLc", side: "buy", value: "200000000", costBps: 90 }] });
  assert.deepEqual(r.allocation, target.allocation, "the user's own target is not changed");
  assert.deepEqual(r.walletPlan.trades.map(t => [t.side, t.token]), [["buy", "NVDAc"], ["buy", "AAPLc"]]);
  assert.match(r.findings[0].title, /Buying NVDAc is expensive/); assert.match(r.findings[0].detail, /\$400\.00 .* \$90\.84 \(22\.7%\)/); assert.match(r.summary, /cost about \$92\.64/); assert.equal(r.findings[0].severity, "high");
  assert.ok(!r.findings.some(f => /AAPLc is expensive/.test(f.title)));
  assert.match(r.explanation, /your target "Mine"/);
  const near = strategyAgent({ snapshot: s, policy: balanced, target: { name: "Cash", allocation: [{ token: "USDC", bps: 9960 }, { token: "NVDAc", bps: 40 }] } });
  assert.equal(near.walletPlan.trades.length, 0, "a $4 trade in a $1,000 wallet is not worth paying for");
  const empty = strategyAgent({ snapshot: s, policy: balanced });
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
  const r = riskAgent({ snapshot: s, policy: balanced });
  const titles = r.findings.map(f => `${f.severity}:${f.title}`);
  assert.ok(titles.some(t => /^high:Morpho NVDAc: health 1.15/.test(t)), titles.join(" | "));
  assert.match(r.findings[0].detail + r.findings.map(f => f.detail).join(), /13\.0% would allow liquidation/);
  assert.ok(titles.some(t => /^high:Borrowed 60\.0%/.test(t)));
  assert.ok(titles.some(t => /^high:NVDAc is 150\.0%/.test(t)));
  assert.ok(titles.some(t => /^high:Net USDC is negative/.test(t)));
  assert.ok(titles.some(t => /^medium:1 pool position is out of range/.test(t)));
  assert.ok(titles.some(t => /^low:Old prices/.test(t)));
  assert.equal(r.findings[0].severity, "high", "most severe first");
  assert.equal(r.level, "High"); assert.ok(r.score! < 50);
  assert.deepEqual(validateAllocation(r.allocation, balanced), []);
  assert.equal(r.allocation.find(a => a.token === "USDC")!.bps, 6500, "one more step of cash than the 30% floor (+10) after a 35% cap");
  assert.deepEqual(validateAllocation(derisk(r.allocation, balanced), balanced), []);
});

test("stress test: loss from net stock exposure, and which loans a fall would liquidate", () => {
  const s = snap({
    netValue: "150000000", exposure: [{ asset: "USDC", units: "-50000000", movableUnits: "0", value: "-50000000", movableValue: "0" }, { asset: "NVDAc", units: "200000000", movableUnits: "0", value: "200000000", movableValue: "0" }],
    prices: [price("USDC", 1), price("NVDAc", 100)],
    positions: [
      { protocol: "morpho", kind: "collateral", label: "Loan", assets: [{ asset: "NVDAc", units: "100000000" }], debt: [{ asset: "USDC", units: "50000000" }], value: "0", healthFactorBps: 12500 },
      { protocol: "aave", kind: "collateral", label: "Mostly cash", assets: [{ asset: "USDC", units: "300000000" }, { asset: "NVDAc", units: "100000000" }], debt: [{ asset: "USDC", units: "10000000" }], value: "0", healthFactorBps: 11000 },
    ],
  });
  assert.match(riskAgent({ snapshot: s, policy: balanced }).findings.map(f => f.detail).join(), /Repaying about \$8\.33 would bring it to 1\.50/);
  assert.deepEqual(stressTest(s), [
    { dropBps: 1000, netValue: "130000000", change: "-20000000", liquidated: [] },
    { dropBps: 2000, netValue: "110000000", change: "-40000000", liquidated: ["Loan"] },
    { dropBps: 3000, netValue: "90000000", change: "-60000000", liquidated: ["Loan"] },
  ], "cash collateral softens the fall for the second loan");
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
    assert.deepEqual(run.report.policy, balanced);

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

    // Missing data or an empty wallet must never be charged for.
    const whole = fakeReader(wallet.address), bad = { status: "failure" as const, error: new Error("rpc") };
    for (const [n, change, message] of [[7, (r: unknown[]) => [bad, ...r.slice(1)], /part of your wallet/], [8, null, /holds no USDC/]] as const) {
      const zero = (f: string) => (f === "stakedValues" ? [] : ["latestRoundData", "position", "market", "getReserves", "getUserAccountData"].includes(f) ? [0n, 1n, 0n, 1n, 0n, 0n, 0n].map(v => (f === "latestRoundData" ? v : 0n)) : 0n);
      const who = change ? whole : { ...whole, multicall: async (o: Parameters<MainnetReader["multicall"]>[0]) => o.contracts.map(c => ({ status: "success" as const, result: zero(c.functionName) as unknown })) };
      let first = true;
      g.basefolioMainnetReader = { ...who, multicall: async o => { const r = await who.multicall(o); if (!change || !first) return r; first = false; return change(r) as typeof r; } };
      calls.length = 0;
      const res = await call("agents/risk/run", { policy: balanced }, cookie, { [HEADER_SIGNATURE]: encodeHeader(await sign(wallet, required, n)) });
      assert.equal(res.status, 502); assert.match((await res.json()).error, message); assert.deepEqual(calls, ["verify"], "nothing settled");
    }

    const runs = (await (await call("agents/runs", undefined, cookie)).json()).runs;
    assert.deepEqual(runs.map((r: { status: string }) => r.status), ["failed", "failed", "failed", "failed", "paid"]);
    assert.ok(runs.every((r: Record<string, unknown>) => !("nonce" in r)), "nonces stay on the server");

    const apply = (approved: boolean) => call("target/apply", { runId: run.id, approved }, cookie);
    assert.equal((await apply(false)).status, 400);
    assert.equal((await apply(true)).status, 200);
    assert.equal((await apply(true)).status, 409);
    const { target } = await (await call("bootstrap", undefined, cookie)).json();
    assert.deepEqual([target.source, target.allocation, target.policy], ["agent", run.report.allocation, balanced]);
    assert.ok(!("user" in target));
    // A report from before targets existed has no limits, so it cannot become one.
    await transact(s => { const r = s.agentRuns!.find(x => x.id === run.id)!; r.applied = []; delete r.report!.policy; });
    assert.equal((await apply(true)).status, 404);
  } finally { delete g.basefolioMainnetReader; delete g.basefolioFacilitator; }
});
