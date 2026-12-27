import { TOKENS, type Allocation, type Token } from "./domain";

// Real wallet holdings on Base mainnet (read-only) and a rebalance PLAN toward a strategy allocation.
// Integer math only. Units are raw token units: stocks 8 decimals, USDC 6, WETH 18.
// Values are USDC base units (6 decimals), priced with Chainlink NAV feeds (stocks) and ETH/USD (WETH).
// Basefolio never trades: the plan is a list of suggested buys/sells the user may execute elsewhere.
export type Asset = Token | "WETH";
export const DECIMALS: Record<Asset, number> = { ...Object.fromEntries(TOKENS.map(t => [t, t === "USDC" ? 6 : 8])), WETH: 18 } as Record<Asset, number>;
export const STALE_AFTER_SECONDS = 4 * 86400; // NAV feeds hold their value over weekends and holidays.
export const MIN_TRADE_USDC = 1_000_000n; // $1: smaller trades cost more in gas than they fix.

export interface Amount { asset: Asset; units: string }
export interface Price { asset: Asset; usd8: string; updatedAt: number; stale: boolean }
export interface Position {
  protocol: "wallet" | "aerodrome" | "morpho" | "aave";
  kind: "balance" | "lp" | "lp-staked" | "collateral" | "supply";
  label: string;
  ref?: string;
  assets: Amount[];
  debt: Amount[];
  value: string;
  healthFactorBps?: number; // 10000 = 1.00; absent when there is no debt
  inRange?: boolean;
}
export interface Exposure { asset: Asset; units: string; movableUnits: string; value: string; movableValue: string }
export interface WalletSnapshot {
  address: string; chainId: number; block: string; readAt: string;
  positions: Position[]; prices: Price[]; exposure: Exposure[];
  netValue: string; strategyValue: string; otherValue: string; debtValue: string;
  warnings: string[];
  partial?: boolean; // some onchain calls failed, so the totals may be too low
}

export function valueOf(asset: Asset, units: bigint, prices: Map<Asset, bigint>): bigint {
  if (asset === "USDC") return units;
  const p = prices.get(asset);
  if (p === undefined) return 0n;
  // units * usd8 / 10^(decimals + 8 - 6)
  return (units * p) / 10n ** BigInt(DECIMALS[asset] + 2);
}
export function unitsFor(asset: Asset, value: bigint, prices: Map<Asset, bigint>): bigint {
  if (asset === "USDC") return value;
  const p = prices.get(asset);
  return p ? (value * 10n ** BigInt(DECIMALS[asset] + 2)) / p : 0n;
}

// Sums positions into net exposure per asset; only wallet balances are movable.
export function summarize(positions: Omit<Position, "value">[], priceList: Price[]): Pick<WalletSnapshot, "positions" | "exposure" | "netValue" | "strategyValue" | "otherValue" | "debtValue"> {
  const prices = new Map(priceList.map(p => [p.asset, BigInt(p.usd8)]));
  const net = new Map<Asset, bigint>(), movable = new Map<Asset, bigint>();
  let debtValue = 0n;
  const valued = positions.map(p => {
    for (const a of p.assets) net.set(a.asset, (net.get(a.asset) ?? 0n) + BigInt(a.units));
    for (const d of p.debt) { net.set(d.asset, (net.get(d.asset) ?? 0n) - BigInt(d.units)); debtValue += valueOf(d.asset, BigInt(d.units), prices); }
    if (p.protocol === "wallet") for (const a of p.assets) movable.set(a.asset, (movable.get(a.asset) ?? 0n) + BigInt(a.units));
    const value = p.assets.reduce((s, a) => s + valueOf(a.asset, BigInt(a.units), prices), 0n) - p.debt.reduce((s, d) => s + valueOf(d.asset, BigInt(d.units), prices), 0n);
    return { ...p, value: value.toString() };
  });
  const order: Asset[] = [...TOKENS, "WETH"];
  const exposure = order.filter(a => net.has(a) || movable.has(a)).map(asset => {
    const units = net.get(asset) ?? 0n, m = movable.get(asset) ?? 0n;
    return { asset, units: units.toString(), movableUnits: m.toString(), value: valueOf(asset, units, prices).toString(), movableValue: valueOf(asset, m, prices).toString() };
  });
  const strategyValue = exposure.filter(e => e.asset !== "WETH").reduce((s, e) => s + BigInt(e.value), 0n);
  const otherValue = exposure.filter(e => e.asset === "WETH").reduce((s, e) => s + BigInt(e.value), 0n);
  return { positions: valued, exposure, netValue: (strategyValue + otherValue).toString(), strategyValue: strategyValue.toString(), otherValue: otherValue.toString(), debtValue: debtValue.toString() };
}

export interface PlanTrade { token: Token; side: "buy" | "sell"; units: string; value: string }
export interface RebalancePlan {
  basis: "nav";
  totalValue: string;
  trades: PlanTrade[];
  rows: { token: Token; currentBps: number; targetBps: number; afterBps: number; currentValue: string; targetValue: string; afterValue: string; lockedValue: string }[];
  usdcBefore: string; usdcAfter: string;
  warnings: string[];
}

const bpsOf = (v: bigint, total: bigint) => (total > 0n ? Number((v * 10000n) / total) : 0);

// Plan toward `target` using only movable (wallet) balances. LP and lending positions count toward
// current exposure but are never moved. Buys are funded by wallet USDC plus sale proceeds; when that
// is not enough, buys are scaled down proportionally. Tokens with a stale price are not traded.
export function planRebalance(o: { target: Allocation; exposure: Exposure[]; prices: Price[]; minTrade?: bigint }): RebalancePlan {
  const min = o.minTrade ?? MIN_TRADE_USDC, warnings: string[] = [];
  const prices = new Map(o.prices.map(p => [p.asset, BigInt(p.usd8)]));
  const stale = new Set(o.prices.filter(p => p.stale).map(p => p.asset));
  const exp = new Map(o.exposure.map(e => [e.asset, e]));
  const targetBps = new Map(o.target.map(t => [t.token, t.bps]));
  const tokens = TOKENS.filter(t => targetBps.has(t) || exp.has(t));
  const current = new Map(tokens.map(t => [t, BigInt(exp.get(t)?.value ?? "0")]));
  const movableValue = new Map(tokens.map(t => [t, BigInt(exp.get(t)?.movableValue ?? "0")]));
  const total = [...current.values()].reduce((s, v) => s + v, 0n);
  if (total <= 0n) return { basis: "nav", totalValue: "0", trades: [], rows: [], usdcBefore: "0", usdcAfter: "0", warnings: ["No USDC or stock value was found in this wallet or its positions."] };
  if (exp.has("WETH")) warnings.push("WETH in liquidity pools is not part of the strategy and is left out of the plan.");

  const sells = new Map<Token, bigint>(), buys = new Map<Token, bigint>();
  for (const t of tokens) {
    if (t === "USDC") continue;
    const want = (total * BigInt(targetBps.get(t) ?? 0)) / 10000n, have = current.get(t)!;
    if (want === have) continue;
    if (stale.has(t)) { warnings.push(`${t}: the NAV price is older than 4 days, so it is not traded in this plan.`); continue; }
    if (!prices.get(t)) { warnings.push(`${t}: no NAV price is available, so it is not traded in this plan.`); continue; }
    if (want < have) {
      const free = movableValue.get(t)!, amount = have - want < free ? have - want : free;
      if (amount < have - want) warnings.push(`${t}: part of the position is in a pool or lending market, so only the wallet balance can be sold.`);
      if (amount >= min) sells.set(t, amount);
    } else if (want - have >= min) buys.set(t, want - have);
  }
  const usdcBefore = movableValue.get("USDC") ?? 0n;
  const proceeds = [...sells.values()].reduce((s, v) => s + v, 0n);
  let needed = [...buys.values()].reduce((s, v) => s + v, 0n);
  // Buys spend only USDC above its own target: when net USDC is short (for example because of debt),
  // the plan keeps the wallet's cash instead of turning it into more stock.
  const usdcTarget = (total * BigInt(targetBps.get("USDC") ?? 0)) / 10000n;
  const usdcHeld = current.get("USDC") ?? 0n;
  const spare = usdcHeld + proceeds - usdcTarget, wallet = usdcBefore + proceeds;
  const cash = spare <= 0n ? 0n : spare < wallet ? spare : wallet;
  if (needed > cash) {
    warnings.push(cash === 0n && needed > 0n
      ? "USDC is already at or below its target, so the plan buys nothing with your wallet cash."
      : "Wallet USDC and sale proceeds do not cover every buy; buys were scaled down proportionally.");
    for (const [t, v] of buys) { const scaled = (v * cash) / needed; if (scaled >= min) buys.set(t, scaled); else buys.delete(t); }
    needed = [...buys.values()].reduce((s, v) => s + v, 0n);
  }
  const usdcAfter = usdcBefore + proceeds - needed;
  if (usdcHeld + proceeds - needed < usdcTarget - min) warnings.push("USDC ends below its target because locked positions or debt cannot be moved.");

  const trades: PlanTrade[] = [];
  for (const t of tokens) {
    const s = sells.get(t), b = buys.get(t);
    if (s) trades.push({ token: t, side: "sell", units: unitsFor(t, s, prices).toString(), value: s.toString() });
    if (b) trades.push({ token: t, side: "buy", units: unitsFor(t, b, prices).toString(), value: b.toString() });
  }
  const rows = tokens.map(t => {
    const cur = current.get(t)!;
    const after = t === "USDC" ? cur + proceeds - needed : cur - (sells.get(t) ?? 0n) + (buys.get(t) ?? 0n);
    const want = (total * BigInt(targetBps.get(t) ?? 0)) / 10000n;
    return { token: t, currentBps: bpsOf(cur, total), targetBps: targetBps.get(t) ?? 0, afterBps: bpsOf(after, total), currentValue: cur.toString(), targetValue: want.toString(), afterValue: after.toString(), lockedValue: (cur - movableValue.get(t)!).toString() };
  });
  const blocked = warnings.some(w => /pool or lending|at or below its target|locked positions or debt|older than 4 days|no NAV price/.test(w));
  if (!trades.length) warnings.push(blocked
    ? "No wallet trade can close the gap: the difference sits in pool or lending positions, debt or assets without a fresh price."
    : `The wallet is already within $${(Number(min) / 1e6).toLocaleString("en-US", { maximumFractionDigits: 0 })} of the target for every tradable asset.`);
  return { basis: "nav", totalValue: total.toString(), trades, rows, usdcBefore: usdcBefore.toString(), usdcAfter: usdcAfter.toString(), warnings };
}

// Share of the value that already sits where the target wants it (10000 = equal), and the largest gap.
export const matchOf = (plan: RebalancePlan) => (plan.rows.length ? Math.max(0, 10000 - Math.round(plan.rows.reduce((s, r) => s + Math.abs(r.currentBps - r.targetBps), 0) / 2)) : 0);
export const driftOf = (plan: RebalancePlan) => plan.rows.reduce((m, r) => Math.max(m, Math.abs(r.currentBps - r.targetBps)), 0);
