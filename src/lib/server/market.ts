import { parseAbi, type Address } from "viem";
import { STOCKS, type StockToken } from "../assets";
import { AERODROME } from "../defi-contracts";
import { AERODROME_CL_GAUGES } from "../defi-registry";
import { ConfigError } from "../errors";
import type { TradeCost } from "../agents";
import { STALE_AFTER_SECONDS, unitsFor, valueOf, type Asset, type PlanTrade, type Price } from "../holdings";
import { liquidityLevel, type Market } from "../market";
import { sessionOf } from "../moves";
import { NETWORKS } from "../network";
import { pricesAt, type LatestRound } from "./closes";
import { reader } from "./wallet";

const feedAbi = parseAbi(["function latestRoundData() view returns (uint80,int256,uint256,uint256,uint80)"]);
const poolAbi = parseAbi(["function factory() view returns (address)"]);
const quoterAbi = parseAbi(["function quoteExactInputSingle((address tokenIn,address tokenOut,uint256 amountIn,int24 tickSpacing,uint160 sqrtPriceLimitX96)) returns (uint256 amountOut,uint160,uint32,uint256)"]);
const USDC = NETWORKS.mainnet.usdc, SIZE = 1_000_000_000n; // $1,000

type Pool = (typeof AERODROME_CL_GAUGES)[number];
type Reply = { status: "success"; result: unknown } | { status: "failure"; error: unknown };
// One simulated swap of `size` USDC worth of a stock, in the pool's own quoter. Null when it cannot be asked.
function quoteCall(p: Pool, factory: Reply, side: "buy" | "sell", size: bigint, prices: Map<Asset, bigint>) {
  const address = factory.status === "success" ? String(factory.result).toLowerCase() : "";
  const quoter = AERODROME.slipstream.find(d => d.factory.toLowerCase() === address)?.quoter as Address | undefined;
  const stock = STOCKS.find(s => s.token === p.stock)!, units = unitsFor(p.stock, size, prices);
  if (!quoter || !units) return null;
  const [tokenIn, tokenOut, amountIn] = side === "buy" ? [USDC, stock.baseMainnet, size] : [stock.baseMainnet, USDC, units];
  return { address: quoter, abi: quoterAbi, functionName: "quoteExactInputSingle", args: [{ tokenIn, tokenOut, amountIn, tickSpacing: p.tickSpacing, sqrtPriceLimitX96: 0n }] };
}
// Loss against NAV in basis points; negative is better than NAV.
function costOf(r: Reply, stock: StockToken, side: "buy" | "sell", size: bigint, prices: Map<Asset, bigint>): number | null {
  if (r.status !== "success") return null;
  const out = (r.result as readonly bigint[])[0], got = side === "buy" ? valueOf(stock, out, prices) : out;
  return Number(((size - got) * 10000n) / size);
}

// Quotes planned trades at their own size; the best USDC pool wins. Each trade is priced on its own.
export async function quoteTrades(trades: PlanTrade[], priceList: Price[]): Promise<TradeCost[]> {
  if (!trades.length) return [];
  const client = reader(), prices = new Map(priceList.map(p => [p.asset, BigInt(p.usd8)]));
  const pools = AERODROME_CL_GAUGES.filter(g => g.quote === "USDC" && trades.some(t => t.token === g.stock));
  const factories = pools.length ? await client.multicall({ allowFailure: true, contracts: pools.map(p => ({ address: p.pool, abi: poolAbi, functionName: "factory" })) }) : [];
  const asked = trades.flatMap((t, trade) => pools.flatMap((p, i) => { const call = p.stock === t.token ? quoteCall(p, factories[i], t.side, BigInt(t.value), prices) : null; return call ? [{ trade, call }] : []; }));
  const replies = asked.length ? await client.multicall({ allowFailure: true, contracts: asked.map(a => a.call) }) : [];
  return trades.map((t, trade) => {
    const costs = asked.flatMap((a, i) => { const c = a.trade === trade ? costOf(replies[i], t.token as StockToken, t.side, BigInt(t.value), prices) : null; return c === null ? [] : [c]; });
    return { token: t.token, side: t.side, value: t.value, costBps: costs.length ? Math.min(...costs) : null };
  });
}

// Read-only: NAV prices plus simulated $1,000 quotes from Aerodrome's own quoter contracts.
export async function readMarket(now = Math.floor(Date.now() / 1000)): Promise<Market> {
  const client = reader(), pools = AERODROME_CL_GAUGES.filter(g => g.quote === "USDC");
  try {
    const block = await client.getBlockNumber();
    const first = await client.multicall({ allowFailure: true, contracts: [
      ...STOCKS.map(s => ({ address: s.navFeed, abi: feedAbi, functionName: "latestRoundData" })),
      ...pools.map(p => ({ address: p.pool, abi: poolAbi, functionName: "factory" })),
    ] });
    const prices = new Map<Asset, bigint>(), updated = new Map<Asset, number>(), rounds = new Map<StockToken, LatestRound>();
    STOCKS.forEach((s, i) => { const r = first[i]; if (r.status !== "success") return; const d = r.result as readonly bigint[]; if (d[1] > 0n) { prices.set(s.token, d[1]); updated.set(s.token, Number(d[3])); rounds.set(s.token, { round: d[0], price: d[1], updatedAt: Number(d[3]) }); } });
    const quotes = pools.flatMap((p, i) => (["buy", "sell"] as const).flatMap(side => {
      const call = quoteCall(p, first[STOCKS.length + i], side, SIZE, prices);
      return call ? [{ stock: p.stock, side, call }] : [];
    }));
    const session = updated.size ? sessionOf(Math.max(...updated.values())) : null;
    const [second, closes] = await Promise.all([
      quotes.length ? client.multicall({ allowFailure: true, contracts: quotes.map(q => q.call) }) : [],
      // The daily change is an extra: without it, prices still show.
      session ? pricesAt(client, rounds, session.previousClose).catch(e => { console.error("Previous closes not read", (e as Error).message); return new Map<StockToken, bigint>(); }) : new Map<StockToken, bigint>(),
    ]);
    const cost = (token: string, side: "buy" | "sell") => {
      const all = quotes.flatMap((q, i) => {
        const c = q.stock === token && q.side === side ? costOf(second[i], q.stock, side, SIZE, prices) : null;
        return c === null ? [] : [c];
      });
      return all.length ? Math.min(...all) : null;
    };
    return { block: block.toString(), readAt: new Date(now * 1000).toISOString(), day: session?.day ?? null, stocks: STOCKS.map(({ token }) => {
      const buy = cost(token, "buy"), sell = cost(token, "sell"), at = updated.get(token) ?? null;
      return { token, usd8: prices.get(token)?.toString() ?? null, previousUsd8: closes.get(token)?.toString() ?? null, updatedAt: at, stale: at !== null && now - at > STALE_AFTER_SECONDS, buyCostBps: buy, sellCostBps: sell, liquidity: liquidityLevel(buy, sell) };
    }) };
  } catch (e) {
    console.error("Market read failed", (e as Error).message);
    throw new ConfigError("Market data could not be read from Base mainnet. Try again in a moment.");
  }
}

// One read serves every visitor for five minutes. If a refresh fails, the last good read is kept (its time is shown).
const TTL = 300_000;
let cached: { at: number; market: Market } | undefined, running: Promise<Market> | undefined;
export async function market(): Promise<Market> {
  if (cached && Date.now() - cached.at < TTL) return cached.market;
  running ??= readMarket().then(m => { cached = { at: Date.now(), market: m }; return m; }).finally(() => { running = undefined; });
  try { return await running; } catch (e) { if (cached) return cached.market; throw e; }
}
export const clearMarketCache = () => { cached = undefined; };
