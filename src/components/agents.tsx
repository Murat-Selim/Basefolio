"use client";
import { useCallback, useEffect, useState } from "react";
import { formatUnits } from "viem";
import { AlertTriangle, ArrowDownRight, ArrowUpRight, Bot, Check, ExternalLink, LoaderCircle, ShieldAlert, Sparkles, X } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Separator } from "@/components/ui/separator";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { AnimatedNumber, Bar, stagger, tokenClass } from "@/components/motion";
import { AGENT_INFO, type AgentKind, type AgentReport, type Finding } from "@/lib/agents";
import { riskLimits, type Policy, type Risk } from "@/lib/domain";
import { DECIMALS } from "@/lib/holdings";
import { HEADER_REQUIRED, HEADER_SIGNATURE, decodeHeader, paymentRequiredSchema, type PaymentRequired } from "@/lib/x402";
import { cn } from "@/lib/utils";

// Strategy and risk agents, paid per run with x402 (USDC on Base mainnet). They only suggest:
// a paper portfolio changes only after the user approves one suggestion; wallets are never traded.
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

function ReportView({ run, day, onApply }: { run: AgentRunView; day: number; onApply: (portfolioId: string, suggestionId: string) => Promise<void> }) {
  const r = run.report!;
  const [confirm, setConfirm] = useState<string | null>(null), [busy, setBusy] = useState(false);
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
              {r.walletPlan.trades.map((t, i) => (
                <li key={`${t.side}:${t.token}`} className="rise flex items-center justify-between gap-3 px-3 py-2 text-sm" style={stagger(i)}>
                  <span className="flex items-center gap-2">
                    {t.side === "buy" ? <ArrowUpRight className="size-4 text-success" aria-hidden="true" /> : <ArrowDownRight className="size-4 text-destructive" aria-hidden="true" />}
                    {t.side === "buy" ? "Buy" : "Sell"} {t.token}
                    <span className="text-xs text-muted-foreground">≈ {Number(formatUnits(BigInt(t.units), DECIMALS[t.token])).toLocaleString("en-US", { maximumFractionDigits: 6 })}</span>
                  </span>
                  <span className="metric-value">{usd(t.value)}</span>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted-foreground">No wallet trade in this plan; see why below.</p>}
          {r.walletPlan.warnings.length > 0 && <ul className="flex list-disc flex-col gap-1 pl-4 text-xs text-muted-foreground">{r.walletPlan.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
          <p className="text-[11px] text-muted-foreground">NAV prices; swap prices, slippage and gas will differ. Basefolio places no trades.</p>
        </section>
      </div>
      {r.suggestions.length > 0 && (
        <section className="flex flex-col gap-2" aria-label="Portfolio suggestions">
          <h4 className="eyebrow">Portfolio suggestions</h4>
          {r.suggestions.map((sg) => {
            const done = run.applied.includes(sg.id);
            return (
              <div key={sg.id} className="flex flex-col gap-2 rounded-lg border border-border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-medium">{sg.name} <Badge variant="outline">{sg.kind === "derisk" ? "Lower risk" : "Rebalance"}</Badge></span>
                  {done ? <Badge variant="conservative"><Check data-icon="inline-start" />Applied</Badge> : confirm === sg.id ? (
                    <span className="flex gap-2">
                      <Button size="sm" disabled={busy} onClick={async () => { setBusy(true); try { await onApply(sg.portfolioId, sg.id); setConfirm(null); } finally { setBusy(false); } }}>
                        {busy ? <LoaderCircle className="animate-spin" data-icon="inline-start" /> : <Check data-icon="inline-start" />}I approve, apply
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setConfirm(null)}>Cancel</Button>
                    </span>
                  ) : <Button size="sm" variant="outline" onClick={() => setConfirm(sg.id)}>Apply to portfolio</Button>}
                </div>
                <p className="text-xs text-muted-foreground">{sg.reason}</p>
                <p className="font-mono text-xs">{sg.allocation.map((a) => `${a.token} ${pct(a.bps)}`).join(" · ")}</p>
                {confirm === sg.id && <p className="text-xs text-muted-foreground">The new target is bought at today&apos;s simulated prices. No real trade or payment.</p>}
              </div>
            );
          })}
        </section>
      )}
      {r.notes.map((n) => <p key={n} className="text-xs text-muted-foreground">{n}</p>)}
      <p className="text-[11px] text-muted-foreground">
        {r.source === "provider" ? "Explanation written by the AI provider; numbers and limits checked by rules." : "Rules-based report."} Not investment advice.
      </p>
    </div>
  );
}

export function AgentsPanel({ info, day, sleeves, scope, onScope, signPayment, onPortfolioChanged }: {
  info: AgentsInfo; day: number;
  sleeves: { id: string; name: string; version: number; policy: Policy }[]; scope: string; onScope: (sleeveId: string) => void;
  signPayment: (required: PaymentRequired) => Promise<string>;
  onPortfolioChanged: (message: string) => Promise<void>;
}) {
  const [risk, setRisk] = useState<Risk>("Balanced");
  const [runs, setRuns] = useState<AgentRunView[]>([]), [active, setActive] = useState<string | null>(null);
  const [pending, setPending] = useState<{ kind: AgentKind; required: PaymentRequired; request: unknown; target: string } | null>(null);
  const [busy, setBusy] = useState<AgentKind | null>(null), [error, setError] = useState("");
  // A linked strategy brings its own limits; the whole wallet uses the ones chosen here.
  const sleeve = sleeves.find((s) => s.id === scope);
  const policy: Policy = sleeve?.policy ?? { risk, ...riskLimits[risk] };
  const request = sleeve ? { sleeveId: sleeve.id } : { policy };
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
      setPending({ kind, required: decodeHeader(header, paymentRequiredSchema), request, target: sleeve ? `${sleeve.name} v${sleeve.version}` : "your whole wallet" });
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
  async function apply(runId: string, portfolioId: string, suggestionId: string) {
    const r = await post(`portfolios/${portfolioId}/apply-suggestion`, { runId, suggestionId, approved: true, expectedDay: day });
    const body = await r.json();
    if (!r.ok) { setError(body.error ?? "The suggestion could not be applied."); return; }
    setRuns((x) => x.map((y) => (y.id === runId ? { ...y, applied: [...y.applied, suggestionId] } : y)));
    await onPortfolioChanged("Agent suggestion applied to your portfolio with your approval.");
  }

  const shown = runs.find((r) => r.id === active) ?? null;
  const price = info.price ? usdc(info.price) : null;
  const req = pending?.required.accepts[0];
  return (
    <Card className="rise mb-6 overflow-hidden" style={stagger(1)}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Bot className="size-5 text-primary" aria-hidden="true" />Portfolio agents</CardTitle>
        <CardDescription>
          Two agents read your Base mainnet wallet and portfolios and suggest changes. Each run is paid with x402: you sign a USDC transfer in your wallet; it is settled only if the report is produced.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {!info.ready && <Alert><AlertTriangle /><AlertTitle>Agents are not available</AlertTitle><AlertDescription>{info.problem ?? "Agent payments are not set up on this server yet."}</AlertDescription></Alert>}
        <Field className="max-w-md">
          <FieldLabel htmlFor="agent-scope">What should the agents look at?</FieldLabel>
          <NativeSelect id="agent-scope" value={sleeve?.id ?? ""} disabled={!!pending || !!busy} onChange={(e) => onScope(e.target.value)}>
            {sleeves.map((s) => <NativeSelectOption key={s.id} value={s.id}>{s.name} v{s.version} (linked part of my wallet)</NativeSelectOption>)}
            <NativeSelectOption value="">My whole wallet</NativeSelectOption>
          </NativeSelect>
        </Field>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm text-muted-foreground">{sleeve ? `${sleeve.policy.risk} limits, set when you linked it` : "Your limits"}</span>
          {!sleeve && <ToggleGroup type="single" value={risk} onValueChange={(v) => v && setRisk(v as Risk)} spacing={2} aria-label="Risk profile for the agents">
            <ToggleGroupItem value="Conservative">Low Risk</ToggleGroupItem>
            <ToggleGroupItem value="Balanced">Balanced</ToggleGroupItem>
            <ToggleGroupItem value="Growth">Growth</ToggleGroupItem>
          </ToggleGroup>}
          <span className="text-xs text-muted-foreground">min {pct(policy.minUsdc)} USDC · max {pct(policy.maxAsset)} per stock</span>
        </div>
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
                  <Button size="sm" disabled={!info.ready || !!busy || !!pending} onClick={() => quote(kind)}>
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
            <AlertTitle>Pay {usdc(req.amount)} USDC for the {AGENT_INFO[pending.kind].name.toLowerCase()} on {pending.target}?</AlertTitle>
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
              <span>{AGENT_INFO[shown.agent].name} · {shown.report.scope ? `${shown.report.scope.name} v${shown.report.scope.version}` : "Whole wallet"} · {new Date(shown.createdAt).toLocaleString()}</span>
              {shown.tx && <a className="inline-flex items-center gap-1 underline-offset-4 hover:underline" href={`https://basescan.org/tx/${shown.tx}`} target="_blank" rel="noreferrer">Paid {usdc(shown.amount)} USDC <ExternalLink className="size-3" aria-hidden="true" /></a>}
            </div>
            <ReportView key={shown.id} run={shown} day={day} onApply={(p, sg) => apply(shown.id, p, sg)} />
          </>
        )}
      </CardContent>
      {runs.length > 0 && (
        <CardFooter className="flex flex-col items-start gap-2">
          <p className="eyebrow">Past runs</p>
          <div className="flex flex-wrap gap-2">
            {runs.map((r) => (
              <Button key={r.id} size="sm" variant={r.id === active ? "secondary" : "outline"} disabled={!r.report} onClick={() => setActive(r.id)} title={r.failure}>
                {r.agent === "risk" ? "Risk" : "Strategy"} · {r.report?.scope ? `${r.report.scope.name} · ` : ""}{new Date(r.createdAt).toLocaleDateString()} {r.status === "failed" && "· failed"}
              </Button>
            ))}
          </div>
        </CardFooter>
      )}
    </Card>
  );
}
