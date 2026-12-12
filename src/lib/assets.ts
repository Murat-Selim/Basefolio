import type { Address } from "viem";
import type { Token } from "./paper";

// Coinbase-issued tokenized stocks on Base (B20 precompiles). Source: https://www.base.org/stocks,
// listed 2026-12-06 and checked onchain on Base mainnet (symbol, name, 8 decimals).
// Reference data only: Basefolio does not trade them. Paper portfolios use simulated prices (src/lib/paper.ts),
// and these tokens have no Base Sepolia deployment. Coinbase offers them only in eligible non-US jurisdictions.
export type StockToken = Exclude<Token, "USDC">;
// navFeed: Chainlink NAV aggregator (8 decimals, value per raw token = equity price x multiplier),
// from api.coinbase.com/v1/tokenized-stocks/nav-feeds, checked onchain 2026-12-12.
export interface StockAsset { token: StockToken; name: string; baseMainnet: Address; navFeed: Address }
export const STOCKS: StockAsset[] = [
  { token: "NVDAc", name: "NVIDIA", baseMainnet: "0xb20000000000000000000078ee7ce2fE4908108C", navFeed: "0x04689a41629776563E6822F76f2e57D148d28513" },
  { token: "AAPLc", name: "Apple", baseMainnet: "0xb200000000000000000000C2e324d24d7eEcd1fb", navFeed: "0x787f13dEa48Db0897CbCDD985de77809D837F988" },
  { token: "MSFTc", name: "Microsoft", baseMainnet: "0xB200000000000000000000Ab99cFa739E253872B", navFeed: "0xeB10A6c9aa7E537aEd766C08c35Dae35B321b18c" },
  { token: "METAc", name: "Meta", baseMainnet: "0xb2000000000000000000008bC8786B856E61707C", navFeed: "0x6526aE6797A76123638b863AeE4dD27Ba4E4b27D" },
  { token: "GOOGLc", name: "Alphabet", baseMainnet: "0xb2000000000000000000002D0BA3164cc74f58B7", navFeed: "0x5bF49E0ffA937CE2FfF033c739aD7C634c4D34F2" },
  { token: "AMZNc", name: "Amazon", baseMainnet: "0xb200000000000000000000d9192b6B456483C2E8", navFeed: "0x06A8E4b3aBB3B7543d8396FB2B763d22820cB295" },
  { token: "TSLAc", name: "Tesla", baseMainnet: "0xb2000000000000000000001e800a7f5189430cD0", navFeed: "0xFaf869185383a24F8cb00e27BdA6b63B9905DCb4" },
  { token: "MSTRc", name: "Strategy", baseMainnet: "0xb2000000000000000000004884b426556b92883d", navFeed: "0xB3cE282CD188b35DA0E38D8Bc7d58e33173D202a" },
  { token: "SNDKc", name: "SanDisk", baseMainnet: "0xb200000000000000000000397293Cb8cda9a10c5", navFeed: "0x388b0dC46C0Fb05A74BeE0994fa5b02c6Fcca2eA" },
  { token: "SPCXc", name: "SpaceX", baseMainnet: "0xb2000000000000000000007b9fcbd005511aCBd5", navFeed: "0x6A634B235903C4ad6376892180d6fF8612e3Fa68" },
];
export const STOCK_DECIMALS = 8;
export const tokenName = (t: string) => (t === "USDC" ? "USD Coin" : STOCKS.find(s => s.token === t)?.name ?? t);
