import { parseAbi, type Address } from "viem";
import { STOCKS, type StockToken } from "../assets";
import type { MainnetReader } from "./wallet";

const roundsAbi = parseAbi(["function getRoundData(uint80) view returns (uint80,int256,uint256,uint256,uint80)"]);
export interface LatestRound { round: bigint; price: bigint; updatedAt: number }
const PHASE = 1n << 64n, FIRST = [4, 16, 64, 256, 1024], SPLIT = 7;
const cache = new Map<string, bigint>(); // a past close never changes

// The last Chainlink price at or before `at` (unix seconds) per stock, found by narrowing the feed's round
// ids. A stock is left out when its feed history does not reach back that far or cannot be read.
export async function pricesAt(client: MainnetReader, latest: Map<StockToken, LatestRound>, at: number): Promise<Map<StockToken, bigint>> {
  const found = new Map<StockToken, bigint>();
  // Invariant: round (latest - near) is newer than `at`; (latest - far) is not.
  let open: { token: StockToken; feed: Address; round: bigint; near: number; far?: number; price?: bigint }[] = [];
  for (const s of STOCKS) {
    const l = latest.get(s.token), hit = cache.get(`${s.token}:${at}`);
    if (!l) continue;
    if (l.updatedAt <= at) found.set(s.token, l.price); // no update since then: unchanged
    else if (hit !== undefined) found.set(s.token, hit);
    else open.push({ token: s.token, feed: s.navFeed, round: l.round, near: 0 });
  }
  for (let step = 0; step < 8 && open.length; step++) {
    const calls = open.flatMap(o => {
      const max = Number(o.round % PHASE) - 1; // earlier rounds belong to a previous aggregator
      const offsets = o.far === undefined ? FIRST.map(n => Math.min(n, max)) : Array.from({ length: SPLIT }, (_, i) => o.near + Math.round(((o.far! - o.near) * (i + 1)) / (SPLIT + 1)));
      return [...new Set(offsets)].filter(n => n > o.near && (o.far === undefined || n < o.far)).map(offset => ({ o, offset }));
    });
    const res = calls.length ? await client.multicall({ allowFailure: true, contracts: calls.map(c => ({ address: c.o.feed, abi: roundsAbi, functionName: "getRoundData", args: [c.o.round - BigInt(c.offset)] })) }) : [];
    const broken = new Set<StockToken>();
    calls.forEach(({ o, offset }, i) => {
      const r = res[i], d = r.status === "success" ? (r.result as readonly bigint[]) : undefined;
      if (!d || d[1] <= 0n || d[3] <= 0n) { broken.add(o.token); return; }
      if (Number(d[3]) > at) o.near = Math.max(o.near, offset);
      else if (o.far === undefined || offset < o.far) { o.far = offset; o.price = d[1]; }
    });
    open = open.filter(o => {
      if (broken.has(o.token) || o.far === undefined) return false;
      if (o.far - o.near > 1) return true;
      found.set(o.token, o.price!); cache.set(`${o.token}:${at}`, o.price!);
      return false;
    });
  }
  if (cache.size > 500) cache.clear();
  return found;
}
export const clearCloses = () => cache.clear();
