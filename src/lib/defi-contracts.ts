import type { Address } from "viem";

// Base mainnet protocol contracts read by the wallet view. All checked onchain on 2026-12-12.
// Sources: github.com/aerodrome-finance/{contracts,slipstream} READMEs, Morpho Blue docs,
// github.com/bgd-labs/aave-address-book (AaveV4Base.sol), Chainlink / Coinbase NAV feed list.
export const WETH: Address = "0x4200000000000000000000000000000000000006";

export const AERODROME = {
  v2Factory: "0x420DD381b31aEf6683db6B902084cB0FFECe40Da",
  voter: "0x16613524e02ad97eDfeF371bC883F2F5d6C480A5",
  // Slipstream (concentrated liquidity) deployments: each position manager belongs to one factory.
  slipstream: [
    { factory: "0x5e7BB104d84c7CB9B682AaC2F3d509f5F406809A", positionManager: "0x827922686190790b37229fd06084350E74485b72", quoter: "0x254cF9E1E6e233aa1AC962CB9B05b2cfeAaE15b0" },
    { factory: "0xaDe65c38CD4849aDBA595a4323a8C7DdfE89716a", positionManager: "0xa990C6a764b73BF43cee5Bb40339c3322FB9D55F", quoter: "0x3d4C22254F86f64B7eC90ab8F7aeC1FBFD271c6C" },
    { factory: "0xf8f2eB4940CFE7d13603DDDD87f123820Fc061Ef", positionManager: "0xe1f8cd9AC4e4A65F54f38a5CdAfCA44f6dD68b53", quoter: "0x514c8B5f54112481E28028F1166Bd78501089259" },
  ],
} as const satisfies { v2Factory: Address; voter: Address; slipstream: readonly { factory: Address; positionManager: Address; quoter: Address }[] };

export const MORPHO_BLUE: Address = "0xBBBBBbbBBb9cC5e90e3b3Af64bdAF62C37EEFFCb";

export const AAVE_V4 = {
  mag7Spoke: "0x17905Db0e4A3514467539956c084180616AE7B8D",
  // ERC-4626 style vault for USDC supplied to the Equities hub ("waEquitiesUSDC", 6 decimals).
  usdcVault: "0x7081CE7EB1282c53CF38EA9B622f6269cb8FeFDc",
} as const satisfies Record<string, Address>;

// Chainlink ETH / USD (8 decimals) on Base, for WETH paired in a few stock pools.
export const ETH_USD_FEED: Address = "0x71041dddad3595F9CEd3DcCFBe3D1F4b0a16Bb70";
