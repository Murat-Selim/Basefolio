import type { Exposure } from "./holdings";
import type { Market } from "./market";
import type { StockToken } from "./assets";

const newYork = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" });
const inNewYork = (seconds: number) => { const p = Object.fromEntries(newYork.formatToParts(seconds * 1000).map(x => [x.type, x.value])); return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) }; };

// The trading day a price belongs to, and the 16:00 New York close on the weekday before it. After a
// holiday the last price before that moment is still the real previous close, so no calendar is needed.
export function sessionOf(latestUpdate: number): { day: string; previousClose: number } {
  const { day } = inNewYork(latestUpdate), d = new Date(`${day}T00:00:00Z`);
  do d.setUTCDate(d.getUTCDate() - 1); while (d.getUTCDay() === 0 || d.getUTCDay() === 6);
  const base = d.getTime() / 1000, close = [20, 21].map(h => base + h * 3600).find(t => inNewYork(t).hour === 16)!; // summer or winter time
  return { day, previousClose: close };
}
export const moveBps = (now: string | null, before: string | null) => (now && before && BigInt(before) > 0n ? Number(((BigInt(now) - BigInt(before)) * 10000n) / BigInt(before)) : null);

export interface Move { token: StockToken; bps: number; value: string }
export interface Moves { day: string; total: string; stocks: Move[]; missing: StockToken[] }
// What the last trading day's price moves did to the stocks held now, pools and collateral included.
// It assumes today's amounts were held all day; trades made that day are not reconstructed.
export function movesOf(exposure: Exposure[], market: Market): Moves | null {
  if (!market.day) return null;
  const stocks: Move[] = [], missing: StockToken[] = [];
  for (const e of exposure) {
    const m = market.stocks.find(s => s.token === e.asset);
    if (!m || e.units === "0") continue;
    const bps = moveBps(m.usd8, m.previousUsd8);
    if (bps === null) { missing.push(m.token); continue; }
    // units (8 decimals) * price (8 decimals) -> USDC (6 decimals)
    stocks.push({ token: m.token, bps, value: ((BigInt(e.units) * (BigInt(m.usd8!) - BigInt(m.previousUsd8!))) / 10n ** 10n).toString() });
  }
  if (!stocks.length) return null;
  return { day: market.day, total: stocks.reduce((s, x) => s + BigInt(x.value), 0n).toString(), stocks, missing };
}
