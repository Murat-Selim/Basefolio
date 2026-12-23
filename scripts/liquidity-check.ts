// Read-only (no transactions): checks Aerodrome swap routers and how much it costs to buy or sell
// each Basefolio stock token on Base mainnet. Quotes come from Aerodrome's own quoters; the
// reference price is the Chainlink NAV feed. Usage: npx tsx scripts/liquidity-check.ts
import { createPublicClient, http, parseAbi, type Address, type Hex, encodeFunctionData } from "viem";
import { base } from "viem/chains";
import { STOCKS } from "../src/lib/assets";
import { AERODROME_V2_POOLS, AERODROME_CL_GAUGES } from "../src/lib/defi-registry";
import { valueOf, unitsFor } from "../src/lib/holdings";

const client = createPublicClient({ chain: base, transport: http(process.env.BASE_RPC_URL || "https://mainnet.base.org") });
const USDC: Address = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const WETH: Address = "0x4200000000000000000000000000000000000006";
const V2_ROUTER: Address = "0xcF77a3Ba9A5CA399B7c97c74d54e5b1Beb874E43";
const V2_FACTORY: Address = "0x420DD381b31aEf6683db6B902084cB0FFECe40Da";
// Slipstream deployments (github.com/aerodrome-finance/slipstream README): factory -> router, quoter.
const CL: Record<string, { name: string; router: Address; quoter: Address }> = {
  "0x5e7bb104d84c7cb9b682aac2f3d509f5f406809a": { name: "CL1", router: "0xBE6D8f0d05cC4be24d5167a3eF062215bE6D18a5", quoter: "0x254cF9E1E6e233aa1AC962CB9B05b2cfeAaE15b0" },
  "0xade65c38cd4849adba595a4323a8c7ddfe89716a": { name: "CL2", router: "0xcbBb8035cAc7D4B3Ca7aBb74cF7BdF900215Ce0D", quoter: "0x3d4C22254F86f64B7eC90ab8F7aeC1FBFD271c6C" },
  "0xf8f2eb4940cfe7d13603dddd87f123820fc061ef": { name: "CL3", router: "0x698Cb2b6dd822994581fEa6eA4Fc755d1363A92F", quoter: "0x514c8B5f54112481E28028F1166Bd78501089259" },
};
const erc20 = parseAbi(["function balanceOf(address) view returns (uint256)"]);
const feed = parseAbi(["function latestRoundData() view returns (uint80,int256,uint256,uint256,uint80)"]);
const clPool = parseAbi(["function factory() view returns (address)", "function liquidity() view returns (uint128)", "function fee() view returns (uint24)", "function token0() view returns (address)"]);
const quoter = parseAbi(["function quoteExactInputSingle((address tokenIn,address tokenOut,uint256 amountIn,int24 tickSpacing,uint160 sqrtPriceLimitX96)) returns (uint256 amountOut,uint160,uint32,uint256)"]);
const v2Router = parseAbi(["struct Route { address from; address to; bool stable; address factory; }", "function getAmountsOut(uint256 amountIn, Route[] routes) view returns (uint256[])"]);
const multicallAbi = parseAbi(["function multicall(bytes[] data) payable returns (bytes[] results)"]);

const SIZES = [100, 1_000, 10_000];
const fmt = (n: number) => `${n >= 0 ? "" : "-"}${Math.abs(n).toFixed(2)}%`;

async function main() {
  const block = await client.getBlockNumber();
  console.log(`Base mainnet block ${block}\n\n## Routers`);
  for (const [label, a] of [["v2 Router", V2_ROUTER], ...Object.values(CL).flatMap(c => [[`${c.name} SwapRouter`, c.router], [`${c.name} Quoter`, c.quoter]])] as [string, Address][]) {
    const code = await client.getCode({ address: a });
    let multicall = "";
    if (label.includes("SwapRouter")) {
      try { await client.call({ to: a, data: encodeFunctionData({ abi: multicallAbi, functionName: "multicall", args: [[]] }) }); multicall = " · multicall(bytes[]) OK"; }
      catch { multicall = " · multicall MISSING"; }
    }
    console.log(`${label.padEnd(16)} ${a} code=${code && code !== "0x" ? `${(code.length - 2) / 2} bytes` : "NONE"}${multicall}`);
  }

  const prices = new Map<string, bigint>([["USDC", 100000000n]]);
  for (const s of STOCKS) { const r = await client.readContract({ address: s.navFeed, abi: feed, functionName: "latestRoundData" }); prices.set(s.token, r[1]); }

  console.log("\n## Stock/USDC pools: depth and round-trip cost vs NAV");
  console.log("stock  pool(type)                                  TVL($)      " + SIZES.map(s => `buy$${s}`.padStart(10)).join("") + SIZES.map(s => `sell$${s}`.padStart(11)).join(""));
  const pools = [
    ...AERODROME_V2_POOLS.filter(p => p.quote === "USDC").map(p => ({ stock: p.stock, pool: p.pool, kind: p.stable ? "v2s" : "v2v", stable: p.stable, tickSpacing: 0 })),
    ...AERODROME_CL_GAUGES.filter(g => g.quote === "USDC").map(g => ({ stock: g.stock, pool: g.pool, kind: "cl", stable: false, tickSpacing: g.tickSpacing })),
  ];
  for (const s of STOCKS) if (!pools.some(p => p.stock === s.token)) console.log(`${s.token.padEnd(6)} NO USDC POOL`);
  for (const p of pools.sort((a, b) => a.stock.localeCompare(b.stock))) {
    const stock = STOCKS.find(s => s.token === p.stock)!;
    const [usdcBal, stockBal] = await Promise.all([client.readContract({ address: USDC, abi: erc20, functionName: "balanceOf", args: [p.pool] }), client.readContract({ address: stock.baseMainnet, abi: erc20, functionName: "balanceOf", args: [p.pool] })]);
    const tvl = Number(usdcBal + valueOf(p.stock as never, stockBal, prices as never)) / 1e6;
    let deploy = "v2";
    let quote: (tokenIn: Address, tokenOut: Address, amountIn: bigint) => Promise<bigint>;
    if (p.kind === "cl") {
      const factory = (await client.readContract({ address: p.pool, abi: clPool, functionName: "factory" })).toLowerCase();
      const d = CL[factory];
      if (!d) { console.log(`${p.stock} ${p.pool} unknown factory ${factory}`); continue; }
      deploy = `${d.name}/ts${p.tickSpacing}`;
      quote = async (tokenIn, tokenOut, amountIn) => (await client.simulateContract({ address: d.quoter, abi: quoter, functionName: "quoteExactInputSingle", args: [{ tokenIn, tokenOut, amountIn, tickSpacing: p.tickSpacing, sqrtPriceLimitX96: 0n }] })).result[0];
    } else {
      deploy = p.kind;
      quote = async (tokenIn, tokenOut, amountIn) => { const r = await client.readContract({ address: V2_ROUTER, abi: v2Router, functionName: "getAmountsOut", args: [amountIn, [{ from: tokenIn, to: tokenOut, stable: p.stable, factory: V2_FACTORY }]] }); return r[r.length - 1]; };
    }
    const cells: string[] = [];
    for (const usd of SIZES) {
      const inUsdc = BigInt(usd) * 1_000_000n;
      try { const out = await quote(USDC, stock.baseMainnet, inUsdc); const got = Number(valueOf(p.stock as never, out, prices as never)) / 1e6; cells.push(fmt((got / usd - 1) * 100).padStart(10)); }
      catch { cells.push("fail".padStart(10)); }
    }
    for (const usd of SIZES) {
      const inStock = unitsFor(p.stock as never, BigInt(usd) * 1_000_000n, prices as never);
      try { const out = await quote(stock.baseMainnet, USDC, inStock); cells.push(fmt((Number(out) / 1e6 / usd - 1) * 100).padStart(11)); }
      catch { cells.push("fail".padStart(11)); }
    }
    console.log(`${p.stock.padEnd(6)} ${p.pool.slice(0, 10)}…(${deploy})`.padEnd(46) + tvl.toFixed(0).padStart(12) + cells.join(""));
  }
  console.log("\nCells: value received vs NAV value paid (negative = cost: fee + price impact + premium/discount to NAV).");
}
main().catch(e => { console.error(e); process.exit(1); });
