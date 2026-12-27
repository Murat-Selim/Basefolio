"use client";
import { useCallback, useEffect, useState } from "react";
import { formatUnits } from "viem";
import { AlertTriangle, ArrowDownRight, ArrowUpRight, Bot, Check, ExternalLink, LoaderCircle, ShieldAlert, Sparkles, X } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { AnimatedNumber, Bar, stagger, tokenClass } from "@/components/motion";
import { AGENT_INFO, type AgentKind, type AgentReport, type Finding } from "@/lib/agents";
import { limitsOf, type Policy, type Risk, type Target } from "@/lib/domain";
import { policyFor } from "@/lib/templates";
import { DECIMALS, type WalletSnapshot } from "@/lib/holdings";
import { HEADER_REQUIRED, HEADER_SIGNATURE, decodeHeader, paymentRequiredSchema, type PaymentRequired } from "@/lib/x402";
import { cn } from "@/lib/utils";

// Strategy and risk agents, paid per run with x402 (USDC on Base mainnet). They only suggest:
// the user's target changes only after they approve a suggestion; wallets are never traded.
export interface AgentRunView {
  id: string; agent: AgentKind; amount: string; payTo: string; status: "paid" | "failed";
  failure?: string; tx?: string; report?: AgentReport; applied: string[]; createdAt: string;
}
export interface AgentsInfo { network: string; price: string | null; payTo: string | null; ready: boolean; problem?: string }

const usdc = (v: string | bigint) => Number(formatUnits(BigInt(v), 6)).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 6 });
const usd = (v: string | bigint) => Number(formatUnits(BigInt(v), 6)).toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = (bps: number) => `${(bps / 100).toFixed(1)}%`;
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const severityBadge: Record<Finding["severity"], "destructive" | "growth" | "secondary" | "outline"> = { high: "destructive", medium: "growth", low: "secondary", info: "outline" };
const icons = { strategy: Sparkles, risk: ShieldAlert } as const;

async function post(path: string, body: unknown, headers: Record<string, string> = {}) {
  return fetch(`/api/${path}`, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });
}

function ReportView({ run, target, onApply }: { run: AgentRunView; target: PublicTarget | null; onApply: () => Promise<void> }) {
  const r = run.report!;
  const [confirm, setConfirm] = useState(false), [busy, setBusy] = useState(false);
  const weights = (a: { token: string; bps: number }[]) => a.filter((x) => x.bps > 0).map((x) => `${x.token}:${x.bps}`).sort().join();
  const applied = run.applied.includes("target"), same = !!target && weights(target.allocation) === weights(r.allocation);
  return (
    <div className="fade-in flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-base font-medium">{r.summary}</p>
          <p className="text-sm leading-6 text-muted-foreground">{r.explanation}</p>
        </div>
        {r.score !== undefined && (
          <div className="rise flex shrink-0 flex-col items-center rounded-xl border border-border px-4 py-2">
            <span className="text-[11px] text-muted-foreground">Risk score</span>
            <AnimatedNumber className={cn("text-2xl", r.level === "High" ? "text-destructive" : r.level === "Moderate" ? "text-warning" : "text-success")} value={r.score} format={(n) => `${Math.round(n)}`} />
            <span className="text-[11px] text-muted-foreground">{r.level} risk · 100 is safest</span>
          </div>
        )}
      </div>
      {r.findings.length > 0 && (
        <ul className="flex flex-col gap-2" aria-label="Findings">
          {r.findings.map((f, i) => (
            <li key={`${f.title}:${i}`} className="rise flex items-start gap-3 rounded-lg border border-border p-3" style={stagger(i)}>
              <Badge variant={severityBadge[f.severity]} className="shrink-0 capitalize">{f.severity}</Badge>
              <div className="min-w-0"><p className="text-sm font-medium">{f.title}</p><p className="text-xs leading-5 text-muted-foreground">{f.detail}</p></div>
            </li>
          ))}
        </ul>
      )}
      {r.stress && (
        <section className="flex flex-col gap-2" aria-label="If the market falls">
          <h4 className="eyebrow">If all stocks fall together</h4>
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-sm tabular-nums">
              <thead className="text-left text-xs text-muted-foreground"><tr className="border-b border-border [&>th]:px-3 [&>th]:py-2 [&>th]:font-normal"><th>Fall</th><th className="text-right">You lose</th><th className="text-right">Left</th><th>Loans</th></tr></thead>
              <tbody>{r.stress.map((x) => (
                <tr key={x.dropBps} className="border-b border-border last:border-0 [&>td]:px-3 [&>td]:py-2">
                  <td>−{x.dropBps / 100}%</td><td className="text-right">{usd(BigInt(x.change) < 0n ? -BigInt(x.change) : 0n)}</td><td className="text-right font-medium">{usd(x.netValue)}</td>
                  <td className={x.liquidated.length ? "text-destructive" : "text-muted-foreground"}>{x.liquidated.length ? `Can be liquidated: ${x.liquidated.join("; ")}` : "No liquidation"}</td>
                </tr>))}</tbody>
            </table>
          </div>
          <p className="text-[11px] text-muted-foreground">An estimate from today&apos;s amounts. Pools lose more than this when prices move, and real falls are rarely even.</p>
        </section>
      )}
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="flex flex-col gap-2.5" aria-label="Suggested allocation">
          <h4 className="eyebrow">{r.agent === "risk" ? "Lower-risk allocation" : "Target allocation"}</h4>
          {r.allocation.map((a, i) => (
            <div key={a.token} className="flex flex-col gap-1">
              <span className="flex items-center justify-between text-sm"><span className="flex items-center gap-2"><span className={cn("size-2 rounded-full", tokenClass(a.token))} />{a.token}</span><span className="font-mono">{pct(a.bps)}</span></span>
              <Bar asset={a.token} free={a.bps / 100} index={i} />
            </div>
          ))}
          <p className="text-[11px] text-muted-foreground">Passed the Policy Validator for your limits.</p>
        </section>
        <section className="flex flex-col gap-2" aria-label="Wallet plan">
          <h4 className="eyebrow">Wallet plan · not executed</h4>
          {r.walletPlan.trades.length ? (
            <ul className="divide-y divide-border rounded-lg border border-border">
              {r.walletPlan.trades.map((t, i) => { const c = r.tradeCosts?.find((x) => x.token === t.token && x.side === t.side)?.costBps; return (
                <li key={`${t.side}:${t.token}`} className="rise flex items-center justify-between gap-3 px-3 py-2 text-sm" style={stagger(i)}>
                  <span className="flex items-center gap-2">
                    {t.side === "buy" ? <ArrowUpRight className="size-4 text-success" aria-hidden="true" /> : <ArrowDownRight className="size-4 text-destructive" aria-hidden="true" />}
                    {t.side === "buy" ? "Buy" : "Sell"} {t.token}
                    <span className="text-xs text-muted-foreground">≈ {Number(formatUnits(BigInt(t.units), DECIMALS[t.token])).toLocaleString("en-US", { maximumFractionDigits: 6 })}</span>
                  </span>
                  <span className="text-right"><span className="metric-value">{usd(t.value)}</span>{c != null && <span className={cn("block text-xs", c > 200 ? "text-warning" : "text-muted-foreground")}>{c <= 0 ? "no cost against NAV" : `costs about ${usd((BigInt(t.value) * BigInt(c)) / 10000n)} (${pct(c)})`}</span>}</span>
                </li>
              ); })}
            </ul>
          ) : <p className="text-sm text-muted-foreground">No wallet trade in this plan; see why below.</p>}
          {r.walletPlan.warnings.length > 0 && <ul className="flex list-disc flex-col gap-1 pl-4 text-xs text-muted-foreground">{r.walletPlan.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
          <p className="text-[11px] text-muted-foreground">NAV prices; swap prices, slippage and gas will differ. Basefolio places no trades.</p>
        </section>
      </div>
      {r.policy && !same && (applied ? <Badge variant="conservative"><Check data-icon="inline-start" />Used as your target</Badge> : (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-3" aria-label="Use this suggestion">
          <p className="text-sm">{confirm ? (target ? `This replaces your target "${target.name}". Nothing is traded.` : "This becomes your target. Nothing is traded.") : "Do you want to follow this suggestion?"}</p>
          {confirm ? (
            <span className="flex gap-2">
              <Button size="sm" disabled={busy} onClick={async () => { setBusy(true); try { await onApply(); setConfirm(false); } finally { setBusy(false); } }}>
                {busy ? <LoaderCircle className="animate-spin" data-icon="inline-start" /> : <Check data-icon="inline-start" />}{target ? "Replace my target" : "Set as my target"}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>Cancel</Button>
            </span>
          ) : <Button size="sm" variant="outline" onClick={() => setConfirm(true)}>Use as my target</Button>}
        </section>
      ))}
      {r.notes.map((n) => <p key={n} className="text-xs text-muted-foreground">{n}</p>)}
      <p className="text-[11px] text-muted-foreground">
        {r.source === "provider" ? "Explanation written by the AI provider; numbers and limits checked by rules." : "Rules-based report."} Not investment advice.
      </p>
    </div>
  );
}

export type PublicTarget = Omit<Target, "user">;
export function AgentsPanel({ info, target, snapshot, signPayment, onTargetChanged }: {
  info: AgentsInfo; target: PublicTarget | null; snapshot: WalletSnapshot | null;
  signPayment: (required: PaymentRequired) => Promise<string>;
  onTargetChanged: (message: string) => Promise<void>;
}) {
  const [risk, setRisk] = useState<Risk>("Balanced");
  const [runs, setRuns] = useState<AgentRunView[]>([]), [active, setActive] = useState<string | null>(null);
  const [pending, setPending] = useState<{ kind: AgentKind; required: PaymentRequired; request: unknown } | null>(null);
  const [busy, setBusy] = useState<AgentKind | null>(null), [error, setError] = useState("");
  // The saved target brings its own limits; without one the user picks a risk level here.
  const policy: Policy = target?.policy ?? policyFor(risk), limits = limitsOf(policy), request = { policy };
  const loadRuns = useCallback(async () => {
    const r = await fetch("/api/agents/runs", { cache: "no-store" });
    if (r.ok) setRuns((await r.json()).runs);
  }, []);
  useEffect(() => { loadRuns(); }, [loadRuns]);

  async function quote(kind: AgentKind) {
    setError(""); setBusy(kind);
    try {
      const r = await post(`agents/${kind}/run`, request);
      const header = r.headers.get(HEADER_REQUIRED);
      if (r.status !== 402 || !header) throw new Error((await r.json()).error ?? "The agent is not available.");
      setPending({ kind, required: decodeHeader(header, paymentRequiredSchema), request });
    } catch (e) { setError((e as Error).message); } finally { setBusy(null); }
  }
  async function pay() {
    if (!pending) return;
    const { kind, required, request } = pending;
    setError(""); setBusy(kind);
    try {
      const signature = await signPayment(required);
      setPending(null);
      const r = await post(`agents/${kind}/run`, request, { [HEADER_SIGNATURE]: signature });
      const body = await r.json();
      if (!r.ok) throw new Error(body.error ?? "The agent run failed.");
      setRuns((x) => [body.run, ...x.filter((y) => y.id !== body.run.id)]);
      setActive(body.run.id);
    } catch (e) { setError((e as Error).message); } finally { setBusy(null); }
  }
  async function apply(runId: string) {
    setError("");
    const r = await post("target/apply", { runId, approved: true }), body = await r.json();
    if (!r.ok) { setError(body.error ?? "The suggestion could not be applied."); return; }
    setRuns((x) => x.map((y) => (y.id === runId ? { ...y, applied: [...y.applied, "target"] } : y)));
    await onTargetChanged("The suggestion is now your target. Nothing was traded.");
  }

  const loans = snapshot?.positions.filter((p) => p.healthFactorBps !== undefined).length ?? 0, empty = !!snapshot && !snapshot.positions.length;
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const shown = runs.find((r) => r.id === active) ?? null;
  const price = info.price ? usdc(info.price) : null;
  const req = pending?.required.accepts[0];
  return (
    <Card className="rise mb-6 overflow-hidden" style={stagger(1)}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Bot className="size-5 text-primary" aria-hidden="true" />Ask for a deeper check</CardTitle>
        <CardDescription>
          Two agents read your wallet on Base and write a report. You pay per report and only if it is produced; there is no subscription.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {!info.ready && <Alert><AlertTriangle /><AlertTitle>Agents are not available</AlertTitle><AlertDescription>{info.problem ?? "Agent payments are not set up on this server yet."}</AlertDescription></Alert>}
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm text-muted-foreground">{target ? `Uses the limits of your target "${target.name}"` : "Your limits"}</span>
          {!target && <ToggleGroup type="single" value={risk} onValueChange={(v) => v && setRisk(v as Risk)} spacing={2} aria-label="Risk level for the agents">
            <ToggleGroupItem value="Conservative">Cautious</ToggleGroupItem>
            <ToggleGroupItem value="Balanced">Balanced</ToggleGroupItem>
            <ToggleGroupItem value="Growth">Growth</ToggleGroupItem>
          </ToggleGroup>}
          <span className="text-xs text-muted-foreground">min {pct(limits.floor)} USDC · max {pct(limits.cap)} per stock</span>
        </div>
        {snapshot && <p className="text-sm text-muted-foreground">{empty ? "This wallet has no USDC or stocks on Base, so there is nothing to report on yet."
          : <>They will read <span className="font-medium text-foreground">{usd(snapshot.netValue)}</span> in {plural(snapshot.positions.length, "position")}{loans > 0 && ` and ${plural(loans, "loan")}`}, fresh from Base when you run them.</>}</p>}
        <div className="grid gap-3 md:grid-cols-2">
          {(["strategy", "risk"] as const).map((kind, i) => {
            const Icon = icons[kind];
            return (
              <div key={kind} className="rise lift sheen flex flex-col gap-3 rounded-xl border border-border bg-muted/20 p-4" style={stagger(i + 2)}>
                <div className="flex items-start gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/15 text-primary"><Icon className="size-5" aria-hidden="true" /></span>
                  <div className="min-w-0">
                    <p className="font-medium">{AGENT_INFO[kind].name}</p>
                    <p className="text-xs leading-5 text-muted-foreground">{AGENT_INFO[kind].description}</p>
                  </div>
                </div>
                <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
                  <Badge variant="outline">{price ? `${price} USDC · x402` : "x402"}</Badge>
                  <Button size="sm" disabled={!info.ready || empty || !!busy || !!pending} onClick={() => quote(kind)}>
                    {busy === kind ? <LoaderCircle className="animate-spin" data-icon="inline-start" /> : <Icon data-icon="inline-start" />}
                    {busy === kind ? "Working…" : `Run ${kind} agent`}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
        {pending && req && (
          <Alert className="fade-in">
            <Bot />
            <AlertTitle>Pay {usdc(req.amount)} USDC for the {AGENT_INFO[pending.kind].name.toLowerCase()}?</AlertTitle>
            <AlertDescription>
              <div className="flex flex-col gap-3">
                <p>Your wallet will ask you to sign a USDC transfer authorization: {usdc(req.amount)} USDC to {short(req.payTo)} on Base mainnet, valid for {Math.round(req.maxTimeoutSeconds / 60)} minutes. No gas is needed. It is settled only after the report is ready; the payment cannot be reversed after that.</p>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" disabled={!!busy} onClick={pay}>{busy ? <LoaderCircle className="animate-spin" data-icon="inline-start" /> : <Check data-icon="inline-start" />}Sign and run</Button>
                  <Button size="sm" variant="ghost" onClick={() => setPending(null)}><X data-icon="inline-start" />Cancel</Button>
                </div>
              </div>
            </AlertDescription>
          </Alert>
        )}
        {error && <Alert variant="destructive"><AlertTriangle /><AlertTitle>Agent run</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>}
        {shown?.report && (
          <>
            <Separator />
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>{AGENT_INFO[shown.agent].name} · {shown.report.targetName ? `${shown.report.targetName} · ` : ""}{new Date(shown.createdAt).toLocaleString()}</span>
              {shown.tx && <a className="inline-flex items-center gap-1 underline-offset-4 hover:underline" href={`https://basescan.org/tx/${shown.tx}`} target="_blank" rel="noreferrer">Paid {usdc(shown.amount)} USDC <ExternalLink className="size-3" aria-hidden="true" /></a>}
            </div>
            <ReportView key={shown.id} run={shown} target={target} onApply={() => apply(shown.id)} />
          </>
        )}
      </CardContent>
      {runs.length > 0 && (
        <CardFooter className="flex flex-col items-start gap-2">
          <p className="eyebrow">Past runs</p>
          <div className="flex flex-wrap gap-2">
            {runs.map((r) => (
              <Button key={r.id} size="sm" variant={r.id === active ? "secondary" : "outline"} disabled={!r.report} onClick={() => setActive(r.id)} title={r.failure}>
                {r.agent === "risk" ? "Risk" : "Strategy"} · {new Date(r.createdAt).toLocaleDateString()} {r.status === "failed" && "· failed"}
              </Button>
            ))}
          </div>
        </CardFooter>
      )}
    </Card>
  );
}
