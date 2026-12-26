import { TOKENS, allocationSchema, riskLimits, riskSchema, validateAllocation, type Allocation, type Policy, type Risk } from "./domain";

// Free starting points for a target. They are weights only: no returns are shown or implied.
export interface Template { id: string; name: string; idea: string; risk: Risk; allocation: Allocation }
const mix = (o: Partial<Record<(typeof TOKENS)[number], number>>): Allocation => Object.entries(o).map(([token, p]) => ({ token: token as (typeof TOKENS)[number], bps: p! * 100 }));
export const TEMPLATES: Template[] = [
  { id: "cautious", name: "Cautious", idea: "Mostly cash, with four large companies in equal parts.", risk: "Conservative", allocation: mix({ USDC: 60, AAPLc: 10, MSFTc: 10, GOOGLc: 10, METAc: 10 }) },
  { id: "steady-three", name: "Steady three", idea: "Just over half in cash, the rest split between three companies.", risk: "Conservative", allocation: mix({ USDC: 55, AAPLc: 15, MSFTc: 15, GOOGLc: 15 }) },
  { id: "big-tech", name: "Big tech", idea: "Seven large US technology companies in equal parts.", risk: "Balanced", allocation: mix({ USDC: 30, NVDAc: 10, AAPLc: 10, MSFTc: 10, METAc: 10, GOOGLc: 10, AMZNc: 10, TSLAc: 10 }) },
  { id: "easy-to-trade", name: "Apple, Meta, SpaceX", idea: "Three stocks and a cash reserve, simple to follow.", risk: "Balanced", allocation: mix({ USDC: 40, AAPLc: 25, METAc: 20, SPCXc: 15 }) },
  { id: "ai-builders", name: "AI builders", idea: "Chips, cloud and models. Little cash, larger swings.", risk: "Growth", allocation: mix({ USDC: 15, NVDAc: 35, MSFTc: 20, GOOGLc: 15, METAc: 15 }) },
  { id: "bold", name: "Bold bets", idea: "Volatile names with a small reserve. Expect deep falls.", risk: "Growth", allocation: mix({ USDC: 20, TSLAc: 25, SPCXc: 25, NVDAc: 20, MSTRc: 10 }) },
];
export const policyFor = (risk: Risk): Policy => ({ risk, ...riskLimits[risk] });

// A target can be shared as a plain link: /target?t=USDC.3000-NVDAc.7000&risk=Growth. The link holds only
// weights and a risk level, never a name, a wallet or an account.
export const shareQuery = (allocation: Allocation, risk: Risk) => `t=${allocation.map(a => `${a.token}.${a.bps}`).join("-")}&risk=${risk}`;
export function parseShare(t: string | undefined, risk: string | undefined): { allocation: Allocation; policy: Policy } | null {
  if (!t || t.length > 300) return null;
  const r = riskSchema.safeParse(risk);
  const a = allocationSchema.safeParse(t.split("-").map(x => { const [token, bps] = x.split("."); return { token, bps: /^\d{1,5}$/.test(bps ?? "") ? Number(bps) : NaN }; }));
  if (!r.success || !a.success) return null;
  const policy = policyFor(r.data);
  return validateAllocation(a.data, policy).length ? null : { allocation: a.data, policy };
}
