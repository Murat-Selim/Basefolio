import { formatEther } from "viem";
import { cliEnv, printReport } from "./cli-env";
import { preflight } from "./deploy-lib";

// Read-only. Sends no transaction and spends nothing.
const env = await cliEnv();
console.log(`Ağ: ${env.network} (${env.rpcHost}), deployer: ${env.account!.address}`);
const r = await preflight({ client: env.client, target: env.target, deployer: env.account!.address, platform: process.env.PLATFORM_ADDRESS, reward: process.env.REWARD_POOL_ADDRESS, admin: process.env.ADMIN_ADDRESS || undefined, registry: await env.artifact("StrategyRegistry"), marketplace: await env.artifact("StrategyMarketplace") });
if (r.balance !== undefined) console.log(`Bakiye: ${formatEther(r.balance)} ETH, tahmini maliyet (2x pay): ${formatEther(r.estimatedCost ?? 0n)} ETH`);
printReport("Deploy ön kontrolü", r);
if (r.errors.length) process.exitCode = 1;
