import { STOCKS } from "../src/lib/assets";
import { AAVE_V4, AERODROME, MORPHO_BLUE } from "../src/lib/defi-contracts";
import { AAVE_V4_RESERVES, AERODROME_CL_GAUGES, AERODROME_V2_POOLS, MORPHO_MARKETS } from "../src/lib/defi-registry";
import type { MainnetReader } from "../src/lib/server/wallet";

const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const stock = (t: string) => STOCKS.find(s => s.token === t)!;

// A fake Base mainnet: answers multicall reads from a table keyed by address + function (+ first arg for ids).
export function fakeReader(user: string): MainnetReader {
  const lc = (a: string) => a.toLowerCase();
  const nvda = stock("NVDAc"), aapl = stock("AAPLc");
  const v2 = AERODROME_V2_POOLS.find(p => p.stock === "AAPLc")!, gauge = AERODROME_CL_GAUGES.find(g => g.stock === "NVDAc" && g.quote === "USDC")!;
  const morpho = MORPHO_MARKETS.find(m => m.stock === "AAPLc")!, aaveMeta = AAVE_V4_RESERVES.find(r => r.token === "METAc")!, aaveUsdc = AAVE_V4_RESERVES.find(r => r.token === "USDC")!;
  const npm3 = AERODROME.slipstream[2];
  const now = BigInt(Math.floor(Date.now() / 1000));
  const answer = (c: { address: string; functionName: string; args?: readonly unknown[] }): unknown => {
    const a = lc(c.address), f = c.functionName, arg0 = c.args?.[0];
    if (f === "balanceOf" && lc(String(arg0)) === lc(user)) {
      if (a === lc(USDC)) return 1000_000000n;
      if (a === lc(nvda.baseMainnet)) return 2_00000000n;
      if (a === lc(v2.pool)) return 10n ** 17n; // 10% of the LP supply
      if (a === lc(AAVE_V4.usdcVault)) return 40_000000n;
      if (a === lc(npm3.positionManager)) return 1n;
      return 0n;
    }
    if (f === "latestRoundData") {
      if (a === lc(nvda.navFeed)) return [1n, 100_00000000n, 0n, now, 1n];
      if (a === lc(aapl.navFeed)) return [1n, 200_00000000n, 0n, now, 1n];
      return [1n, 50_00000000n, 0n, now - 10n * 86400n, 1n]; // other stocks: stale
    }
    if (a === lc(v2.pool)) return f === "totalSupply" ? 10n ** 18n : f === "getReserves" ? [10_00000000n, 2000_000000n, 0n] : f === "token0" ? aapl.baseMainnet : 0n;
    if (AERODROME_V2_POOLS.some(p => a === lc(p.pool) || a === lc(p.gauge ?? ""))) return f === "getReserves" ? [0n, 0n, 0n] : f === "token0" ? USDC : 0n; // pools this wallet is not in
    if (f === "stakedValues") return a === lc(gauge.gauge) ? [7n] : [];
    if (f === "nft" && a === lc(gauge.gauge)) return npm3.positionManager;
    if (f === "tokenOfOwnerByIndex") return 9n;
    if (f === "positions") return arg0 === 7n
      ? [0n, user, USDC, nvda.baseMainnet, 10, -100, 100, 10n ** 12n, 0n, 0n, 0n, 0n]
      : [0n, user, USDC, "0x4200000000000000000000000000000000000006", 10, -100, 100, 10n ** 12n, 0n, 0n, 0n, 0n]; // not a stock pool: ignored
    if (f === "slot0") return [1n << 96n, 0, 0, 0, 0, true];
    if (a === lc(MORPHO_BLUE)) {
      if (arg0 !== morpho.id) return f === "position" ? [0n, 0n, 0n] : [0n, 0n, 0n, 0n, 0n, 0n];
      return f === "position" ? [0n, 100_000000n * 1_000_000n, 1_00000000n] : [0n, 0n, 100_000000n, 100_000000n * 1_000_000n, 0n, 0n];
    }
    if (f === "getUserSuppliedAssets") return arg0 === BigInt(aaveMeta.reserveId) ? 50000000n : arg0 === BigInt(aaveUsdc.reserveId) ? 5_000000n : 0n;
    if (f === "getUserTotalDebt") return 0n;
    if (f === "getUserAccountData") return [0n, 0n, 2n ** 256n - 1n, 0n, 0n, 0n, 0n];
    if (f === "convertToAssets") return 41_000000n;
    throw new Error(`unexpected ${f} on ${a}`);
  };
  return {
    getBlockNumber: async () => 123n,
    multicall: async ({ contracts }) => contracts.map(c => { try { return { status: "success" as const, result: answer(c as never) }; } catch (error) { return { status: "failure" as const, error }; } }),
  };
}

