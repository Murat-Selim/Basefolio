// One net value per UTC day and wallet, in USDC base units: [day "YYYY-MM-DD", value]. The last read of a day wins.
export type DayValue = [day: string, value: string];
export const MAX_DAYS = 730;
export const dayOf = (at: number | string | Date) => new Date(at).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

export function withDay(days: DayValue[], day: string, value: string): DayValue[] {
  return [...days.filter(d => d[0] !== day), [day, value] as DayValue].sort((a, b) => (a[0] < b[0] ? -1 : 1)).slice(-MAX_DAYS);
}
export interface Change { since: string; delta: string; bps: number | null }
// Change between the newest value and the last one saved at least `back` days earlier. This is the change in
// value, not profit: deposits and withdrawals are part of it.
export function changeOver(days: DayValue[], back = 1): Change | null {
  const last = days.at(-1);
  const base = last && days.findLast(d => daysBetween(d[0], last[0]) >= back);
  if (!last || !base) return null;
  const from = BigInt(base[1]), delta = BigInt(last[1]) - from;
  return { since: base[0], delta: delta.toString(), bps: from > 0n ? Number((delta * 10000n) / from) : null };
}
