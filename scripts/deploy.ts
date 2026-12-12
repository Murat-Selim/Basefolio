import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { formatEther } from "viem";
import { cliEnv, printReport } from "./cli-env";
import { checkDeployment, deployPair, envLines, parseRecipients, preflight } from "./deploy-lib";

// Sends transactions. Base Sepolia spends test ETH and needs CONFIRM_TESTNET_DEPLOY=yes;
// Base mainnet spends real ETH and needs DEPLOY_NETWORK=base-mainnet plus CONFIRM_MAINNET_DEPLOY=yes.
const env = await cliEnv();
if (env.network === "base-sepolia" && process.env.CONFIRM_TESTNET_DEPLOY !== "yes") throw new Error("Base Sepolia deploy'u açık CONFIRM_TESTNET_DEPLOY=yes ister; test ETH harcar. Önce npm run contracts:preflight çalıştır.");
if (env.network === "base-mainnet" && process.env.CONFIRM_MAINNET_DEPLOY !== "yes") throw new Error("Base mainnet deploy'u açık CONFIRM_MAINNET_DEPLOY=yes ister; GERÇEK ETH harcar ve geri alınamaz. Önce DEPLOY_NETWORK=base-mainnet npm run contracts:preflight çalıştır.");
const out = `deployments/${env.network}.json`;
if (env.network !== "local" && existsSync(out)) throw new Error(`${out} zaten var. Mevcut deploy kaydını kaybetmemek için yeniden deploy etmeden önce dosyayı taşı.`);
const registry = await env.artifact("StrategyRegistry"), marketplace = await env.artifact("StrategyMarketplace");
const deployer = env.account!.address, log = (s: string) => console.log(s);
console.log(`Ağ: ${env.network} (${env.rpcHost}), deployer: ${deployer}`);

let usdc = env.target.usdc;
if (!usdc) {
  // Local rehearsal only: a throwaway MockUSDC so the marketplace constructor has a 6-decimal token.
  const mock = await env.artifact("MockUSDC");
  const hash = await env.wallet!.deployContract({ abi: mock.abi, bytecode: mock.bytecode, args: [6], account: env.account!, chain: env.wallet!.chain });
  usdc = (await env.client.waitForTransactionReceipt({ hash })).contractAddress!;
  console.log(`MockUSDC (yalnızca yerel prova): ${usdc}`);
}
const pre = await preflight({ client: env.client, target: env.target, deployer, platform: process.env.PLATFORM_ADDRESS, reward: process.env.REWARD_POOL_ADDRESS, admin: process.env.ADMIN_ADDRESS || undefined, registry, marketplace, usdc });
printReport("Deploy ön kontrolü", pre);
if (pre.errors.length) { process.exitCode = 1; throw new Error("Ön kontrol başarısız; işlem gönderilmedi."); }
const { platform, rewardPool } = parseRecipients(process.env.PLATFORM_ADDRESS, process.env.REWARD_POOL_ADDRESS, deployer, env.target.realFunds);
const admin = pre.admin!;

if (env.target.realFunds) {
  // Last chance to stop before real ETH is spent: show exactly what will be deployed.
  console.log(`\nBASE MAINNET — gerçek ETH harcanacak (tahmini en fazla ${formatEther(pre.estimatedCost ?? 0n)} ETH).`);
  console.log(`  USDC:        ${usdc}\n  Platform:    ${platform}\n  Reward pool: ${rewardPool}\n  Admin:       ${admin}`);
  console.log("Durdurmak için 20 saniye içinde Ctrl+C'ye bas.");
  await new Promise(r => setTimeout(r, 20_000));
}
const d = await deployPair({ client: env.client, wallet: env.wallet!, target: env.target, registry, marketplace, usdc, platform: platform!, rewardPool: rewardPool!, admin, log });
mkdirSync("deployments", { recursive: true });
writeFileSync(out, JSON.stringify(d, null, 2) + "\n");
const check = await checkDeployment({ client: env.client, target: env.target, registry: d.registry, marketplace: d.marketplace, usdc, platform, rewardPool, admin, deployBlock: BigInt(d.registryDeployBlock) });
printReport("Deploy sonrası doğrulama", check);
console.log(`\nKayıt: ${out}\nUygulama ortamına ekle (APP_MODE=${env.target.realFunds ? "mainnet" : "testnet"} ile):\n${envLines(d).join("\n")}`);
if (check.errors.length) process.exitCode = 1;
