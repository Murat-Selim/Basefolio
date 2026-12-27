import { AAVE_V4_RESERVES, AERODROME_CL_GAUGES, AERODROME_V2_POOLS, MORPHO_MARKETS } from "./defi-registry";
import type { StockToken } from "./assets";

// Public market facts for the ten stocks. Costs are what a $1,000 trade loses against the NAV price in the
// best Aerodrome USDC pool (fee + price impact + gap to NAV); negative means better than NAV.
// day: the New York trading day the newest price belongs to; previousUsd8: the price at the close before it.
export type LiquidityLevel = "good" | "limited" | "thin" | "unknown";
export interface MarketStock { token: StockToken; usd8: string | null; previousUsd8: string | null; updatedAt: number | null; stale: boolean; buyCostBps: number | null; sellCostBps: number | null; liquidity: LiquidityLevel }
export interface Market { block: string; readAt: string; day: string | null; stocks: MarketStock[] }

// Judged by the worse direction: a stock that is easy to buy but not to sell is not liquid.
export function liquidityLevel(buy: number | null, sell: number | null): LiquidityLevel {
  if (buy === null || sell === null) return "unknown";
  const worst = Math.max(buy, sell);
  return worst <= 200 ? "good" : worst <= 1000 ? "limited" : "thin";
}
export const venuesOf = (token: StockToken) => ({
  pools: [...AERODROME_CL_GAUGES.filter(g => g.stock === token).map(g => ({ pool: g.pool, quote: g.quote })), ...AERODROME_V2_POOLS.filter(p => p.stock === token).map(p => ({ pool: p.pool, quote: p.quote }))],
  morpho: MORPHO_MARKETS.filter(m => m.stock === token).length,
  aave: AAVE_V4_RESERVES.some(r => r.token === token),
});
