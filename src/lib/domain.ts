import { z } from "zod";
import type { PaperEvent } from "./paper";
import type { AppMode } from "./network";

// USDC plus the Coinbase tokenized stocks listed on Base (see src/lib/assets.ts). Order is stable; new tokens append.
export const TOKENS = ["USDC", "NVDAc", "AAPLc", "MSFTc", "METAc", "GOOGLc", "AMZNc", "TSLAc", "MSTRc", "SNDKc", "SPCXc"] as const;
export const riskSchema = z.enum(["Conservative", "Balanced", "Growth"]);
export type Risk = z.infer<typeof riskSchema>;
export const allocationSchema = z.array(z.object({ token: z.enum(TOKENS), bps: z.number().int().min(0).max(10000) })).min(1).max(TOKENS.length);
export type Allocation = z.infer<typeof allocationSchema>;
export const policySchema = z.object({ risk: riskSchema, minUsdc: z.number().int().min(0).max(10000), maxAsset: z.number().int().min(1).max(10000) });
export type Policy = z.infer<typeof policySchema>;
export const DEFAULT_POLICY: Policy = { risk: "Balanced", minUsdc: 3000, maxAsset: 4000 };
export const riskLimits: Record<Risk, { minUsdc: number; maxAsset: number }> = {
  Conservative: { minUsdc: 5500, maxAsset: 2500 }, Balanced: { minUsdc: 3000, maxAsset: 4000 }, Growth: { minUsdc: 1000, maxAsset: 6000 },
};
export function validateAllocation(input: unknown, policy: Policy): string[] {
  const result = allocationSchema.safeParse(input);
  if (!result.success) return ["Only allowed assets and integer weights between 0 and 10000 can be used."];
  const a = result.data, errors: string[] = [];
  const limits = riskLimits[policy.risk];
  if (new Set(a.map(x => x.token)).size !== a.length) errors.push("The same asset cannot be used more than once.");
  if (a.reduce((s, x) => s + x.bps, 0) !== 10000) errors.push("Weights must add up to exactly 100%.");
  if ((a.find(x => x.token === "USDC")?.bps ?? 0) < Math.max(policy.minUsdc, limits.minUsdc)) errors.push("The USDC weight is below your risk profile's or your own minimum.");
  if (a.some(x => x.token !== "USDC" && x.bps > Math.min(policy.maxAsset, limits.maxAsset))) errors.push("A stock exceeds the concentration limit.");
  return errors;
}
export function personalize(source: Allocation, policy: Policy): Allocation {
  const limits = riskLimits[policy.risk];
  const budget = 10000 - Math.max(policy.minUsdc, limits.minUsdc);
  const stocks = source.filter(x => x.token !== "USDC" && x.bps > 0);
  const sourceTotal = stocks.reduce((s,x) => s+x.bps, 0);
  const stockBudget = Math.min(budget, sourceTotal);
  const adapted = stocks.map(x => ({ token: x.token, bps: Math.min(Math.floor(x.bps * stockBudget / Math.max(1, sourceTotal)), policy.maxAsset, limits.maxAsset) }));
  return [{ token: "USDC", bps: 10000 - adapted.reduce((s,x) => s+x.bps, 0) }, ...adapted];
}
export function parseUsdc(value: string): bigint {
  if (!/^(0|[1-9]\d{0,8})(\.\d{1,6})?$/.test(value)) throw new Error("Enter a valid USDC amount (up to 6 decimals).");
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * 1000000n + BigInt(fraction.padEnd(6, "0"));
}
export function formatUsdc(value: string | bigint): string {
  const n = BigInt(value), f = (n % 1000000n).toString().padStart(6,"0").replace(/0+$/, "");
  return `${n / 1000000n}${f ? "." + f : ""}`;
}
export function splitFee(price: bigint) {
  const platform = price * 1000n / 10000n, reward = price * 500n / 10000n;
  return { creator: price - platform - reward, platform, reward };
}
export interface StrategyVersion { version: number; allocation: Allocation; rules: string; hash: `0x${string}`; createdAt: string }
export interface Strategy {
  id: string; chainId?: string; creator: string; creatorName: string; name: string; description: string;
  risk: Risk; category: string; price: string; versions: StrategyVersion[];
  performance: { net: number; drawdown: number; days: number; sampleCopies: number; series: number[] } | null;
  createdAt: string;
}
export interface Purchase { id: string; user: string; strategyId: string; version: number; price: string; txHash?: `0x${string}`; mode: AppMode; createdAt: string }
export interface Portfolio { id: string; user: string; strategyId: string; version: number; allocation: Allocation; policy: Policy; amount: string; createdAt: string; events?: PaperEvent[] }
export interface Session { token: string; user: string; expires: number }
export interface Challenge { id: string; address: string; message: string; expires: number }
// One paid agent run (x402). "pending" reserves the payment nonce while the agent runs; the report is kept only once paid.
export interface AgentRun {
  id: string; user: string; agent: "strategy" | "risk"; nonce: string; amount: string; payTo: string;
  status: "pending" | "paid" | "failed"; failure?: string; tx?: string; report?: import("./agents").AgentReport;
  applied?: string[]; createdAt: string;
}
export interface State { strategies: Strategy[]; purchases: Purchase[]; portfolios: Portfolio[]; sessions: Session[]; challenges: Challenge[]; paperOffsetDays?: number; agentRuns?: AgentRun[]; sleeves?: import("./sleeves").Sleeve[] }
export type PublicStrategy = Omit<Strategy, "versions"> & { latestVersion: number; versionNumbers: number[]; copies: number; score: number };
export function publicStrategy(s: Strategy, purchases: Purchase[]): PublicStrategy {
  const { versions, ...rest } = s;
  const copies = purchases.filter(p => p.strategyId === s.id).length;
  // Sample returns never contribute to a verified reputation score.
  return { ...rest, latestVersion: versions.at(-1)!.version, versionNumbers: versions.map(v => v.version), copies, score: copies };
}
