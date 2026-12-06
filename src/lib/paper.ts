import type { Allocation, Portfolio } from "./domain";
import { TOKENS } from "./domain";

// Simulated paper price feed. These are NOT market prices: they are a
// deterministic, seeded random walk so paper portfolios can show value,
// drawdown and rebalance signals without a verified price source.
export type Token = (typeof TOKENS)[number];
export const PAPER_EPOCH = Date.UTC(2026, 0, 1);
export const DAY_MS = 86400000;
export const REBALANCE_THRESHOLD_BPS = 500; // 5 points, as in the strategy rules
export const MAX_SERIES_POINTS = 365;
const UNIT = 1000000n; // token units and USDC both use 6 decimals here
// Starting levels are arbitrary simulation seeds, not market prices. NVDAc/AAPLc/MSFTc are unchanged so existing paper history keeps its values.
const BASE: Record<Token, bigint> = {
  USDC: 1000000n, NVDAc: 150000000n, AAPLc: 200000000n, MSFTc: 400000000n, METAc: 500000000n, GOOGLc: 170000000n,
  AMZNc: 190000000n, TSLAc: 250000000n, MSTRc: 300000000n, SNDKc: 60000000n, SPCXc: 100000000n,
};
const VOL: Record<Token, number> = { USDC: 0, NVDAc: 320, AAPLc: 180, MSFTc: 160, METAc: 240, GOOGLc: 200, AMZNc: 210, TSLAc: 400, MSTRc: 480, SNDKc: 380, SPCXc: 300 }; // max daily move, bps
const DRIFT: Record<Token, number> = { USDC: 0, NVDAc: 4, AAPLc: 2, MSFTc: 2, METAc: 3, GOOGLc: 2, AMZNc: 2, TSLAc: 3, MSTRc: 3, SNDKc: 3, SPCXc: 3 };

export interface Holding { token: Token; units: string }
export interface PaperEvent { day: number; kind: "open" | "rebalance"; holdings: Holding[]; value: string }
export interface Trade { token: Token; side: "buy" | "sell"; value: string }
export interface Valuation {
  simulated: true; day: number; startDay: number; invested: string; value: string;
  returnBps: number; maxDrawdownBps: number; currentDrawdownBps: number; series: string[];
  weights: { token: Token; bps: number }[]; driftBps: number; rebalance: { needed: boolean; trades: Trade[] };
  holdings: Holding[]; events: { day: number; kind: PaperEvent["kind"]; value: string }[];
}

export function dayIndex(ms: number): number { return Math.max(0, Math.floor((ms - PAPER_EPOCH) / DAY_MS)); }
export function dayDate(day: number): string { return new Date(PAPER_EPOCH + day * DAY_MS).toISOString().slice(0, 10); }

function hash32(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13;
  return h >>> 0;
}
const cache = new Map<Token, bigint[]>();
export function priceAt(token: Token, day: number): bigint {
  if (!Number.isInteger(day) || day < 0) throw new Error("Invalid simulation day.");
  if (token === "USDC") return BASE.USDC;
  const prices = cache.get(token) ?? [BASE[token]];
  for (let d = prices.length; d <= day; d++) {
    const r = (hash32(`${token}:${d}`) % (2 * VOL[token] + 1)) - VOL[token] + DRIFT[token];
    prices.push((prices[d - 1] * BigInt(10000 + r)) / 10000n);
  }
  cache.set(token, prices);
  return prices[day];
}
const valueOf = (h: Holding, day: number) => (BigInt(h.units) * priceAt(h.token, day)) / UNIT;
export function holdingsValue(holdings: Holding[], day: number): bigint { return holdings.reduce((s, h) => s + valueOf(h, day), 0n); }

// Buys target weights with integer base units; every rounding remainder stays in USDC,
// so the opening value equals the amount exactly.
export function buyHoldings(allocation: Allocation, amount: bigint, day: number): Holding[] {
  if (amount <= 0n) throw new Error("Portfolio amount must be positive.");
  const stocks = allocation.filter(a => a.token !== "USDC" && a.bps > 0).map(a => {
    const budget = (amount * BigInt(a.bps)) / 10000n, units = (budget * UNIT) / priceAt(a.token, day);
    return { token: a.token as Token, units: units.toString() };
  });
  const spent = stocks.reduce((s, h) => s + valueOf(h, day), 0n);
  return [{ token: "USDC", units: (amount - spent).toString() }, ...stocks];
}

export function paperEvents(p: Portfolio): PaperEvent[] {
  if (p.events?.length) return p.events;
  const day = dayIndex(Date.parse(p.createdAt));
  return [{ day, kind: "open", holdings: buyHoldings(p.allocation, BigInt(p.amount), day), value: p.amount }];
}
const bps = (part: bigint, whole: bigint) => (whole === 0n ? 0 : Number((part * 10000n) / whole));

export function valuate(p: Portfolio, today: number): Valuation {
  const events = paperEvents(p), startDay = events[0].day, day = Math.max(today, events.at(-1)!.day);
  const from = Math.max(startDay, day - MAX_SERIES_POINTS + 1);
  let peak = 0n, maxDrawdownBps = 0, e = 0;
  const series: string[] = [];
  // Drawdown is measured over the whole history, the chart over the last year.
  for (let d = startDay; d <= day; d++) {
    while (e + 1 < events.length && events[e + 1].day <= d) e++;
    const v = holdingsValue(events[e].holdings, d);
    if (v > peak) peak = v;
    maxDrawdownBps = Math.max(maxDrawdownBps, bps(peak - v, peak));
    if (d >= from) series.push(v.toString());
  }
  const holdings = events.at(-1)!.holdings, value = holdingsValue(holdings, day), invested = BigInt(p.amount);
  const weights = TOKENS.map(token => ({ token, bps: bps(holdings.filter(h => h.token === token).reduce((s, h) => s + valueOf(h, day), 0n), value) }))
    .filter(w => w.bps > 0 || p.allocation.some(a => a.token === w.token && a.bps > 0));
  const target = (t: Token) => p.allocation.find(a => a.token === t)?.bps ?? 0;
  const driftBps = Math.max(0, ...weights.map(w => Math.abs(w.bps - target(w.token))));
  const needed = driftBps >= REBALANCE_THRESHOLD_BPS;
  const trades: Trade[] = needed ? weights.filter(w => w.token !== "USDC").flatMap(w => {
    const current = holdings.filter(h => h.token === w.token).reduce((s, h) => s + valueOf(h, day), 0n);
    const diff = (value * BigInt(target(w.token))) / 10000n - current;
    return diff === 0n ? [] : [{ token: w.token, side: diff > 0n ? "buy" as const : "sell" as const, value: (diff < 0n ? -diff : diff).toString() }];
  }) : [];
  return {
    simulated: true, day, startDay, invested: invested.toString(), value: value.toString(),
    returnBps: Number(((value - invested) * 10000n) / invested), maxDrawdownBps, currentDrawdownBps: bps(peak - value, peak),
    series, weights, driftBps, rebalance: { needed, trades }, holdings,
    events: events.map(x => ({ day: x.day, kind: x.kind, value: x.value })),
  };
}

// Restores target weights at the day's simulated prices. Paper only: no fees, no swaps.
export function rebalance(p: Portfolio, today: number): PaperEvent {
  const events = paperEvents(p), last = events.at(-1)!;
  if (today < last.day) throw new Error("The simulation day cannot go backwards.");
  const value = holdingsValue(last.holdings, today);
  const next: PaperEvent = { day: today, kind: "rebalance", holdings: buyHoldings(p.allocation, value, today), value: value.toString() };
  p.events = [...events, next];
  return next;
}
