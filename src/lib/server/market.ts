import { parseAbi, type Address } from "viem";
import { STOCKS } from "../assets";
import { AERODROME } from "../defi-contracts";
import { AERODROME_CL_GAUGES } from "../defi-registry";
import { ConfigError } from "../errors";
import { STALE_AFTER_SECONDS, unitsFor, valueOf, type Asset } from "../holdings";
import { liquidityLevel, type Market } from "../market";
import { NETWORKS } from "../network";
import { reader } from "./wallet";

const feedAbi = parseAbi(["function latestRoundData() view returns (uint80,int256,uint256,uint256,uint80)"]);
const poolAbi = parseAbi(["function factory() view returns (address)"]);
const quoterAbi = parseAbi(["function quoteExactInputSingle((address tokenIn,address tokenOut,uint256 amountIn,int24 tickSpacing,uint160 sqrtPriceLimitX96)) returns (uint256 amountOut,uint160,uint32,uint256)"]);
const USDC = NETWORKS.mainnet.usdc, SIZE = 1_000_000_000n; // $1,000

// Read-only: NAV prices plus simulated $1,000 quotes from Aerodrome's own quoter contracts.
export async function readMarket(now = Math.floor(Date.now() / 1000)): Promise<Market> {
  const client = reader(), pools = AERODROME_CL_GAUGES.filter(g => g.quote === "USDC");
  try {
    const block = await client.getBlockNumber();
    const first = await client.multicall({ allowFailure: true, contracts: [
      ...STOCKS.map(s => ({ address: s.navFeed, abi: feedAbi, functionName: "latestRoundData" })),
      ...pools.map(p => ({ address: p.pool, abi: poolAbi, functionName: "factory" })),
    ] });
    const prices = new Map<Asset, bigint>(), updated = new Map<Asset, number>();
    STOCKS.forEach((s, i) => { const r = first[i]; if (r.status !== "success") return; const d = r.result as readonly bigint[]; if (d[1] > 0n) { prices.set(s.token, d[1]); updated.set(s.token, Number(d[3])); } });
    const quotes = pools.flatMap((p, i) => {
      const r = first[STOCKS.length + i], factory = r.status === "success" ? String(r.result).toLowerCase() : "";
      const quoter = AERODROME.slipstream.find(d => d.factory.toLowerCase() === factory)?.quoter as Address | undefined;
      const stock = STOCKS.find(s => s.token === p.stock)!, units = unitsFor(p.stock, SIZE, prices);
      if (!quoter || !units) return [];
      const call = (tokenIn: Address, tokenOut: Address, amountIn: bigint) => ({ address: quoter, abi: quoterAbi, functionName: "quoteExactInputSingle", args: [{ tokenIn, tokenOut, amountIn, tickSpacing: p.tickSpacing, sqrtPriceLimitX96: 0n }] });
      return [{ stock: p.stock, side: "buy" as const, call: call(USDC, stock.baseMainnet, SIZE) }, { stock: p.stock, side: "sell" as const, call: call(stock.baseMainnet, USDC, units) }];
    });
    const second = quotes.length ? await client.multicall({ allowFailure: true, contracts: quotes.map(q => q.call) }) : [];
    const cost = (token: string, side: "buy" | "sell") => {
      const all = quotes.flatMap((q, i) => {
        const r = second[i];
        if (q.stock !== token || q.side !== side || r.status !== "success") return [];
        const out = (r.result as readonly bigint[])[0], got = side === "buy" ? valueOf(q.stock, out, prices) : out;
        return [Number(((SIZE - got) * 10000n) / SIZE)];
      });
      return all.length ? Math.min(...all) : null;
    };
    return { block: block.toString(), readAt: new Date(now * 1000).toISOString(), stocks: STOCKS.map(({ token }) => {
      const buy = cost(token, "buy"), sell = cost(token, "sell"), at = updated.get(token) ?? null;
      return { token, usd8: prices.get(token)?.toString() ?? null, updatedAt: at, stale: at !== null && now - at > STALE_AFTER_SECONDS, buyCostBps: buy, sellCostBps: sell, liquidity: liquidityLevel(buy, sell) };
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
