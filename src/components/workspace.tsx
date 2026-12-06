"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  useAccount,
  useConnect,
  useDisconnect,
  useSignMessage,
  useSwitchChain,
  useWalletClient,
} from "wagmi";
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
  ExternalLink,
  LoaderCircle,
  TrendingUp,
  CircleDollarSign,
  Compass,
  ChartNoAxesCombined,
  LayoutDashboard,
  ShoppingBag,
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
import { USDC, registryAbi, marketplaceAbi } from "@/lib/chain";
import { metadataHash, versionHash } from "@/lib/hash";
import { dayDate, type Valuation } from "@/lib/paper";
import { STOCKS, tokenName } from "@/lib/assets";
import { cn } from "@/lib/utils";
import { createPublicClient, http, decodeEventLog } from "viem";
import { baseSepolia } from "viem/chains";

type Bootstrap = {
  mode: "demo" | "testnet";
  user: string | null;
  strategies: PublicStrategy[];
  purchases: Purchase[];
  portfolios: (Portfolio & { valuation: Valuation })[];
  paper: { simulated: true; day: number; date: string; offsetDays: number };
  aiConfigured: boolean;
};
const navigation = [
  { key: "discover", label: "Discover", href: "/", icon: Compass },
  { key: "build", label: "Build & Publish", href: "/build", icon: Sparkles },
  { key: "portfolio", label: "My Portfolio", href: "/portfolio", icon: ChartNoAxesCombined },
  { key: "creator", label: "Creator Dashboard", href: "/creator", icon: LayoutDashboard },
  { key: "purchases", label: "My Purchases", href: "/purchases", icon: ShoppingBag },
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
  if (!r.ok) throw new Error(data.error ?? "İşlem tamamlanamadı.");
  return data;
}
const client = createPublicClient({ chain: baseSepolia, transport: http() });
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
  label = "Örnek performans eğrisi",
}: {
  series: number[];
  id: string;
  label?: string;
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
      <polygon points={`0,70 ${points} 300,70`} fill={`url(#g-${id})`} />
      <polyline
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
function PaperPortfolioCard({
  portfolio,
  name,
  busy,
  onReview,
  onRebalance,
}: {
  portfolio: Portfolio & { valuation: Valuation };
  name: string;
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
    <Card>
      <CardHeader>
        <div className="flex flex-wrap gap-2">
          <Badge variant="outline">Paper portfolio</Badge>
          <Badge variant="secondary">Simüle fiyat</Badge>
        </div>
        <CardTitle>{name}</CardTitle>
        <CardDescription>
          {portfolio.policy.risk} · {dayDate(v.startDay)} başlangıç ·{" "}
          {v.day - v.startDay} gün
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <div>
          <p className="text-xs text-muted-foreground">Simüle güncel değer</p>
          <p className="metric-value text-3xl">{usdcLabel(v.value)}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Başlangıç {usdcLabel(v.invested)}
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-lg border border-border p-3">
            <p className="text-[11px] text-muted-foreground">Simüle getiri</p>
            <p
              className={cn(
                "metric-value text-lg",
                v.returnBps > 0 && "text-emerald-400",
                v.returnBps < 0 && "text-red-400",
              )}
            >
              {pct(v.returnBps, true)}
            </p>
          </div>
          <div className="rounded-lg border border-border p-3">
            <p className="text-[11px] text-muted-foreground">Max drawdown</p>
            <p className="metric-value text-lg">{pct(-v.maxDrawdownBps)}</p>
            {v.currentDrawdownBps >= 1000 && (
              <p className="mt-1 text-[11px] text-amber-400">
                Zirveden {pct(v.currentDrawdownBps)} aşağıda
              </p>
            )}
          </div>
        </div>
        {curve ? (
          <div className="text-primary">
            <Sparkline
              series={curve}
              id={portfolio.id}
              label="Simüle paper portföy değer eğrisi"
            />
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            Değer eğrisi en az iki simülasyon gününden sonra görünür.
          </p>
        )}
        <Separator />
        <div className="flex flex-col gap-2">
          <p className="text-xs text-muted-foreground">
            Güncel ağırlık / hedef
          </p>
          {v.weights.map((w) => (
            <div
              key={w.token}
              className="flex items-center justify-between text-sm"
            >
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
          ))}
        </div>
        {v.rebalance.needed ? (
          <Alert>
            <Scale />
            <AlertTitle>
              Rebalance önerisi · en büyük sapma {pct(v.driftBps)}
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
                    Paper işlemdir; gerçek swap, gas veya DEX ücreti yoktur.
                    Fark USDC ile karşılanır.
                  </p>
                </div>
              ) : (
                "Hedef ağırlıktan 5 puan veya daha fazla sapma var. İşlem senin onayın olmadan yapılmaz."
              )}
            </AlertDescription>
          </Alert>
        ) : (
          <p className="text-xs text-muted-foreground">
            Sapma {pct(v.driftBps)}; 5 puan eşiğinin altında, rebalance
            gerekmiyor.
          </p>
        )}
        <p className="text-[11px] leading-5 text-muted-foreground">
          Değerler deterministik simülasyon fiyatlarıyla hesaplanır; gerçek
          piyasa verisi veya canlı getiri değildir.
        </p>
      </CardContent>
      <CardFooter className="flex flex-wrap gap-2">
        {v.rebalance.needed && !confirming && (
          <Button onClick={() => setConfirming(true)}>
            <Scale data-icon="inline-start" />
            Öneriyi incele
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
              Onaylıyorum, uygula
            </Button>
            <Button variant="ghost" onClick={() => setConfirming(false)}>
              Vazgeç
            </Button>
          </>
        )}
        <Button variant="outline" onClick={onReview}>
          Strateji sürümünü aç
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
      .catch((e) => setFailed(e instanceof Error ? e.message : "Okunamadı."));
  }, []);
  useEffect(load, [load]);
  if (failed)
    return (
      <Alert variant="destructive" className="mb-7">
        <LifeBuoy />
        <AlertTitle>Zincir kayıtları okunamadı</AlertTitle>
        <AlertDescription>
          {failed}{" "}
          <Button size="sm" variant="outline" onClick={load}>
            Tekrar dene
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
          Yarım kalan yayınlar
        </CardTitle>
        <CardDescription>
          Zincirde olup Basefolio kaydı eksik kalan işlemler. Zincirde yalnızca
          hash bulunduğu için kayıt, yalnızca aynı içerikle tamamlanabilir.
          {!report.fullScan &&
            ` Son bloklar tarandı (${report.scannedFrom}–${report.scannedTo}); tam tarama için REGISTRY_DEPLOY_BLOCK ayarla.`}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {report.orphans.map((o) => {
          const source =
            local && metadataHash(local) === o.metadataHash
              ? { label: "bu tarayıcıda saklanan taslak", value: local }
              : metadataHash(form) === o.metadataHash
                ? { label: "Build & Publish formu", value: form }
                : null;
          return (
            <div
              key={o.chainId}
              className="flex flex-col gap-3 rounded-lg border border-border p-4"
            >
              <p className="text-sm">
                Zincir strateji #{o.chainId} · {formatUsdc(o.price)} USDC ·{" "}
                {o.latestVersion
                  ? `${o.latestVersion} sürüm zincirde`
                  : "sürüm henüz zincirde değil"}
              </p>
              <p className="text-xs text-muted-foreground">
                {source
                  ? `İçerik kaynağı: ${source.label} (zincirdeki hash ile eşleşiyor).`
                  : "Eşleşen içerik bulunamadı. Build & Publish formunu bu stratejiyi oluşturduğun ad, açıklama ve riskle aynı doldur; buton açılır."}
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
                    await onDone("Yarım kalan yayın tamamlandı.");
                    load();
                  })
                }
              >
                {o.latestVersion === 0
                  ? "Sürümü zincirde yayımla ve kaydı tamamla"
                  : "Kaydı tamamla"}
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
                    Zincir fiyatı {formatUsdc(d.chainPrice)} USDC, kayıtlı fiyat{" "}
                    {formatUsdc(d.backendPrice)} USDC.
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      run(async () => {
                        await api(`strategies/${d.id}/sync`, {});
                        await onDone("Fiyat zincirdeki değerle eşitlendi.");
                        load();
                      })
                    }
                  >
                    Fiyatı zincirden al
                  </Button>
                </div>
              )}
              {d.missingVersions.length > 0 && (
                <div className="flex flex-col gap-2 text-sm">
                  <span>
                    Zincirde kaydı eksik sürüm: v
                    {d.missingVersions.join(", v")}. Basefolio bu sürümleri
                    listelemez, ancak kontrat üzerinden satın alınabilirler.
                    İçeriği kaybolduysa satıştan kaldır; işlem geri alınamaz ve
                    mevcut erişimleri etkilemez.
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
                            `v${n} zincirde kalıcı olarak satıştan kaldırılacak. Bu işlem geri alınamaz. Devam edilsin mi?`,
                          ) &&
                          run(async () => {
                            await retireVersion(d.chainId, n);
                            await onDone(`v${n} zincirde satıştan kaldırıldı.`);
                            load();
                          })
                        }
                      >
                        v{n} sürümünü satıştan kaldır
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
                          await onDone("Eksik sürüm kaydı tamamlandı.");
                          load();
                        })
                      }
                    >
                      Saklanan taslakla sürüm kaydını tamamla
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
        <FieldLabel htmlFor="risk">Risk profili</FieldLabel>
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
          <FieldLabel htmlFor="max-asset">Maks. hisse (%)</FieldLabel>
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
        Risk profili ek alt ve üst sınırlar uygular. USDC, hisse yoğunlaşma
        limitine dahil değildir.
      </FieldDescription>
    </FieldGroup>
  );
}

export function Workspace({ page }: { page: string }) {
  const [data, setData] = useState<Bootstrap | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");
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
    "Orta riskli teknoloji portföyü oluştur. En az %30 USDC tut, tek hisse en fazla %40 olsun.",
  );
  const [draft, setDraft] = useState<Allocation>([
    { token: "USDC", bps: 3000 },
    { token: "NVDAc", bps: 3000 },
    { token: "AAPLc", bps: 2500 },
    { token: "MSFTc", bps: 1500 },
  ]);
  const [name, setName] = useState("My Balanced Strategy"),
    [description, setDescription] = useState(
      "Teknoloji liderleri ile nakit rezervini dengeleyen, aylık gözden geçirilen paper strateji.",
    );
  const [rules, setRules] = useState(
      "Aylık gözden geçir; 5 puan sapmada kullanıcı onayıyla yeniden dengele.",
    ),
    [price, setPrice] = useState("0.50"),
    [draftNote, setDraftNote] = useState("");
  const [editPrice, setEditPrice] = useState(""),
    [editRules, setEditRules] = useState(""),
    [purchaseHash, setPurchaseHash] = useState("");
  const account = useAccount(),
    connect = useConnect(),
    disconnect = useDisconnect(),
    sign = useSignMessage(),
    switchChain = useSwitchChain(),
    wallet = useWalletClient();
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
      setError(e instanceof Error ? e.message : "İşlem başarısız.");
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
          throw new Error("Tarayıcıda bir Ethereum cüzdanı bulunamadı.");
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
  async function write(
    address: Address,
    abi: typeof registryAbi | typeof marketplaceAbi | typeof erc20Abi,
    functionName: string,
    args: readonly unknown[],
  ): Promise<Hex> {
    if (account.chainId !== baseSepolia.id)
      await switchChain.switchChainAsync({ chainId: baseSepolia.id });
    if (
      !wallet.data ||
      !account.address ||
      data?.user?.toLowerCase() !== account.address.toLowerCase()
    )
      throw new Error("Giriş yaptığın cüzdanı bağla ve tekrar dene.");
    // Simulation catches chain errors before a wallet confirmation request.
    const simulation = await client.simulateContract({
      address,
      abi,
      functionName,
      args,
      account: account.address,
    } as Parameters<typeof client.simulateContract>[0]);
    const refreshed = await wallet.refetch();
    if (!refreshed.data) throw new Error("Cüzdan bağlantısı yenilenemedi.");
    const hash = await refreshed.data.writeContract(simulation.request);
    setNotice("İşlem gönderildi. Zincir onayı bekleniyor…");
    await client.waitForTransactionReceipt({ hash, confirmations: 2 });
    return hash;
  }
  function addresses() {
    const registry = process.env.NEXT_PUBLIC_REGISTRY_ADDRESS as Address,
      marketplace = process.env.NEXT_PUBLIC_MARKETPLACE_ADDRESS as Address;
    if (!registry || !marketplace)
      throw new Error("Testnet kontratları henüz yapılandırılmadı.");
    return { registry, marketplace };
  }
  async function openStrategy(item: PublicStrategy, n = item.latestVersion) {
    setPurchaseHash(
      localStorage.getItem(`bf-purchase:${data?.user}:${item.id}:${n}`) ?? "",
    );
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
      if (data?.mode === "testnet" && !txHash) {
        if (!selected.chainId)
          throw new Error("Strateji henüz zincirde yayımlanmadı.");
        const { marketplace } = addresses();
        const allowance = await client.readContract({
          address: USDC,
          abi: erc20Abi,
          functionName: "allowance",
          args: [account.address!, marketplace],
        });
        if (allowance < BigInt(selected.price))
          await write(USDC, erc20Abi, "approve", [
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
          ? "Demo kopyalama tamamlandı. Gerçek ödeme yapılmadı."
          : "Testnet ödemesi doğrulandı. Bu sürüme erişimin açıldı.",
      );
    });
  }
  async function publish() {
    if (!requireLogin()) return;
    await run(async () => {
      const errors = validateAllocation(draft, policy);
      if (errors.length) throw new Error(errors.join(" "));
      const units = parseUsdc(price);
      if (units <= 0n) throw new Error("Pozitif fiyat gir.");
      let chainId: string | undefined;
      if (data?.mode === "testnet") {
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
        if (!chainId) throw new Error("Strateji kimliği bulunamadı.");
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
        "Stratejin yayımlandı. Creator Dashboard'dan yönetebilirsin.",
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
  const title =
    page === "build"
      ? "Your next strategy starts here."
      : page === "portfolio"
        ? "My Portfolio"
        : page === "creator"
          ? "Creator Dashboard"
          : page === "purchases"
            ? "My Purchases"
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
        İçeriğe geç
      </a>
      <header className="border-b border-border bg-card/40">
        <div className="mx-auto flex max-w-[1520px] flex-wrap items-center justify-between gap-x-5 px-5 md:px-10">
          <Link
            href="/"
            className="flex items-center gap-2.5 py-4"
            aria-label="Basefolio ana sayfa"
          >
            <img src="/icon.svg" alt="" aria-hidden="true" width={40} height={40} className="size-10 shrink-0" />
            <span className="text-xl font-bold tracking-tight">Basefolio</span>
          </Link>
          <nav
            aria-label="Ana menü"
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
              Base Sepolia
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
          <Badge variant="outline">
            {!data ? "Loading workspace…" : data.mode === "demo"
              ? "Demo workspace · paper assets"
              : "Testnet · paper assets"}
          </Badge>
        </div>
        {error && (
          <Alert variant="destructive" className="mb-6" role="alert">
            <CircleHelp />
            <AlertTitle>İşlem tamamlanamadı</AlertTitle>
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
                Tekrar dene
              </Button>
            </AlertDescription>
          </Alert>
        )}
        {notice && (
          <Alert className="mb-6" role="status">
            <Check />
            <AlertTitle>İşlem durumu</AlertTitle>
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
            <p className="mt-4 max-w-2xl text-sm leading-relaxed text-muted-foreground md:text-base">
              {page === "discover"
                ? "Create → Publish → Copy → Earn. Stratejileri keşfet, kendi risk profiline uyarla. Kontrol her zaman sende."
                : page === "build"
                  ? "Fikrini bir dağılıma dönüştür. Risk kurallarını doğrula, kendi stratejini yayımla."
                  : page === "portfolio"
                    ? "Onayladığın paper portföyler. Gerçek varlık alımı veya otomatik işlem yapılmaz."
                    : page === "creator"
                      ? "Stratejilerin, sürümlerin ve kopyalama gelirlerin tek yerde."
                      : "Satın aldığın sürümlere eriş, risk profiline uyarla ve paper portföyünü oluştur."}
            </p>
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
                aria-label="Risk filtresi"
                className="flex-wrap justify-start"
              >
                <ToggleGroupItem value="all">Tümü</ToggleGroupItem>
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
                    aria-label="Strateji ara"
                    placeholder="Search strategies…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </InputGroup>
                <NativeSelect
                  aria-label="Sıralama"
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
                    Risk-adjusted · geçmiş bekleniyor
                  </NativeSelectOption>
                </NativeSelect>
              </div>
            </div>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>
                {visible.length} strateji <span className="mx-2">·</span> Find
                your edge
              </span>
              <span className="flex items-center gap-1.5">
                <CircleHelp className="size-3.5" />
                Örnek performans · canlı getiri değildir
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
                            Yeni strateji · henüz performans geçmişi yok
                          </div>
                        )}
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <p className="mb-1 text-xs text-muted-foreground">
                            Net getiri{" "}
                            <span className="text-[10px]">/ örnek</span>
                          </p>
                          <p className="metric-value text-2xl text-success">
                            {s.performance ? `+${s.performance.net}%` : "—"}
                          </p>
                        </div>
                        <div>
                          <p className="mb-1 text-xs text-muted-foreground">
                            Max drawdown{" "}
                            <span className="text-[10px]">/ örnek</span>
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
                            ? "demo kopyalama"
                            : "testnet kopyalama"}
                        </span>
                        <span>
                          {s.performance
                            ? "90 günlük örnek veri"
                            : "Yeni yayın"}
                        </span>
                      </div>
                    </CardContent>
                    <CardFooter className="gap-3">
                      <Button
                        variant="outline"
                        size="icon"
                        aria-label={`${s.name} ayrıntıları`}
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
                title="Strateji bulunamadı"
                description="Arama veya risk filtresini değiştir; yeni strateji oluşturabilirsin."
              />
            )}
            <div className="mt-8 flex items-start gap-3 rounded-xl border border-border p-5 text-xs leading-5 text-muted-foreground">
              <ShieldCheck className="mt-0.5 size-4 shrink-0" />
              <p>
                Bu çalışma alanındaki hisseler paper varlıklardır. Örnek
                performans gelecekteki getiriyi göstermez. Kesin ağırlıklar
                satın alma sonrasında açılır; kopyalanan strateji senin onayın
                olmadan uygulanmaz.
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
                    ? "AI adapter bağlı. Öneriler policy validator'dan geçer."
                    : "Demo taslak üreticisi · canlı AI bağlı değil. Manuel düzenleyebilirsin."}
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
                    Taslak oluştur
                  </Button>
                  {draftNote && (
                    <Alert>
                      <AlertDescription>{draftNote}</AlertDescription>
                    </Alert>
                  )}
                  <Separator />
                  <Field>
                    <FieldLabel htmlFor="strategy-name">
                      Strateji adı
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
                      Public açıklama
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
                      Ücretli strateji kuralları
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
                  İzinli varlıklar · yüzde toplamı tam 100 olmalı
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
                          aria-label={`${a.token} varlığını çıkar`}
                          onClick={() =>
                            setDraft(draft.filter((_, j) => j !== i))
                          }
                        >
                          Çıkar
                        </Button>
                      )}
                    </Field>
                  ))}
                </FieldGroup>
                {STOCKS.some((s) => !draft.some((a) => a.token === s.token)) && (
                  <Field orientation="horizontal">
                    <FieldLabel htmlFor="add-stock" className="flex-1">
                      Hisse ekle
                    </FieldLabel>
                    <NativeSelect
                      id="add-stock"
                      value=""
                      onChange={(e) => {
                        const token = e.target.value as Allocation[number]["token"];
                        if (token) setDraft([...draft, { token, bps: 0 }]);
                      }}
                    >
                      <NativeSelectOption value="">Seç…</NativeSelectOption>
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
                  Hisseler, Coinbase&apos;in Base üzerinde ihraç ettiği
                  tokenized stock listesinden gelir. Basefolio bunlarla işlem
                  yapmaz; paper portföyler simüle fiyat kullanır.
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
                  Toplam: {draft.reduce((s, x) => s + x.bps, 0) / 100}%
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
                    Creator %85 · Platform %10 · Reward Pool %5
                  </FieldDescription>
                </Field>
                <p className="text-xs leading-5 text-muted-foreground">
                  Yayımlama bir portföy işlemi gerçekleştirmez.{" "}
                  {data?.mode === "demo"
                    ? "Demo yayını yalnızca bu yerel çalışma alanına kaydedilir."
                    : "Testnet yayını için cüzdandan registry ve sürüm işlemlerini onaylaman gerekir."}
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
        {(page === "purchases" || page === "creator" || page === "portfolio") &&
          !user && (
            <NoData
              title="Çalışma alanına giriş yap"
              description="Cüzdanını bağla veya yerel demo hesabını seç. Verilerin hesabına göre ayrılır."
            />
          )}
        {page === "purchases" &&
          user &&
          (ownPurchases.length ? (
            <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
              {ownPurchases.map((p) => {
                const s = strategies.find((x) => x.id === p.strategyId);
                return (
                  s && (
                    <Card key={p.id}>
                      <CardHeader>
                        <Badge variant="outline" className="w-fit">
                          {p.mode}
                        </Badge>
                        <CardTitle>{s.name}</CardTitle>
                        <CardDescription>
                          {new Date(p.createdAt).toLocaleDateString("tr-TR")} ·{" "}
                          {formatUsdc(p.price)} USDC
                        </CardDescription>
                      </CardHeader>
                      <CardContent>
                        <p className="text-sm text-muted-foreground">
                          Satın aldığın sürüm korunur. Yeni sürümler ayrıca
                          erişim gerektirir.
                        </p>
                        {p.txHash && (
                          <a
                            className="mt-3 flex items-center gap-2 text-sm text-primary"
                            target="_blank"
                            rel="noreferrer"
                            href={`https://sepolia.basescan.org/tx/${p.txHash}`}
                          >
                            İşlemi görüntüle
                            <ExternalLink className="size-3" />
                          </a>
                        )}
                      </CardContent>
                      <CardFooter>
                        <Button onClick={() => openStrategy(s, p.version)}>
                          <SlidersHorizontal data-icon="inline-start" />
                          Kişiselleştir & uygula
                        </Button>
                      </CardFooter>
                    </Card>
                  )
                );
              })}
            </div>
          ) : (
            <NoData
              title="Henüz satın alma yok"
              description="Discover'dan bir strateji seç. Satın aldığın sürümler burada görünecek."
            />
          ))}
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
                detail="Hesabına ait stratejilerin kopyalamaları"
                icon={<Copy />}
              />
              <CreatorRevenue />
            </div>
            {data?.mode === "testnet" && (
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
                        {s.copies} kopyalama
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      <p className="metric-value text-2xl">
                        {formatUsdc(s.price)} USDC
                      </p>
                      <p className="mt-2 text-xs text-muted-foreground">
                        Fiyat değişikliği yalnızca yeni satın almalara
                        uygulanır.
                      </p>
                    </CardContent>
                    <CardFooter>
                      <Button variant="outline" onClick={() => openStrategy(s)}>
                        <SlidersHorizontal data-icon="inline-start" />
                        Fiyat & sürümleri yönet
                      </Button>
                    </CardFooter>
                  </Card>
                ))}
              </div>
            ) : (
              <NoData
                title="İlk stratejini yayımla"
                description="Build & Publish ekranında bir dağılım oluştur, doğrula ve fiyatlandır."
              />
            )}
          </>
        )}
        {page === "portfolio" && user && data && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card/50 px-4 py-3 text-sm">
            <span className="flex flex-wrap items-center gap-2 text-muted-foreground">
              <CalendarClock className="size-4" />
              Simülasyon günü:{" "}
              <span className="whitespace-nowrap font-mono text-foreground">
                {data.paper.date}
              </span>
              {data.paper.offsetDays > 0 && (
                <Badge variant="outline">demo +{data.paper.offsetDays} gün</Badge>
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
                    setNotice("Demo simülasyon saati 30 gün ilerletildi. Değerler simüle fiyatlarla yeniden hesaplandı.");
                  })
                }
              >
                Demo: 30 gün ilerlet
              </Button>
            )}
          </div>
        )}
        {page === "portfolio" &&
          user &&
          (portfolios.length ? (
            <div className="grid items-start gap-5 md:grid-cols-2 xl:grid-cols-3">
              {portfolios.map((p) => (
                <PaperPortfolioCard
                  key={p.id}
                  portfolio={p}
                  busy={busy}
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
                      setNotice("Onayınla paper rebalance uygulandı; ağırlıklar hedefe döndü.");
                    })
                  }
                />
              ))}
            </div>
          ) : (
            <NoData
              title="Paper portföyün hazır olduğunda burada"
              description="Satın aldığın stratejiyi kişiselleştir, dağılımı kontrol et ve açık onayınla portföy oluştur."
            />
          ))}
        <footer className="mt-12 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-6 text-xs text-muted-foreground">
          <span>
            Basefolio <span className="mx-2">© 2026</span> Create strategies.
            Share intelligence.
          </span>
          <span className="flex items-center gap-2">
            <span className="size-1.5 rounded-full bg-success" />
            Paper assets ·{" "}
            {data?.mode === "demo"
              ? "No real payments"
              : "Base Sepolia settlement"}
          </span>
        </footer>
      </main>
      <Dialog open={walletOpen} onOpenChange={setWalletOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Your Basefolio workspace</DialogTitle>
            <DialogDescription>
              {data?.mode === "demo"
                ? "Demo hesapları gerçek cüzdan veya ödeme gerektirmez."
                : "Cüzdan imzasıyla giriş yap. İmza ödeme yetkisi vermez."}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3">
            {data?.mode === "demo" && (
              <>
                <Button disabled={busy} onClick={() => demoLogin("creator")}>
                  Demo Creator ile devam et
                </Button>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => demoLogin("copier")}
                >
                  Demo Copier ile devam et
                </Button>
                <Separator />
              </>
            )}
            <Button variant="outline" disabled={busy} onClick={walletLogin}>
              <Wallet data-icon="inline-start" />
              Cüzdan bağla & imzayla giriş yap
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
                Çıkış yap
              </Button>
            )}
            {busy && (
              <p role="status" className="text-sm text-muted-foreground">
                İşlem bekleniyor…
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
              {data?.mode === "demo" ? "Demo" : "Testnet"}
            </DialogDescription>
          </DialogHeader>
          {selected && (
            <div className="flex flex-col gap-5">
              <Field>
                <FieldLabel htmlFor="version">Strateji sürümü</FieldLabel>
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
                      Sürüm {n}
                      {n === selected.latestVersion ? " · güncel" : ""}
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
                    {owned ? "Creator erişimi" : "Satın alınmış sürüm"}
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
                          Yeni copy fiyatı (USDC)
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
                            if (data?.mode === "testnet")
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
                            setNotice("Fiyat güncellendi.");
                            setSelected(null);
                          })
                        }
                      >
                        Fiyatı güncelle
                      </Button>
                      <Field>
                        <FieldLabel htmlFor="edit-rules">
                          Yeni sürüm kuralları
                        </FieldLabel>
                        <Textarea
                          id="edit-rules"
                          value={editRules}
                          onChange={(e) => setEditRules(e.target.value)}
                        />
                        <FieldDescription>
                          Mevcut dağılım korunur; yeni kurallar yeni bir
                          immutable sürüm olarak yayımlanır.
                        </FieldDescription>
                      </Field>
                      <Button
                        disabled={busy}
                        onClick={() =>
                          run(async () => {
                            const versionKey = `bf-version:${data?.user}:${selected.id}`;
                            if (data?.mode === "testnet") {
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
                              "Yeni sürüm yayımlandı. Önceki satın almalar eski sürüme bağlı kaldı.",
                            );
                            setSelected(null);
                          })
                        }
                      >
                        Yeni sürüm yayımla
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
                        Riskime göre uyarla
                      </Button>
                      {adapted && (
                        <>
                          <Alert>
                            <ShieldCheck />
                            <AlertTitle>Policy doğrulandı</AlertTitle>
                            <AlertDescription>
                              {adapted.explanation}
                            </AlertDescription>
                          </Alert>
                          <AllocationView allocation={adapted.allocation} />
                          <Field>
                            <FieldLabel htmlFor="paper-amount">
                              Paper portföy tutarı (USDC)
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
                                  "Onayladığın dağılımla paper portföy oluşturuldu. My Portfolio'da görüntüleyebilirsin.",
                                );
                                setSelected(null);
                              })
                            }
                          >
                            <Check data-icon="inline-start" />
                            Dağılımı onayla & paper portföy oluştur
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
                      Kesin ağırlıklar ve kurallar yalnızca satın aldığın sürüm
                      için açılır.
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
                      ? "Demo kopyalama, gerçek ödeme veya gas gerektirmez."
                      : "Yalnızca Base Sepolia test USDC. Token izni ve ödeme ayrı cüzdan onayları gerektirir. Gas copy ücretine dahil değildir; cüzdanda gösterilir."}{" "}
                    Strateji satın almak işlem emri vermez; geçmiş performans
                    getiri garantisi değildir.
                  </p>
                  {data?.mode === "testnet" && (
                    <Field>
                      <FieldLabel htmlFor="purchase-hash">
                        Ödenmiş işlem hash’i (isteğe bağlı)
                      </FieldLabel>
                      <Input
                        id="purchase-hash"
                        placeholder="0x…"
                        value={purchaseHash}
                        onChange={(e) => setPurchaseHash(e.target.value)}
                      />
                      <FieldDescription>
                        Ödeme yaptıysan hash’i girerek erişimi senkronize et;
                        tekrar ödeme gönderilmez.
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
                      ? "Erişimi yeniden yükle"
                      : purchaseHash
                        ? "Ödenmiş işlemi doğrula"
                        : data?.mode === "demo"
                          ? `Demo copy · ${formatUsdc(selected.price)} USDC`
                          : `Ödemeyi onayla · ${formatUsdc(selected.price)} USDC`}
                  </Button>
                </>
              )}
              {busy && (
                <p role="status" className="text-xs text-muted-foreground">
                  İşlem devam ediyor…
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
      detail="Hesabına ait tüm strateji kopyalamaları"
      icon={<TrendingUp />}
    />
  );
}
