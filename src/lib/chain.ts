import { createPublicClient, http, parseAbi, type Address } from "viem";
import { baseSepolia } from "viem/chains";
import { ConfigError } from "./errors";
export const USDC = "0x036CbD53842c5426634e7929541eC2318f3dCF7e" as const;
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
function baseClient() { return createPublicClient({ chain:baseSepolia, transport:http(process.env.BASE_SEPOLIA_RPC_URL ?? "https://sepolia.base.org") }); }
export type ChainClient = ReturnType<typeof baseClient>;
// Tests inject a local Hardhat client here; production always uses Base Sepolia.
const injected = globalThis as unknown as { basefolioChainClient?: ChainClient };
export function chainClient(): ChainClient { return injected.basefolioChainClient ?? baseClient(); }
export function contractAddresses() {
  const registry = process.env.NEXT_PUBLIC_REGISTRY_ADDRESS as Address | undefined;
  const marketplace = process.env.NEXT_PUBLIC_MARKETPLACE_ADDRESS as Address | undefined;
  if(!registry || !marketplace || !/^0x[\da-fA-F]{40}$/.test(registry) || !/^0x[\da-fA-F]{40}$/.test(marketplace)) throw new ConfigError("Testnet contract addresses are not configured (NEXT_PUBLIC_REGISTRY_ADDRESS, NEXT_PUBLIC_MARKETPLACE_ADDRESS).");
  return {registry,marketplace};
}
