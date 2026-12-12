import { createPublicClient, createWalletClient, defineChain, http, type Address, type Hex, type PublicClient } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { NETWORKS } from "../src/lib/network";
import hre from "hardhat";
import { TARGETS, type Artifact, type Network, type Report } from "./deploy-lib";

// Environment for the deploy/preflight/check scripts. DEPLOY_NETWORK=local rehearses against `npm run contracts:node`.
export async function cliEnv(needKey = true) {
  const network = (process.env.DEPLOY_NETWORK || "base-sepolia") as Network;
  const target = TARGETS[network];
  if (!target) throw new Error(`DEPLOY_NETWORK yalnızca base-sepolia, base-mainnet veya local olabilir: ${network}`);
  const live = network === "base-mainnet" ? NETWORKS.mainnet : NETWORKS.testnet;
  const chain = network === "local" ? defineChain({ id: 31337, name: "Hardhat local", nativeCurrency: { name: "ETH", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: ["http://127.0.0.1:8545"] } } }) : live.chain;
  const rpc = network === "local" ? process.env.LOCAL_RPC_URL || "http://127.0.0.1:8545" : process.env[live.rpcEnv] || live.defaultRpc;
  // Base's OP-stack block formatter makes the client type wider than PublicClient; the lib only uses standard calls.
  const transport = http(rpc), client = createPublicClient({ chain, transport }) as unknown as PublicClient;
  const key = process.env.DEPLOYER_PRIVATE_KEY;
  if (needKey && !/^0x[0-9a-fA-F]{64}$/.test(key ?? "")) throw new Error("DEPLOYER_PRIVATE_KEY 0x ile başlayan 32 baytlık hex olmalı (.env.local).");
  const account = key && /^0x[0-9a-fA-F]{64}$/.test(key) ? privateKeyToAccount(key as Hex) : undefined;
  const wallet = account ? createWalletClient({ account, chain, transport }) : undefined;
  const artifact = async (n: string) => (await hre.artifacts.readArtifact(n)) as unknown as Artifact;
  return { network, target, rpcHost: new URL(rpc).host, client, wallet, account, artifact };
}

export function printReport(title: string, r: Report) {
  console.log(`\n${title}`);
  for (const w of r.warnings) console.log(`  UYARI: ${w}`);
  for (const e of r.errors) console.log(`  HATA:  ${e}`);
  if (!r.errors.length) console.log("  Tüm zorunlu kontroller geçti.");
}
export const optionalAddress = (v?: string) => (v && /^0x[0-9a-fA-F]{40}$/.test(v) ? (v as Address) : undefined);
