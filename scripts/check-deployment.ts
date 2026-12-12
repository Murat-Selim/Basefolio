import { cliEnv, optionalAddress, printReport } from "./cli-env";
import { checkDeployment } from "./deploy-lib";

// Read-only check of the addresses the app is configured with (.env.local).
const env = await cliEnv(false);
const registry = optionalAddress(process.env.NEXT_PUBLIC_REGISTRY_ADDRESS), marketplace = optionalAddress(process.env.NEXT_PUBLIC_MARKETPLACE_ADDRESS);
if (!registry || !marketplace) throw new Error("NEXT_PUBLIC_REGISTRY_ADDRESS ve NEXT_PUBLIC_MARKETPLACE_ADDRESS geçerli adres olmalı.");
const block = process.env.REGISTRY_DEPLOY_BLOCK;
if (!block) console.log("UYARI: REGISTRY_DEPLOY_BLOCK boş; kurtarma taraması yalnızca son 50.000 bloğa bakar.");
const expectedMode = env.target.realFunds ? "mainnet" : "testnet";
if (env.network !== "local" && process.env.APP_MODE !== expectedMode) console.log(`UYARI: APP_MODE=${process.env.APP_MODE ?? "(boş)"}; ${env.network} adreslerini uygulama yalnızca APP_MODE=${expectedMode} ile kullanır.`);
const r = await checkDeployment({ client: env.client, target: env.target, registry, marketplace, usdc: optionalAddress(process.env.CHECK_USDC_ADDRESS), platform: optionalAddress(process.env.PLATFORM_ADDRESS), rewardPool: optionalAddress(process.env.REWARD_POOL_ADDRESS), admin: optionalAddress(process.env.ADMIN_ADDRESS) ?? env.account?.address, deployBlock: block && /^\d+$/.test(block) ? BigInt(block) : undefined });
printReport(`Deploy doğrulaması: ${env.network} (${env.rpcHost})`, r);
if (r.errors.length) process.exitCode = 1;
