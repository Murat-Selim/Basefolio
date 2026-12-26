import type { Address } from "viem";
import type { WalletSnapshot } from "../holdings";
import { readWallet } from "./wallet";

// Looking at a public address needs no sign-in, so the reads are cached briefly and limited: each one
// costs several RPC calls. The counters live in one server process; they are a brake, not a hard quota.
const TTL = 45_000, WINDOW = 60_000, PER_CLIENT = 10, PER_PROCESS = 60, MAX_CACHE = 200;
const cache = new Map<string, { at: number; read: Promise<WalletSnapshot> }>();
let hits: { at: number; client: string }[] = [];
export class TooManyReads extends Error { constructor() { super("Too many wallet lookups. Try again in a minute."); } }

export async function inspectWallet(address: Address, client: string, now = Date.now()): Promise<WalletSnapshot> {
  const key = address.toLowerCase(), hit = cache.get(key);
  if (hit && now - hit.at < TTL) return hit.read;
  hits = hits.filter(h => now - h.at < WINDOW);
  if (hits.length >= PER_PROCESS || hits.filter(h => h.client === client).length >= PER_CLIENT) throw new TooManyReads();
  hits.push({ at: now, client });
  const read = readWallet(address);
  cache.delete(key); cache.set(key, { at: now, read });
  if (cache.size > MAX_CACHE) cache.delete(cache.keys().next().value!);
  read.catch(() => { if (cache.get(key)?.read === read) cache.delete(key); });
  return read;
}
