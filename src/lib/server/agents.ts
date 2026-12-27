import { HTTPFacilitatorClient } from "@x402/core/http";
import { createFacilitatorConfig } from "@coinbase/x402";
import { z } from "zod";
import { TOKENS, allocationSchema, parseUsdc, validateAllocation } from "../domain";
import { ConfigError } from "../errors";
import { AGENT_INFO, agentPlan, currentWeights, runAgent, type AgentContext, type AgentKind, type AgentReport } from "../agents";
import { quoteTrades } from "./market";
import {
  BASE_MAINNET_CAIP2, USDC_BASE, USDC_BASE_DOMAIN, X402_VERSION,
  type PaymentPayload, type PaymentRequired, type PaymentRequirements, type SettleResponse,
} from "../x402";

// Agent runs are paid per call with x402 on Base mainnet: USDC "exact" scheme (EIP-3009),
// verified and settled by the Coinbase CDP facilitator. Payment is settled only after the
// agent produced a report, and the report is returned only after settlement succeeded.
const DEFAULT_PAY_TO = "0xf0E1D5A1Aa4DdA4E24115831f887a95064d8cF8A"; // platform address, deployments/base-mainnet.json
const MAX_TIMEOUT_SECONDS = 300;

export function agentPrice(): bigint {
  const raw = process.env.AGENT_PRICE_USDC?.trim() || "0.10";
  const v = parseUsdc(raw);
  if (v <= 0n || v > 100_000_000n) throw new ConfigError("AGENT_PRICE_USDC must be between 0.000001 and 100 USDC.");
  return v;
}
export function agentPayTo(): string {
  const a = process.env.AGENT_PAY_TO?.trim() || process.env.PLATFORM_ADDRESS?.trim() || DEFAULT_PAY_TO;
  if (!/^0x[0-9a-fA-F]{40}$/.test(a)) throw new ConfigError("AGENT_PAY_TO (or PLATFORM_ADDRESS) is not a valid address.");
  return a;
}
export function requirements(): PaymentRequirements {
  return {
    scheme: "exact", network: BASE_MAINNET_CAIP2, amount: agentPrice().toString(), asset: USDC_BASE,
    payTo: agentPayTo(), maxTimeoutSeconds: MAX_TIMEOUT_SECONDS, extra: { ...USDC_BASE_DOMAIN },
  };
}
export function paymentRequired(url: string, kind: AgentKind, error?: string): PaymentRequired {
  return {
    x402Version: X402_VERSION, ...(error ? { error } : {}),
    resource: { url, description: `${AGENT_INFO[kind].name}: one report for your Base mainnet portfolio`, mimeType: "application/json", serviceName: "Basefolio agents" },
    accepts: [requirements()],
  };
}

// The facilitator used for verify/settle. Tests inject a fake through globalThis.
export interface Facilitator {
  verify(p: PaymentPayload, r: PaymentRequirements): Promise<{ isValid: boolean; invalidReason?: string; payer?: string }>;
  settle(p: PaymentPayload, r: PaymentRequirements): Promise<SettleResponse>;
}
export const agentsConfigured = () => !!(globalThis as { basefolioFacilitator?: Facilitator }).basefolioFacilitator || !!(process.env.CDP_API_KEY_ID?.trim() && process.env.CDP_API_KEY_SECRET?.trim());
export function facilitator(): Facilitator {
  const injected = (globalThis as { basefolioFacilitator?: Facilitator }).basefolioFacilitator;
  if (injected) return injected;
  const id = process.env.CDP_API_KEY_ID?.trim(), secret = process.env.CDP_API_KEY_SECRET?.trim();
  if (!id || !secret) throw new ConfigError("Agent payments are not set up: CDP_API_KEY_ID and CDP_API_KEY_SECRET are missing on the server.");
  const client = new HTTPFacilitatorClient({ ...createFacilitatorConfig(id, secret), timeoutMs: 60_000 });
  return client as unknown as Facilitator;
}

// What the browser needs to show the agents. Never throws: a bad setting shows as "not ready".
export function agentInfo(mode: string): { network: string; price: string | null; payTo: string | null; ready: boolean; problem?: string } {
  if (mode !== "mainnet") return { network: "Base mainnet", price: null, payTo: null, ready: false, problem: "Agents run only when the app is in mainnet mode." };
  try {
    const price = agentPrice().toString(), payTo = agentPayTo();
    return agentsConfigured() ? { network: "Base mainnet", price, payTo, ready: true } : { network: "Base mainnet", price, payTo, ready: false, problem: "Agent payments are not set up on this server yet (CDP API key missing)." };
  } catch (e) { return { network: "Base mainnet", price: null, payTo: null, ready: false, problem: (e as Error).message }; }
}
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
// Our own checks before the facilitator: the client must pay exactly what we asked, to us, from the signed-in wallet.
export function checkPayment(p: PaymentPayload, req: PaymentRequirements, user: string, nowSeconds = Math.floor(Date.now() / 1000)): string | null {
  const a = p.accepted, auth = p.payload.authorization;
  if (a.scheme !== req.scheme || a.network !== req.network || a.amount !== req.amount || !same(a.asset, req.asset) || !same(a.payTo, req.payTo))
    return "The payment does not match the current price or recipient. Try again.";
  if (!same(auth.to, req.payTo) || auth.value !== req.amount) return "The signed amount or recipient is wrong.";
  if (!same(auth.from, user)) return "Pay from the wallet you signed in with.";
  if (BigInt(auth.validAfter) > BigInt(nowSeconds)) return "The payment authorization is not valid yet.";
  if (BigInt(auth.validBefore) < BigInt(nowSeconds + 6)) return "The payment authorization has expired. Sign again.";
  if (BigInt(auth.validBefore) > BigInt(nowSeconds + MAX_TIMEOUT_SECONDS + 60)) return "The payment authorization is valid for too long.";
  return null;
}

// Optional LLM narrative through the existing AI_ENDPOINT adapter. Facts (findings, health factors)
// stay rules-based; a suggested allocation is used only if it passes the Policy Validator.
const providerResponse = z.object({ explanation: z.string().min(1).max(3000), summary: z.string().max(400).optional(), allocation: allocationSchema.optional() });
export async function withProvider(kind: AgentKind, ctx: AgentContext, report: AgentReport): Promise<AgentReport> {
  const endpoint = process.env.AI_ENDPOINT;
  if (!endpoint) return report;
  try {
    const r = await fetch(endpoint, {
      method: "POST", signal: AbortSignal.timeout(20000),
      headers: { "Content-Type": "application/json", ...(process.env.AI_API_KEY ? { Authorization: `Bearer ${process.env.AI_API_KEY}` } : {}) },
      body: JSON.stringify({
        task: `${kind}-agent`, policy: ctx.policy, allowedTokens: TOKENS, units: "basis points, sum 10000",
        context: {
          weights: currentWeights(ctx.snapshot).map(w => ({ token: w.token, bps: w.bps })),
          netValueUsdc: ctx.snapshot.strategyValue, debtUsdc: ctx.snapshot.debtValue,
          positions: ctx.snapshot.positions.map(p => ({ protocol: p.protocol, kind: p.kind, label: p.label, valueUsdc: p.value, healthFactorBps: p.healthFactorBps, inRange: p.inRange })),
          target: ctx.target,
          tradeCosts: report.tradeCosts, stress: report.stress,
          rules: { summary: report.summary, findings: report.findings, allocation: report.allocation },
        },
      }),
    });
    if (!r.ok) throw new Error(`status ${r.status}`);
    const out = providerResponse.parse(await r.json());
    const next: AgentReport = { ...report, source: "provider", explanation: out.explanation, summary: out.summary || report.summary };
    // When the user has a target, the strategy agent plans toward it; the AI text may explain it but not replace it.
    if (out.allocation && !(ctx.target && kind === "strategy")) {
      const errors = validateAllocation(out.allocation, ctx.policy);
      if (errors.length) next.notes = [...next.notes, `The AI allocation was rejected by the Policy Validator (${errors.join(" ")}); the rules-based allocation is shown.`];
      else { next.allocation = out.allocation; next.walletPlan = agentPlan(ctx.snapshot, out.allocation); next.tradeCosts = undefined; next.findings = next.findings.filter(f => !f.trade); /* those costs were for other trades */ }
    }
    return next;
  } catch {
    return { ...report, notes: [...report.notes, "The AI provider did not answer in time; this is the rules-based report."] };
  }
}

export async function buildReport(kind: AgentKind, ctx: AgentContext): Promise<AgentReport> {
  // Checked before settlement, so nobody pays for a report built on missing data.
  if (ctx.snapshot.partial) throw new Error("part of your wallet could not be read from Base; try again in a minute");
  if (!ctx.snapshot.positions.length) throw new Error("this wallet holds no USDC, stocks or stock positions on Base");
  let full = ctx;
  if (kind === "strategy") {
    // Quotes only add findings, so a failed quote must not fail a paid run.
    const trades = runAgent(kind, ctx).walletPlan.trades;
    full = { ...ctx, tradeCosts: await quoteTrades(trades, ctx.snapshot.prices).catch(() => undefined) };
  }
  return withProvider(kind, full, runAgent(kind, full));
}
