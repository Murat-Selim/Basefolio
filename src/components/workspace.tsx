"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  useAccount,
  useConnect,
  useDisconnect,
  useSignMessage,
  useConfig,
} from "wagmi";
import {
  connect as connectWallet,
  getAccount,
  getWalletClient,
  switchChain as switchWalletChain,
} from "wagmi/actions";
import { erc20Abi, type Address, type Hex } from "viem";
import {
  ArrowUpRight,
  ArrowRight,
  Wallet,
  ShieldCheck,
  Layers3,
  SlidersHorizontal,
  Search,
  Plus,
  LockKeyhole,
  Sparkles,
  Check,
  Copy,
  CircleHelp,
  LogOut,
  LoaderCircle,
  TrendingUp,
  CircleDollarSign,
  Compass,
  ChartNoAxesCombined,
  LayoutDashboard,
  CalendarClock,
  LifeBuoy,
  Scale,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Field,
  FieldGroup,
  FieldLabel,
  FieldDescription,
} from "@/components/ui/field";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
  EmptyMedia,
} from "@/components/ui/empty";
import {
  InputGroup,
  InputGroupInput,
  InputGroupAddon,
} from "@/components/ui/input-group";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import {
  DEFAULT_POLICY,
  formatUsdc,
  parseUsdc,
  splitFee,
  validateAllocation,
  type Policy,
  type Risk,
  type Allocation,
  type PublicStrategy,
  type Purchase,
  type Portfolio,
  type StrategyVersion,
} from "@/lib/domain";
import { BUILDER_DATA_SUFFIX, registryAbi, marketplaceAbi } from "@/lib/chain";
import { NETWORKS, networkFor, type AppMode, type NetworkInfo } from "@/lib/network";
import { metadataHash, versionHash } from "@/lib/hash";
import { dayDate, type Valuation } from "@/lib/paper";
import { STOCKS, tokenName } from "@/lib/assets";
import { cn } from "@/lib/utils";
import { WalletHoldings, useWallet, type LinkedSleeve } from "@/components/wallet-holdings";
import { LinkToWallet, LinkedStrategies, amountText } from "@/components/sleeves";
import { AnimatedNumber, Bar, stagger } from "@/components/motion";
import { AgentsPanel } from "@/components/agents";
import { authorizationFor, encodeHeader, typedData, type PaymentRequired } from "@/lib/x402";
import { createPublicClient, http, decodeEventLog } from "viem";

type Bootstrap = {
  mode: AppMode;
  user: string | null;
  strategies: PublicStrategy[];
  purchases: Purchase[];
  portfolios: (Portfolio & { valuation: Valuation })[];
  paper: { simulated: true; day: number; date: string; offsetDays: number };
  aiConfigured: boolean;
  agents: { network: string; price: string | null; payTo: string | null; ready: boolean; problem?: string };
};
const navigation = [
  { key: "discover", label: "Discover", href: "/", icon: Compass },
  { key: "build", label: "Build & Publish", href: "/build", icon: Sparkles },
  { key: "portfolio", label: "My Portfolio", href: "/portfolio", icon: ChartNoAxesCombined },
  { key: "creator", label: "Creator Dashboard", href: "/creator", icon: LayoutDashboard },
];
async function api<T>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(
    `/api/${path}`,
    body === undefined
      ? { cache: "no-store" }
      : {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
  );
  const data = await r.json();
  if (!r.ok) throw new Error(data.error ?? "The request could not be completed.");
  return data;
}
// One read client per network; the component picks the one matching the server's APP_MODE.
const readClients = {
  testnet: createPublicClient({ chain: NETWORKS.testnet.chain, transport: http() }),
  mainnet: createPublicClient({ chain: NETWORKS.mainnet.chain, transport: http() }),
};
const readClient = (net: NetworkInfo) => (net.realFunds ? readClients.mainnet : readClients.testnet) as typeof readClients.testnet;
// Wallet libraries throw technical errors; show the user what to do instead.
function walletErrorMessage(e: unknown, net: NetworkInfo = NETWORKS.testnet): string {
  const chain: { name?: string; code?: number; shortMessage?: string; message?: string }[] = [];
  for (let x = e as { cause?: unknown } | undefined, i = 0; x && i < 6; x = x.cause as { cause?: unknown } | undefined, i++) chain.push(x as never);
  const has = (test: (x: (typeof chain)[number]) => boolean) => chain.some(test);
  if (has((x) => x.name === "ProviderNotFoundError" || /provider not found/i.test(x.message ?? "")))
    return "No Ethereum wallet was found in this browser. Install a wallet extension such as MetaMask or Coinbase Wallet, then reload the page.";
  if (has((x) => x.name === "UserRejectedRequestError" || x.code === 4001 || /user (rejected|denied)/i.test(x.message ?? "")))
    return "The request was rejected in your wallet. Nothing was signed or sent.";
  if (has((x) => x.code === -32002 || /already pending/i.test(x.message ?? "")))
    return "Your wallet already has a pending request. Open the wallet extension and finish or dismiss it.";
  if (has((x) => x.name === "SwitchChainError" || x.code === 4902 || /chain/i.test(x.name ?? "")))
    return `Switch your wallet to ${net.name} (chain ID ${net.chain.id}) and try again.`;
  if (has((x) => /insufficient funds/i.test(x.message ?? "")))
    return `Not enough ${net.name} ETH in this wallet to pay for gas.`;
  const first = chain[0];
  return first?.shortMessage ?? (e instanceof Error ? e.message : "The action failed.");
}
const short = (user: string) =>
  user.startsWith("demo:")
    ? user.replace("demo:", "Demo · ")
    : user.slice(0, 6) + "…" + user.slice(-4);
const tokenClasses: Record<string, string> = {
  USDC: "token-usdc",
  NVDAc: "token-nvda",
  AAPLc: "token-aapl",
  MSFTc: "token-msft",
  METAc: "token-meta",
  GOOGLc: "token-googl",
  AMZNc: "token-amzn",
  TSLAc: "token-tsla",
  MSTRc: "token-mstr",
  SNDKc: "token-sndk",
  SPCXc: "token-spcx",
};
function Sparkline({
  series,
  id,
  label = "Sample performance curve",
  animate = false,
}: {
  series: number[];
  id: string;
  label?: string;
  animate?: boolean;
}) {
  const points = series
    .map((v, i) => `${(i * 300) / (series.length - 1)},${65 - v}`)
    .join(" ");
  return (
    <svg
      className="sparkline"
      viewBox="0 0 300 70"
      preserveAspectRatio="none"
      role="img"
      aria-label={label}
    >
      <defs>
        <linearGradient id={`g-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="currentColor" stopOpacity=".14" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon className="fade-in" style={stagger(6)} points={`0,70 ${points} 300,70`} fill={`url(#g-${id})`} />
      <polyline
        className={animate ? "draw-line" : undefined}
        pathLength={1}
        style={{ ["--len" as string]: 1 }}
        points={points}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
function AllocationView({ allocation }: { allocation: Allocation }) {
  return (
    <div className="flex flex-col gap-4">
      <div className="allocation-bar" aria-hidden>
        {allocation.map((x) => (
          <div
            key={x.token}
            className={tokenClasses[x.token]}
            style={{ width: `${x.bps / 100}%` }}
          />
        ))}
      </div>
      {allocation.map((x) => (
        <div
          className="flex items-center justify-between text-sm"
          key={x.token}
        >
          <span className="flex items-center gap-2">
            <span
              className={cn("size-2 rounded-full", tokenClasses[x.token])}
            />
            {x.token}
            <span className="text-muted-foreground">{tokenName(x.token)}</span>
          </span>
          <span className="font-mono">{x.bps / 100}%</span>
        </div>
      ))}
    </div>
  );
}
const pct = (bps: number, sign = false) =>
  `${sign && bps > 0 ? "+" : ""}${(bps / 100).toFixed(2)}%`;
const usdcLabel = (v: string) =>
  `${Number(formatUsdc(v)).toLocaleString("en-US", { maximumFractionDigits: 2 })} USDC`;
function normalizeSeries(series: string[]) {
  const values = series.map(Number);
  if (values.length < 2) return null;
  const min = Math.min(...values),
    max = Math.max(...values),
    range = max - min || 1;
  return values.map((v) => 5 + ((v - min) / range) * 55);
}
function PaperSummary({
  portfolios,
}: {
  portfolios: (Portfolio & { valuation: Valuation })[];
}) {
  const sum = (k: "value" | "invested") =>
    portfolios.reduce((s, p) => s + BigInt(p.valuation[k]), 0n);
  const value = sum("value"),
    invested = sum("invested"),
    returnBps = invested > 0n ? Number(((value - invested) * 10000n) / invested) : 0;
  const tiles: [string, number, (n: number) => string, string?][] = [
    ["Simulated total value", Number(formatUsdc(value.toString())), (n) => `${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USDC`],
    ["Invested", Number(formatUsdc(invested.toString())), (n) => `${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USDC`],
    ["Simulated return", returnBps, (n) => pct(Math.round(n), true), returnBps > 0 ? "text-success" : returnBps < 0 ? "text-destructive" : undefined],
    ["Paper portfolios", portfolios.length, (n) => String(Math.round(n))],
  ];
  return (
    <div className="hero-panel rise mb-5 grid gap-3 rounded-2xl border border-border p-4 sm:grid-cols-2 lg:grid-cols-4" style={stagger(1)}>
      {tiles.map(([label, n, format, tone], i) => (
        <div key={label} className="rise sheen rounded-xl border border-border bg-background/60 p-4 backdrop-blur" style={stagger(i + 2)}>
          <p className="text-[11px] text-muted-foreground">{label}</p>
          <AnimatedNumber className={cn("text-2xl", tone)} value={n} format={format} duration={1000 + i * 120} />
        </div>
      ))}
    </div>
  );
}
function PaperPortfolioCard({
  portfolio,
  name,
  busy,
  index,
  onReview,
  onRebalance,
}: {
  portfolio: Portfolio & { valuation: Valuation };
  name: string;
  index: number;
  busy: boolean;
  onReview: () => void;
  onRebalance: () => Promise<void>;
}) {
  const [confirming, setConfirming] = useState(false);
  const v = portfolio.valuation,
    curve = normalizeSeries(v.series);
  const target = (t: string) =>
    portfolio.allocation.find((a) => a.token === t)?.bps ?? 0;
  return (
    <Card className="rise lift" style={stagger(index + 2)}>
      <CardHeader>
        <div className="flex flex-wrap gap-2">
          <Badge variant="outline">Paper portfolio</Badge>
          <Badge variant="secondary">Simulated prices</Badge>
        </div>
        <CardTitle>{name}</CardTitle>
        <CardDescription>
          {portfolio.policy.risk} · started {dayDate(v.startDay)} ·{" "} {v.day - v.startDay} days
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <div>
          <p className="text-xs text-muted-foreground">Simulated current value</p>
          <AnimatedNumber
            className="block text-3xl"
            value={Number(formatUsdc(v.value))}
            format={(n) => `${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USDC`}
            duration={1200}
          />
          <p className="mt-1 text-xs text-muted-foreground">
            Invested {usdcLabel(v.invested)}
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-lg border border-border p-3">
            <p className="text-[11px] text-muted-foreground">Simulated return</p>
            <p
              className={cn(
                "metric-value text-lg",
                v.returnBps > 0 && "text-emerald-400",
                v.returnBps < 0 && "text-red-400",
              )}
            >
              <AnimatedNumber value={v.returnBps} format={(n) => pct(Math.round(n), true)} />
            </p>
          </div>
          <div className="rounded-lg border border-border p-3">
            <p className="text-[11px] text-muted-foreground">Max drawdown</p>
            <p className="metric-value text-lg">{pct(-v.maxDrawdownBps)}</p>
            {v.currentDrawdownBps >= 1000 && (
              <p className="mt-1 text-[11px] text-amber-400">
                {pct(v.currentDrawdownBps)} below peak
              </p>
            )}
          </div>
        </div>
        {curve ? (
          <div className="text-primary">
            <Sparkline
              series={curve}
              id={portfolio.id}
              label="Simulated paper portfolio value curve"
              animate
            />
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            The value curve appears after at least two simulation days.
          </p>
        )}
        <Separator />
        <div className="flex flex-col gap-2">
          <p className="text-xs text-muted-foreground">
            Current weight / target
          </p>
          {v.weights.map((w, i) => (
            <div key={w.token} className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-sm">
                <span className="flex items-center gap-2">
                  <span
                    className={cn("size-2 rounded-full", tokenClasses[w.token])}
                  />
                  {w.token}
                </span>
                <span className="font-mono">
                  {pct(w.bps)}{" "}
                  <span className="text-muted-foreground">
                    / {pct(target(w.token))}
                  </span>
                </span>
              </div>
              <Bar asset={w.token} free={w.bps / 100} target={target(w.token) / 100} index={i} />
            </div>
          ))}
        </div>
        {v.rebalance.needed ? (
          <Alert>
            <Scale />
            <AlertTitle>
              Rebalance proposal · largest drift {pct(v.driftBps)}
            </AlertTitle>
            <AlertDescription>
              {confirming ? (
                <div className="flex flex-col gap-2">
                  <ul className="flex flex-col gap-1 font-mono text-xs">
                    {v.rebalance.trades.map((t) => (
                      <li key={t.token}>
                        {t.side === "buy" ? "Al" : "Sat"} {t.token} ≈{" "}
                        {usdcLabel(t.value)}
                      </li>
                    ))}
                  </ul>
                  <p className="text-xs">
                    Paper trade only: no real swap, gas or DEX fees. Differences are settled in USDC.
                  </p>
                </div>
              ) : (
                "A weight has drifted 5 points or more from its target. Nothing happens without your approval."
              )}
            </AlertDescription>
          </Alert>
        ) : (
          <p className="text-xs text-muted-foreground">
            Drift {pct(v.driftBps)} is below the 5-point threshold; no rebalance needed.
          </p>
        )}
        <p className="text-[11px] leading-5 text-muted-foreground">
          Values use deterministic simulated prices; they are not market data or live returns.
        </p>
      </CardContent>
      <CardFooter className="flex flex-wrap gap-2">
        {v.rebalance.needed && !confirming && (
          <Button onClick={() => setConfirming(true)}>
            <Scale data-icon="inline-start" />
            Review proposal
          </Button>
        )}
        {v.rebalance.needed && confirming && (
          <>
            <Button
              disabled={busy}
              onClick={() => onRebalance().then(() => setConfirming(false))}
            >
              {busy ? (
                <LoaderCircle className="animate-spin" data-icon="inline-start" />
              ) : (
                <Check data-icon="inline-start" />
              )}
              I approve, apply
            </Button>
            <Button variant="ghost" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
          </>
        )}
        <Button variant="outline" onClick={onReview}>
          Open strategy version
        </Button>
      </CardFooter>
    </Card>
  );
}
type PendingPublish = {
  name: string;
  description: string;
  category: string;
  risk: Risk;
  allocation: Allocation;
  rules: string;
  chainId?: string;
};
const pendingKey = (user: string) => `bf-publish:${user}`;
function readLocal<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") as T | null;
  } catch {
    return null;
  }
}
type RecoveryReport = {
  supported: boolean;
  scannedFrom?: string;
  scannedTo?: string;
  fullScan?: boolean;
  orphans: {
    chainId: string;
    txHash: Hex;
    price: string;
    latestVersion: number;
    metadataHash: Hex;
  }[];
  drift: {
    id: string;
    name: string;
    chainId: string;
    chainPrice: string;
    backendPrice: string;
    priceMismatch: boolean;
    missingVersions: number[];
    retiredVersions: number[];
  }[];
};
// Finds creator publishes that reached the chain but not the backend, and completes them
// only with content whose hash matches the onchain record.
function RecoveryPanel({
  user,
  busy,
  form,
  run,
  onDone,
  publishVersion,
  retireVersion,
}: {
  user: string;
  busy: boolean;
  form: PendingPublish;
  run: (work: () => Promise<void>) => Promise<void>;
  onDone: (message: string) => Promise<void>;
  publishVersion: (chainId: string, hash: Hex) => Promise<Hex>;
  retireVersion: (chainId: string, version: number) => Promise<Hex>;
}) {
  const [report, setReport] = useState<RecoveryReport | null>(null),
    [failed, setFailed] = useState("");
  const load = useCallback(() => {
    setFailed("");
    api<RecoveryReport>("creator/recovery")
      .then(setReport)
      .catch((e) => setFailed(e instanceof Error ? e.message : "Could not be read."));
  }, []);
  useEffect(load, [load]);
  if (failed)
    return (
      <Alert variant="destructive" className="mb-7">
        <LifeBuoy />
        <AlertTitle>Could not read onchain records</AlertTitle>
        <AlertDescription>
          {failed}{" "}
          <Button size="sm" variant="outline" onClick={load}>
            Try again
          </Button>
        </AlertDescription>
      </Alert>
    );
  if (!report) return <Skeleton className="mb-7 h-20 w-full" />;
  if (!report.orphans.length && !report.drift.length) return null;
  const local = readLocal<PendingPublish>(pendingKey(user));
  return (
    <Card className="mb-7 border-amber-500/40">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <LifeBuoy className="size-4" />
          Interrupted publishes
        </CardTitle>
        <CardDescription>
          Onchain publishes with a missing Basefolio record. The chain only stores hashes, so a record can only be completed with the same content.
          {!report.fullScan &&
            ` Only recent blocks were scanned (${report.scannedFrom}–${report.scannedTo}); set REGISTRY_DEPLOY_BLOCK for a full scan.`}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {report.orphans.map((o) => {
          const source =
            local && metadataHash(local) === o.metadataHash
              ? { label: "the draft saved in this browser", value: local }
              : metadataHash(form) === o.metadataHash
                ? { label: "the Build & Publish form", value: form }
                : null;
          return (
            <div
              key={o.chainId}
              className="flex flex-col gap-3 rounded-lg border border-border p-4"
            >
              <p className="text-sm">
                Onchain strategy #{o.chainId} · {formatUsdc(o.price)} USDC ·{" "}
                {o.latestVersion
                  ? `${o.latestVersion} version(s) onchain`
                  : "no version onchain yet"}
              </p>
              <p className="text-xs text-muted-foreground">
                {source
                  ? `Content source: ${source.label} (matches the onchain hash).`
                  : "No matching content found. Fill in the Build & Publish form with the same name, description and risk you used for this strategy to enable the button."}
              </p>
              <Button
                className="w-fit"
                disabled={busy || !source}
                onClick={() =>
                  run(async () => {
                    const v = source!.value;
                    if (o.latestVersion === 0)
                      await publishVersion(
                        o.chainId,
                        versionHash(v.allocation, v.rules),
                      );
                    await api("strategies", {
                      ...v,
                      price: formatUsdc(o.price),
                      chainId: o.chainId,
                    });
                    if (source!.value === local)
                      localStorage.removeItem(pendingKey(user));
                    await onDone("Interrupted publish completed.");
                    load();
                  })
                }
              >
                {o.latestVersion === 0
                  ? "Publish the version onchain and complete the record"
                  : "Complete the record"}
              </Button>
            </div>
          );
        })}
        {report.drift.map((d) => {
          const pendingVersion = readLocal<{
            allocation: Allocation;
            rules: string;
          }>(`bf-version:${user}:${d.id}`);
          return (
            <div
              key={d.id}
              className="flex flex-col gap-3 rounded-lg border border-border p-4"
            >
              <p className="text-sm font-medium">{d.name}</p>
              {d.priceMismatch && (
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  <span>
                    Onchain price {formatUsdc(d.chainPrice)} USDC, recorded price{" "} {formatUsdc(d.backendPrice)} USDC.
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      run(async () => {
                        await api(`strategies/${d.id}/sync`, {});
                        await onDone("Price synced with the onchain value.");
                        load();
                      })
                    }
                  >
                    Use the onchain price
                  </Button>
                </div>
              )}
              {d.missingVersions.length > 0 && (
                <div className="flex flex-col gap-2 text-sm">
                  <span>
                    Onchain versions without a record: v {d.missingVersions.join(", v")}. Basefolio does not list them, but they can still be bought through the contract. If their content is lost, retire them; this cannot be undone and does not affect existing access.
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {d.missingVersions.map((n) => (
                      <Button
                        key={n}
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() =>
                          window.confirm(
                            `v${n} will be permanently retired onchain. This cannot be undone. Continue?`,
                          ) &&
                          run(async () => {
                            await retireVersion(d.chainId, n);
                            await onDone(`v${n} was retired onchain.`);
                            load();
                          })
                        }
                      >
                        Retire v{n}
                      </Button>
                    ))}
                  </div>
                  {pendingVersion && (
                    <Button
                      size="sm"
                      className="w-fit"
                      disabled={busy}
                      onClick={() =>
                        run(async () => {
                          await api(`strategies/${d.id}/version`, pendingVersion);
                          localStorage.removeItem(`bf-version:${user}:${d.id}`);
                          await onDone("Missing version record completed.");
                          load();
                        })
                      }
                    >
                      Complete the version record from the saved draft
                    </Button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
function NoData({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <Empty className="min-h-64 border">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Layers3 />
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}
function PolicyFields({
  value,
  onChange,
}: {
  value: Policy;
  onChange: (v: Policy) => void;
}) {
  return (
    <FieldGroup>
      <Field>
        <FieldLabel htmlFor="risk">Risk profile</FieldLabel>
        <NativeSelect
          id="risk"
          value={value.risk}
          onChange={(e) => onChange({ ...value, risk: e.target.value as Risk })}
        >
          {["Conservative", "Balanced", "Growth"].map((r) => (
            <NativeSelectOption key={r} value={r}>
              {r}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field>
          <FieldLabel htmlFor="min-usdc">Min. USDC (%)</FieldLabel>
          <Input
            id="min-usdc"
            type="number"
            min="0"
            max="100"
            value={value.minUsdc / 100}
            onChange={(e) =>
              onChange({
                ...value,
                minUsdc: Math.round(Number(e.target.value) * 100),
              })
            }
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="max-asset">Max per stock (%)</FieldLabel>
          <Input
            id="max-asset"
            type="number"
            min="1"
            max="100"
            value={value.maxAsset / 100}
            onChange={(e) =>
              onChange({
                ...value,
                maxAsset: Math.round(Number(e.target.value) * 100),
              })
            }
          />
        </Field>
      </div>
      <FieldDescription>
        The risk profile applies additional floors and caps. USDC does not count toward the per-stock concentration limit.
      </FieldDescription>
    </FieldGroup>
  );
}

export function Workspace({ page }: { page: string }) {
  const [data, setData] = useState<Bootstrap | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");
  // The server's APP_MODE decides the network; demo mode has no chain and shows the testnet name.
  const net = networkFor(data?.mode ?? "testnet"),
    onchain = !!data && data.mode !== "demo",
    client = readClient(net);
  const [walletOpen, setWalletOpen] = useState(false),
    [selected, setSelected] = useState<PublicStrategy | null>(null),
    [version, setVersion] = useState(1),
    [detail, setDetail] = useState<StrategyVersion | null>(null);
  const [policy, setPolicy] = useState<Policy>(DEFAULT_POLICY),
    [adapted, setAdapted] = useState<{
      allocation: Allocation;
      explanation: string;
    } | null>(null),
    [amount, setAmount] = useState("1000");
  const [search, setSearch] = useState(""),
    [filter, setFilter] = useState("all"),
    [sort, setSort] = useState("featured");
  const [prompt, setPrompt] = useState(
    "Build a medium-risk technology portfolio. Keep at least 30% USDC and no more than 40% in any single stock.",
  );
  const [draft, setDraft] = useState<Allocation>([
    { token: "USDC", bps: 3000 },
    { token: "NVDAc", bps: 3000 },
    { token: "AAPLc", bps: 2500 },
    { token: "MSFTc", bps: 1500 },
  ]);
  const [name, setName] = useState("My Balanced Strategy"),
    [description, setDescription] = useState(
      "A paper strategy that balances technology leaders with a cash reserve, reviewed monthly.",
    );
  const [rules, setRules] = useState(
      "Review monthly; rebalance with user approval when a weight drifts 5 points.",
    ),
    [price, setPrice] = useState("0.50"),
    [draftNote, setDraftNote] = useState("");
  const [editPrice, setEditPrice] = useState(""),
    [editRules, setEditRules] = useState(""),
    [purchaseHash, setPurchaseHash] = useState("");
  // Real holdings need a wallet session; demo logins have none.
  const walletAddress = data?.user && !data.user.startsWith("demo:") ? data.user : null,
    wallet = useWallet(page === "portfolio" ? walletAddress : null),
    router = useRouter();
  const [agentScope, setAgentScope] = useState<string | null>(null),
    [linkAmount, setLinkAmount] = useState<string | undefined>();
  const account = useAccount(),
    connect = useConnect(),
    disconnect = useDisconnect(),
    sign = useSignMessage(),
    wagmiConfig = useConfig();
  const refresh = useCallback(async () => {
    const next = await api<Bootstrap>("bootstrap");
    setData(next);
  }, []);
  useEffect(() => {
    refresh().catch((e) => setError(e.message));
  }, [refresh]);
  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await work();
    } catch (e) {
      setError(walletErrorMessage(e, net));
    } finally {
      setBusy(false);
    }
  }
  function requireLogin() {
    if (!data?.user) {
      setWalletOpen(true);
      return false;
    }
    return true;
  }
  async function demoLogin(role: "creator" | "copier") {
    await run(async () => {
      await api("auth/demo", { role });
      await refresh();
      setWalletOpen(false);
      setSelected(null);
      setDetail(null);
    });
  }
  async function walletLogin() {
    await run(async () => {
      let address = account.address;
      if (!address) {
        const connector = connect.connectors[0];
        if (!connector)
          throw new Error("No Ethereum wallet was found in this browser.");
        const r = await connect.connectAsync({ connector });
        address = r.accounts[0];
      }
      const challenge = await api<{ id: string; message: string }>(
        "auth/challenge",
        { address },
      );
      const signature = await sign.signMessageAsync({
        message: challenge.message,
      });
      await api("auth/verify", { id: challenge.id, signature });
      await refresh();
      setWalletOpen(false);
    });
  }
  // Read the live connection (not render-time hook state): after a reload the session cookie
  // survives but the wallet may not be reconnected yet, so reconnect quietly here.
  async function signedInWallet() {
    let current = getAccount(wagmiConfig);
    if (!current.address) {
      const connector = wagmiConfig.connectors[0];
      if (!connector) throw new Error("No Ethereum wallet was found in this browser.");
      await connectWallet(wagmiConfig, { connector });
      current = getAccount(wagmiConfig);
    }
    if (!current.address || !data?.user) throw new Error("Connect your wallet and sign in again.");
    if (current.address.toLowerCase() !== data.user.toLowerCase())
      throw new Error(
        `Your wallet is using ${short(current.address)}, but you signed in as ${short(data.user)}. Switch to that account in your wallet, or sign out and sign in with the current one.`,
      );
    if (current.chainId !== net.chain.id)
      await switchWalletChain(wagmiConfig, { chainId: net.chain.id });
    const walletClient = await getWalletClient(wagmiConfig, {
      account: current.address,
      chainId: net.chain.id,
    });
    return { address: current.address, walletClient };
  }
  // x402: sign an EIP-3009 USDC transfer authorization in the wallet. Nothing moves until the server settles it.
  async function signAgentPayment(required: PaymentRequired): Promise<string> {
    const req = required.accepts[0];
    if (req.network !== `eip155:${net.chain.id}`) throw new Error(`Switch the app to ${net.name}; this payment is for another network.`);
    const { address, walletClient } = await signedInWallet();
    const nonce = `0x${Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("")}` as Hex;
    const authorization = authorizationFor(req, address, nonce, Math.floor(Date.now() / 1000));
    const signature = await walletClient.signTypedData({ account: address, ...typedData(req, authorization) });
    return encodeHeader({ x402Version: 2, resource: required.resource, accepted: req, payload: { signature, authorization } });
  }
  async function write(
    address: Address,
    abi: typeof registryAbi | typeof marketplaceAbi | typeof erc20Abi,
    functionName: string,
    args: readonly unknown[],
  ): Promise<Hex> {
    const { address: from, walletClient } = await signedInWallet();
    const current = { address: from };
    // Simulation catches chain errors before a wallet confirmation request.
    const simulation = await client.simulateContract({
      address,
      abi,
      functionName,
      args,
      account: current.address,
    } as Parameters<typeof client.simulateContract>[0]);
    // Builder Code attribution (ERC-8021) rides on every transaction as a calldata suffix.
    const hash = await walletClient.writeContract({ ...simulation.request, dataSuffix: BUILDER_DATA_SUFFIX });
    setNotice("Transaction sent. Waiting for onchain confirmation…");
    await client.waitForTransactionReceipt({ hash, confirmations: 2 });
    return hash;
  }
  function addresses() {
    const registry = process.env.NEXT_PUBLIC_REGISTRY_ADDRESS as Address,
      marketplace = process.env.NEXT_PUBLIC_MARKETPLACE_ADDRESS as Address;
    if (!registry || !marketplace)
      throw new Error("Contracts are not configured yet.");
    return { registry, marketplace };
  }
  async function openStrategy(item: PublicStrategy, n = item.latestVersion) {
    setPurchaseHash(
      localStorage.getItem(`bf-purchase:${data?.user}:${item.id}:${n}`) ?? "",
    );
    setLinkAmount(undefined);
    setSelected(item);
    setVersion(n);
    setDetail(null);
    setAdapted(null);
    setEditPrice(formatUsdc(item.price));
    setEditRules("");
    setError("");
    if (
      data?.user &&
      (item.creator === data.user ||
        data.purchases.some((p) => p.strategyId === item.id && p.version === n))
    )
      await run(async () => {
        const r = await api<{ version: StrategyVersion }>(
          `strategies/${item.id}/details?version=${n}`,
        );
        setDetail(r.version);
        setEditRules(r.version.rules);
      });
  }
  // Opens the strategy with the amount and limits of its current link, ready to match again.
  function openLinked(s: LinkedSleeve, n: number) {
    const item = strategies.find((x) => x.id === s.strategyId);
    if (!item) return;
    void openStrategy(item, n);
    setPolicy(s.policy);
    setLinkAmount(amountText(s.value));
  }
  async function purchase() {
    if (!requireLogin() || !selected) return;
    await run(async () => {
      if (purchased) {
        const r = await api<{ version: StrategyVersion }>(
          `strategies/${selected.id}/details?version=${version}`,
        );
        setDetail(r.version);
        return;
      }
      let txHash: Hex | undefined = purchaseHash
        ? (purchaseHash as Hex)
        : undefined;
      if (onchain && !txHash) {
        if (!selected.chainId)
          throw new Error("This strategy is not published onchain yet.");
        const { marketplace } = addresses();
        const allowance = await client.readContract({
          address: net.usdc,
          abi: erc20Abi,
          functionName: "allowance",
          args: [account.address!, marketplace],
        });
        if (allowance < BigInt(selected.price))
          await write(net.usdc, erc20Abi, "approve", [
            marketplace,
            BigInt(selected.price),
          ]);
        txHash = await write(marketplace, marketplaceAbi, "purchaseCopy", [
          BigInt(selected.chainId),
          BigInt(version),
          BigInt(selected.price),
        ]);
        setPurchaseHash(txHash);
        localStorage.setItem(
          `bf-purchase:${data?.user}:${selected.id}:${version}`,
          txHash,
        );
      }
      await api(`strategies/${selected.id}/purchase`, {
        version,
        expectedPrice: selected.price,
        txHash,
      });
      localStorage.removeItem(
        `bf-purchase:${data?.user}:${selected.id}:${version}`,
      );
      setPurchaseHash("");
      await refresh();
      const r = await api<{ version: StrategyVersion }>(
        `strategies/${selected.id}/details?version=${version}`,
      );
      setDetail(r.version);
      setNotice(
        data?.mode === "demo"
          ? "Demo copy complete. No real payment was made."
          : `${net.name} payment verified. You now have access to this version.`,
      );
    });
  }
  async function publish() {
    if (!requireLogin()) return;
    await run(async () => {
      const errors = validateAllocation(draft, policy);
      if (errors.length) throw new Error(errors.join(" "));
      const units = parseUsdc(price);
      if (units <= 0n) throw new Error("Enter a positive price.");
      let chainId: string | undefined;
      if (onchain) {
        const { registry } = addresses();
        // Keep the plaintext locally until the backend confirms: chain only stores hashes.
        const pending: PendingPublish = {
          name,
          description,
          category: "US technology",
          risk: policy.risk,
          allocation: draft,
          rules,
        };
        localStorage.setItem(pendingKey(data.user!), JSON.stringify(pending));
        const hash = await write(registry, registryAbi, "createStrategy", [
          metadataHash(pending),
          units,
          account.address!,
        ]);
        const receipt = await client.getTransactionReceipt({ hash });
        for (const log of receipt.logs) {
          if (log.address.toLowerCase() !== registry.toLowerCase()) continue;
          try {
            const e = decodeEventLog({
              abi: registryAbi,
              data: log.data,
              topics: log.topics,
            });
            if (e.eventName === "StrategyCreated")
              chainId = e.args.id.toString();
          } catch {}
        }
        if (!chainId) throw new Error("Strategy id not found.");
        localStorage.setItem(
          pendingKey(data.user!),
          JSON.stringify({ ...pending, chainId }),
        );
        await write(registry, registryAbi, "publishVersion", [
          BigInt(chainId),
          versionHash(draft, rules),
        ]);
      }
      await api("strategies", {
        name,
        description,
        category: "US technology",
        risk: policy.risk,
        price,
        allocation: draft,
        rules,
        chainId,
      });
      if (data?.user) localStorage.removeItem(pendingKey(data.user));
      await refresh();
      setNotice(
        "Your strategy is published. Manage it from the Creator Dashboard.",
      );
    });
  }
  const user = data?.user,
    strategies = data?.strategies ?? [];
  const visible = strategies
    .filter(
      (s) =>
        (filter === "all" || s.risk === filter) &&
        `${s.name} ${s.creatorName}`
          .toLowerCase()
          .includes(search.toLowerCase()),
    )
    .sort((a, b) =>
      sort === "copies"
        ? b.copies - a.copies
        : sort === "risk"
          ? b.score - a.score
          : 0,
    );
  const own = strategies.filter((s) => s.creator === user),
    ownPurchases = data?.purchases ?? [],
    portfolios = data?.portfolios ?? [];
  // Copied strategies without a link yet: the newest purchased version of each.
  const linkedIds = new Set(wallet.data?.sleeves.map((s) => s.strategyId)),
    unlinked = strategies
      .filter((s) => !linkedIds.has(s.id))
      .flatMap((s) => {
        const versions = ownPurchases.filter((p) => p.strategyId === s.id).map((p) => p.version);
        return versions.length ? [{ strategyId: s.id, version: Math.max(...versions), name: s.name }] : [];
      });
  const title =
    page === "build"
      ? "Your next strategy starts here."
      : page === "portfolio"
        ? "My Portfolio"
        : page === "creator"
          ? "Creator Dashboard"
          : "Strategy marketplace";
  const purchased =
    selected &&
    ownPurchases.find(
      (p) => p.strategyId === selected.id && p.version === version,
    );
  const owned = selected?.creator === user;
  const fee = selected ? splitFee(BigInt(selected.price)) : null;

  return (
    <div className="min-h-screen">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:bg-background focus:p-4"
      >
        Skip to content
      </a>
      <header className="border-b border-border bg-card/40">
        <div className="mx-auto flex max-w-[1520px] flex-wrap items-center justify-between gap-x-5 px-5 md:px-10">
          <Link
            href="/"
            className="flex items-center gap-2.5 py-4"
            aria-label="Basefolio home"
          >
            <img src="/logo.png" alt="" aria-hidden="true" width={40} height={40} className="size-10 shrink-0 rounded-lg" />
            <span className="text-xl font-bold tracking-tight">Basefolio</span>
          </Link>
          <nav
            aria-label="Main menu"
            className="site-nav order-3 flex w-full items-center gap-1 overflow-x-auto py-2 xl:order-none xl:w-auto"
          >
            {navigation.map((n) => (
              <Link
                className="nav-link"
                aria-current={page === n.key ? "page" : undefined}
                key={n.key}
                href={n.href}
              >
                <n.icon className="nav-icon" aria-hidden="true" />
                {n.label}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-3">
            <span className="hidden items-center gap-1.5 text-xs text-muted-foreground sm:flex">
              <span className="size-1.5 rounded-full bg-success" />
              {data ? net.name : "…"}
            </span>
            <Button
              variant={user ? "outline" : "default"}
              size="sm"
              onClick={() => setWalletOpen(true)}
            >
              <Wallet data-icon="inline-start" />
              {user ? short(user) : "Connect wallet"}
            </Button>
          </div>
        </div>
      </header>
      <main id="main" className="page-shell">
        <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="size-1.5 rounded-full bg-primary" />
            <span>BUILT ON BASE</span>
            <span className="mx-1 text-border">/</span>
            <span>
              {page === "discover"
                ? "Discover strategies"
                : navigation.find((n) => n.key === page)?.label}
            </span>
          </div>
        </div>
        {error && (
          <Alert variant="destructive" className="mb-6" role="alert">
            <CircleHelp />
            <AlertTitle>Something went wrong</AlertTitle>
            <AlertDescription>
              {error}
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setError("");
                  refresh().catch((e) => setError(e.message));
                }}
              >
                Try again
              </Button>
            </AlertDescription>
          </Alert>
        )}
        {notice && (
          <Alert className="mb-6" role="status">
            <Check />
            <AlertTitle>Status</AlertTitle>
            <AlertDescription>{notice}</AlertDescription>
          </Alert>
        )}
        <div className="mb-8 flex flex-wrap items-end justify-between gap-5">
          <div>
            <p className="eyebrow mb-3">
              {page === "discover"
                ? "Ideas worth following"
                : page === "build"
                  ? "From insight to strategy"
                  : "Your Basefolio workspace"}
            </p>
            <h1 className="page-title">{title}</h1>
            {page !== "portfolio" && <p className="mt-4 max-w-2xl text-sm leading-relaxed text-muted-foreground md:text-base">
              {page === "discover"
                ? "Create → Publish → Copy → Earn. Discover strategies and adapt them to your risk profile. You stay in control."
                : page === "build"
                  ? "Turn your idea into an allocation, validate the risk rules and publish your strategy."
                  : "Your strategies, versions and copy revenue in one place."}
            </p>}
          </div>
          {page === "discover" && (
            <Button asChild>
              <Link href="/build">
                <Plus data-icon="inline-start" />
                Create strategy
              </Link>
            </Button>
          )}
        </div>
        {page === "discover" && (
          <>
            <div className="mb-9 grid gap-4 sm:grid-cols-3">
              <Stat
                label="Available strategies"
                value={String(strategies.length).padStart(2, "0")}
                detail="Explore the marketplace"
                icon={<Layers3 />}
              />
              <Stat
                label="Your funds, your control"
                value="Non-custodial"
                detail="Paper execution with your approval"
                icon={<ShieldCheck />}
              />
              <Stat
                label="Creator revenue share"
                value="85%"
                detail="10% platform · 5% reward pool"
                icon={<CircleDollarSign />}
              />
            </div>
            <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
              <ToggleGroup
                type="single"
                value={filter}
                onValueChange={(v) => v && setFilter(v)}
                spacing={2}
                aria-label="Risk filter"
                className="flex-wrap justify-start"
              >
                <ToggleGroupItem value="all">All</ToggleGroupItem>
                <ToggleGroupItem value="Conservative">Low Risk</ToggleGroupItem>
                <ToggleGroupItem value="Balanced">Balanced</ToggleGroupItem>
                <ToggleGroupItem value="Growth">Growth</ToggleGroupItem>
              </ToggleGroup>
              <div className="flex flex-wrap items-center gap-3">
                <InputGroup className="w-52">
                  <InputGroupAddon>
                    <Search />
                  </InputGroupAddon>
                  <InputGroupInput
                    aria-label="Search strategies"
                    placeholder="Search strategies…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </InputGroup>
                <NativeSelect
                  aria-label="Sort"
                  value={sort}
                  onChange={(e) => setSort(e.target.value)}
                >
                  <NativeSelectOption value="featured">
                    Featured
                  </NativeSelectOption>
                  <NativeSelectOption value="copies">
                    Most Copied
                  </NativeSelectOption>
                  <NativeSelectOption value="risk" disabled>
                    Risk-adjusted · awaiting history
                  </NativeSelectOption>
                </NativeSelect>
              </div>
            </div>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>
                {visible.length} strategies <span className="mx-2">·</span> Find
                your edge
              </span>
              <span className="flex items-center gap-1.5">
                <CircleHelp className="size-3.5" />
                Sample performance · not live returns
              </span>
            </div>
            {!data && !error ? (
              <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
                {[1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-96 rounded-xl" />
                ))}
              </div>
            ) : visible.length ? (
              <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
                {visible.map((s, i) => (
                  <Card key={s.id} className="strategy-card overflow-hidden">
                    <CardHeader>
                      <div className="mb-3 flex items-center justify-between">
                        <span className="flex size-10 items-center justify-center rounded-xl border border-border bg-muted text-xs font-bold">
                          {s.creatorName.slice(0, 2).toUpperCase()}
                        </span>
                        <Badge
                          variant={
                            s.risk === "Conservative"
                              ? "conservative"
                              : s.risk === "Growth"
                                ? "growth"
                                : "balanced"
                          }
                        >
                          {s.risk}
                        </Badge>
                      </div>
                      <CardTitle>
                        <button
                          className="text-left hover:underline"
                          onClick={() => openStrategy(s)}
                        >
                          {s.name}
                        </button>
                      </CardTitle>
                      <CardDescription>
                        @{s.creatorName}
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="flex flex-col gap-4">
                      <p className="line-clamp-2 min-h-10 text-sm leading-5 text-muted-foreground">
                        {s.description}
                      </p>
                      <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        <LockKeyhole className="size-3" />
                        {s.category} · paid allocation
                      </div>
                      <div className="text-success">
                        {s.performance ? (
                          <Sparkline series={s.performance.series} id={s.id} />
                        ) : (
                          <div className="flex h-16 items-center text-xs text-muted-foreground">
                            New strategy · no performance history yet
                          </div>
                        )}
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <p className="mb-1 text-xs text-muted-foreground">
                            Net getiri{" "}
                            <span className="text-[10px]">/ sample</span>
                          </p>
                          <p className="metric-value text-2xl text-success">
                            {s.performance ? `+${s.performance.net}%` : "—"}
                          </p>
                        </div>
                        <div>
                          <p className="mb-1 text-xs text-muted-foreground">
                            Max drawdown{" "}
                            <span className="text-[10px]">/ sample</span>
                          </p>
                          <p className="metric-value text-2xl text-destructive">
                            {s.performance
                              ? `−${s.performance.drawdown}%`
                              : "—"}
                          </p>
                        </div>
                      </div>
                      <Separator />
                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <span>
                          {s.copies}{" "}
                          {data?.mode === "demo"
                            ? "demo copies"
                            : "onchain copies"}
                        </span>
                        <span>
                          {s.performance
                            ? "90-day sample data"
                            : "New listing"}
                        </span>
                      </div>
                    </CardContent>
                    <CardFooter className="gap-3">
                      <Button
                        variant="outline"
                        size="icon"
                        aria-label={`${s.name} details`}
                        onClick={() => openStrategy(s)}
                      >
                        <ArrowUpRight />
                      </Button>
                      <Button
                        className="flex-1"
                        onClick={() => openStrategy(s)}
                      >
                        Copy · {formatUsdc(s.price)} USDC
                        <ArrowRight data-icon="inline-end" />
                      </Button>
                    </CardFooter>
                  </Card>
                ))}
              </div>
            ) : (
              <NoData
                title="No strategies found"
                description="Change the search or risk filter, or create a new strategy."
              />
            )}
            <div className="mt-8 flex items-start gap-3 rounded-xl border border-border p-5 text-xs leading-5 text-muted-foreground">
              <ShieldCheck className="mt-0.5 size-4 shrink-0" />
              <p>
                Stocks in this workspace are paper assets. Sample performance does not indicate future returns. Exact weights unlock after purchase, and a copied strategy is never applied without your approval.
              </p>
            </div>
          </>
        )}
        {page === "build" && (
          <div className="grid items-start gap-6 lg:grid-cols-[1.15fr_1fr]">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Sparkles className="size-5" />
                  Strategy studio
                </CardTitle>
                <CardDescription>
                  {data?.aiConfigured
                    ? "AI adapter connected. Suggestions pass through the policy validator."
                    : "Demo draft generator · no live AI connected. You can edit manually."}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <FieldGroup>
                  <Field>
                    <FieldLabel htmlFor="prompt">
                      What’s your investment thesis?
                    </FieldLabel>
                    <Textarea
                      id="prompt"
                      value={prompt}
                      onChange={(e) => setPrompt(e.target.value)}
                      rows={4}
                    />
                  </Field>
                  <PolicyFields value={policy} onChange={setPolicy} />
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => {
                      if (!requireLogin()) return;
                      run(async () => {
                        const r = await api<{
                          allocation: Allocation;
                          explanation: string;
                        }>("draft", { prompt, policy });
                        setDraft(r.allocation);
                        setDraftNote(r.explanation);
                      });
                    }}
                  >
                    <Sparkles data-icon="inline-start" />
                    Generate draft
                  </Button>
                  {draftNote && (
                    <Alert>
                      <AlertDescription>{draftNote}</AlertDescription>
                    </Alert>
                  )}
                  <Separator />
                  <Field>
                    <FieldLabel htmlFor="strategy-name">
                      Strategy name
                    </FieldLabel>
                    <Input
                      id="strategy-name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      maxLength={80}
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="description">
                      Public description
                    </FieldLabel>
                    <Textarea
                      id="description"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      maxLength={500}
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="rules">
                      Paid strategy rules
                    </FieldLabel>
                    <Textarea
                      id="rules"
                      value={rules}
                      onChange={(e) => setRules(e.target.value)}
                      maxLength={1000}
                    />
                  </Field>
                </FieldGroup>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Allocation & publish</CardTitle>
                <CardDescription>
                  Allowed assets · weights must total exactly 100%
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-6">
                <FieldGroup>
                  {draft.map((a, i) => (
                    <Field key={a.token} orientation="horizontal">
                      <FieldLabel
                        htmlFor={`weight-${a.token}`}
                        className="flex-1"
                      >
                        {a.token}
                      </FieldLabel>
                      <Input
                        id={`weight-${a.token}`}
                        className="w-24"
                        type="number"
                        min="0"
                        max="100"
                        step="0.01"
                        value={a.bps / 100}
                        onChange={(e) =>
                          setDraft(
                            draft.map((x, j) =>
                              j === i
                                ? {
                                    ...x,
                                    bps: Math.round(
                                      Number(e.target.value) * 100,
                                    ),
                                  }
                                : x,
                            ),
                          )
                        }
                      />
                      <span className="text-muted-foreground">%</span>
                      {a.token !== "USDC" && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          aria-label={`Remove ${a.token}`}
                          onClick={() =>
                            setDraft(draft.filter((_, j) => j !== i))
                          }
                        >
                          Remove
                        </Button>
                      )}
                    </Field>
                  ))}
                </FieldGroup>
                {STOCKS.some((s) => !draft.some((a) => a.token === s.token)) && (
                  <Field orientation="horizontal">
                    <FieldLabel htmlFor="add-stock" className="flex-1">
                      Add stock
                    </FieldLabel>
                    <NativeSelect
                      id="add-stock"
                      value=""
                      onChange={(e) => {
                        const token = e.target.value as Allocation[number]["token"];
                        if (token) setDraft([...draft, { token, bps: 0 }]);
                      }}
                    >
                      <NativeSelectOption value="">Select…</NativeSelectOption>
                      {STOCKS.filter(
                        (s) => !draft.some((a) => a.token === s.token),
                      ).map((s) => (
                        <NativeSelectOption key={s.token} value={s.token}>
                          {s.token} · {s.name}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                  </Field>
                )}
                <p className="text-xs text-muted-foreground">
                  Stocks come from the list of tokenized stocks Coinbase issues on Base. Basefolio does not trade them; paper portfolios use simulated prices.
                </p>
                <AllocationView allocation={draft} />
                <p
                  className={cn(
                    "text-sm",
                    draft.reduce((s, x) => s + x.bps, 0) === 10000
                      ? "text-success"
                      : "text-destructive",
                  )}
                >
                  Total: {draft.reduce((s, x) => s + x.bps, 0) / 100}%
                </p>
                <Separator />
                <Field>
                  <FieldLabel htmlFor="price">Copy price (USDC)</FieldLabel>
                  <Input
                    id="price"
                    inputMode="decimal"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                  />
                  <FieldDescription>
                    Creator 85% · Platform 10% · Reward pool 5%
                  </FieldDescription>
                </Field>
                <p className="text-xs leading-5 text-muted-foreground">
                  Publishing does not execute any portfolio trade.{" "}
                  {data?.mode === "demo"
                    ? "A demo publish is saved only to this local workspace."
                    : `Publishing on ${net.name} asks you to approve the registry and version transactions in your wallet${net.realFunds ? " and costs real ETH for gas" : ""}.`}
                </p>
              </CardContent>
              <CardFooter>
                <Button className="w-full" disabled={busy} onClick={publish}>
                  {busy ? (
                    <LoaderCircle
                      data-icon="inline-start"
                      className="animate-spin"
                    />
                  ) : (
                    <Plus data-icon="inline-start" />
                  )}
                  Publish strategy
                </Button>
              </CardFooter>
            </Card>
          </div>
        )}
        {(page === "creator" || page === "portfolio") &&
          !user && (
            <NoData
              title="Sign in to your workspace"
              description="Connect your wallet or pick a local demo account. Data is kept separate per account."
            />
          )}
        {page === "creator" && user && (
          <>
            <div className="mb-7 grid gap-4 sm:grid-cols-3">
              <Stat
                label="Published strategies"
                value={String(own.length)}
                detail="Versioned, creator-owned"
                icon={<Layers3 />}
              />
              <Stat
                label="Strategy copies"
                value={String(own.reduce((n, s) => n + s.copies, 0))}
                detail="Copies of your strategies"
                icon={<Copy />}
              />
              <CreatorRevenue />
            </div>
            {onchain && (
              <RecoveryPanel
                user={user}
                busy={busy}
                form={{
                  name,
                  description,
                  category: "US technology",
                  risk: policy.risk,
                  allocation: draft,
                  rules,
                }}
                run={run}
                onDone={async (message) => {
                  await refresh();
                  setNotice(message);
                }}
                retireVersion={(chainId, n) =>
                  write(addresses().registry, registryAbi, "retireVersion", [
                    BigInt(chainId),
                    BigInt(n),
                  ])
                }
                publishVersion={(chainId, hash) =>
                  write(addresses().registry, registryAbi, "publishVersion", [
                    BigInt(chainId),
                    hash,
                  ])
                }
              />
            )}
            {own.length ? (
              <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
                {own.map((s) => (
                  <Card key={s.id}>
                    <CardHeader>
                      <CardTitle>{s.name}</CardTitle>
                      <CardDescription>
                        {s.copies} copies
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      <p className="metric-value text-2xl">
                        {formatUsdc(s.price)} USDC
                      </p>
                      <p className="mt-2 text-xs text-muted-foreground">
                        Price changes apply only to new purchases.
                      </p>
                    </CardContent>
                    <CardFooter>
                      <Button variant="outline" onClick={() => openStrategy(s)}>
                        <SlidersHorizontal data-icon="inline-start" />
                        Manage price & versions
                      </Button>
                    </CardFooter>
                  </Card>
                ))}
              </div>
            ) : (
              <NoData
                title="Publish your first strategy"
                description="Create, validate and price an allocation on the Build & Publish screen."
              />
            )}
          </>
        )}
        {page === "portfolio" && walletAddress && <WalletHoldings {...wallet} />}
        {page === "portfolio" && wallet.data && (
          <LinkedStrategies
            wallet={wallet.data}
            unlinked={unlinked}
            owned={(id, n) => ownPurchases.some((p) => p.strategyId === id && p.version === n)}
            onOpen={openLinked}
            onLink={(id, n) => {
              const item = strategies.find((s) => s.id === id);
              if (item) void openStrategy(item, n);
            }}
            onAgent={(s) => {
              setAgentScope(s.id);
              document.getElementById("agents")?.scrollIntoView({ behavior: "smooth" });
            }}
            onChanged={wallet.load}
          />
        )}
        {page === "portfolio" && walletAddress && data && (
          <div id="agents" className="scroll-mt-6">
          <AgentsPanel
            sleeves={wallet.data?.sleeves ?? []}
            scope={agentScope ?? wallet.data?.sleeves[0]?.id ?? ""}
            onScope={setAgentScope}
            info={data.agents}
            day={data.paper.day}
            signPayment={signAgentPayment}
            onPortfolioChanged={async (message) => {
              await refresh();
              setNotice(message);
            }}
          />
          </div>
        )}
        {page === "portfolio" && walletAddress && data && (
          <div className="mb-4">
            <h2 className="text-lg font-semibold">Paper trials</h2>
            <p className="text-sm text-muted-foreground">Try a strategy with simulated prices before linking it. These are not part of your wallet.</p>
          </div>
        )}
        {page === "portfolio" && user && data && (
          <div className="rise mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card/50 px-4 py-3 text-sm" style={stagger(1)}>
            <span className="flex flex-wrap items-center gap-2 text-muted-foreground">
              <CalendarClock className="size-4" />
              Simulation day:{" "}
              <span className="whitespace-nowrap font-mono text-foreground">
                {data.paper.date}
              </span>
              {data.paper.offsetDays > 0 && (
                <Badge variant="outline">demo +{data.paper.offsetDays} days</Badge>
              )}
            </span>
            {data.mode === "demo" && (
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await api("paper/advance", { days: 30 });
                    await refresh();
                    setNotice("Demo simulation clock advanced 30 days. Values were recalculated with simulated prices.");
                  })
                }
              >
                Demo: advance 30 days
              </Button>
            )}
          </div>
        )}
        {page === "portfolio" && user && portfolios.length > 0 && (
          <PaperSummary portfolios={portfolios} />
        )}
        {page === "portfolio" &&
          user &&
          (portfolios.length ? (
            <div className="grid items-start gap-5 md:grid-cols-2 xl:grid-cols-3">
              {portfolios.map((p, i) => (
                <PaperPortfolioCard
                  key={p.id}
                  portfolio={p}
                  busy={busy}
                  index={i}
                  name={
                    strategies.find((s) => s.id === p.strategyId)?.name ??
                    "Strategy"
                  }
                  onReview={() => {
                    const s = strategies.find((s) => s.id === p.strategyId);
                    if (s) openStrategy(s, p.version);
                  }}
                  onRebalance={() =>
                    run(async () => {
                      await api(`portfolios/${p.id}/rebalance`, {
                        approved: true,
                        expectedDay: p.valuation.day,
                      });
                      await refresh();
                      setNotice("Paper rebalance applied with your approval; weights are back on target.");
                    })
                  }
                />
              ))}
            </div>
          ) : (
            <NoData
              title="Your paper portfolio will appear here"
              description="Personalize a strategy you bought, check the allocation and create a portfolio with your explicit approval."
            />
          ))}
        <footer className="mt-12 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-6 text-xs text-muted-foreground">
          <span>
            Basefolio <span className="mx-2">© 2026</span> Create strategies.
            Share intelligence.
          </span>
        </footer>
      </main>
      <Dialog open={walletOpen} onOpenChange={setWalletOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Your Basefolio workspace</DialogTitle>
            <DialogDescription>
              {data?.mode === "demo"
                ? "Demo accounts need no real wallet or payment."
                : "Sign in with a wallet signature. Signing does not authorize any payment."}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3">
            {data?.mode === "demo" && (
              <>
                <Button disabled={busy} onClick={() => demoLogin("creator")}>
                  Continue as Demo Creator
                </Button>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => demoLogin("copier")}
                >
                  Continue as Demo Copier
                </Button>
                <Separator />
              </>
            )}
            <Button variant="outline" disabled={busy} onClick={walletLogin}>
              <Wallet data-icon="inline-start" />
              Connect wallet & sign in
            </Button>
            {user && (
              <Button
                variant="ghost"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await api("auth/logout", {});
                    disconnect.disconnect();
                    await refresh();
                    setSelected(null);
                    setDetail(null);
                    setWalletOpen(false);
                  })
                }
              >
                <LogOut data-icon="inline-start" />
                Sign out
              </Button>
            )}
            {busy && (
              <p role="status" className="text-sm text-muted-foreground">
                Waiting for transaction…
              </p>
            )}
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
          </div>
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!selected}
        onOpenChange={(open) => {
          if (!busy && !open) {
            setSelected(null);
            setDetail(null);
            setAdapted(null);
          }
        }}
      >
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{selected?.name}</DialogTitle>
            <DialogDescription>
              @{selected?.creatorName} · {selected?.risk} ·{" "}
              {data?.mode === "demo" ? "Demo" : net.realFunds ? "Mainnet" : "Testnet"}
            </DialogDescription>
          </DialogHeader>
          {selected && (
            <div className="flex flex-col gap-5">
              <Field>
                <FieldLabel htmlFor="version">Strategy version</FieldLabel>
                <NativeSelect
                  id="version"
                  disabled={busy}
                  value={version}
                  onChange={(e) =>
                    openStrategy(selected, Number(e.target.value))
                  }
                >
                  {selected.versionNumbers.map((n) => (
                    <NativeSelectOption key={n} value={n}>
                      Version {n}
                      {n === selected.latestVersion ? " · latest" : ""}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </Field>
              <p className="text-sm text-muted-foreground">
                {selected.description}
              </p>
              {detail ? (
                <>
                  <Badge variant="conservative" className="w-fit">
                    <Check data-icon="inline-start" />
                    {owned ? "Creator access" : "Purchased version"}
                  </Badge>
                  <AllocationView allocation={detail.allocation} />
                  <p className="text-sm leading-6 text-muted-foreground">
                    {detail.rules}
                  </p>
                  <Separator />
                  {owned ? (
                    <>
                      <Field>
                        <FieldLabel htmlFor="edit-price">
                          New copy price (USDC)
                        </FieldLabel>
                        <Input
                          id="edit-price"
                          value={editPrice}
                          onChange={(e) => setEditPrice(e.target.value)}
                        />
                      </Field>
                      <Button
                        variant="outline"
                        disabled={busy}
                        onClick={() =>
                          run(async () => {
                            if (onchain)
                              await write(
                                addresses().registry,
                                registryAbi,
                                "updateStrategyPrice",
                                [
                                  BigInt(selected.chainId!),
                                  parseUsdc(editPrice),
                                ],
                              );
                            await api(`strategies/${selected.id}/price`, {
                              price: editPrice,
                            });
                            await refresh();
                            setNotice("Price updated.");
                            setSelected(null);
                          })
                        }
                      >
                        Update price
                      </Button>
                      <Field>
                        <FieldLabel htmlFor="edit-rules">
                          New version rules
                        </FieldLabel>
                        <Textarea
                          id="edit-rules"
                          value={editRules}
                          onChange={(e) => setEditRules(e.target.value)}
                        />
                        <FieldDescription>
                          The current allocation is kept; the new rules are published as a new immutable version.
                        </FieldDescription>
                      </Field>
                      <Button
                        disabled={busy}
                        onClick={() =>
                          run(async () => {
                            const versionKey = `bf-version:${data?.user}:${selected.id}`;
                            if (onchain) {
                              localStorage.setItem(
                                versionKey,
                                JSON.stringify({
                                  allocation: detail.allocation,
                                  rules: editRules,
                                }),
                              );
                              await write(
                                addresses().registry,
                                registryAbi,
                                "publishVersion",
                                [
                                  BigInt(selected.chainId!),
                                  versionHash(detail.allocation, editRules),
                                ],
                              );
                            }
                            await api(`strategies/${selected.id}/version`, {
                              allocation: detail.allocation,
                              rules: editRules,
                            });
                            localStorage.removeItem(versionKey);
                            await refresh();
                            setNotice(
                              "New version published. Earlier purchases stay tied to their version.",
                            );
                            setSelected(null);
                          })
                        }
                      >
                        Publish new version
                      </Button>
                    </>
                  ) : (
                    <>
                      <PolicyFields
                        value={policy}
                        onChange={(v) => {
                          setPolicy(v);
                          setAdapted(null);
                        }}
                      />
                      {walletAddress && (
                        <>
                          <LinkToWallet
                            key={`${selected.id}:${version}:${linkAmount ?? ""}`}
                            strategyId={selected.id}
                            version={version}
                            policy={policy}
                            initialAmount={linkAmount}
                            onLinked={async () => {
                              setSelected(null);
                              if (page !== "portfolio") router.push("/portfolio");
                              else {
                                await wallet.load();
                                setNotice("The strategy is linked to your wallet. Nothing was traded.");
                              }
                            }}
                          />
                          <p className="text-sm font-medium">Or try it on paper first</p>
                        </>
                      )}
                      <Button
                        variant="outline"
                        disabled={busy}
                        onClick={() =>
                          run(async () =>
                            setAdapted(
                              await api(
                                `strategies/${selected.id}/personalize`,
                                { version, policy },
                              ),
                            ),
                          )
                        }
                      >
                        <SlidersHorizontal data-icon="inline-start" />
                        Adapt to my risk
                      </Button>
                      {adapted && (
                        <>
                          <Alert>
                            <ShieldCheck />
                            <AlertTitle>Policy validated</AlertTitle>
                            <AlertDescription>
                              {adapted.explanation}
                            </AlertDescription>
                          </Alert>
                          <AllocationView allocation={adapted.allocation} />
                          <Field>
                            <FieldLabel htmlFor="paper-amount">
                              Paper portfolio amount (USDC)
                            </FieldLabel>
                            <Input
                              id="paper-amount"
                              value={amount}
                              onChange={(e) => setAmount(e.target.value)}
                              inputMode="decimal"
                            />
                          </Field>
                          <Button
                            disabled={busy}
                            onClick={() =>
                              run(async () => {
                                await api(`strategies/${selected.id}/execute`, {
                                  version,
                                  policy,
                                  amount,
                                  approved: true,
                                });
                                await refresh();
                                setNotice(
                                  "Paper portfolio created with the allocation you approved. View it in My Portfolio.",
                                );
                                setSelected(null);
                              })
                            }
                          >
                            <Check data-icon="inline-start" />
                            Approve allocation & create paper portfolio
                          </Button>
                        </>
                      )}
                    </>
                  )}
                </>
              ) : (
                <>
                  <div className="rounded-xl border border-dashed border-border bg-muted/40 p-6 text-center">
                    <LockKeyhole className="mx-auto mb-3 size-6 text-muted-foreground" />
                    <p className="text-sm font-medium">
                      Strategy details are locked
                    </p>
                    <p className="mt-2 text-xs leading-5 text-muted-foreground">
                      Exact weights and rules unlock only for the version you buy.
                    </p>
                  </div>
                  <div className="flex items-baseline justify-between">
                    <span className="text-sm text-muted-foreground">
                      One-time copy fee
                    </span>
                    <strong className="text-xl">
                      {formatUsdc(selected.price)} USDC
                    </strong>
                  </div>
                  <div className="grid grid-cols-3 gap-2 rounded-lg bg-muted p-4 text-xs">
                    <div className="flex flex-col gap-2 text-muted-foreground">
                      Creator · 85%
                      <span className="text-foreground">
                        {fee && formatUsdc(fee.creator)}
                      </span>
                    </div>
                    <div className="flex flex-col gap-2 text-muted-foreground">
                      Platform · 10%
                      <span className="text-foreground">
                        {fee && formatUsdc(fee.platform)}
                      </span>
                    </div>
                    <div className="flex flex-col gap-2 text-muted-foreground">
                      Reward · 5%
                      <span className="text-foreground">
                        {fee && formatUsdc(fee.reward)}
                      </span>
                    </div>
                  </div>
                  <p className="text-xs leading-5 text-muted-foreground">
                    {data?.mode === "demo"
                      ? "A demo copy needs no real payment or gas."
                      : net.realFunds
                        ? "This is a real USDC payment on Base mainnet and cannot be reversed. The token allowance and the payment need separate wallet approvals. Gas is not included in the copy price; your wallet shows it."
                        : "Base Sepolia test USDC only. The token allowance and the payment need separate wallet approvals. Gas is not included in the copy price; your wallet shows it."}{" "}
                    Buying a strategy places no trades; past performance does not guarantee returns.
                  </p>
                  {onchain && (
                    <Field>
                      <FieldLabel htmlFor="purchase-hash">
                        Paid transaction hash (optional)
                      </FieldLabel>
                      <Input
                        id="purchase-hash"
                        placeholder="0x…"
                        value={purchaseHash}
                        onChange={(e) => setPurchaseHash(e.target.value)}
                      />
                      <FieldDescription>
                        If you already paid, enter the hash to sync access; no second payment is sent.
                      </FieldDescription>
                    </Field>
                  )}
                  <Button disabled={busy} onClick={purchase}>
                    {busy ? (
                      <LoaderCircle
                        className="animate-spin"
                        data-icon="inline-start"
                      />
                    ) : (
                      <Copy data-icon="inline-start" />
                    )}
                    {purchased
                      ? "Reload access"
                      : purchaseHash
                        ? "Verify paid transaction"
                        : data?.mode === "demo"
                          ? `Demo copy · ${formatUsdc(selected.price)} USDC`
                          : `Approve payment · ${formatUsdc(selected.price)} USDC`}
                  </Button>
                </>
              )}
              {busy && (
                <p role="status" className="text-xs text-muted-foreground">
                  Processing…
                </p>
              )}
              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
function Stat({
  label,
  value,
  detail,
  icon,
}: {
  label: string;
  value: string;
  detail: string;
  icon: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-3 rounded-xl border border-border bg-card/50 p-5">
      <div>
        <p className="mb-3 text-xs text-muted-foreground">{label}</p>
        <p className="metric-value text-2xl">{value}</p>
        <p className="mt-2 text-[11px] text-muted-foreground">{detail}</p>
      </div>
      <span className="text-muted-foreground [&>svg]:size-4">{icon}</span>
    </div>
  );
}
function CreatorRevenue() {
  const [revenue, setRevenue] = useState<string | null>(null);
  useEffect(() => {
    api<{ revenue: string }>("creator/revenue")
      .then((r) => setRevenue(r.revenue))
      .catch(() => setRevenue(null));
  }, []);
  return (
    <Stat
      label="Total creator revenue"
      value={revenue ? `${formatUsdc(revenue)} USDC` : "—"}
      detail="All copies of your strategies"
      icon={<TrendingUp />}
    />
  );
}
