"use client";
import { useCallback, useEffect, useState } from "react";
import { formatUnits } from "viem";
import { AlertTriangle, ArrowDownRight, ArrowUpRight, Landmark, RefreshCw, Scale, Waves, Wallet } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { AnimatedNumber, Bar, Donut, stagger, tokenClass } from "@/components/motion";
import { cn } from "@/lib/utils";
import { tokenName } from "@/lib/assets";
import type { Allocation, Policy } from "@/lib/domain";
import { DECIMALS, type Asset, type Position, type RebalancePlan, type WalletSnapshot } from "@/lib/holdings";

// Real Base mainnet holdings (read-only) and a rebalance plan. Basefolio places no trades.
const usd = (v: string | bigint) => {
  const n = Number(formatUnits(BigInt(v), 6));
  return n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
};
const qty = (asset: Asset, units: string) => {
  const n = Number(formatUnits(BigInt(units), DECIMALS[asset])), min = asset === "USDC" ? 0.01 : 0.000001;
  if (n !== 0 && Math.abs(n) < min) return `<${min}`;
  return n.toLocaleString("en-US", { maximumFractionDigits: asset === "USDC" ? 2 : 6 });
};
const pct = (bps: number) => `${(bps / 100).toFixed(1)}%`;
const protocolName: Record<Position["protocol"], string> = { wallet: "Wallet", aerodrome: "Aerodrome", morpho: "Morpho", aave: "Aave V4" };
const protocolIcon = { wallet: Wallet, aerodrome: Waves, morpho: Landmark, aave: Landmark } as const;

async function getJson<T>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(`/api/${path}`, body === undefined ? { cache: "no-store" } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error ?? "The request could not be completed.");
  return data;
}

function Warnings({ items }: { items: string[] }) {
  if (!items.length) return null;
  return (
    <Alert>
      <AlertTriangle />
      <AlertTitle>Check before acting</AlertTitle>
      <AlertDescription>
        <ul className="flex list-disc flex-col gap-1 pl-4">{items.map((w) => <li key={w}>{w}</li>)}</ul>
      </AlertDescription>
    </Alert>
  );
}

function PositionRow({ p, index }: { p: Position; index: number }) {
  const Icon = protocolIcon[p.protocol];
  return (
    <li className="rise lift flex items-start justify-between gap-3 rounded-xl border border-border bg-card p-3" style={stagger(index)}>
      <div className="flex min-w-0 items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"><Icon className="size-4" aria-hidden="true" /></span>
        <div className="min-w-0">
          <p className="text-sm font-medium">{p.label}</p>
          <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
            {p.assets.map((a) => (
              <span key={a.asset} className="inline-flex items-center gap-1"><span className={cn("size-1.5 rounded-full", tokenClass(a.asset))} />{qty(a.asset, a.units)} {a.asset}</span>
            ))}
            {p.debt.length > 0 && <span>· debt {p.debt.map((d) => `${qty(d.asset, d.units)} ${d.asset}`).join(", ")}</span>}
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {p.inRange === false && <Badge variant="growth">Out of range</Badge>}
            {p.inRange === true && <Badge variant="conservative">In range</Badge>}
            {p.kind === "lp-staked" && <Badge variant="outline">Staked</Badge>}
            {p.healthFactorBps !== undefined && (
              <Badge variant={p.healthFactorBps < 12000 ? "destructive" : p.healthFactorBps < 15000 ? "growth" : "conservative"}>
                Health {(p.healthFactorBps / 10000).toFixed(2)}
              </Badge>
            )}
          </div>
        </div>
      </div>
      <span className="metric-value shrink-0 text-sm">{usd(p.value)}</span>
    </li>
  );
}

const toNum = (v: string) => Number(formatUnits(BigInt(v), 6));
const money = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function WalletHoldings() {
  const [data, setData] = useState<WalletSnapshot | null>(null), [error, setError] = useState(""), [loading, setLoading] = useState(true);
  const [active, setActive] = useState<string | null>(null);
  const load = useCallback(async () => {
    setLoading(true); setError("");
    try { setData(await getJson<WalletSnapshot>("wallet/holdings")); } catch (e) { setError((e as Error).message); } finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const groups = data ? (["wallet", "aerodrome", "morpho", "aave"] as const).map((k) => ({ k, items: data.positions.filter((p) => p.protocol === k) })).filter((g) => g.items.length) : [];
  const gross = data ? data.exposure.reduce((s, e) => s + Math.max(0, toNum(e.value)), 0) : 0;
  const share = (v: string) => (gross > 0 ? (Math.max(0, toNum(v)) / gross) * 100 : 0);
  let order = 0;
  return (
    <Card className="rise mb-6 overflow-hidden">
      <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <span className={cn("live-dot", !data && "opacity-40")} aria-hidden="true" />
            Wallet on Base mainnet
          </CardTitle>
          <CardDescription>
            Read-only: stock tokens and USDC in your wallet, Aerodrome pools, Morpho and Aave V4. Valued with Chainlink NAV prices; pool and DEX prices can differ.
          </CardDescription>
        <CardAction>
          <Button size="sm" variant="outline" disabled={loading} onClick={load}>
            <RefreshCw data-icon="inline-start" className={loading ? "animate-spin" : undefined} />
            Refresh
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        {loading && !data && (
          <div className="grid items-center gap-6 md:grid-cols-[200px_1fr]">
            <Skeleton className="mx-auto size-44 rounded-full" />
            <div className="flex flex-col gap-3"><Skeleton className="h-10 w-1/2" /><Skeleton className="h-20" /></div>
          </div>
        )}
        {error && <Alert variant="destructive"><AlertTriangle /><AlertTitle>Holdings could not be read</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>}
        {data && !data.positions.length && (
          <Empty className="fade-in border border-dashed">
            <EmptyHeader>
              <EmptyMedia variant="icon"><Wallet /></EmptyMedia>
              <EmptyTitle>Nothing to show yet</EmptyTitle>
              <EmptyDescription>No USDC, stock tokens or stock positions were found for this wallet on Base mainnet.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
        {data && data.positions.length > 0 && (
          <>
            <div className="hero-panel grid items-center gap-6 rounded-2xl border border-border p-5 md:grid-cols-[auto_1fr]">
              <div className="mx-auto">
                <Donut label="Exposure by asset" active={active} segments={data.exposure.map((e) => ({ key: e.asset, value: Math.max(0, toNum(e.value)) }))}>
                  <div className="flex flex-col items-center">
                    <span className="text-[11px] text-muted-foreground">{active ?? "Net value"}</span>
                    <AnimatedNumber className="text-xl" value={active ? toNum(data.exposure.find((e) => e.asset === active)?.value ?? "0") : toNum(data.netValue)} format={money} duration={active ? 400 : 1100} />
                    {active && <span className="text-[11px] text-muted-foreground">{share(data.exposure.find((e) => e.asset === active)?.value ?? "0").toFixed(1)}%</span>}
                  </div>
                </Donut>
              </div>
              <div className="flex flex-col gap-4">
                <div className="grid grid-cols-3 gap-2 sm:gap-3">
                  {([["Net value", data.netValue, ""], ["Strategy assets", data.strategyValue, ""], ["Debt", data.debtValue, "text-destructive"]] as const).map(([k, v, tone], i) => (
                    <div key={k} className="rise sheen min-w-0 rounded-xl border border-border bg-background/60 p-2.5 backdrop-blur sm:p-3" style={stagger(i + 1)}>
                      <p className="text-[11px] text-muted-foreground">{k}</p>
                      <AnimatedNumber className={cn("text-sm sm:text-lg", toNum(v) > 0 && tone)} value={toNum(v)} format={money} duration={1000 + i * 150} />
                    </div>
                  ))}
                </div>
                <ul className="flex flex-col gap-2.5" aria-label="Exposure by asset">
                  {data.exposure.map((e, i) => {
                    const total = share(e.value), free = share(e.movableValue);
                    return (
                      <li key={e.asset}>
                        <button
                          type="button"
                          className={cn("fade-in flex w-full flex-col gap-1.5 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none", active === e.asset && "bg-muted/60")}
                          style={stagger(i + 2)}
                          onMouseEnter={() => setActive(e.asset)} onMouseLeave={() => setActive(null)}
                          onFocus={() => setActive(e.asset)} onBlur={() => setActive(null)}
                        >
                          <span className="flex items-center justify-between gap-3 text-sm">
                            <span className="flex items-center gap-2">
                              <span className={cn("size-2 rounded-full", tokenClass(e.asset))} />
                              <span className="font-medium">{e.asset}</span>
                              <span className="hidden text-xs text-muted-foreground sm:inline">{e.asset === "WETH" ? "Wrapped ether" : tokenName(e.asset)}</span>
                              {BigInt(e.value) < 0n && <Badge variant="destructive">net of debt</Badge>}
                            </span>
                            <span className="flex items-baseline gap-2">
                              <span className="text-xs text-muted-foreground">{qty(e.asset, e.units)}</span>
                              <span className="metric-value">{usd(e.value)}</span>
                            </span>
                          </span>
                          <Bar asset={e.asset} free={free} locked={Math.max(0, total - free)} index={i} />
                          {BigInt(e.value) < 0n && <span className="text-[11px] text-muted-foreground">Borrowed USDC is larger than the USDC you hold; the bar shows what is in your wallet.</span>}
                        </button>
                      </li>
                    );
                  })}
                </ul>
                <p className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5"><span className="h-1.5 w-4 rounded-full bg-muted-foreground" />In wallet, can be rebalanced</span>
                  <span className="inline-flex items-center gap-1.5"><span className="bar-locked h-1.5 w-4 rounded-full bg-muted-foreground" />In pools or lending, never moved</span>
                </p>
              </div>
            </div>
            {groups.map((g) => (
              <section key={g.k} aria-label={protocolName[g.k]} className="flex flex-col gap-2">
                <h3 className="eyebrow flex items-center gap-2">{protocolName[g.k]}<Badge variant="secondary">{g.items.length}</Badge></h3>
                <ul className="grid gap-2 lg:grid-cols-2">{g.items.map((p) => <PositionRow key={`${p.protocol}:${p.kind}:${p.ref ?? p.label}`} p={p} index={order++} />)}</ul>
              </section>
            ))}
            <p className="text-xs text-muted-foreground">
              Block {data.block} · read {new Date(data.readAt).toLocaleString()} · only wallet balances can be rebalanced; pool and lending positions are counted but never moved.
            </p>
          </>
        )}
        {data && <Warnings items={data.warnings} />}
      </CardContent>
    </Card>
  );
}

export function WalletPlan({ strategyId, version, policy }: { strategyId: string; version: number; policy: Policy }) {
  const [result, setResult] = useState<{ allocation: Allocation; plan: RebalancePlan } | null>(null);
  const [error, setError] = useState(""), [loading, setLoading] = useState(false);
  useEffect(() => { setResult(null); setError(""); }, [strategyId, version, policy]);
  async function load() {
    setLoading(true); setError("");
    try { setResult(await getJson(`strategies/${strategyId}/wallet-plan`, { version, policy })); } catch (e) { setError((e as Error).message); } finally { setLoading(false); }
  }
  const plan = result?.plan;
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border p-4">
      <div>
        <p className="text-sm font-medium">Plan for my wallet</p>
        <p className="text-xs leading-5 text-muted-foreground">
          Compares your Base mainnet holdings with this version, adapted to your risk settings, and lists the buys and sells that would match it. Basefolio places no trades.
        </p>
      </div>
      <Button variant="outline" disabled={loading} onClick={load}>
        <Scale data-icon="inline-start" />
        {loading ? "Reading wallet…" : result ? "Recalculate plan" : "Plan rebalance for my wallet"}
      </Button>
      {error && <Alert variant="destructive"><AlertTriangle /><AlertTitle>No plan</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>}
      {plan && (
        <>
          <p className="fade-in text-xs text-muted-foreground">Portfolio counted: {usd(plan.totalValue)} (wallet, pools and lending, minus debt).</p>
          {plan.trades.length > 0 ? (
            <ul className="divide-y divide-border rounded-lg border border-border">
              {plan.trades.map((t, i) => (
                <li key={`${t.side}:${t.token}`} className="rise flex items-center justify-between gap-3 px-3 py-2 text-sm" style={stagger(i)}>
                  <span className="flex items-center gap-2">
                    {t.side === "buy" ? <ArrowUpRight className="size-4 text-success" aria-hidden="true" /> : <ArrowDownRight className="size-4 text-destructive" aria-hidden="true" />}
                    <span className="font-medium">{t.side === "buy" ? "Buy" : "Sell"} {t.token}</span>
                    <span className="text-xs text-muted-foreground">≈ {qty(t.token, t.units)}</span>
                  </span>
                  <span className="font-mono">{usd(t.value)}</span>
                </li>
              ))}
            </ul>
          ) : null}
          <ul className="flex flex-col gap-2.5" aria-label="Weights before and after the plan">
            {plan.rows.map((r, i) => (
              <li key={r.token} className="fade-in flex flex-col gap-1" style={stagger(i)}>
                <span className="flex items-center justify-between gap-3 text-xs">
                  <span className="flex items-center gap-2"><span className={cn("size-2 rounded-full", tokenClass(r.token))} /><span className="font-medium">{r.token}</span></span>
                  <span className="font-mono text-muted-foreground">
                    {pct(r.currentBps)} → <span className="text-foreground">{pct(r.afterBps)}</span> · target {pct(r.targetBps)}
                  </span>
                </span>
                <Bar asset={r.token} free={r.afterBps / 100} target={r.targetBps / 100} index={i} />
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">Wallet USDC: {usd(plan.usdcBefore)} → {usd(plan.usdcAfter)}. Amounts use NAV prices; swap prices, slippage and gas will differ.</p>
          <Warnings items={plan.warnings} />
        </>
      )}
    </div>
  );
}
