"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, ArrowRight, ExternalLink, Landmark, ShieldCheck, Waves } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { AddressForm } from "@/components/address-form";
import { MovePct, sessionDay } from "@/components/move";
import { stagger, tokenClass, tokenVar } from "@/components/motion";
import { getJson, usd } from "@/components/wallet-holdings";
import { STOCKS, tokenName, type StockAsset } from "@/lib/assets";
import type { WalletSnapshot } from "@/lib/holdings";
import { venuesOf, type Market, type MarketStock } from "@/lib/market";
import { moveBps } from "@/lib/moves";
import { NETWORKS } from "@/lib/network";
import { TEMPLATES } from "@/lib/templates";
import { cn } from "@/lib/utils";

const riskBadge = { Conservative: "conservative", Balanced: "balanced", Growth: "growth" } as const;
const riskLabel = { Conservative: "Cautious", Balanced: "Balanced", Growth: "Growth" } as const;
const price = (usd8: string) => (Number(usd8) / 1e8).toLocaleString("en-US", { style: "currency", currency: "USD" });
// Opens Uniswap on Base with USDC -> stock filled in (checked 2026-12-27; Aero's new app ignores token links).
const swapUrl = (s: StockAsset) => `https://app.uniswap.org/swap?chain=base&inputCurrency=${NETWORKS.mainnet.usdc}&outputCurrency=${s.baseMainnet}`;
const ticker = (t: string) => t.replace(/c$/, "");

export function TokenTile({ token }: { token: string }) {
  return <span className={cn("token-tile", tokenClass(token))} aria-hidden="true">{ticker(token)}</span>;
}
export function MixBar({ allocation }: { allocation: { token: string; bps: number }[] }) {
  return <div className="allocation-bar" aria-hidden="true">{allocation.map((a) => <div key={a.token} className={tokenClass(a.token)} style={{ width: `${a.bps / 100}%` }} />)}</div>;
}
function SectionHead({ title, children, action }: { title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
      <div><h2 className="text-2xl font-bold tracking-tight">{title}</h2>{children && <p className="mt-1.5 max-w-2xl text-sm leading-6 text-muted-foreground">{children}</p>}</div>
      {action}
    </div>
  );
}

function StockCard({ stock, data, index, onOpen }: { stock: StockAsset; data?: MarketStock; index: number; onOpen: () => void }) {
  const move = data ? moveBps(data.usd8, data.previousUsd8) : null;
  return (
    <button type="button" onClick={onOpen} className="stock-card rise lift flex flex-col gap-4 rounded-xl border border-border bg-card p-4" style={{ ...stagger(index), ["--tone" as string]: tokenVar(stock.token) }}>
      <span className="flex items-center gap-3">
        <TokenTile token={stock.token} />
        <span className="min-w-0"><span className="block truncate font-semibold">{stock.name}</span><span className="block text-xs text-muted-foreground">{stock.token}</span></span>
      </span>
      {data ? <span className="flex flex-col gap-x-2 sm:flex-row sm:flex-wrap sm:items-baseline sm:justify-between"><span className="metric-value text-xl">{data.usd8 ? price(data.usd8) : "—"}</span>{move !== null && <MovePct bps={move} className="text-xs" />}</span> : <Skeleton className="h-7 w-24" />}
    </button>
  );
}

function StockDialog({ stock, data, day, held, onClose }: { stock: StockAsset | null; data?: MarketStock; day?: string | null; held?: string; onClose: () => void }) {
  const move = data ? moveBps(data.usd8, data.previousUsd8) : null;
  const buyCost = data?.buyCostBps ?? null, inTemplates = stock ? TEMPLATES.filter((t) => t.allocation.some((a) => a.token === stock.token)) : [];
  return (
    <Dialog open={!!stock} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        {stock && (
          <>
            <DialogHeader>
              <div className="flex items-center gap-3"><TokenTile token={stock.token} /><div className="flex flex-col gap-1.5"><DialogTitle className="text-lg">{stock.name}</DialogTitle><DialogDescription>{stock.token} · tokenized stock on Base</DialogDescription></div></div>
            </DialogHeader>
            <dl className="divide-y divide-border rounded-lg border border-border text-sm [&>div]:flex [&>div]:justify-between [&>div]:gap-4 [&>div]:px-3 [&>div]:py-2.5 [&_dd]:text-right [&_dt]:text-muted-foreground">
              <div><dt>NAV price</dt><dd>{data?.usd8 ? price(data.usd8) : "not available"}{data?.updatedAt && <span className="block text-xs text-muted-foreground">updated {new Date(data.updatedAt * 1000).toLocaleString()}</span>}</dd></div>
              {move !== null && day && <div><dt>Change on {sessionDay(day)}</dt><dd><MovePct bps={move} /><span className="block text-xs text-muted-foreground">from {price(data!.previousUsd8!)} at the previous close</span></dd></div>}
              {held && <div><dt>You hold</dt><dd>{usd(held)}</dd></div>}
            </dl>
            <Button asChild size="lg"><a href={swapUrl(stock)} target="_blank" rel="noreferrer">Swap on Uniswap <ExternalLink data-icon="inline-end" /></a></Button>
            <p className="text-xs leading-5 text-muted-foreground">{buyCost !== null && buyCost > 200 && <span className="text-warning">Buying $1,000 costs about {(buyCost / 100).toFixed(0)}% over the NAV price on Aerodrome right now; Uniswap may differ. </span>}Opens a separate site with {stock.token} selected. Compare its price with the NAV price before you confirm.</p>
            {inTemplates.length > 0 && (
              <div className="flex flex-col gap-2 text-sm"><h3 className="font-medium">Ready-made targets with {stock.name}</h3>
                <div className="flex flex-wrap gap-2">{inTemplates.map((t) => <Button key={t.id} asChild size="sm" variant="outline"><Link href={`/target?template=${t.id}`}>{t.name}</Link></Button>)}</div>
              </div>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

const uses = [
  { name: "Provide liquidity", where: "Aerodrome", icon: Waves, href: "https://aerodrome.finance", count: STOCKS.filter((s) => venuesOf(s.token).pools.length).length, text: "Pair a stock with USDC in a pool and earn trading fees.", risk: "When the price moves, you end up with more of the asset that fell. Outside its range a position earns nothing." },
  { name: "Borrow USDC", where: "Morpho", icon: Landmark, href: "https://app.morpho.org", count: STOCKS.filter((s) => venuesOf(s.token).morpho).length, text: "Lock a stock as collateral and borrow USDC without selling it.", risk: "If the stock falls far enough, your collateral is liquidated, also at night or on weekends." },
  { name: "Supply and borrow", where: "Aave V4", icon: ShieldCheck, href: "https://aave.com", count: STOCKS.filter((s) => venuesOf(s.token).aave).length, text: "Use several stocks together as collateral in one account.", risk: "One health factor covers everything: a fall in one stock affects the whole position." },
];

export function Discover({ wallet, signedIn, onConnect }: { wallet: WalletSnapshot | null; signedIn: boolean; onConnect: () => void }) {
  const [market, setMarket] = useState<Market | null>(null), [failed, setFailed] = useState(""), [open, setOpen] = useState<StockAsset | null>(null);
  const load = useCallback(() => { setFailed(""); getJson<Market>("market").then(setMarket).catch((e) => setFailed((e as Error).message)); }, []);
  useEffect(load, [load]);
  const of = (t: string) => market?.stocks.find((s) => s.token === t);
  const exposure = (t: string) => { const e = wallet?.exposure.find((x) => x.asset === t); return e && BigInt(e.value) > 0n ? e.value : undefined; };
  return (
    <div className="flex flex-col gap-16">
      <section className="hero-panel rise rounded-3xl border border-border px-6 py-10 md:px-12 md:py-16">
        <h1 className="page-title max-w-3xl">Your stocks on Base, with the pools and loans behind them.</h1>
        <p className="mt-4 max-w-2xl leading-7 text-muted-foreground">Paste a wallet address to see what it really holds, how close its loans are to liquidation and which stock weighs too much. No signature, nothing to install.</p>
        <div className="mt-8 max-w-2xl"><AddressForm /></div>
        <p className="mt-4 text-sm text-muted-foreground">
          {signedIn ? <Link className="inline-flex items-center gap-1 font-medium text-foreground underline-offset-4 hover:underline" href="/wallet">Open my wallet <ArrowRight className="size-4" aria-hidden="true" /></Link>
            : <>Want to save a target? <button type="button" className="font-medium text-foreground underline underline-offset-4" onClick={onConnect}>Connect your wallet</button></>}
        </p>
      </section>

      <section aria-label="Stocks">
        <SectionHead title="Ten stocks you can hold on Base" />
        {failed && <Alert variant="destructive" className="mb-4"><AlertTriangle /><AlertTitle>Prices could not be loaded</AlertTitle><AlertDescription>{failed} <Button size="sm" variant="outline" onClick={load}>Try again</Button></AlertDescription></Alert>}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
          {STOCKS.map((s, i) => <StockCard key={s.token} stock={s} index={i} data={of(s.token) ?? (failed ? { token: s.token, usd8: null, previousUsd8: null, updatedAt: null, stale: false, buyCostBps: null, sellCostBps: null, liquidity: "unknown" } : undefined)} onOpen={() => setOpen(s)} />)}
        </div>
      </section>

      <section aria-label="Ready-made targets">
        <SectionHead title="Start from a ready-made target">Free mixes you can adjust. A target only tells you how far your wallet is from it; nothing is bought for you.</SectionHead>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {TEMPLATES.map((t, i) => {
            const stocks = t.allocation.filter((a) => a.token !== "USDC"), top = stocks.reduce((m, a) => (a.bps > m.bps ? a : m)), equal = stocks.every((a) => a.bps === top.bps);
            const thin = stocks.filter((a) => of(a.token)?.liquidity === "thin");
            return (
              <article key={t.id} className="rise lift flex flex-col gap-4 rounded-xl border border-border bg-card p-5" style={stagger(i)}>
                <div className="flex items-start justify-between gap-3"><h3 className="text-lg font-semibold tracking-tight">{t.name}</h3><Badge variant={riskBadge[t.risk]}>{riskLabel[t.risk]}</Badge></div>
                <p className="text-sm leading-6 text-muted-foreground">{t.idea}</p>
                <MixBar allocation={t.allocation} />
                <ul className="flex flex-wrap gap-x-3 gap-y-1.5 text-xs">{t.allocation.map((a) => <li key={a.token} className="inline-flex items-center gap-1.5"><span className={cn("size-2 rounded-full", tokenClass(a.token))} />{a.token === "USDC" ? "Cash" : tokenName(a.token)} <span className="text-muted-foreground">{a.bps / 100}%</span></li>)}</ul>
                <p className="text-xs text-muted-foreground">Largest stock: {equal ? `${top.bps / 100}% each` : `${tokenName(top.token)}, ${top.bps / 100}%`}{thin.length > 0 && <span className="mt-1 block text-warning">Costly to trade now: {thin.map((a) => tokenName(a.token)).join(", ")}</span>}</p>
                <Button asChild variant="outline" className="mt-auto w-fit"><Link href={`/target?template=${t.id}`}>Use as my target</Link></Button>
              </article>
            );
          })}
        </div>
      </section>

      <section aria-label="Put stocks to use">
        <SectionHead title="Put a stock to use">Basefolio reads these positions but never opens or moves them. Know the main risk first.</SectionHead>
        <div className="grid gap-4 lg:grid-cols-3">
          {uses.map((u, i) => (
            <article key={u.where} className="rise flex flex-col gap-3 rounded-xl border border-border bg-card p-5" style={stagger(i)}>
              <div className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-lg bg-primary/15 text-ring"><u.icon className="size-5" aria-hidden="true" /></span><div><h3 className="font-semibold">{u.name}</h3><p className="text-xs text-muted-foreground">{u.where} · {u.count} of {STOCKS.length} stocks</p></div></div>
              <p className="text-sm leading-6">{u.text}</p>
              <p className="flex gap-2 text-sm leading-6 text-muted-foreground"><AlertTriangle className="mt-1 size-4 shrink-0 text-warning" aria-hidden="true" />{u.risk}</p>
              <a className="mt-auto inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline" href={u.href} target="_blank" rel="noreferrer">Visit {u.where} <ExternalLink className="size-3" aria-hidden="true" /></a>
            </article>
          ))}
        </div>
        <p className="mt-6 text-xs leading-5 text-muted-foreground">These tokens are offered only in eligible countries outside the US. Prices, targets and reports are information, not investment advice.</p>
      </section>
      <StockDialog stock={open} data={open ? of(open.token) : undefined} day={market?.day} held={open ? exposure(open.token) : undefined} onClose={() => setOpen(null)} />
    </div>
  );
}
