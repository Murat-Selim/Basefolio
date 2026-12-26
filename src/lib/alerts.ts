import { DEFAULT_POLICY, limitsOf, type Target } from "./domain";
import { driftOf, planRebalance, type WalletSnapshot } from "./holdings";

// Free alerts on the wallet page, computed from one snapshot whenever the page is opened. Nothing runs
// in the background, so they are not a liquidation warning service.
export const HEALTH_HIGH = 12000, HEALTH_WARN = 15000; // health factor in bps; 10000 = liquidation
export const DRIFT_BPS = 500; // 5 points
const MIN_VALUE = 10_000_000n; // $10: below this, weights say little

export interface WalletAlert { id: string; kind: "liquidation" | "concentration" | "drift"; severity: "high" | "medium"; title: string; detail: string }
const pct = (bps: number) => `${(bps / 100).toFixed(1)}%`;

export function walletAlerts(s: WalletSnapshot, target?: Pick<Target, "name" | "allocation" | "policy"> | null): WalletAlert[] {
  const out: (WalletAlert & { rank: number })[] = [];
  s.positions.forEach((p, i) => {
    const hf = p.healthFactorBps;
    if (hf === undefined || hf >= HEALTH_WARN) return;
    const drop = hf > 10000 ? 100 - 1_000_000 / hf : 0;
    out.push({
      id: `liquidation:${p.ref ?? i}`, kind: "liquidation", severity: hf < HEALTH_HIGH ? "high" : "medium", rank: hf,
      title: hf <= 10000 ? "This loan can be liquidated now" : `A ${drop.toFixed(1)}% price fall could liquidate this loan`,
      detail: `${p.label}: health ${(hf / 10000).toFixed(2)}. Repaying part of the debt or adding collateral raises it.`,
    });
  });
  const total = BigInt(s.strategyValue);
  if (total >= MIN_VALUE) {
    const { cap } = limitsOf(target?.policy ?? DEFAULT_POLICY);
    for (const e of s.exposure) {
      if (e.asset === "USDC" || e.asset === "WETH") continue;
      const bps = Number((BigInt(e.value) * 10000n) / total);
      if (bps > cap) out.push({
        id: `concentration:${e.asset}`, kind: "concentration", severity: bps > cap + 1500 ? "high" : "medium", rank: 100_000 - bps,
        title: `${e.asset} is ${pct(bps)} of your portfolio`, detail: `${target ? "Your limit is" : "A balanced profile stays under"} ${pct(cap)} per stock, pools and collateral included.`,
      });
    }
    if (target) {
      const plan = planRebalance({ target: target.allocation, exposure: s.exposure, prices: s.prices }), drift = driftOf(plan);
      const worst = plan.rows.find(r => Math.abs(r.currentBps - r.targetBps) === drift);
      if (drift >= DRIFT_BPS && worst) out.push({
        id: "drift", kind: "drift", severity: "medium", rank: 200_000,
        title: `${worst.token} is ${(drift / 100).toFixed(1)} points ${worst.currentBps > worst.targetBps ? "above" : "below"} your target`,
        detail: `"${target.name}" wants ${pct(worst.targetBps)}; you are at ${pct(worst.currentBps)}.`,
      });
    }
  }
  return out.sort((a, b) => (a.severity === b.severity ? a.rank - b.rank : a.severity === "high" ? -1 : 1)).map(({ rank: _rank, ...a }) => a);
}
