"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, ArrowRight, ExternalLink, Landmark, ShieldCheck, Waves } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { AddressForm } from "@/components/address-form";
import { stagger, tokenClass, tokenVar } from "@/components/motion";
import { getJson, usd } from "@/components/wallet-holdings";
import { STOCKS, tokenName, type StockAsset } from "@/lib/assets";
import type { WalletSnapshot } from "@/lib/holdings";
import { venuesOf, type LiquidityLevel, type Market, type MarketStock } from "@/lib/market";
import { TEMPLATES } from "@/lib/templates";
import { cn } from "@/lib/utils";

const riskBadge = { Conservative: "conservative", Balanced: "balanced", Growth: "growth" } as const;
const riskLabel = { Conservative: "Cautious", Balanced: "Balanced", Growth: "Growth" } as const;
const levels: Record<LiquidityLevel, { label: string; badge: "conservative" | "growth" | "destructive" | "secondary" }> = {
  good: { label: "Easy to trade", badge: "conservative" }, limited: { label: "Limited", badge: "growth" },
  thin: { label: "Costly to trade", badge: "destructive" }, unknown: { label: "Not measured", badge: "secondary" },
};
const price = (usd8: string) => (Number(usd8) / 1e8).toLocaleString("en-US", { style: "currency", currency: "USD" });
const cost = (bps: number | null) => (bps === null ? "not available" : bps <= 0 ? "no cost against NAV" : `about ${(bps / 100).toFixed(1)}% ($${(bps / 10).toFixed(0)})`);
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

function StockCard({ stock, data, held, index, onOpen }: { stock: StockAsset; data?: MarketStock; held?: number; index: number; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className="stock-card rise lift flex flex-col gap-4 rounded-xl border border-border bg-card p-4" style={{ ...stagger(index), ["--tone" as string]: tokenVar(stock.token) }}>
      <span className="flex items-center gap-3">
        <TokenTile token={stock.token} />
        <span className="min-w-0"><span className="block truncate font-semibold">{stock.name}</span><span className="block text-xs text-muted-foreground">{stock.token}</span></span>
      </span>
      {data ? <span className="metric-value text-xl">{data.usd8 ? price(data.usd8) : "—"}</span> : <Skeleton className="h-7 w-24" />}
      <span className="mt-auto flex flex-wrap items-center gap-1.5">
        {data ? <Badge variant={levels[data.liquidity].badge}>{levels[data.liquidity].label}</Badge> : <Skeleton className="h-5 w-20" />}
        {data?.stale && <Badge variant="secondary">Old price</Badge>}
        {held !== undefined && <Badge variant="balanced">You hold {held.toFixed(1)}%</Badge>}
      </span>
    </button>
  );
}

function StockDialog({ stock, data, held, onClose }: { stock: StockAsset | null; data?: MarketStock; held?: string; onClose: () => void }) {
  const v = stock ? venuesOf(stock.token) : null, inTemplates = stock ? TEMPLATES.filter((t) => t.allocation.some((a) => a.token === stock.token)) : [];
  return (
    <Dialog open={!!stock} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        {stock && v && (
          <>
            <DialogHeader>
              <div className="flex items-center gap-3"><TokenTile token={stock.token} /><div className="flex flex-col gap-1.5"><DialogTitle className="text-lg">{stock.name}</DialogTitle><DialogDescription>{stock.token} · tokenized stock on Base</DialogDescription></div></div>
            </DialogHeader>
            <dl className="divide-y divide-border rounded-lg border border-border text-sm [&>div]:flex [&>div]:justify-between [&>div]:gap-4 [&>div]:px-3 [&>div]:py-2.5 [&_dd]:text-right [&_dt]:text-muted-foreground">
              <div><dt>NAV price</dt><dd>{data?.usd8 ? price(data.usd8) : "not available"}{data?.updatedAt && <span className="block text-xs text-muted-foreground">updated {new Date(data.updatedAt * 1000).toLocaleString()}</span>}</dd></div>
              <div><dt>Cost to buy $1,000</dt><dd>{cost(data?.buyCostBps ?? null)}</dd></div>
              <div><dt>Cost to sell $1,000</dt><dd>{cost(data?.sellCostBps ?? null)}</dd></div>
              {held && <div><dt>You hold</dt><dd>{usd(held)}</dd></div>}
            </dl>
            <p className="text-xs leading-5 text-muted-foreground">Cost is the gap to the NAV price in the best Aerodrome USDC pool, fees included. Smaller trades usually cost less; other venues may differ.</p>
            <div className="flex flex-col gap-2 text-sm">
              <h3 className="font-medium">Where it can be used</h3>
              {v.pools.map((p) => (
                <a key={p.pool} className="inline-flex w-fit items-center gap-1.5 text-muted-foreground underline-offset-4 hover:text-foreground hover:underline" href={`https://basescan.org/address/${p.pool}`} target="_blank" rel="noreferrer">
                  Aerodrome {ticker(stock.token)}/{p.quote} pool <ExternalLink className="size-3" aria-hidden="true" />
                </a>
              ))}
              {v.morpho > 0 && <p className="text-muted-foreground">Collateral in {v.morpho} Morpho market{v.morpho === 1 ? "" : "s"}</p>}
              {v.aave && <p className="text-muted-foreground">Collateral in Aave V4</p>}
              {!v.pools.length && !v.morpho && !v.aave && <p className="text-muted-foreground">No known pool or lending market.</p>}
            </div>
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
  const [market, setMarket] = useState<Market | null>(null), [failed, setFailed] = useState(""), [filter, setFilter] = useState("all"), [open, setOpen] = useState<StockAsset | null>(null);
  const load = useCallback(() => { setFailed(""); getJson<Market>("market").then(setMarket).catch((e) => setFailed((e as Error).message)); }, []);
  useEffect(load, [load]);
  const of = (t: string) => market?.stocks.find((s) => s.token === t);
  const total = wallet ? Number(wallet.strategyValue) : 0;
  const exposure = (t: string) => { const e = wallet?.exposure.find((x) => x.asset === t); return e && BigInt(e.value) > 0n ? e.value : undefined; };
  const held = (t: string) => { const v = exposure(t); return v && total > 0 ? (Number(v) / total) * 100 : undefined; };
  const shown = STOCKS.filter((s) => filter === "all" || (filter === "easy" ? of(s.token)?.liquidity === "good" : venuesOf(s.token).morpho > 0 || venuesOf(s.token).aave));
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
        <SectionHead title="Ten stocks you can hold on Base" action={
          <ToggleGroup type="single" value={filter} onValueChange={(v) => v && setFilter(v)} spacing={2} aria-label="Filter stocks">
            <ToggleGroupItem value="all">All</ToggleGroupItem><ToggleGroupItem value="easy">Easy to trade</ToggleGroupItem><ToggleGroupItem value="collateral">Usable as collateral</ToggleGroupItem>
          </ToggleGroup>}>
          The label shows what a $1,000 trade costs right now, in the worse direction: up to 2% is easy, over 10% is costly.
        </SectionHead>
        {failed && <Alert variant="destructive" className="mb-4"><AlertTriangle /><AlertTitle>Prices could not be loaded</AlertTitle><AlertDescription>{failed} <Button size="sm" variant="outline" onClick={load}>Try again</Button></AlertDescription></Alert>}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
          {shown.map((s, i) => <StockCard key={s.token} stock={s} index={i} data={of(s.token) ?? (failed ? { token: s.token, usd8: null, updatedAt: null, stale: false, buyCostBps: null, sellCostBps: null, liquidity: "unknown" } : undefined)} held={held(s.token)} onOpen={() => setOpen(s)} />)}
        </div>
        {filter === "easy" && !shown.length && <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">{market ? "No stock is easy to trade at this size right now." : failed ? "Trade costs are not available." : "Measuring trade costs…"}</p>}
        {market && <p className="mt-3 text-xs text-muted-foreground">Chainlink NAV prices and Aerodrome quotes, read {new Date(market.readAt).toLocaleTimeString()}. NAV holds its last value while the US market is closed.</p>}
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
      <StockDialog stock={open} data={open ? of(open.token) : undefined} held={open ? exposure(open.token) : undefined} onClose={() => setOpen(null)} />
    </div>
  );
}
