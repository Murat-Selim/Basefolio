import { test } from "node:test";
import assert from "node:assert/strict";
import { STOCKS, type StockToken } from "../src/lib/assets";
import type { Market, MarketStock } from "../src/lib/market";
import { moveBps, movesOf, sessionOf } from "../src/lib/moves";
import { clearCloses, pricesAt, type LatestRound } from "../src/lib/server/closes";
import type { MainnetReader } from "../src/lib/server/wallet";

const at = (iso: string) => Date.parse(iso) / 1000;
test("the previous close is 16:00 New York on the weekday before the price's trading day", () => {
  assert.deepEqual(sessionOf(at("2026-12-24T20:52Z")), { day: "2026-12-24", previousClose: at("2026-12-23T21:00Z") });
  assert.deepEqual(sessionOf(at("2026-12-22T02:00Z")), { day: "2026-12-21", previousClose: at("2026-12-18T21:00Z") }, "evening in New York is still Monday; the close before it is Friday's");
  assert.equal(sessionOf(at("2026-07-08T15:00Z")).previousClose, at("2026-07-07T20:00Z"), "summer time");
});

test("finds the last price at or before the close at any depth, and leaves out what it cannot prove", async () => {
  const PHASE = 2n << 64n, close = 1_000_000, [a, b, c, d] = STOCKS.map(s => s.token);
  // Round n of each feed was written at close + (n - split) * 60 + 30; its price is n.
  const splits = new Map<string, number>([[STOCKS[0].navFeed, 2997], [STOCKS[1].navFeed, 2400], [STOCKS[2].navFeed, 0], [STOCKS[3].navFeed, 2990]]);
  let calls = 0;
  const client = { getBlockNumber: async () => 1n, multicall: async ({ contracts }: { contracts: { address: string; args?: readonly unknown[] }[] }) => {
    calls++;
    return contracts.map(x => { const n = Number((x.args![0] as bigint) - PHASE); return x.address === STOCKS[3].navFeed ? { status: "failure", error: new Error("x") } : { status: "success", result: [0n, BigInt(n), 0n, BigInt(close + (n - splits.get(x.address)!) * 60 - 30), 0n] }; });
  } } as unknown as MainnetReader;
  const latest = new Map<StockToken, LatestRound>([a, b, c, d].map(t => [t, { round: PHASE + 3000n, price: 3000n, updatedAt: close + 999 }]));
  latest.set(STOCKS[4].token, { round: PHASE + 5n, price: 77n, updatedAt: close - 5 });
  clearCloses();
  const found = await pricesAt(client, latest, close);
  assert.deepEqual(Object.fromEntries(found), { [STOCKS[4].token]: 77n, [a]: 2997n, [b]: 2400n }, "unchanged feed, near, far; too-short history and failed reads are left out");
  assert.ok(calls <= 6, `${calls} multicalls`);
});

test("moves: signed percent and dollars from the units held, missing prices named", () => {
  assert.equal(moveBps("10100", "10000"), 100); assert.equal(moveBps("9900", "10000"), -100); assert.equal(moveBps(null, "1"), null);
  const m = (token: StockToken, now: number, before: number | null) => ({ token, usd8: String(now * 1e8), previousUsd8: before === null ? null : String(before * 1e8) }) as MarketStock;
  const e = (asset: string, units: string) => ({ asset, units, movableUnits: "0", value: "0", movableValue: "0" }) as never;
  const market = { day: "2026-12-24", stocks: [m("AAPLc", 110, 100), m("NVDAc", 90, 100), m("METAc", 5, null), m("TSLAc", 9, 1)] } as Market;
  const r = movesOf([e("USDC", "5"), e("AAPLc", "200000000"), e("NVDAc", "50000000"), e("METAc", "1"), e("TSLAc", "0")], market)!;
  assert.deepEqual(r, { day: "2026-12-24", total: "15000000", stocks: [{ token: "AAPLc", bps: 1000, value: "20000000" }, { token: "NVDAc", bps: -1000, value: "-5000000" }], missing: ["METAc"] });
  assert.equal(movesOf([e("USDC", "5")], market), null);
});
