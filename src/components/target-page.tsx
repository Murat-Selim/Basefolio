"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Check, Link2, LoaderCircle, Pencil, Plus, Sparkles, Trash2, X } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { PublicTarget } from "@/components/agents";
import { MixBar } from "@/components/discover";
import { tokenClass } from "@/components/motion";
import { PlanTrades, PlanWeights, Warnings, getJson, type WalletState } from "@/components/wallet-holdings";
import { STOCKS, tokenName } from "@/lib/assets";
import { limitsOf, personalize, validateAllocation, type Allocation, type Policy, type Risk, type Target, type Token } from "@/lib/domain";
import { matchOf, planRebalance } from "@/lib/holdings";
import { TEMPLATES, parseShare, policyFor, shareQuery } from "@/lib/templates";
import { cn } from "@/lib/utils";

export type Purchased = { strategyId: string; version: number; name: string };
type Draft = { name: string; source: Target["source"]; allocation: Allocation; policy: Policy };
export type TargetQuery = { template?: string; t?: string; risk?: string };

const blank = (): Draft => ({ name: "My target", source: "custom", policy: policyFor("Balanced"), allocation: [{ token: "USDC", bps: 4000 }, { token: "AAPLc", bps: 3000 }, { token: "METAc", bps: 3000 }] });
function fromQuery(q: TargetQuery): Draft | null {
  const t = TEMPLATES.find((x) => x.id === q.template);
  if (t) return { name: t.name, source: "template", allocation: t.allocation, policy: policyFor(t.risk) };
  const shared = parseShare(q.t, q.risk);
  return shared && { name: "Shared target", source: "shared", ...shared };
}

function Comparison({ allocation, wallet, connected }: { allocation: Allocation; wallet: WalletState; connected: boolean }) {
  const plan = wallet.data && BigInt(wallet.data.strategyValue) > 0n ? planRebalance({ target: allocation, exposure: wallet.data.exposure, prices: wallet.data.prices }) : null;
  return (
    <Card>
      <CardHeader><CardTitle>Your wallet against this target</CardTitle><CardDescription>{plan ? `${(matchOf(plan) / 100).toFixed(0)}% already matches. The mark on each bar is the target.` : "See how far you are and which trades would close the gap."}</CardDescription></CardHeader>
      <CardContent className="flex flex-col gap-5">
        {!connected ? <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">Connect your wallet to compare it with this target.</p>
          : wallet.error ? <Alert variant="destructive"><AlertTriangle /><AlertTitle>Your wallet could not be read</AlertTitle><AlertDescription>{wallet.error} <Button size="sm" variant="outline" onClick={() => wallet.load()}>Try again</Button></AlertDescription></Alert>
          : !wallet.data ? <Skeleton className="h-48" />
          : !plan ? <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">No USDC or stock tokens were found in your wallet on Base.</p>
          : <>
              <PlanWeights plan={plan} current />
              {plan.trades.length > 0 && <div className="flex flex-col gap-2"><h3 className="text-sm font-medium">Trades that would close the gap</h3><PlanTrades plan={plan} /><p className="text-xs leading-5 text-muted-foreground">Basefolio places no trades. Amounts use NAV prices; check the real price and size where you trade. <Link className="underline underline-offset-4" href="/">See trade costs</Link></p></div>}
              <Warnings items={plan.warnings} />
            </>}
      </CardContent>
    </Card>
  );
}

export function TargetPage({ target, purchases, query, signedIn, hasWallet, aiConfigured, wallet, onConnect, onChanged }: {
  target: PublicTarget | null; purchases: Purchased[]; query: TargetQuery; signedIn: boolean; hasWallet: boolean; aiConfigured: boolean;
  wallet: WalletState; onConnect: () => void; onChanged: (message: string) => Promise<void>;
}) {
  const badLink = !!query.t && !parseShare(query.t, query.risk);
  const [draft, setDraft] = useState<Draft | null>(() => fromQuery(query));
  const [busy, setBusy] = useState(""), [error, setError] = useState(badLink ? "This shared link is not a valid target. Start from a template instead." : "");
  const [prompt, setPrompt] = useState(""), [note, setNote] = useState(""), [copied, setCopied] = useState(false), [removing, setRemoving] = useState(false);
  // Following another template link while this page is open replaces the draft.
  const key = `${query.template ?? ""}|${query.t ?? ""}|${query.risk ?? ""}`;
  useEffect(() => { const next = fromQuery(query); if (next) setDraft(next); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const errors = useMemo(() => (draft ? validateAllocation(draft.allocation, draft.policy) : []), [draft]);
  const total = draft?.allocation.reduce((s, a) => s + (Number.isFinite(a.bps) ? a.bps : 0), 0) ?? 0;

  async function act(name: string, work: () => Promise<void>) { setBusy(name); setError(""); try { await work(); } catch (e) { setError((e as Error).message); } finally { setBusy(""); } }
  const edit = (next: Partial<Draft>) => setDraft((d) => d && { ...d, ...next });
  const weight = (token: Token, bps: number) => edit({ allocation: draft!.allocation.map((a) => (a.token === token ? { token, bps } : a)) });
  const close = () => { setDraft(null); setNote(""); if (location.search) history.replaceState(null, "", "/target"); };
  const save = () => act("save", async () => {
    await getJson("target", draft!);
    close();
    await onChanged("Your target is saved. Nothing was traded.");
  });

  if (!draft && target) {
    const limits = limitsOf(target.policy);
    return (
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div><h1 className="page-title">{target.name}</h1><p className="mt-2 text-sm text-muted-foreground">At least {limits.floor / 100}% cash, at most {limits.cap / 100}% per stock · saved {new Date(target.updatedAt).toLocaleDateString()}</p></div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setDraft({ name: target.name, source: target.source, allocation: target.allocation, policy: target.policy })}><Pencil data-icon="inline-start" />Edit</Button>
            <Button variant="outline" onClick={() => act("share", async () => {
              try { await navigator.clipboard.writeText(`${location.origin}/target?${shareQuery(target.allocation, target.policy.risk)}`); } catch { throw new Error("The link could not be copied. Allow clipboard access and try again."); }
              setCopied(true); setTimeout(() => setCopied(false), 2500);
            })}>{copied ? <Check data-icon="inline-start" /> : <Link2 data-icon="inline-start" />}{copied ? "Link copied" : "Copy share link"}</Button>
            {removing ? <><Button variant="destructive" disabled={!!busy} onClick={() => act("remove", async () => { await getJson("target/remove", {}); setRemoving(false); await onChanged("Your target was removed."); })}>Remove it</Button><Button variant="ghost" onClick={() => setRemoving(false)}>Keep it</Button></>
              : <Button variant="ghost" onClick={() => setRemoving(true)}><Trash2 data-icon="inline-start" />Remove</Button>}
          </div>
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <Card><CardHeader><CardTitle>Target mix</CardTitle><CardDescription>The share link holds only these weights, never your wallet.</CardDescription></CardHeader><CardContent className="flex flex-col gap-4"><MixBar allocation={target.allocation} />
            <ul className="flex flex-col gap-2.5 text-sm">{target.allocation.map((a) => <li key={a.token} className="flex justify-between gap-3"><span className="flex items-center gap-2"><span className={cn("size-2.5 rounded-full", tokenClass(a.token))} />{a.token === "USDC" ? "Cash (USDC)" : tokenName(a.token)}</span><span className="metric-value">{a.bps / 100}%</span></li>)}</ul></CardContent></Card>
          <Comparison allocation={target.allocation} wallet={wallet} connected={hasWallet} />
        </div>
      </div>
    );
  }

  if (!draft) return (
    <div className="flex flex-col gap-8">
      <div><h1 className="page-title">What mix do you want?</h1><p className="mt-3 max-w-2xl leading-7 text-muted-foreground">Pick a starting point. You can change every weight before saving, and Basefolio will show how far your wallet is from it.</p></div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {TEMPLATES.map((t) => <button key={t.id} type="button" onClick={() => setDraft(fromQuery({ template: t.id }))} className="lift flex flex-col gap-3 rounded-xl border border-border bg-card p-5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"><span className="font-semibold">{t.name}</span><span className="text-sm leading-6 text-muted-foreground">{t.idea}</span><span className="mt-auto block w-full"><MixBar allocation={t.allocation} /></span></button>)}
      </div>
      <Button variant="outline" className="w-fit" onClick={() => setDraft(blank())}><Plus data-icon="inline-start" />Set the weights myself</Button>
      {purchases.length > 0 && <section aria-label="Strategies you bought"><h2 className="font-semibold">Strategies you bought earlier</h2><p className="mb-3 mt-1 text-sm text-muted-foreground">The marketplace is closed, but what you paid for stays yours.</p><div className="flex flex-wrap gap-2">{purchases.map((p) => <Button key={`${p.strategyId}:${p.version}`} variant="outline" disabled={!!busy} onClick={() => act("bought", async () => {
        const r = await getJson<{ name: string; risk: Risk; version: { allocation: Allocation; rules: string } }>(`purchases/${encodeURIComponent(p.strategyId)}/${p.version}`);
        setDraft({ name: r.name.slice(0, 60), source: "purchase", allocation: r.version.allocation, policy: policyFor(r.risk) }); setNote(`Creator's rules: ${r.version.rules}`);
      })}>{p.name} v{p.version}</Button>)}</div></section>}
    </div>
  );

  const unused = STOCKS.filter((s) => !draft.allocation.some((a) => a.token === s.token)), limits = limitsOf(draft.policy);
  return (
    <div className="flex flex-col gap-6">
      <div><h1 className="page-title">{target ? "Change your target" : "Set your target"}</h1><p className="mt-3 text-muted-foreground">{target ? `Saving replaces "${target.name}".` : "Saving stores the weights only. Nothing is traded."}</p></div>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Card><CardContent className="py-1"><FieldGroup>
          <Field><FieldLabel htmlFor="target-name">Name</FieldLabel><Input id="target-name" maxLength={60} value={draft.name} onChange={(e) => edit({ name: e.target.value })} /></Field>
          <Field><FieldLabel>Risk level</FieldLabel>
            <ToggleGroup type="single" spacing={2} value={draft.policy.risk} aria-label="Risk level" onValueChange={(v) => v && edit({ policy: policyFor(v as Risk) })}><ToggleGroupItem value="Conservative">Cautious</ToggleGroupItem><ToggleGroupItem value="Balanced">Balanced</ToggleGroupItem><ToggleGroupItem value="Growth">Growth</ToggleGroupItem></ToggleGroup>
            <FieldDescription>At least {limits.floor / 100}% cash and at most {limits.cap / 100}% per stock.</FieldDescription>
          </Field>
          {aiConfigured && signedIn && <Field><FieldLabel htmlFor="target-prompt">Describe it instead</FieldLabel><Textarea id="target-prompt" maxLength={2000} placeholder="Mostly large tech, a third in cash, nothing above 20%" value={prompt} onChange={(e) => setPrompt(e.target.value)} />
            <Button type="button" variant="outline" className="w-fit" disabled={!!busy || prompt.trim().length < 5} onClick={() => act("ai", async () => { const r = await getJson<{ allocation: Allocation; explanation: string }>("target/draft", { prompt, policy: draft.policy }); edit({ allocation: r.allocation, source: "ai" }); setNote(r.explanation); })}>{busy === "ai" ? <LoaderCircle className="animate-spin" data-icon="inline-start" /> : <Sparkles data-icon="inline-start" />}Draft weights</Button></Field>}
          {note && <p className="text-sm leading-6 text-muted-foreground">{note}</p>}
          <fieldset className="flex flex-col gap-3"><legend className="mb-3 text-sm font-medium">Weights</legend>
            <MixBar allocation={draft.allocation} />
            {draft.allocation.map((a) => (
              <div key={a.token} className="grid grid-cols-[1fr_6.5rem_2rem] items-center gap-2">
                <label htmlFor={`w-${a.token}`} className="flex min-w-0 items-center gap-2 text-sm"><span className={cn("size-2.5 shrink-0 rounded-full", tokenClass(a.token))} /><span className="truncate">{a.token === "USDC" ? "Cash (USDC)" : tokenName(a.token)}</span></label>
                <div className="relative"><Input id={`w-${a.token}`} type="number" inputMode="decimal" min={0} max={100} step={1} className="pr-7 text-right" value={a.bps / 100} onChange={(e) => weight(a.token, Math.max(0, Math.min(10000, Math.round(Number(e.target.value) * 100))))} /><span className="pointer-events-none absolute inset-y-0 right-2.5 grid place-items-center text-xs text-muted-foreground">%</span></div>
                {a.token === "USDC" ? <span /> : <Button type="button" size="icon-sm" variant="ghost" aria-label={`Remove ${tokenName(a.token)}`} onClick={() => edit({ allocation: draft.allocation.filter((x) => x.token !== a.token) })}><X /></Button>}
              </div>
            ))}
            {unused.length > 0 && <NativeSelect aria-label="Add a stock" value="" onChange={(e) => e.target.value && edit({ allocation: [...draft.allocation, { token: e.target.value as Token, bps: 0 }] })}><NativeSelectOption value="">Add a stock…</NativeSelectOption>{unused.map((s) => <NativeSelectOption key={s.token} value={s.token}>{s.name} ({s.token})</NativeSelectOption>)}</NativeSelect>}
            <p className="flex items-center justify-between text-sm"><span>Total</span><Badge variant={total === 10000 ? "conservative" : "destructive"}>{total / 100}%</Badge></p>
          </fieldset>
          {errors.length > 0 && <Alert><AlertTriangle /><AlertTitle>Not ready to save</AlertTitle><AlertDescription><ul className="list-disc pl-4">{errors.map((x) => <li key={x}>{x}</li>)}</ul>{draft.allocation.some((a) => a.token !== "USDC" && a.bps > 0) && <Button size="sm" variant="outline" className="mt-2" onClick={() => edit({ allocation: personalize(draft.allocation, draft.policy) })}>Fit to these limits</Button>}</AlertDescription></Alert>}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex flex-wrap gap-2">
            {signedIn ? <Button disabled={!!busy || errors.length > 0 || draft.name.trim().length < 2} onClick={save}>{busy === "save" ? <LoaderCircle className="animate-spin" data-icon="inline-start" /> : <Check data-icon="inline-start" />}{target ? "Replace my target" : "Save my target"}</Button> : <Button onClick={onConnect}>Connect wallet to save</Button>}
            <Button variant="ghost" onClick={close}>Cancel</Button>
          </div>
        </FieldGroup></CardContent></Card>
        {errors.length ? <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">The comparison appears when the weights are valid.</p> : <Comparison allocation={draft.allocation} wallet={wallet} connected={hasWallet} />}
      </div>
    </div>
  );
}
