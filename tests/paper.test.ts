import { test } from "node:test";
import assert from "node:assert/strict";
import { TOKENS, validateAllocation, DEFAULT_POLICY, type Portfolio } from "../src/lib/domain";
import { STOCKS } from "../src/lib/assets";
import { PAPER_EPOCH, DAY_MS, REBALANCE_THRESHOLD_BPS, buyHoldings, holdingsValue, priceAt, rebalance, valuate } from "../src/lib/paper";

const allocation = [{ token: "USDC" as const, bps: 3000 }, { token: "NVDAc" as const, bps: 3000 }, { token: "AAPLc" as const, bps: 2500 }, { token: "MSFTc" as const, bps: 1500 }];
const portfolio = (day = 10): Portfolio => ({ id: "p", user: "u", strategyId: "s", version: 1, allocation, policy: { risk: "Balanced", minUsdc: 3000, maxAsset: 4000 }, amount: "1000000000", createdAt: new Date(PAPER_EPOCH + day * DAY_MS).toISOString() });

test("simulated prices are deterministic positive integers and USDC stays at par", () => {
  for (const t of ["NVDAc", "AAPLc", "MSFTc"] as const) {
    assert.equal(priceAt(t, 120), priceAt(t, 120));
    assert.equal(typeof priceAt(t, 400), "bigint");
    assert.ok(priceAt(t, 400) > 0n);
  }
  assert.equal(priceAt("USDC", 300), 1000000n);
  assert.throws(() => priceAt("NVDAc", -1));
});

test("opening buys conserve every base unit and keep target weights", () => {
  for (const amount of [1n, 999n, 1000000n, 123456789n, 1000000000n]) {
    const h = buyHoldings(allocation, amount, 37);
    assert.equal(holdingsValue(h, 37), amount);
    assert.ok(h.every(x => BigInt(x.units) >= 0n));
  }
  const v = valuate(portfolio(37), 37);
  assert.equal(v.value, "1000000000"); assert.equal(v.returnBps, 0); assert.equal(v.maxDrawdownBps, 0);
  assert.equal(v.series.length, 1); assert.equal(v.rebalance.needed, false); assert.ok(v.driftBps < 5);
});

test("valuation tracks return, drawdown and drift; rebalance needs the threshold and restores targets", () => {
  const p = portfolio(10);
  let day = 10, v = valuate(p, day);
  while (!v.rebalance.needed && day < 2000) v = valuate(p, ++day);
  assert.ok(v.rebalance.needed, "simulated walk should drift past 5 points within a few years");
  assert.ok(v.driftBps >= REBALANCE_THRESHOLD_BPS);
  assert.equal(v.series.length, Math.min(day - 10 + 1, 365));
  assert.equal(v.series.at(-1), v.value);
  const values = v.series.map(BigInt);
  assert.ok(v.maxDrawdownBps >= 0 && v.maxDrawdownBps < 10000);
  assert.equal(v.returnBps, Number(((values.at(-1)! - 1000000000n) * 10000n) / 1000000000n));
  assert.ok(v.rebalance.trades.some(t => t.side === "buy") || v.rebalance.trades.some(t => t.side === "sell"));
  const before = BigInt(v.value), event = rebalance(p, day);
  assert.equal(BigInt(event.value), before);
  const after = valuate(p, day);
  assert.equal(after.value, v.value, "a paper rebalance does not create or destroy value");
  assert.equal(after.rebalance.needed, false); assert.ok(after.driftBps < 5);
  assert.equal(after.events.length, 2); assert.equal(after.events[1].kind, "rebalance");
  assert.throws(() => rebalance(p, day - 1));
  // Untouched portfolio history is still valued with its original holdings.
  assert.equal(valuate(p, day + 30).startDay, 10);
});

test("every Base tokenized stock is an allowed token with a simulated price", () => {
  assert.deepEqual(STOCKS.map(s => s.token).sort(), TOKENS.filter(t => t !== "USDC").sort());
  assert.equal(new Set(STOCKS.map(s => s.baseMainnet.toLowerCase())).size, STOCKS.length);
  for (const s of STOCKS) { assert.match(s.baseMainnet, /^0x[bB]2[0-9a-fA-F]{38}$/); assert.ok(priceAt(s.token, 500) > 0n); }
  // Many-stock allocations validate and conserve value.
  const wide = [{ token: "USDC" as const, bps: 3000 }, ...STOCKS.map(s => ({ token: s.token, bps: 700 }))];
  assert.deepEqual(validateAllocation(wide, DEFAULT_POLICY), []);
  assert.equal(holdingsValue(buyHoldings(wide, 1234567891n, 90), 90), 1234567891n);
  assert.ok(validateAllocation([{ token: "USDC", bps: 5000 }, { token: "XYZc", bps: 5000 }], DEFAULT_POLICY).length > 0);
});
