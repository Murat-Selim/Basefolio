import { createPublicClient, erc20Abi, http, parseAbi, zeroAddress, type Address } from "viem";
import { STOCKS, type StockToken } from "../assets";
import { positionAmounts } from "../clmath";
import { AAVE_V4, AERODROME, ETH_USD_FEED, MORPHO_BLUE, WETH } from "../defi-contracts";
import { AAVE_V4_RESERVES, AERODROME_CL_GAUGES, AERODROME_V2_POOLS, MORPHO_MARKETS } from "../defi-registry";
import { ConfigError } from "../errors";
import { STALE_AFTER_SECONDS, summarize, type Amount, type Asset, type Position, type Price, type WalletSnapshot } from "../holdings";
import { NETWORKS } from "../network";

// Read-only snapshot of a wallet's stock-token holdings on Base mainnet: wallet balances, Aerodrome
// pools (v2 LP tokens, Slipstream NFTs held or staked in gauges), Morpho Blue and Aave V4 positions.
// Works in any app mode: the stock tokens exist only on Base mainnet. Sends no transaction.
const USDC = NETWORKS.mainnet.usdc;
const feedAbi = parseAbi(["function latestRoundData() view returns (uint80,int256,uint256,uint256,uint80)"]);
const v2Abi = parseAbi(["function totalSupply() view returns (uint256)", "function getReserves() view returns (uint256,uint256,uint256)", "function token0() view returns (address)", "function balanceOf(address) view returns (uint256)"]);
const gaugeAbi = parseAbi(["function stakedValues(address) view returns (uint256[])", "function nft() view returns (address)"]);
const npmAbi = parseAbi([
  "function balanceOf(address) view returns (uint256)", "function tokenOfOwnerByIndex(address,uint256) view returns (uint256)",
  "function positions(uint256) view returns (uint96,address,address,address,int24,int24,int24,uint128,uint256,uint256,uint128,uint128)",
]);
const factoryAbi = parseAbi(["function getPool(address,address,int24) view returns (address)"]);
const poolAbi = parseAbi(["function slot0() view returns (uint160,int24,uint16,uint16,uint16,bool)"]);
const morphoAbi = parseAbi(["function position(bytes32,address) view returns (uint256,uint128,uint128)", "function market(bytes32) view returns (uint128,uint128,uint128,uint128,uint128,uint128)"]);
const spokeAbi = parseAbi([
  "function getUserSuppliedAssets(uint256,address) view returns (uint256)", "function getUserTotalDebt(uint256,address) view returns (uint256)",
  "function getUserAccountData(address) view returns ((uint256,uint256,uint256,uint256,uint256,uint256,uint256))",
]);
const vaultAbi = parseAbi(["function balanceOf(address) view returns (uint256)", "function convertToAssets(uint256) view returns (uint256)"]);

type Call = { address: Address; abi: readonly unknown[]; functionName: string; args?: readonly unknown[] };
export interface MainnetReader {
  multicall(args: { contracts: Call[]; allowFailure: true }): Promise<({ status: "success"; result: unknown } | { status: "failure"; error: unknown })[]>;
  getBlockNumber(): Promise<bigint>;
}
function mainnetClient(): MainnetReader {
  const n = NETWORKS.mainnet;
  return createPublicClient({ chain: n.chain, transport: http(process.env[n.rpcEnv] || n.defaultRpc) }) as unknown as MainnetReader;
}
// Tests inject a fake reader here.
const injected = globalThis as unknown as { basefolioMainnetReader?: MainnetReader };
export const reader = (): MainnetReader => injected.basefolioMainnetReader ?? mainnetClient();

const stockBy = new Map(STOCKS.map(s => [s.baseMainnet.toLowerCase(), s.token]));
function assetOf(a: string): Asset | undefined {
  const l = a.toLowerCase();
  return l === USDC.toLowerCase() ? "USDC" : l === WETH.toLowerCase() ? "WETH" : stockBy.get(l);
}
const isStock = (a: string) => stockBy.has(a.toLowerCase());
const amt = (asset: Asset, units: bigint): Amount => ({ asset, units: units.toString() });
// Morpho Blue share math (virtual shares 1e6, virtual assets 1).
const toAssetsDown = (shares: bigint, assets: bigint, total: bigint) => (shares * (assets + 1n)) / (total + 1_000_000n);
const toAssetsUp = (shares: bigint, assets: bigint, total: bigint) => (shares * (assets + 1n) + total + 1_000_000n - 1n) / (total + 1_000_000n);

// Closed positions keep their NFT; read the newest ones first, up to this many per position manager.
const MAX_NFTS = 200;

export async function readWallet(address: Address, now = Math.floor(Date.now() / 1000)): Promise<WalletSnapshot> {
  const client = reader(), warnings: string[] = [];
  let partial = false;
  async function batch<T extends unknown[]>(calls: Call[]): Promise<T> {
    try {
      const res = await client.multicall({ contracts: calls, allowFailure: true });
      if (res.some(r => r.status !== "success")) partial = true;
      return res.map(r => (r.status === "success" ? r.result : undefined)) as T;
    } catch (e) {
      console.error("Base mainnet read failed", (e as Error).message);
      throw new ConfigError("Base mainnet could not be read. Check BASE_RPC_URL or try again in a moment.");
    }
  }
  const block = await client.getBlockNumber().catch(() => { throw new ConfigError("Base mainnet could not be reached. Check BASE_RPC_URL."); });

  // Round 1: balances, prices and every position that needs only the wallet address.
  const walletAssets: [Asset, Address][] = [["USDC", USDC], ...STOCKS.map(s => [s.token, s.baseMainnet] as [Asset, Address]), ["WETH", WETH]];
  const calls: Call[] = [
    ...walletAssets.map(([, a]) => ({ address: a, abi: erc20Abi, functionName: "balanceOf", args: [address] })),
    ...STOCKS.map(s => ({ address: s.navFeed, abi: feedAbi, functionName: "latestRoundData" })),
    { address: ETH_USD_FEED, abi: feedAbi, functionName: "latestRoundData" },
    ...AERODROME_V2_POOLS.flatMap(p => [
      { address: p.pool, abi: v2Abi, functionName: "balanceOf", args: [address] }, { address: p.pool, abi: v2Abi, functionName: "totalSupply" },
      { address: p.pool, abi: v2Abi, functionName: "getReserves" }, { address: p.pool, abi: v2Abi, functionName: "token0" },
      { address: p.gauge ?? p.pool, abi: v2Abi, functionName: "balanceOf", args: [p.gauge ? address : zeroAddress] },
    ]),
    ...AERODROME_CL_GAUGES.map(g => ({ address: g.gauge, abi: gaugeAbi, functionName: "stakedValues", args: [address] })),
    ...AERODROME.slipstream.map(s => ({ address: s.positionManager, abi: npmAbi, functionName: "balanceOf", args: [address] })),
    ...MORPHO_MARKETS.flatMap(m => [{ address: MORPHO_BLUE, abi: morphoAbi, functionName: "position", args: [m.id, address] }, { address: MORPHO_BLUE, abi: morphoAbi, functionName: "market", args: [m.id] }]),
    ...AAVE_V4_RESERVES.flatMap(r => [{ address: AAVE_V4.mag7Spoke, abi: spokeAbi, functionName: "getUserSuppliedAssets", args: [BigInt(r.reserveId), address] }, { address: AAVE_V4.mag7Spoke, abi: spokeAbi, functionName: "getUserTotalDebt", args: [BigInt(r.reserveId), address] }]),
    { address: AAVE_V4.mag7Spoke, abi: spokeAbi, functionName: "getUserAccountData", args: [address] },
    { address: AAVE_V4.usdcVault, abi: vaultAbi, functionName: "balanceOf", args: [address] },
  ];
  const r1 = await batch<unknown[]>(calls);
  let i = 0;
  const take = () => r1[i++];

  const positions: Omit<Position, "value">[] = [];
  const walletAmounts: Amount[] = [];
  for (const [asset] of walletAssets) { const b = take() as bigint | undefined; if (b) walletAmounts.push(amt(asset, b)); }
  if (walletAmounts.length) positions.push({ protocol: "wallet", kind: "balance", label: "Wallet", assets: walletAmounts, debt: [] });

  const prices: Price[] = [{ asset: "USDC", usd8: "100000000", updatedAt: now, stale: false }];
  for (const s of STOCKS) {
    const r = take() as readonly [bigint, bigint, bigint, bigint, bigint] | undefined;
    if (!r || r[1] <= 0n) { warnings.push(`${s.token}: the NAV price could not be read.`); continue; }
    prices.push({ asset: s.token, usd8: r[1].toString(), updatedAt: Number(r[3]), stale: now - Number(r[3]) > STALE_AFTER_SECONDS });
  }
  const eth = take() as readonly [bigint, bigint, bigint, bigint, bigint] | undefined;
  if (eth && eth[1] > 0n) prices.push({ asset: "WETH", usd8: eth[1].toString(), updatedAt: Number(eth[3]), stale: now - Number(eth[3]) > 86400 });

  for (const p of AERODROME_V2_POOLS) {
    const [lp, supply, reserves, token0, staked] = [take(), take(), take(), take(), take()] as [bigint | undefined, bigint | undefined, readonly bigint[] | undefined, Address | undefined, bigint | undefined];
    const stakedLp = p.gauge ? staked ?? 0n : 0n;
    for (const [shares, kind] of [[lp ?? 0n, "lp"], [stakedLp, "lp-staked"]] as const) {
      if (!shares || !supply || !reserves || !token0) continue;
      const a0 = assetOf(token0)!, a1 = a0 === p.stock ? (p.quote as Asset) : p.stock;
      positions.push({ protocol: "aerodrome", kind, label: `${p.stock}/${p.quote} · ${p.stable ? "stable" : "volatile"}${kind === "lp-staked" ? " · staked" : ""}`, ref: p.pool,
        assets: [amt(a0, (reserves[0] * shares) / supply), amt(a1, (reserves[1] * shares) / supply)], debt: [] });
    }
  }
  const stakedIds = AERODROME_CL_GAUGES.map(g => ({ gauge: g, ids: (take() as bigint[] | undefined) ?? [] })).filter(x => x.ids.length);
  const nftCounts = AERODROME.slipstream.map(s => ({ s, n: Number((take() as bigint | undefined) ?? 0n) }));
  for (const m of MORPHO_MARKETS) {
    const pos = take() as readonly [bigint, bigint, bigint] | undefined, mk = take() as readonly bigint[] | undefined;
    if (!pos || !mk || (!pos[0] && !pos[1] && !pos[2])) continue;
    const supplied = toAssetsDown(pos[0], mk[0], mk[1]), borrowed = toAssetsUp(pos[1], mk[2], mk[3]);
    if (pos[2]) positions.push({ protocol: "morpho", kind: "collateral", label: `${m.stock} collateral · USDC loan · LLTV ${m.lltvBps / 100}%`, ref: m.id, assets: [amt(m.stock, pos[2])], debt: borrowed ? [amt("USDC", borrowed)] : [], ...healthMorpho(m.stock, pos[2], borrowed, m.lltvBps, prices) });
    if (supplied) positions.push({ protocol: "morpho", kind: "supply", label: `USDC lent · ${m.stock} market`, ref: m.id, assets: [amt("USDC", supplied)], debt: [] });
  }
  const aaveAssets: Amount[] = [], aaveDebt: Amount[] = [];
  for (const r of AAVE_V4_RESERVES) {
    const s = take() as bigint | undefined, d = take() as bigint | undefined;
    if (s) aaveAssets.push(amt(r.token, s));
    if (d) aaveDebt.push(amt(r.token, d));
  }
  const account = take() as readonly bigint[] | undefined;
  if (aaveAssets.length || aaveDebt.length) {
    const hf = account?.[2];
    positions.push({ protocol: "aave", kind: "collateral", label: "Aave V4 · Equities hub (Mag-7 spoke)", ref: AAVE_V4.mag7Spoke, assets: aaveAssets, debt: aaveDebt,
      ...(aaveDebt.length && hf !== undefined ? { healthFactorBps: Number(hf / 10n ** 14n) } : {}) });
  }
  const vaultShares = take() as bigint | undefined;

  // Round 2: NFT ids, gauge position managers, vault conversion.
  const owned = nftCounts.flatMap(({ s, n }) => {
    if (n > MAX_NFTS) warnings.push(`Only the newest ${MAX_NFTS} Slipstream positions are read for one position manager.`);
    return Array.from({ length: Math.min(n, MAX_NFTS) }, (_, k) => ({ s, k: n - 1 - k }));
  });
  const r2 = await batch<unknown[]>([
    ...owned.map(({ s, k }) => ({ address: s.positionManager, abi: npmAbi, functionName: "tokenOfOwnerByIndex", args: [address, BigInt(k)] })),
    ...stakedIds.map(x => ({ address: x.gauge.gauge, abi: gaugeAbi, functionName: "nft" })),
    ...(vaultShares ? [{ address: AAVE_V4.usdcVault, abi: vaultAbi, functionName: "convertToAssets", args: [vaultShares] }] : []),
  ]);
  const nfts: { npm: Address; factory: Address; id: bigint; pool?: Address; staked: boolean }[] = owned.map(({ s }, k) => ({ npm: s.positionManager, factory: s.factory, id: r2[k] as bigint, staked: false })).filter(x => x.id !== undefined);
  stakedIds.forEach((x, k) => {
    const npm = r2[owned.length + k] as Address | undefined, s = AERODROME.slipstream.find(d => d.positionManager.toLowerCase() === npm?.toLowerCase());
    if (!s) { warnings.push(`A staked position in the ${x.gauge.stock} gauge could not be matched to a position manager.`); return; }
    for (const id of x.ids) nfts.push({ npm: s.positionManager, factory: s.factory, id, pool: x.gauge.pool, staked: true });
  });
  if (vaultShares) {
    const assets = r2[owned.length + stakedIds.length] as bigint | undefined;
    if (assets) positions.push({ protocol: "aave", kind: "supply", label: "USDC lent · Aave V4 Equities hub", ref: AAVE_V4.usdcVault, assets: [amt("USDC", assets)], debt: [] });
  }

  // Round 3: position details; round 4: pool addresses (unstaked) and prices.
  const details = await batch<(readonly unknown[] | undefined)[]>(nfts.map(n => ({ address: n.npm, abi: npmAbi, functionName: "positions", args: [n.id] })));
  const relevant = nfts.map((n, k) => ({ ...n, d: details[k] })).filter(n => n.d && (isStock(n.d[2] as string) || isStock(n.d[3] as string)) && ((n.d[7] as bigint) > 0n || (n.d[10] as bigint) > 0n || (n.d[11] as bigint) > 0n));
  const missingPool = relevant.filter(n => !n.pool);
  const poolRes = await batch<(Address | undefined)[]>(missingPool.map(n => ({ address: n.factory, abi: factoryAbi, functionName: "getPool", args: [n.d![2], n.d![3], n.d![4]] })));
  missingPool.forEach((n, k) => { n.pool = poolRes[k]; });
  const slots = await batch<(readonly unknown[] | undefined)[]>(relevant.map(n => ({ address: n.pool ?? zeroAddress, abi: poolAbi, functionName: "slot0" })));
  relevant.forEach((n, k) => {
    const d = n.d!, slot = slots[k], a0 = assetOf(d[2] as string), a1 = assetOf(d[3] as string);
    if (!slot || !a0 || !a1) { warnings.push(`Slipstream position #${n.id} uses a token Basefolio cannot price; it is not counted.`); return; }
    const { amount0, amount1, inRange } = positionAmounts(slot[0] as bigint, Number(d[5]), Number(d[6]), d[7] as bigint);
    const stock = (isStock(d[2] as string) ? a0 : a1) as StockToken, quote = stock === a0 ? a1 : a0;
    positions.push({ protocol: "aerodrome", kind: n.staked ? "lp-staked" : "lp", label: `${stock}/${quote} · concentrated (${d[4]})${n.staked ? " · staked" : ""}`, ref: `${n.npm}#${n.id}`,
      assets: [amt(a0, amount0 + (d[10] as bigint)), amt(a1, amount1 + (d[11] as bigint))].filter(a => a.units !== "0"), debt: [], inRange });
  });

  const stalePrices = prices.filter(p => p.stale).map(p => p.asset);
  if (stalePrices.length) warnings.push(`Prices older than their normal update window: ${stalePrices.join(", ")}.`);
  return { address, chainId: 8453, block: block.toString(), readAt: new Date(now * 1000).toISOString(), prices, warnings, ...(partial ? { partial } : {}), ...summarize(positions, prices) };
}

function healthMorpho(stock: StockToken, collateral: bigint, borrowed: bigint, lltvBps: number, prices: Price[]) {
  const p = prices.find(x => x.asset === stock);
  if (!borrowed || !p) return {};
  // NAV-based estimate; Morpho itself uses the market's own oracle.
  const collateralValue = (collateral * BigInt(p.usd8)) / 10n ** 10n;
  return { healthFactorBps: Number((collateralValue * BigInt(lltvBps)) / borrowed) };
}
