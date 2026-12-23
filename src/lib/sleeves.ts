import type { Allocation, Policy } from "./domain";
import type { Token } from "./paper";
import { MIN_TRADE_USDC, planRebalance, unitsFor, valueOf, type Amount, type Asset, type Exposure, type Price, type RebalancePlan, type WalletSnapshot } from "./holdings";

// A sleeve links a copied strategy to a real part of the wallet: it records which token units
// belong to that strategy. It is bookkeeping only; tokens stay in the wallet and nothing is traded.
// A unit belongs to at most one sleeve, and the onchain balance always wins over the record.
export interface Sleeve {
  id: string; user: string; strategyId: string; version: number; allocation: Allocation; policy: Policy;
  holdings: Amount[]; createdAt: string; updatedAt: string;
}
export interface ValuedAmount extends Amount { value: string }
export interface SleeveView extends Omit<Sleeve, "user" | "holdings"> {
  holdings: ValuedAmount[];
  value: string;
  matchBps: number; // 10000 = weights equal the target
  missing: Amount[]; // recorded units that are no longer in the wallet
  plan: RebalancePlan;
}
export const MIN_SLEEVE_USDC = 10_000_000n; // $10: below this most trades fall under the $1 minimum.

const priceMap = (prices: Price[]) => new Map(prices.map(p => [p.asset, BigInt(p.usd8)]));
const walletUnits = (s: Pick<WalletSnapshot, "exposure">) => new Map(s.exposure.map(e => [e.asset, BigInt(e.movableUnits)]));
function reservedUnits(sleeves: Pick<Sleeve, "holdings">[]) {
  const out = new Map<Asset, bigint>();
  for (const s of sleeves) for (const h of s.holdings) out.set(h.asset, (out.get(h.asset) ?? 0n) + BigInt(h.units));
  return out;
}

// Wallet balances that no sleeve uses. Pool and lending positions never enter a sleeve.
export function freeHoldings(snapshot: WalletSnapshot, sleeves: Pick<Sleeve, "holdings">[]): ValuedAmount[] {
  const prices = priceMap(snapshot.prices), reserved = reservedUnits(sleeves);
  return [...walletUnits(snapshot)].map(([asset, have]) => {
    const units = have - (reserved.get(asset) ?? 0n);
    return { asset, units, value: valueOf(asset, units, prices) };
  }).filter(x => x.units > 0n).map(x => ({ asset: x.asset, units: x.units.toString(), value: x.value.toString() }));
}

export interface Proposal { holdings: ValuedAmount[]; value: string; shortfall: string; warnings: string[] }
// Fills `amount` from free balances: first the chosen stocks up to their target weight, then USDC,
// and only when USDC is short, the rest of the chosen stocks (the plan then sells that part).
export function proposeHoldings(o: { allocation: Allocation; amount: bigint; free: ValuedAmount[]; prices: Price[]; tokens: Token[] }): Proposal {
  const prices = priceMap(o.prices), stale = new Set(o.prices.filter(p => p.stale).map(p => p.asset));
  const free = new Map(o.free.map(f => [f.asset, { units: BigInt(f.units), value: BigInt(f.value) }]));
  const taken = new Map<Asset, bigint>(), warnings: string[] = [];
  const chosen = o.tokens.filter(t => {
    if (t === "USDC" || !free.has(t)) return false;
    if (stale.has(t) || !prices.get(t)) { warnings.push(`${t}: there is no fresh NAV price, so it was left out.`); return false; }
    return true;
  });
  let left = o.amount;
  const take = (asset: Asset, limit: bigint) => {
    const rest = (free.get(asset)?.value ?? 0n) - (taken.get(asset) ?? 0n);
    const v = [rest, limit, left].reduce((a, b) => (b < a ? b : a));
    if (v > 0n) { taken.set(asset, (taken.get(asset) ?? 0n) + v); left -= v; }
  };
  for (const t of chosen) take(t, (o.amount * BigInt(o.allocation.find(a => a.token === t)?.bps ?? 0)) / 10000n);
  take("USDC", left);
  for (const t of chosen) take(t, left);
  const holdings = [...taken].map(([asset, value]) => {
    const f = free.get(asset)!, units = value === f.value ? f.units : unitsFor(asset, value, prices);
    return { asset, units: units.toString(), value: valueOf(asset, units, prices).toString() };
  }).filter(h => h.units !== "0");
  return { holdings, value: holdings.reduce((s, h) => s + BigInt(h.value), 0n).toString(), shortfall: left.toString(), warnings };
}

const toExposure = (h: ValuedAmount[]): Exposure[] => h.map(x => ({ asset: x.asset, units: x.units, movableUnits: x.units, value: x.value, movableValue: x.value }));
export const sleevePlan = (allocation: Allocation, holdings: ValuedAmount[], prices: Price[]) => planRebalance({ target: allocation, exposure: toExposure(holdings), prices });
// Share of the sleeve that already sits where the strategy wants it.
export const matchOf = (plan: RebalancePlan) => (plan.rows.length ? Math.max(0, 10000 - Math.round(plan.rows.reduce((s, r) => s + Math.abs(r.currentBps - r.targetBps), 0) / 2)) : 0);

// Values every sleeve against the live wallet. When the wallet holds less than the sleeves recorded
// (tokens were sold or moved elsewhere), the sleeves using that token shrink proportionally. The
// record itself is not changed here: one failed balance read must not erase it.
export function viewSleeves(sleeves: Sleeve[], snapshot: WalletSnapshot): SleeveView[] {
  const prices = priceMap(snapshot.prices), have = walletUnits(snapshot), reserved = reservedUnits(sleeves);
  return sleeves.map(({ user: _user, holdings: recorded, ...s }) => {
    const missing: Amount[] = [], holdings: ValuedAmount[] = [];
    for (const h of recorded) {
      const units = BigInt(h.units), total = reserved.get(h.asset)!, balance = have.get(h.asset) ?? 0n;
      const live = total > balance ? (units * balance) / total : units;
      if (live < units) missing.push({ asset: h.asset, units: (units - live).toString() });
      if (live > 0n) holdings.push({ asset: h.asset, units: live.toString(), value: valueOf(h.asset, live, prices).toString() });
    }
    const plan = sleevePlan(s.allocation, holdings, snapshot.prices);
    return { ...s, holdings, value: holdings.reduce((n, h) => n + BigInt(h.value), 0n).toString(), matchBps: matchOf(plan), missing, plan };
  });
}

// The wallet as one sleeve sees it: only its own tokens, no pools, lending or debt. Used by the agents.
export function sleeveSnapshot(v: SleeveView, snapshot: WalletSnapshot): WalletSnapshot {
  const assets = new Set<Asset>([...v.holdings.map(h => h.asset), ...v.allocation.map(a => a.token)]);
  return {
    ...snapshot, warnings: [], prices: snapshot.prices.filter(p => assets.has(p.asset)), exposure: toExposure(v.holdings),
    positions: [{ protocol: "wallet", kind: "balance", label: "Linked part of the wallet", assets: v.holdings.map(({ asset, units }) => ({ asset, units })), debt: [], value: v.value }],
    netValue: v.value, strategyValue: v.value, otherValue: "0", debtValue: "0",
  };
}
export const isShort = (p: Proposal) => BigInt(p.shortfall) >= MIN_TRADE_USDC;
