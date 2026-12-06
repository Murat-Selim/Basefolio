import { formatUnits, type Hex } from "viem";
import { cliEnv, optionalAddress, printReport } from "./cli-env";
import { verifyPurchase } from "./deploy-lib";

// Read-only. PURCHASE_TX=0x... npm run e2e:verify  (addresses from .env.local / deployments)
const env = await cliEnv(false);
const tx = process.env.PURCHASE_TX;
if (!tx || !/^0x[0-9a-fA-F]{64}$/.test(tx)) throw new Error("PURCHASE_TX satın alma işleminin hash'i olmalı.");
const need = (n: string) => { const a = optionalAddress(process.env[n]); if (!a) throw new Error(`${n} gerekli.`); return a; };
const usdc = env.target.usdc ?? need("CHECK_USDC_ADDRESS");
const r = await verifyPurchase({ client: env.client, registry: need("NEXT_PUBLIC_REGISTRY_ADDRESS"), marketplace: need("NEXT_PUBLIC_MARKETPLACE_ADDRESS"), usdc, platform: need("PLATFORM_ADDRESS"), rewardPool: need("REWARD_POOL_ADDRESS"), tx: tx as Hex, expectedPrice: process.env.EXPECTED_PRICE ? BigInt(process.env.EXPECTED_PRICE) : undefined });
if (r.purchase) {
  const p = r.purchase, u = (v: bigint) => `${formatUnits(v, 6)} USDC (${v})`;
  console.log(`Alıcı ${p.buyer}, creator ${p.creator}, strateji #${p.strategyId} v${p.version}, blok ${p.block}`);
  console.log(`Fiyat ${u(p.price)} → creator ${u(p.creatorShare)}, platform ${u(p.platformShare)}, reward ${u(p.rewardShare)}`);
}
printReport(`Satın alma doğrulaması: ${env.network}`, r);
if (r.errors.length) process.exitCode = 1;
