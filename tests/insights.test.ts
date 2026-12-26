import { test } from "node:test";
import assert from "node:assert/strict";
import { walletAlerts } from "../src/lib/alerts";
import { STOCKS } from "../src/lib/assets";
import { AERODROME } from "../src/lib/defi-contracts";
import { AERODROME_CL_GAUGES } from "../src/lib/defi-registry";
import { validateAllocation } from "../src/lib/domain";
import { summarize, type Price } from "../src/lib/holdings";
import { liquidityLevel } from "../src/lib/market";
import { clearMarketCache, market } from "../src/lib/server/market";
import type { MainnetReader } from "../src/lib/server/wallet";
import { TEMPLATES, parseShare, policyFor, shareQuery } from "../src/lib/templates";

const price = (asset: Price["asset"], usd: number): Price => ({ asset, usd8: String(usd * 1e8), updatedAt: 0, stale: false });
const wallet = (positions: Parameters<typeof summarize>[0]) => { const prices = [price("USDC", 1), price("NVDAc", 100), price("AAPLc", 100)]; return { address: "0x0", chainId: 8453, block: "1", readAt: "", warnings: [], prices, ...summarize(positions, prices) }; };
const cash = (usdc: number, nvda: number) => ({ protocol: "wallet" as const, kind: "balance" as const, label: "Wallet", assets: [{ asset: "USDC" as const, units: String(usdc * 1e6) }, { asset: "NVDAc" as const, units: String(nvda * 1e6) }], debt: [] });

test("every template passes its own risk limits and survives a share link", () => {
  assert.equal(new Set(TEMPLATES.map(t => t.id)).size, TEMPLATES.length);
  for (const t of TEMPLATES) {
    assert.deepEqual(validateAllocation(t.allocation, policyFor(t.risk)), [], t.id);
    const q = new URLSearchParams(shareQuery(t.allocation, t.risk));
    assert.deepEqual(parseShare(q.get("t")!, q.get("risk")!), { allocation: t.allocation, policy: policyFor(t.risk) });
  }
  for (const bad of ["", "USDC", "USDC.10000-USDC.0", "DOGE.10000", "USDC.1e4", "USDC.5000", "USDC.1000-NVDAc.9000", "x".repeat(400)]) assert.equal(parseShare(bad, "Growth"), null, bad);
  assert.equal(parseShare("USDC.10000", "YOLO"), null);
});

test("alerts: liquidation first, then concentration, then drift; quiet when all is well", () => {
  // Units are chosen so 1 NVDAc unit in cash() is worth $1.
  const risky = wallet([cash(10, 90), { protocol: "morpho", kind: "collateral", label: "Loan", ref: "m", assets: [], debt: [], healthFactorBps: 12500 }, { protocol: "aave", kind: "collateral", label: "Aave", ref: "a", assets: [], debt: [], healthFactorBps: 9900 }]);
  const target = { name: "T", allocation: [{ token: "USDC" as const, bps: 6000 }, { token: "NVDAc" as const, bps: 4000 }], policy: policyFor("Balanced") };
  const a = walletAlerts(risky, target);
  assert.deepEqual(a.map(x => [x.kind, x.severity]), [["liquidation", "high"], ["concentration", "high"], ["liquidation", "medium"], ["drift", "medium"]]);
  assert.match(a[0].title, /can be liquidated now/); assert.match(a[2].title, /20\.0% price fall/); assert.match(a[3].title, /50\.0 points/);
  assert.deepEqual(walletAlerts(risky).map(x => x.kind), ["liquidation", "concentration", "liquidation"], "no drift without a target");
  assert.deepEqual(walletAlerts(wallet([cash(62, 38)]), target), []);
  assert.deepEqual(walletAlerts(wallet([cash(0, 5)]), target), [], "a few dollars do not raise weight alerts");
});

test("market: costs from quotes, judged by the worse side; cached, and a failed refresh keeps the last read", async () => {
  assert.deepEqual([liquidityLevel(-50, 200), liquidityLevel(100, 900), liquidityLevel(10, 5000), liquidityLevel(null, 10)], ["good", "limited", "thin", "unknown"]);
  const g = globalThis as { basefolioMainnetReader?: MainnetReader }, aapl = STOCKS.find(s => s.token === "AAPLc")!;
  assert.ok(AERODROME_CL_GAUGES.some(p => p.stock === "AAPLc" && p.quote === "USDC"));
  let reads = 0;
  g.basefolioMainnetReader = { getBlockNumber: async () => { reads++; return 5n; }, multicall: async ({ contracts }) => contracts.map(c => {
    if (c.functionName === "latestRoundData") return { status: "success" as const, result: [1n, 200_00000000n, 0n, BigInt(Math.floor(Date.now() / 1000)), 1n] };
    if (c.functionName === "factory") return { status: "success" as const, result: AERODROME.slipstream[2].factory };
    const q = (c.args as [{ tokenIn: string; tokenOut: string }])[0];
    if (q.tokenOut === aapl.baseMainnet) return { status: "success" as const, result: [4_95000000n, 0n, 0, 0n] }; // $990 of AAPLc
    if (q.tokenIn === aapl.baseMainnet) return { status: "success" as const, result: [950_000000n, 0n, 0, 0n] };
    return { status: "failure" as const, error: new Error("no liquidity") };
  }) };
  try {
    clearMarketCache();
    const m = await market(), a = m.stocks.find(s => s.token === "AAPLc")!;
    assert.deepEqual([a.buyCostBps, a.sellCostBps, a.liquidity], [100, 500, "limited"]);
    assert.equal(m.stocks.find(s => s.token === "NVDAc")!.liquidity, "unknown");
    await market(); assert.equal(reads, 1);
    clearMarketCache(); g.basefolioMainnetReader = { getBlockNumber: async () => { throw new Error("down"); }, multicall: async () => [] };
    await assert.rejects(market(), /could not be read/);
  } finally { delete g.basefolioMainnetReader; clearMarketCache(); }
});
