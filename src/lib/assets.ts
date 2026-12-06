import type { Address } from "viem";
import type { Token } from "./paper";

// Coinbase-issued tokenized stocks on Base (B20 precompiles). Source: https://www.base.org/stocks,
// listed 2026-12-06 and checked onchain on Base mainnet (symbol, name, 8 decimals).
// Reference data only: Basefolio does not trade them. Paper portfolios use simulated prices (src/lib/paper.ts),
// and these tokens have no Base Sepolia deployment. Coinbase offers them only in eligible non-US jurisdictions.
export interface StockAsset { token: Exclude<Token, "USDC">; name: string; baseMainnet: Address }
export const STOCKS: StockAsset[] = [
  { token: "NVDAc", name: "NVIDIA", baseMainnet: "0xb20000000000000000000078ee7ce2fE4908108C" },
  { token: "AAPLc", name: "Apple", baseMainnet: "0xb200000000000000000000C2e324d24d7eEcd1fb" },
  { token: "MSFTc", name: "Microsoft", baseMainnet: "0xB200000000000000000000Ab99cFa739E253872B" },
  { token: "METAc", name: "Meta", baseMainnet: "0xb2000000000000000000008bC8786B856E61707C" },
  { token: "GOOGLc", name: "Alphabet", baseMainnet: "0xb2000000000000000000002D0BA3164cc74f58B7" },
  { token: "AMZNc", name: "Amazon", baseMainnet: "0xb200000000000000000000d9192b6B456483C2E8" },
  { token: "TSLAc", name: "Tesla", baseMainnet: "0xb2000000000000000000001e800a7f5189430cD0" },
  { token: "MSTRc", name: "Strategy", baseMainnet: "0xb2000000000000000000004884b426556b92883d" },
  { token: "SNDKc", name: "SanDisk", baseMainnet: "0xb200000000000000000000397293Cb8cda9a10c5" },
  { token: "SPCXc", name: "SpaceX", baseMainnet: "0xb2000000000000000000007b9fcbd005511aCBd5" },
];
export const STOCK_DECIMALS = 8;
export const tokenName = (t: string) => (t === "USDC" ? "USD Coin" : STOCKS.find(s => s.token === t)?.name ?? t);
