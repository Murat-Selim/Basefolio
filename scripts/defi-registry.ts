// Rebuilds src/lib/defi-registry.ts: the Base mainnet pools and lending markets that hold the stock tokens.
// Read-only (no transactions). Sources: Aerodrome factories (onchain), Morpho's public API (market list only,
// no wallet data) checked onchain with idToMarketParams, and the Aave V4 Mag-7 spoke (onchain).
//   npm run defi:registry
import { writeFileSync } from "node:fs";
import { createPublicClient, getAddress, http, parseAbi, zeroAddress, type Address, type Hex } from "viem";
import { base } from "viem/chains";
import { STOCKS } from "../src/lib/assets";
import { AERODROME, AAVE_V4, MORPHO_BLUE, WETH } from "../src/lib/defi-contracts";
import { NETWORKS } from "../src/lib/network";

const USDC = NETWORKS.mainnet.usdc;
const client = createPublicClient({ chain: base, transport: http(process.env.BASE_RPC_URL || "https://mainnet.base.org"), batch: { multicall: true } });
const stockOf = (a: string) => STOCKS.find(s => s.baseMainnet.toLowerCase() === a.toLowerCase());
const quoteName = (a: string) => (a.toLowerCase() === USDC.toLowerCase() ? "USDC" : a.toLowerCase() === WETH.toLowerCase() ? "WETH" : undefined);

const v2Abi = parseAbi(["function getPool(address,address,bool) view returns (address)", "function token0() view returns (address)"]);
const clAbi = parseAbi(["function getPool(address,address,int24) view returns (address)", "function tickSpacings() view returns (int24[])"]);
const voterAbi = parseAbi(["function gauges(address) view returns (address)"]);

const v2Pools: { pool: Address; stock: string; quote: string; stable: boolean; gauge?: Address }[] = [];
const clGauges: { gauge: Address; pool: Address; stock: string; quote: string; tickSpacing: number }[] = [];
for (const s of STOCKS) for (const quote of [USDC, WETH]) {
  for (const stable of [false, true]) {
    const pool = await client.readContract({ address: AERODROME.v2Factory, abi: v2Abi, functionName: "getPool", args: [s.baseMainnet, quote, stable] });
    if (pool === zeroAddress) continue;
    const gauge = await client.readContract({ address: AERODROME.voter, abi: voterAbi, functionName: "gauges", args: [pool] });
    v2Pools.push({ pool, stock: s.token, quote: quoteName(quote)!, stable, ...(gauge !== zeroAddress ? { gauge } : {}) });
  }
  for (const cl of AERODROME.slipstream) {
    const spacings = await client.readContract({ address: cl.factory, abi: clAbi, functionName: "tickSpacings" });
    for (const ts of spacings) {
      const pool = await client.readContract({ address: cl.factory, abi: clAbi, functionName: "getPool", args: [s.baseMainnet, quote, ts] });
      if (pool === zeroAddress) continue;
      const gauge = await client.readContract({ address: AERODROME.voter, abi: voterAbi, functionName: "gauges", args: [pool] });
      // Unstaked CL positions are found through the position managers; only gauges need listing.
      if (gauge !== zeroAddress) clGauges.push({ gauge, pool, stock: s.token, quote: quoteName(quote)!, tickSpacing: ts });
    }
  }
}

const api = await fetch("https://blue-api.morpho.org/graphql", {
  method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({ query: `{ markets(first: 500, where: { chainId_in: [8453], collateralAssetAddress_in: ${JSON.stringify(STOCKS.map(s => s.baseMainnet))} }) { items { marketId } } }` }),
}).then(r => r.json()) as { data: { markets: { items: { marketId: Hex }[] } } };
const morphoAbi = parseAbi(["function idToMarketParams(bytes32) view returns (address loanToken,address collateralToken,address oracle,address irm,uint256 lltv)"]);
const morphoMarkets: { id: Hex; stock: string; lltvBps: number }[] = [];
for (const { marketId } of api.data.markets.items) {
  const [loan, collateral, , , lltv] = await client.readContract({ address: MORPHO_BLUE, abi: morphoAbi, functionName: "idToMarketParams", args: [marketId] });
  const stock = stockOf(collateral);
  // Only USDC-loan markets whose collateral onchain is one of our stocks.
  if (!stock || loan.toLowerCase() !== USDC.toLowerCase()) { console.log(`Morpho ${marketId} atlandı (borç ${loan}, teminat ${collateral})`); continue; }
  morphoMarkets.push({ id: marketId, stock: stock.token, lltvBps: Number(lltv / 10n ** 14n) });
}

const spokeAbi = parseAbi(["function getReserveCount() view returns (uint256)", "function getReserve(uint256) view returns ((address underlying,address hub,uint16 assetId,uint8 decimals,uint24 collateralRisk,uint8 flags,uint32 dynamicConfigKey))"]);
const aaveReserves: { reserveId: number; token: string }[] = [];
const count = await client.readContract({ address: AAVE_V4.mag7Spoke, abi: spokeAbi, functionName: "getReserveCount" });
for (let i = 0n; i < count; i++) {
  const r = await client.readContract({ address: AAVE_V4.mag7Spoke, abi: spokeAbi, functionName: "getReserve", args: [i] });
  const token = r.underlying.toLowerCase() === USDC.toLowerCase() ? "USDC" : stockOf(r.underlying)?.token;
  if (token) aaveReserves.push({ reserveId: Number(i), token }); else console.log(`Aave reserve ${i} listede yok: ${r.underlying}`);
}

const sort = <T extends { stock: string }>(xs: T[]) => xs.sort((a, b) => a.stock.localeCompare(b.stock));
const json = (x: unknown) => JSON.stringify(x, (_, v) => (typeof v === "string" && /^0x[0-9a-fA-F]{40}$/.test(v) ? getAddress(v) : v), 2);
writeFileSync("src/lib/defi-registry.ts", `// Generated by scripts/defi-registry.ts on ${new Date().toISOString().slice(0, 10)} from Base mainnet (read-only). Do not edit by hand.
// Pools and lending markets that can hold the Basefolio stock tokens. Re-run when protocols add markets.
import type { Address, Hex } from "viem";
import type { StockToken } from "./assets";

export const AERODROME_V2_POOLS: { pool: Address; stock: StockToken; quote: "USDC" | "WETH"; stable: boolean; gauge?: Address }[] = ${json(sort(v2Pools))};
export const AERODROME_CL_GAUGES: { gauge: Address; pool: Address; stock: StockToken; quote: "USDC" | "WETH"; tickSpacing: number }[] = ${json(sort(clGauges))};
export const MORPHO_MARKETS: { id: Hex; stock: StockToken; lltvBps: number }[] = ${json(sort(morphoMarkets))};
export const AAVE_V4_RESERVES: { reserveId: number; token: StockToken | "USDC" }[] = ${json(aaveReserves)};
`);
console.log(`Yazıldı: ${v2Pools.length} v2 havuzu, ${clGauges.length} CL gauge, ${morphoMarkets.length} Morpho piyasası, ${aaveReserves.length} Aave reserve.`);
