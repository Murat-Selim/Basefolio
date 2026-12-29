import type { Address } from "viem";
import type { State } from "../domain";
import type { WalletSnapshot } from "../holdings";
import { dayOf, withDay, type DayValue } from "../history";
import { transact } from "./store";
import { readWallet } from "./wallet";

// Wallets that signed in within this window keep getting a daily value without opening the site.
export const ACTIVE_MS = 60 * 86_400_000;
const PARALLEL = 3;
const SEEN_STEP_MS = 86_400_000; // the last visit is kept to the day, so a refresh alone writes nothing

function put(s: State, snapshot: WalletSnapshot, seen?: number): DayValue[] {
  const user = snapshot.address.toLowerCase(), all = (s.valueHistory ??= []);
  let mine = all.find(h => h.user === user);
  if (mine && seen && seen - mine.seen >= SEEN_STEP_MS) mine.seen = seen;
  // A partial read would look like a loss, and an empty wallet has no history to start.
  if (snapshot.partial || (!mine && !snapshot.positions.length)) return mine?.days ?? [];
  if (!mine) all.push(mine = { user, seen: seen ?? Date.now(), days: [] });
  mine.days = withDay(mine.days, dayOf(snapshot.readAt), snapshot.netValue);
  return mine.days;
}
export const recordVisit = (snapshot: WalletSnapshot) => transact(s => put(s, snapshot, Date.now()));

// Daily job. Wallets without a value today go first; it stops starting new reads when the time budget is used.
export async function recordAll(budgetMs = 20_000, now = Date.now()) {
  const today = dayOf(now), started = Date.now();
  const users = await transact(s => (s.valueHistory ?? []).filter(h => now - h.seen < ACTIVE_MS)
    .sort((a, b) => ((a.days.at(-1)?.[0] ?? "") < (b.days.at(-1)?.[0] ?? "") ? -1 : 1)).map(h => h.user));
  const queue = [...users];
  let saved = 0, failed = 0;
  while (queue.length && Date.now() - started < budgetMs) {
    const reads = await Promise.allSettled(queue.splice(0, PARALLEL).map(u => readWallet(u as Address)));
    const good = reads.flatMap(r => (r.status === "fulfilled" && !r.value.partial ? [r.value] : []));
    failed += reads.length - good.length;
    if (good.length) await transact(s => { for (const g of good) put(s, g); });
    saved += good.length;
  }
  return { day: today, saved, failed, left: queue.length };
}
