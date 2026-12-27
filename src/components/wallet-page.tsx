"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AlertTriangle, ArrowRight, Check, Scale, ShieldAlert, Target as TargetIcon } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { AddressForm } from "@/components/address-form";
import { AgentsPanel, type AgentsInfo, type PublicTarget } from "@/components/agents";
import { stagger } from "@/components/motion";
import { ValueHistory } from "@/components/value-history";
import { WalletHoldings, getJson, type WalletState } from "@/components/wallet-holdings";
import { walletAlerts, type WalletAlert } from "@/lib/alerts";
import { driftOf, matchOf, planRebalance } from "@/lib/holdings";
import type { Market } from "@/lib/market";
import { movesOf } from "@/lib/moves";
import type { PaymentRequired } from "@/lib/x402";
import { cn } from "@/lib/utils";

const icons = { liquidation: ShieldAlert, concentration: AlertTriangle, drift: Scale } as const;
function AlertRow({ a, first }: { a: WalletAlert; first: boolean }) {
  const Icon = icons[a.kind];
  return (
    <li className={cn("rise flex items-start gap-4 rounded-xl border p-4", first ? "bg-card p-5" : "border-border", first && (a.severity === "high" ? "border-destructive/60" : "border-warning/50"))}>
      <Icon className={cn("mt-0.5 shrink-0", first ? "size-6" : "size-4", a.severity === "high" ? "text-destructive" : "text-warning")} aria-hidden="true" />
      <div className="min-w-0"><p className={cn("font-semibold", first && "text-lg tracking-tight")}><span className="sr-only">{a.severity === "high" ? "Urgent: " : "Warning: "}</span>{a.title}</p><p className="mt-0.5 text-sm leading-6 text-muted-foreground">{a.detail}</p></div>
    </li>
  );
}

export function WalletPage({ address, own, wallet, target, agents, signPayment, onTargetChanged, onConnect }: {
  address: string | null; own: boolean; wallet: WalletState; target: PublicTarget | null; agents: AgentsInfo;
  signPayment: (required: PaymentRequired) => Promise<string>; onTargetChanged: (message: string) => Promise<void>; onConnect: () => void;
}) {
  // Daily moves are an extra on top of the holdings, so a failed market read only hides them.
  const [market, setMarket] = useState<Market | null>(null), read = wallet.data?.readAt;
  useEffect(() => { if (read) getJson<Market>("market").then(setMarket).catch(() => {}); }, [read]);
  if (!address) return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6 py-10">
      <div><h1 className="page-title">Which wallet?</h1><p className="mt-3 leading-7 text-muted-foreground">Connect yours, or paste any address on Base to look at it read-only.</p></div>
      <AddressForm />
      <Button variant="outline" className="w-fit" onClick={onConnect}>Connect my wallet</Button>
    </div>
  );
  const s = wallet.data, alerts = s ? walletAlerts(s, target) : [];
  const plan = s && target && BigInt(s.strategyValue) > 0n ? planRebalance({ target: target.allocation, exposure: s.exposure, prices: s.prices }) : null;
  const hasRead = !!s && s.positions.length > 0;
  // An urgent alert always comes first; otherwise the value leads the page.
  const urgent = alerts.some((a) => a.severity === "high"), history = own && s?.history ? <ValueHistory days={s.history} /> : null;
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><h1 className="page-title">{own ? "My wallet" : "Wallet"}</h1><p className="mt-2 break-all font-mono text-xs text-muted-foreground">{address}</p></div>
        {!own && <Button variant="outline" asChild><Link href="/">Look at another address</Link></Button>}
      </div>
      {!own && <Alert><AlertTitle>Read-only view</AlertTitle><AlertDescription>Anyone can see these balances onchain. {target ? "Alerts use your saved target." : "Connect your own wallet to save a target and get alerts about it."}</AlertDescription></Alert>}
      {!urgent && history}
      {hasRead && (
        <section aria-label="What needs attention">
          {alerts.length ? <ul className="flex flex-col gap-2">{alerts.map((a, i) => <AlertRow key={a.id} a={a} first={i === 0} />)}</ul> : (
            <div className="rise flex items-center gap-3 rounded-xl border border-border bg-card p-5"><Check className="size-5 shrink-0 text-success" aria-hidden="true" /><div><p className="font-semibold">Nothing needs attention right now</p><p className="text-sm text-muted-foreground">No loan is near liquidation and no stock is over its limit{target ? ", and you are close to your target" : ""}.</p></div></div>
          )}
          <p className="mt-2 text-xs text-muted-foreground">Checked when you open or refresh this page, not in the background. Loan health on Morpho is estimated from NAV prices; the protocol uses its own.</p>
        </section>
      )}
      {urgent && history}
      {hasRead && (
        <Card className="rise" style={stagger(1)}><CardContent className="flex flex-wrap items-center justify-between gap-4 py-1">
          <div className="flex items-center gap-3"><TargetIcon className="size-5 shrink-0 text-ring" aria-hidden="true" />
            {target ? <div><p className="font-semibold">{target.name} {plan && <Badge variant={driftOf(plan) >= 500 ? "growth" : "conservative"}>{(matchOf(plan) / 100).toFixed(0)}% match</Badge>}</p><p className="text-sm text-muted-foreground">{plan?.trades.length ? `${plan.trades.length} trade${plan.trades.length === 1 ? "" : "s"} would bring this wallet closer.` : "No useful trade right now."}</p></div>
              : <div><p className="font-semibold">No target yet</p><p className="text-sm text-muted-foreground">Set one to see how far you are from the mix you want.</p></div>}
          </div>
          <Button asChild variant={target ? "outline" : "default"}><Link href="/target">{target ? "See the plan" : "Set a target"}<ArrowRight data-icon="inline-end" /></Link></Button>
        </CardContent></Card>
      )}
      <WalletHoldings {...wallet} moves={s && market ? movesOf(s.exposure, market) : null} />
      {own && <AgentsPanel info={agents} target={target} snapshot={s} signPayment={signPayment} onTargetChanged={onTargetChanged} />}
    </div>
  );
}
