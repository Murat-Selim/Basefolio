"use client";
import { useEffect, useState } from "react";
import { formatUnits } from "viem";
import { AlertTriangle, ArrowUpRight, Bot, Check, Link2, LoaderCircle, RefreshCw, Scale, Unlink } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { AnimatedNumber, stagger, tokenClass } from "@/components/motion";
import { PlanTrades, PlanWeights, Warnings, getJson, money, qty, toNum, usd, type LinkedSleeve, type WalletData } from "@/components/wallet-holdings";
import { cn } from "@/lib/utils";
import type { Allocation, Policy } from "@/lib/domain";
import type { RebalancePlan } from "@/lib/holdings";
import { matchOf, type Proposal, type ValuedAmount } from "@/lib/sleeves";

// Links a copied strategy to a real part of the wallet. Bookkeeping only: nothing is traded here.
interface Preview {
  allocation: Allocation; free: ValuedAmount[]; proposal: Proposal; short: boolean; plan: RebalancePlan;
  replaces: { version: number; value: string } | null;
}

// Plan summaries about pools and debt do not apply to a linked part, which holds wallet tokens only.
const planNotes = (plan: RebalancePlan) => plan.warnings.filter((w) => !/within \$1|No wallet trade can close|No USDC or stock value/.test(w));

export function LinkToWallet({ strategyId, version, policy, initialAmount, onLinked }: {
  strategyId: string; version: number; policy: Policy; initialAmount?: string; onLinked: () => Promise<void> | void;
}) {
  const [amount, setAmount] = useState(initialAmount ?? "100"), [tokens, setTokens] = useState<string[] | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  // Any change to the inputs makes the shown preview out of date.
  useEffect(() => { setPreview(null); setTokens(null); setError(""); }, [strategyId, version, policy]);
  const body = (chosen: string[] | null) => ({ strategyId, version, policy, amount, ...(chosen ? { tokens: chosen } : {}) });
  async function act(work: () => Promise<void>) {
    setBusy(true); setError("");
    try { await work(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  const load = (chosen: string[] | null) => act(async () => setPreview(await getJson<Preview>("sleeves/preview", body(chosen))));
  const targets = preview?.allocation.map((a) => a.token as string) ?? [];
  const stocks = preview?.free.filter((f) => f.asset !== "USDC" && f.asset !== "WETH") ?? [];
  const chosen = tokens ?? stocks.map((s) => s.asset as string).filter((t) => targets.includes(t));
  return (
    <section className="flex flex-col gap-4 rounded-xl border border-primary/40 bg-primary/5 p-4" aria-label="Link to my wallet">
      <div>
        <p className="flex items-center gap-2 text-sm font-medium"><Link2 className="size-4 text-primary" aria-hidden="true" />Link to my wallet</p>
        <p className="text-xs leading-5 text-muted-foreground">
          Choose how much of your wallet follows this strategy. Stocks you already hold count first, so you only trade the difference. The tokens stay in your wallet and Basefolio places no trades.
        </p>
      </div>
      <Field>
        <FieldLabel htmlFor="link-amount">Amount that follows this strategy (USDC value)</FieldLabel>
        <Input id="link-amount" inputMode="decimal" value={amount} onChange={(e) => { setAmount(e.target.value); setPreview(null); }} />
        <FieldDescription>At least 10 USDC. Only free wallet balances are used; pools and lending are left alone.</FieldDescription>
      </Field>
      <Button variant="outline" disabled={busy} onClick={() => load(tokens)}>
        {busy ? <LoaderCircle className="animate-spin" data-icon="inline-start" /> : <Scale data-icon="inline-start" />}
        {busy ? "Reading wallet…" : "Match with my wallet"}
      </Button>
      {error && <Alert variant="destructive"><AlertTriangle /><AlertTitle>Not linked</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>}
      {preview && (
        <>
          {stocks.length > 0 && (
            <div className="flex flex-col gap-2">
              <p className="text-xs font-medium">Which of your stocks may be used?</p>
              <ToggleGroup type="multiple" className="flex-wrap" spacing={2} value={chosen} disabled={busy} aria-label="Stocks that may be used" onValueChange={(v) => { setTokens(v); load(v); }}>
                {stocks.map((s) => <ToggleGroupItem key={s.asset} value={s.asset}>{chosen.includes(s.asset) && <Check aria-hidden="true" />}{s.asset} · {usd(s.value)}</ToggleGroupItem>)}
              </ToggleGroup>
              <p className="text-[11px] text-muted-foreground">Stocks outside the strategy, or above their target, are used only when your free USDC does not cover the amount.</p>
            </div>
          )}
          <div className="flex flex-col gap-2">
            <p className="text-xs font-medium">From your wallet</p>
            {preview.proposal.holdings.length > 0 ? <Holdings items={preview.proposal.holdings} /> : <p className="text-xs text-muted-foreground">No free tokens were found for this amount.</p>}
          </div>
          {preview.short ? (
            <Alert variant="destructive">
              <AlertTriangle />
              <AlertTitle>{usd(preview.proposal.shortfall)} missing</AlertTitle>
              <AlertDescription>The chosen tokens and your free USDC add up to {usd(preview.proposal.value)}. Lower the amount or choose more tokens.</AlertDescription>
            </Alert>
          ) : (
            <>
              <div className="flex flex-col gap-2">
                <p className="text-xs font-medium">{preview.plan.trades.length ? "Trades needed to match the strategy" : matchOf(preview.plan) >= 9500 ? "Already matches the strategy" : "No trade can be planned right now"}</p>
                <PlanTrades plan={preview.plan} />
              </div>
              <PlanWeights plan={preview.plan} />
              {preview.replaces && <p className="text-xs text-muted-foreground">This replaces your current link to this strategy (v{preview.replaces.version}, {usd(preview.replaces.value)}).</p>}
              <Button disabled={busy} onClick={() => act(async () => { await getJson("sleeves", { ...body(chosen), approved: true }); await onLinked(); })}>
                <Link2 data-icon="inline-start" />
                {preview.replaces ? "Update link" : "Link to my wallet"}
              </Button>
            </>
          )}
          <Warnings items={[...preview.proposal.warnings, ...planNotes(preview.plan)]} />
        </>
      )}
    </section>
  );
}

function Holdings({ items }: { items: ValuedAmount[] }) {
  return (
    <ul className="flex flex-wrap gap-2">
      {items.map((h) => (
        <li key={h.asset} className="flex items-center gap-1.5 rounded-lg border border-border bg-background/60 px-2 py-1 text-xs">
          <span className={cn("size-1.5 rounded-full", tokenClass(h.asset))} />{qty(h.asset, h.units)} {h.asset}<span className="font-mono text-muted-foreground">{usd(h.value)}</span>
        </li>
      ))}
    </ul>
  );
}

function SleeveCard({ s, index, owned, onOpen, onAgent, onUnlink }: {
  s: LinkedSleeve; index: number; owned: (version: number) => boolean;
  onOpen: (s: LinkedSleeve, version: number) => void; onAgent: (s: LinkedSleeve) => void; onUnlink: (s: LinkedSleeve) => Promise<void>;
}) {
  const [showPlan, setShowPlan] = useState(false), [confirm, setConfirm] = useState(false), [busy, setBusy] = useState(false);
  const newer = s.latestVersion > s.version, trades = s.plan.trades.length;
  return (
    <Card className="rise" style={stagger(index)}>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">{s.name}<Badge variant="outline">v{s.version}</Badge></CardTitle>
        <CardDescription>{s.policy.risk} limits · linked {new Date(s.updatedAt).toLocaleDateString()}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3">
          <div><p className="text-[11px] text-muted-foreground">Value in your wallet</p><AnimatedNumber className="text-xl" value={toNum(s.value)} format={money} /></div>
          <div>
            <p className="text-[11px] text-muted-foreground">Match with strategy</p>
            <AnimatedNumber className={cn("text-xl", s.matchBps >= 9500 && "text-success")} value={s.matchBps / 100} format={(n) => `${n.toFixed(0)}%`} />
          </div>
        </div>
        {newer && (
          <Alert>
            <ArrowUpRight />
            <AlertTitle>Version {s.latestVersion} is out</AlertTitle>
            <AlertDescription>
              <div className="flex flex-col items-start gap-2">
                <p>{owned(s.latestVersion) ? "You own it. Review it and update this link." : "It is a separate purchase. Your link stays on the current version until you change it."}</p>
                <Button size="sm" variant="outline" onClick={() => onOpen(s, s.latestVersion)}>Review v{s.latestVersion}</Button>
              </div>
            </AlertDescription>
          </Alert>
        )}
        {s.missing.length > 0 && (
          <Alert>
            <AlertTriangle />
            <AlertTitle>Tokens left your wallet</AlertTitle>
            <AlertDescription>{s.missing.map((m) => `${qty(m.asset, m.units)} ${m.asset}`).join(", ")} is no longer there, so this part of your wallet is smaller. Match again to update it.</AlertDescription>
          </Alert>
        )}
        <PlanWeights plan={s.plan} current />
        {trades > 0 ? (
          <div className="flex flex-col gap-2">
            <Button size="sm" variant="ghost" className="self-start" aria-expanded={showPlan} onClick={() => setShowPlan(!showPlan)}>
              <Scale data-icon="inline-start" />{showPlan ? "Hide" : "Show"} {trades} trade{trades === 1 ? "" : "s"} to match
            </Button>
            {showPlan && <><PlanTrades plan={s.plan} /><p className="text-xs leading-5 text-muted-foreground">Basefolio places no trades. If you trade elsewhere, match again afterwards so this link counts the new tokens. Amounts use NAV prices; stock pools are thin, so check the price impact first.</p></>}
          </div>
        ) : null}
        <Warnings items={planNotes(s.plan)} />
      </CardContent>
      <CardFooter className="flex flex-wrap gap-2">
        {confirm ? (
          <>
            <span className="text-xs text-muted-foreground">Your tokens stay where they are.</span>
            <Button size="sm" variant="destructive" disabled={busy} onClick={async () => { setBusy(true); try { await onUnlink(s); } finally { setBusy(false); } }}>Unlink strategy</Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>Keep</Button>
          </>
        ) : (
          <>
            <Button size="sm" variant="outline" onClick={() => onOpen(s, s.version)}><RefreshCw data-icon="inline-start" />Match again</Button>
            <Button size="sm" variant="outline" onClick={() => onAgent(s)}><Bot data-icon="inline-start" />Agents</Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirm(true)}><Unlink data-icon="inline-start" />Unlink</Button>
          </>
        )}
      </CardFooter>
    </Card>
  );
}

export function LinkedStrategies({ wallet, unlinked, owned, onOpen, onLink, onAgent, onChanged }: {
  wallet: WalletData; unlinked: { strategyId: string; version: number; name: string }[];
  owned: (strategyId: string, version: number) => boolean;
  onOpen: (s: LinkedSleeve, version: number) => void; onLink: (strategyId: string, version: number) => void;
  onAgent: (s: LinkedSleeve) => void; onChanged: () => Promise<void>;
}) {
  const [error, setError] = useState("");
  const linked = wallet.sleeves.reduce((n, s) => n + BigInt(s.value), 0n), free = wallet.free.reduce((n, f) => n + BigInt(f.value), 0n);
  return (
    <section className="mb-8 flex flex-col gap-4" aria-labelledby="linked-title">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id="linked-title" className="text-lg font-semibold">Strategies in my wallet</h2>
        <p className="text-sm text-muted-foreground">Following strategies <span className="font-mono text-foreground">{usd(linked)}</span> · Free in wallet <span className="font-mono text-foreground">{usd(free)}</span></p>
      </div>
      {error && <Alert variant="destructive"><AlertTriangle /><AlertTitle>Not changed</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>}
      {wallet.sleeves.length > 0 && (
        <div className="grid items-start gap-5 md:grid-cols-2 xl:grid-cols-3">
          {wallet.sleeves.map((s, i) => (
            <SleeveCard key={s.id} s={s} index={i} owned={(v) => owned(s.strategyId, v)} onOpen={onOpen} onAgent={onAgent}
              onUnlink={async (x) => { setError(""); try { await getJson(`sleeves/${x.id}/unlink`, {}); await onChanged(); } catch (e) { setError((e as Error).message); } }} />
          ))}
        </div>
      )}
      {unlinked.length > 0 && (
        <ul className="flex flex-col gap-2" aria-label="Copied strategies that are not linked">
          {unlinked.map((u) => (
            <li key={u.strategyId} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-border px-4 py-3">
              <span className="text-sm"><span className="font-medium">{u.name}</span> <span className="text-muted-foreground">v{u.version} · copied, not linked to your wallet yet</span></span>
              <Button size="sm" onClick={() => onLink(u.strategyId, u.version)}><Link2 data-icon="inline-start" />Link to my wallet</Button>
            </li>
          ))}
        </ul>
      )}
      {!wallet.sleeves.length && !unlinked.length && (
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon"><Link2 /></EmptyMedia>
            <EmptyTitle>No strategy follows your wallet yet</EmptyTitle>
            <EmptyDescription>Copy a strategy on Discover, then choose how much of your wallet follows it.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
    </section>
  );
}
export const amountText = (v: string) => { const cents = BigInt(v) / 10_000n; return formatUnits(cents, 2); };
