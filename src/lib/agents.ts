import { limitsOf, personalize, validateAllocation, type Allocation, type Policy, type Token } from "./domain";
import { HEALTH_HIGH, HEALTH_WARN } from "./alerts";
import { planRebalance, type RebalancePlan, type WalletSnapshot } from "./holdings";
import type { MarketStock } from "./market";

// Basefolio's two paid agents. They only suggest: every allocation passes the deterministic Policy
// Validator, wallet plans are never executed, and the user's target changes only after they approve
// the suggestion. This module is pure; the server adds the optional LLM text.
export const AGENTS = ["strategy", "risk"] as const;
export type AgentKind = (typeof AGENTS)[number];
export const AGENT_INFO: Record<AgentKind, { name: string; description: string }> = {
  strategy: { name: "Strategy agent", description: "Plans the wallet trades toward your target and checks what each one would cost in today's pools. Without a target it suggests one." },
  risk: { name: "Risk agent", description: "Checks health factors, liquidation distance, leverage, concentration, cash floor, out-of-range pools and stale prices, then suggests a lower-risk target." },
};

export type Liquidity = Pick<MarketStock, "token" | "liquidity" | "buyCostBps" | "sellCostBps">;
export interface AgentContext { snapshot: WalletSnapshot; policy: Policy; target?: { name: string; allocation: Allocation }; market?: Liquidity[] }
export type Severity = "high" | "medium" | "low" | "info";
export interface Finding { severity: Severity; title: string; detail: string }
export interface AgentReport {
  agent: AgentKind; source: "rules" | "provider"; summary: string; explanation: string;
  allocation: Allocation; walletPlan: RebalancePlan; findings: Finding[];
  score?: number; level?: "Low" | "Moderate" | "High"; notes: string[];
  policy?: Policy; // absent in reports from before 2026-12-26, which cannot become a target
  targetName?: string;
}

const CORE: Allocation = [{ token: "NVDAc", bps: 2500 }, { token: "AAPLc", bps: 2000 }, { token: "MSFTc", bps: 2000 }, { token: "GOOGLc", bps: 1500 }, { token: "AMZNc", bps: 2000 }];
const pct = (bps: number) => `${(bps / 100).toFixed(1)}%`;
const big = (v: string) => BigInt(v);
const usd = (v: bigint) => `$${(Number(v) / 1e6).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// Current weights of USDC and the stock tokens in the net portfolio (WETH is outside the strategy universe).
export function currentWeights(s: WalletSnapshot): { token: Token; bps: number; value: bigint }[] {
  const net = big(s.strategyValue);
  return s.exposure.filter(e => e.asset !== "WETH").map(e => ({ token: e.asset as Token, value: big(e.value), bps: net > 0n ? Number((big(e.value) * 10000n) / net) : 0 }));
}

// Source mix before the policy is applied: the user's target, otherwise the stocks already held,
// otherwise a broad core basket.
export function sourceAllocation(ctx: AgentContext): { allocation: Allocation; basis: string } {
  if (ctx.target) return { allocation: ctx.target.allocation, basis: `your target "${ctx.target.name}"` };
  const held = currentWeights(ctx.snapshot).filter(w => w.token !== "USDC" && w.value > 0n);
  if (held.length) return { allocation: held.map(w => ({ token: w.token, bps: w.bps })), basis: "the stock tokens you already hold" };
  return { allocation: CORE, basis: "a broad core basket (you hold no stock tokens and have no target yet)" };
}

// A stricter version of an allocation that still passes the given policy: one more step of cash, a lower cap.
export function derisk(allocation: Allocation, policy: Policy): Allocation {
  const { floor, cap } = limitsOf(policy);
  return personalize(allocation, { risk: policy.risk, minUsdc: Math.min(9000, floor + 1000), maxAsset: Math.max(500, cap - 500) });
}
const ensureValid = (a: Allocation, policy: Policy, what: string) => {
  const errors = validateAllocation(a, policy);
  if (errors.length) throw new Error(`${what} failed the policy check: ${errors.join(" ")}`);
  return a;
};

export function strategyAgent(ctx: AgentContext): AgentReport {
  const { allocation: source, basis } = sourceAllocation(ctx);
  const allocation = ensureValid(personalize(source, ctx.policy), ctx.policy, "The target");
  const walletPlan = planRebalance({ target: allocation, exposure: ctx.snapshot.exposure, prices: ctx.snapshot.prices });
  const now = new Map(currentWeights(ctx.snapshot).map(w => [w.token, w.bps]));
  const moves = allocation.map(a => ({ token: a.token, diff: a.bps - (now.get(a.token) ?? 0) })).filter(m => Math.abs(m.diff) >= 100).sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));
  const findings: Finding[] = moves.slice(0, 5).map(m => ({ severity: "info", title: `${m.diff > 0 ? "Add" : "Trim"} ${m.token}`, detail: `${pct(now.get(m.token) ?? 0)} now, ${pct(m.diff + (now.get(m.token) ?? 0))} in the target.` }));
  // What today's pools would charge for each planned trade (measured for a $1,000 trade).
  for (const t of walletPlan.trades) {
    const m = ctx.market?.find(x => x.token === t.token), cost = t.side === "buy" ? m?.buyCostBps : m?.sellCostBps;
    if (!m || cost == null || cost <= 200) continue;
    findings.unshift({ severity: cost > 1000 ? "high" : "medium", title: `${t.side === "buy" ? "Buying" : "Selling"} ${t.token} is expensive now`, detail: `A $1,000 trade on Aerodrome costs about ${pct(cost)} against the NAV price. Use smaller trades, wait, or look for another venue.` });
  }
  const rank: Severity[] = ["high", "medium", "low", "info"];
  findings.sort((a, b) => rank.indexOf(a.severity) - rank.indexOf(b.severity));
  const trades = walletPlan.trades.length;
  return {
    agent: "strategy", source: "rules", allocation, walletPlan, findings, notes: [],
    summary: trades
      ? `${trades} wallet trade${trades === 1 ? "" : "s"} would move ${usd(walletPlan.trades.reduce((n, t) => n + big(t.value), 0n))} toward a ${ctx.policy.risk.toLowerCase()} target.`
      : moves.length ? "Your portfolio is away from the target, but no wallet trade can close the gap: it sits in pool or lending positions or debt." : "Your wallet is already close to the target; no trade above $1 is needed.",
    explanation: `The target starts from ${basis}, then applies your ${ctx.policy.risk} profile: at least ${pct(limitsOf(ctx.policy).floor)} USDC and at most ${pct(limitsOf(ctx.policy).cap)} per stock. Only free wallet balances are traded in the plan; pool and lending positions are counted but not moved.`,
  };
}

export function riskAgent(ctx: AgentContext): AgentReport {
  const s = ctx.snapshot, findings: Finding[] = [], net = big(s.strategyValue), debt = big(s.debtValue);
  const { floor, cap } = limitsOf(ctx.policy);
  for (const p of s.positions.filter(p => p.healthFactorBps !== undefined)) {
    const hf = p.healthFactorBps!, drop = hf > 10000 ? 100 - 1000000 / hf : 0;
    if (hf < HEALTH_WARN) findings.push({ severity: hf < HEALTH_HIGH ? "high" : "medium", title: `${p.label}: health ${(hf / 10000).toFixed(2)}`, detail: `A collateral price fall of about ${drop.toFixed(1)}% would allow liquidation. Repay part of the debt or add collateral to raise it above 1.50.` });
    else findings.push({ severity: "info", title: `${p.label}: health ${(hf / 10000).toFixed(2)}`, detail: `About ${drop.toFixed(1)}% collateral price fall before liquidation.` });
  }
  const gross = net + debt;
  if (debt > 0n && gross > 0n) {
    const lev = Number((debt * 10000n) / gross);
    if (lev >= 3000) findings.push({ severity: lev >= 5000 ? "high" : "medium", title: `Borrowed ${pct(lev)} of your assets`, detail: `${usd(debt)} USDC debt against ${usd(gross)} of assets. Losses on stock collateral hit your net value about ${(gross > 0n && net > 0n ? Number(gross) / Number(net) : 0).toFixed(1)}x.` });
  }
  const w = currentWeights(s);
  for (const x of w.filter(x => x.token !== "USDC" && x.bps > cap)) findings.push({ severity: x.bps > cap + 1500 ? "high" : "medium", title: `${x.token} is ${pct(x.bps)} of your portfolio`, detail: `Your limit is ${pct(cap)} per stock.` });
  const cash = w.find(x => x.token === "USDC")?.bps ?? 0;
  if (net > 0n && cash < floor) findings.push({ severity: cash < 0 ? "high" : "medium", title: cash < 0 ? "Net USDC is negative" : `USDC is ${pct(cash)}`, detail: cash < 0 ? "You owe more USDC than you hold; a price fall cannot be cushioned with cash." : `Your cash floor is ${pct(floor)}.` });
  const out = s.positions.filter(p => p.inRange === false);
  if (out.length) findings.push({ severity: "medium", title: `${out.length} pool position${out.length === 1 ? " is" : "s are"} out of range`, detail: `${out.map(p => p.label).join(", ")}: no trading fees are earned and the position is fully in one asset.` });
  const stale = s.prices.filter(p => p.stale && p.asset !== "WETH");
  if (stale.length) findings.push({ severity: "low", title: "Old prices", detail: `${stale.map(p => p.asset).join(", ")}: NAV prices older than 4 days; values may be off.` });
  const order: Severity[] = ["high", "medium", "low", "info"];
  findings.sort((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity));
  const penalty = { high: 25, medium: 10, low: 3, info: 0 } as const;
  const score = Math.max(0, 100 - findings.reduce((n, f) => n + penalty[f.severity], 0));
  const level = score >= 75 ? "Low" : score >= 50 ? "Moderate" : "High";
  const source = w.filter(x => x.token !== "USDC" && x.value > 0n).map(x => ({ token: x.token, bps: x.bps }));
  const allocation = ensureValid(derisk(source.length ? source : sourceAllocation(ctx).allocation, ctx.policy), ctx.policy, "The lower-risk allocation");
  const walletPlan = planRebalance({ target: allocation, exposure: s.exposure, prices: s.prices });
  const highs = findings.filter(f => f.severity === "high").length, mediums = findings.filter(f => f.severity === "medium").length;
  return {
    agent: "risk", source: "rules", allocation, walletPlan, findings, score, level, notes: [],
    summary: highs + mediums ? `Risk ${level.toLowerCase()} (${score}/100): ${highs} high and ${mediums} medium finding${highs + mediums === 1 ? "" : "s"}.` : `Risk ${level.toLowerCase()} (${score}/100): nothing urgent found.`,
    explanation: `Findings come from onchain data read at block ${s.block} and Chainlink NAV prices. The lower-risk allocation keeps your current stock mix but holds one more step of USDC (${pct(Math.min(9000, floor + 1000))}) and caps each stock at ${pct(Math.max(500, cap - 500))}.`,
  };
}

export function runAgent(kind: AgentKind, ctx: AgentContext): AgentReport {
  const report = kind === "strategy" ? strategyAgent(ctx) : riskAgent(ctx);
  const notes = kind === "strategy" && !ctx.market ? [...report.notes, "Pool liquidity could not be read, so trade costs were not checked."] : report.notes;
  return { ...report, notes, policy: ctx.policy, targetName: ctx.target?.name };
}
