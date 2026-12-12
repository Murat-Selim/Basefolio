import { base, baseSepolia } from "viem/chains";
import { ConfigError } from "./errors";

// One place for everything that differs between Base Sepolia and Base mainnet.
// Safe to import from client code: no Node APIs, no secrets.
export type AppMode = "demo" | "testnet" | "mainnet";
export type ChainMode = Exclude<AppMode, "demo">;

export const NETWORKS = {
  testnet: {
    chain: baseSepolia,
    name: "Base Sepolia",
    // Circle's official Base Sepolia USDC (developers.circle.com/stablecoins/usdc-contract-addresses).
    usdc: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
    explorer: "https://sepolia.basescan.org",
    rpcEnv: "BASE_SEPOLIA_RPC_URL",
    defaultRpc: "https://sepolia.base.org",
    realFunds: false,
  },
  mainnet: {
    chain: base,
    name: "Base",
    // Circle's official Base USDC (same source, checked 2026-12-12; onchain symbol USDC, 6 decimals).
    usdc: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
    explorer: "https://basescan.org",
    rpcEnv: "BASE_RPC_URL",
    defaultRpc: "https://mainnet.base.org",
    realFunds: true,
  },
} as const;
export type NetworkInfo = (typeof NETWORKS)[ChainMode];

export const isOnchain = (mode: AppMode): mode is ChainMode => mode !== "demo";
// Demo mode never touches a chain; it shows (and signs in against) the testnet network.
export const networkFor = (mode: AppMode): NetworkInfo => NETWORKS[mode === "mainnet" ? "mainnet" : "testnet"];

// Server only (reads APP_MODE). Production defaults to testnet; mainnet must be chosen explicitly.
export function appMode(): AppMode {
  const mode = process.env.APP_MODE ?? (process.env.NODE_ENV === "production" ? "testnet" : "demo");
  if (mode !== "demo" && mode !== "testnet" && mode !== "mainnet") throw new ConfigError("APP_MODE must be demo, testnet or mainnet.");
  return mode;
}
