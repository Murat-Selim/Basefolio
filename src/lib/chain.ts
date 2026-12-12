import { createPublicClient, http, parseAbi, type Address, type Hex } from "viem";
import { ConfigError } from "./errors";
import { NETWORKS, appMode, isOnchain, type ChainMode } from "./network";
// Official Circle USDC for the given network (see network.ts). Never taken from env.
export const usdcAddress = (mode: ChainMode) => NETWORKS[mode].usdc;
// Base Builder Code (ERC-8021): appended to calldata of every app transaction for onchain attribution.
// Layout: code "bc_av22jpw6" (ASCII) + length 0x0b + schema 0x00 + 16-byte ERC-8021 marker. Contracts ignore trailing calldata.
export const BUILDER_CODE = "bc_av22jpw6";
export const BUILDER_DATA_SUFFIX: Hex = "0x62635f617632326a7077360b0080218021802180218021802180218021";
export const registryAbi = parseAbi([
  "function createStrategy(bytes32 metadataHash, uint256 price, address creator) returns (uint256)",
  "function updateStrategyPrice(uint256 id, uint256 price)",
  "function publishVersion(uint256 id, bytes32 versionHash)",
  "function getStrategy(uint256 id) view returns ((address creator, uint256 price, uint256 latestVersion, bytes32 metadataHash))",
  "function versionHashes(uint256 id, uint256 version) view returns (bytes32)",
  "function retireVersion(uint256 id, uint256 version)",
  "function versionRetired(uint256 id, uint256 version) view returns (bool)",
  "function isPurchasable(uint256 id, uint256 version) view returns (bool)",
  "event StrategyCreated(uint256 indexed id, address indexed creator, bytes32 metadataHash, uint256 price)",
  "event VersionPublished(uint256 indexed id, uint256 indexed version, bytes32 versionHash)",
  "event VersionRetired(uint256 indexed id, uint256 indexed version)",
]);
export const marketplaceAbi = parseAbi([
  "function purchaseCopy(uint256 id, uint256 version, uint256 expectedPrice)",
  "function hasAccess(address buyer, uint256 id, uint256 version) view returns (bool)",
  "event CopyPurchased(address indexed buyer, uint256 indexed strategyId, uint256 indexed version, uint256 price, uint256 creatorShare, uint256 platformShare, uint256 rewardShare)",
]);
function baseClient(mode: ChainMode) {
  const n = NETWORKS[mode];
  // Both chains share Base's OP-stack formatters; the narrower Sepolia type keeps call sites simple.
  return createPublicClient({ chain: n.chain, transport: http(process.env[n.rpcEnv] || n.defaultRpc) }) as ReturnType<typeof createPublicClient<ReturnType<typeof http>, typeof NETWORKS.testnet.chain>>;
}
export type ChainClient = ReturnType<typeof baseClient>;
// Tests inject a local Hardhat client here; otherwise the network follows APP_MODE.
const injected = globalThis as unknown as { basefolioChainClient?: ChainClient };
export function chainClient(): ChainClient {
  if (injected.basefolioChainClient) return injected.basefolioChainClient;
  const mode = appMode();
  if (!isOnchain(mode)) throw new ConfigError("Demo mode has no chain connection.");
  return baseClient(mode);
}
export function contractAddresses() {
  const registry = process.env.NEXT_PUBLIC_REGISTRY_ADDRESS as Address | undefined;
  const marketplace = process.env.NEXT_PUBLIC_MARKETPLACE_ADDRESS as Address | undefined;
  if(!registry || !marketplace || !/^0x[\da-fA-F]{40}$/.test(registry) || !/^0x[\da-fA-F]{40}$/.test(marketplace)) throw new ConfigError("Contract addresses are not configured (NEXT_PUBLIC_REGISTRY_ADDRESS, NEXT_PUBLIC_MARKETPLACE_ADDRESS).");
  return {registry,marketplace};
}
