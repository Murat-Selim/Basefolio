import { personalize, riskLimits, validateAllocation, type Allocation, type Policy } from "./domain";
import type { Token } from "./paper";
import { planRebalance, type RebalancePlan, type WalletSnapshot } from "./holdings";
import { REBALANCE_THRESHOLD_BPS } from "./paper";

// Basefolio's two paid agents. They only suggest: every allocation passes the deterministic
// Policy Validator, wallet plans are never executed, and a paper portfolio changes only after
// the user approves one suggestion. This module is pure; the server adds the optional LLM text.
export const AGENTS = ["strategy", "risk"] as const;
export type AgentKind = (typeof AGENTS)[number];
export const AGENT_INFO: Record<AgentKind, { name: string; description: string }> = {
  strategy: { name: "Strategy agent", description: "Builds a target allocation from the strategies you follow and your holdings, checks it against your limits and plans the wallet trades to reach it." },
  risk: { name: "Risk agent", description: "Checks health factors, liquidation distance, leverage, concentration, cash floor, out-of-range pools and stale prices, then proposes a lower-risk allocation." },
};

export interface AgentPortfolio {
  id: string; name: string; allocation: Allocation; policy: Policy; value: string;
  driftBps: number; maxDrawdownBps: number; currentDrawdownBps: number; returnBps: number;
}
// With a sleeve the agents see only the part of the wallet linked to one strategy, and that
// strategy's allocation is the target; without one they look at the whole wallet.
export interface AgentScope { sleeveId: string; name: string; version: number }
export interface AgentContext { snapshot: WalletSnapshot; policy: Policy; portfolios: AgentPortfolio[]; sleeve?: AgentScope & { allocation: Allocation } }
export type Severity = "high" | "medium" | "low" | "info";
export interface Finding { severity: Severity; title: string; detail: string }
export interface PaperSuggestion { id: string; portfolioId: string; name: string; kind: "rebalance" | "derisk"; allocation: Allocation; reason: string }
export interface AgentReport {
  agent: AgentKind; source: "rules" | "provider"; summary: string; explanation: string;
  allocation: Allocation; walletPlan: RebalancePlan; findings: Finding[];
  score?: number; level?: "Low" | "Moderate" | "High"; suggestions: PaperSuggestion[]; notes: string[];
  scope?: AgentScope;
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

// Source mix before the policy is applied: the strategies the user follows (by paper value),
// otherwise the stocks already held, otherwise a broad core basket.
export function sourceAllocation(ctx: AgentContext): { allocation: Allocation; basis: string } {
  if (ctx.sleeve) return { allocation: ctx.sleeve.allocation, basis: `${ctx.sleeve.name} v${ctx.sleeve.version}, the strategy linked to this part of your wallet` };
  const followed = ctx.portfolios.filter(p => big(p.value) > 0n);
  if (followed.length) {
    const total = followed.reduce((s, p) => s + big(p.value), 0n), acc = new Map<Token, bigint>();
    for (const p of followed) for (const a of p.allocation) acc.set(a.token, (acc.get(a.token) ?? 0n) + BigInt(a.bps) * big(p.value));
    return { allocation: [...acc].map(([token, w]) => ({ token, bps: Number(w / total) })), basis: `the ${followed.length === 1 ? "strategy" : `${followed.length} strategies`} you follow, weighted by paper value` };
  }
  const held = currentWeights(ctx.snapshot).filter(w => w.token !== "USDC" && w.value > 0n);
  if (held.length) return { allocation: held.map(w => ({ token: w.token, bps: w.bps })), basis: "the stock tokens you already hold" };
  return { allocation: CORE, basis: "a broad core basket (you hold no stock tokens and follow no strategy yet)" };
}

// A stricter version of an allocation that still passes the given policy: one more step of cash, a lower cap.
export function derisk(allocation: Allocation, policy: Policy): Allocation {
  const l = riskLimits[policy.risk], floor = Math.max(policy.minUsdc, l.minUsdc), cap = Math.min(policy.maxAsset, l.maxAsset);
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
  const suggestions: PaperSuggestion[] = ctx.portfolios.filter(p => p.driftBps >= REBALANCE_THRESHOLD_BPS && !validateAllocation(p.allocation, p.policy).length)
    .map(p => ({ id: `rebalance:${p.id}`, portfolioId: p.id, name: p.name, kind: "rebalance", allocation: p.allocation, reason: `Weights drifted ${pct(p.driftBps)} from the strategy target; rebalancing restores it at today's simulated prices.` }));
  const trades = walletPlan.trades.length;
  return {
    agent: "strategy", source: "rules", allocation, walletPlan, findings, suggestions, notes: [],
    summary: trades
      ? `${trades} wallet trade${trades === 1 ? "" : "s"} would move ${usd(walletPlan.trades.reduce((n, t) => n + big(t.value), 0n))} toward a ${ctx.policy.risk.toLowerCase()} target.`
      : moves.length ? "Your portfolio is away from the target, but no wallet trade can close the gap: it sits in pool or lending positions or debt." : "Your wallet is already close to the target; no trade above $1 is needed.",
    explanation: `The target starts from ${basis}, then applies your ${ctx.policy.risk} profile: at least ${pct(Math.max(ctx.policy.minUsdc, riskLimits[ctx.policy.risk].minUsdc))} USDC and at most ${pct(Math.min(ctx.policy.maxAsset, riskLimits[ctx.policy.risk].maxAsset))} per stock. Only free wallet balances are traded in the plan; pool and lending positions are counted but not moved.`,
  };
}

export function riskAgent(ctx: AgentContext): AgentReport {
  const s = ctx.snapshot, findings: Finding[] = [], net = big(s.strategyValue), debt = big(s.debtValue);
  const l = riskLimits[ctx.policy.risk], floor = Math.max(ctx.policy.minUsdc, l.minUsdc), cap = Math.min(ctx.policy.maxAsset, l.maxAsset);
  for (const p of s.positions.filter(p => p.healthFactorBps !== undefined)) {
    const hf = p.healthFactorBps!, drop = hf > 10000 ? 100 - 1000000 / hf : 0;
    if (hf < 15000) findings.push({ severity: hf < 12000 ? "high" : "medium", title: `${p.label}: health ${(hf / 10000).toFixed(2)}`, detail: `A collateral price fall of about ${drop.toFixed(1)}% would allow liquidation. Repay part of the debt or add collateral to raise it above 1.50.` });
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
  for (const p of ctx.portfolios) {
    if (p.currentDrawdownBps >= 1500) findings.push({ severity: "medium", title: `${p.name}: ${pct(p.currentDrawdownBps)} below its peak`, detail: "Paper portfolio drawdown; consider the lower-risk allocation below." });
  }
  const order: Severity[] = ["high", "medium", "low", "info"];
  findings.sort((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity));
  const penalty = { high: 25, medium: 10, low: 3, info: 0 } as const;
  const score = Math.max(0, 100 - findings.reduce((n, f) => n + penalty[f.severity], 0));
  const level = score >= 75 ? "Low" : score >= 50 ? "Moderate" : "High";
  const source = w.filter(x => x.token !== "USDC" && x.value > 0n).map(x => ({ token: x.token, bps: x.bps }));
  const allocation = ensureValid(derisk(source.length ? source : sourceAllocation(ctx).allocation, ctx.policy), ctx.policy, "The lower-risk allocation");
  const walletPlan = planRebalance({ target: allocation, exposure: s.exposure, prices: s.prices });
  const suggestions: PaperSuggestion[] = ctx.portfolios.filter(p => p.currentDrawdownBps >= 1000 || p.allocation.some(a => a.token !== "USDC" && a.bps >= Math.min(p.policy.maxAsset, riskLimits[p.policy.risk].maxAsset)))
    .map(p => ({ id: `derisk:${p.id}`, portfolioId: p.id, name: p.name, kind: "derisk" as const, allocation: derisk(p.allocation, p.policy), reason: "One step more USDC and a lower per-stock cap than this portfolio's own limits." }))
    .filter(x => !validateAllocation(x.allocation, ctx.portfolios.find(p => p.id === x.portfolioId)!.policy).length);
  const highs = findings.filter(f => f.severity === "high").length, mediums = findings.filter(f => f.severity === "medium").length;
  return {
    agent: "risk", source: "rules", allocation, walletPlan, findings, score, level, suggestions, notes: [],
    summary: highs + mediums ? `Risk ${level.toLowerCase()} (${score}/100): ${highs} high and ${mediums} medium finding${highs + mediums === 1 ? "" : "s"}.` : `Risk ${level.toLowerCase()} (${score}/100): nothing urgent found.`,
    explanation: `Findings come from onchain data read at block ${s.block} and Chainlink NAV prices. The lower-risk allocation keeps your current stock mix but holds one more step of USDC (${pct(Math.min(9000, floor + 1000))}) and caps each stock at ${pct(Math.max(500, cap - 500))}.`,
  };
}

export function runAgent(kind: AgentKind, ctx: AgentContext): AgentReport {
  const report = kind === "strategy" ? strategyAgent(ctx) : riskAgent(ctx);
  if (!ctx.sleeve) return report;
  const { sleeveId, name, version } = ctx.sleeve;
  const notes = kind === "risk" ? [...report.notes, "Only the part of your wallet linked to this strategy was checked. Pools, lending positions and debt are covered by a whole-wallet run."] : report.notes;
  return { ...report, notes, scope: { sleeveId, name, version } };
}
