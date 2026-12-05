import { keccak256, toHex } from "viem";
import type { Allocation } from "./domain";
export function versionHash(allocation: Allocation, rules: string): `0x${string}` {
  return keccak256(toHex(JSON.stringify({ allocation, rules })));
}
// Public listing fields committed onchain at createStrategy; lets a creator prove a recovered listing.
export function metadataHash(m: { name: string; description: string; category: string; risk: string }): `0x${string}` {
  return keccak256(toHex(JSON.stringify({ name: m.name.trim(), description: m.description.trim(), category: m.category.trim(), risk: m.risk })));
}
