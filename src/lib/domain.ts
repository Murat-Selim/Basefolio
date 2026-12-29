import { z } from "zod";
import type { AppMode } from "./network";

// USDC plus the Coinbase tokenized stocks listed on Base (see src/lib/assets.ts). Order is stable; new tokens append.
export const TOKENS = ["USDC", "NVDAc", "AAPLc", "MSFTc", "METAc", "GOOGLc", "AMZNc", "TSLAc", "MSTRc", "SNDKc", "SPCXc"] as const;
export type Token = (typeof TOKENS)[number];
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
// The stricter of the user's own limits and the risk profile's limits.
export const limitsOf = (p: Policy) => ({ floor: Math.max(p.minUsdc, riskLimits[p.risk].minUsdc), cap: Math.min(p.maxAsset, riskLimits[p.risk].maxAsset) });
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
// One target per user: the weights they want their wallet to move toward. Bookkeeping only; nothing is traded.
export const TARGET_SOURCES = ["template", "custom", "ai", "shared", "agent", "purchase"] as const;
export interface Target { user: string; name: string; source: (typeof TARGET_SOURCES)[number]; allocation: Allocation; policy: Policy; createdAt: string; updatedAt: string }
// token is the SHA-256 of the cookie, so a leaked database cannot be used to sign in.
export interface Session { token: string; user: string; expires: number }
export interface Challenge { id: string; address: string; message: string; expires: number }
// One paid agent run (x402). "pending" reserves the payment nonce while the agent runs; the report is kept only once paid.
export interface AgentRun {
  id: string; user: string; agent: "strategy" | "risk"; nonce: string; amount: string; payTo: string;
  status: "pending" | "paid" | "failed"; failure?: string; tx?: string; report?: import("./agents").AgentReport;
  applied?: string[]; createdAt: string;
}
// Marketplace records from before 2026-12-26. Nothing creates them anymore; they are kept so that
// people who paid for a version can still read it (GET purchases/:strategyId/:version).
export interface StrategyVersion { version: number; allocation: Allocation; rules: string; hash: `0x${string}`; createdAt: string }
export interface Strategy { id: string; chainId?: string; creator: string; name: string; description: string; risk: Risk; versions: StrategyVersion[] }
export interface Purchase { id: string; user: string; strategyId: string; version: number; price: string; txHash?: `0x${string}`; mode: AppMode; createdAt: string }
export interface State {
  sessions: Session[]; challenges: Challenge[]; targets?: Target[]; agentRuns?: AgentRun[];
  valueHistory?: { user: string; seen: number; days: import("./history").DayValue[] }[];
  strategies: Strategy[]; purchases: Purchase[];
}
export const emptyState = (): State => ({ sessions: [], challenges: [], targets: [], strategies: [], purchases: [] });
