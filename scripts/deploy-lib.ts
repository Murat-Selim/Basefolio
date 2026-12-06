import { encodeDeployData, erc20Abi, getAddress, parseEventLogs, isAddress, parseAbi, zeroAddress, zeroHash, type Abi, type Address, type Hex, type PublicClient, type WalletClient } from "viem";
import { USDC } from "../src/lib/chain";

// Shared by the deploy/preflight/check scripts and tests/deploy.test.ts.
// Preflight and checks are read-only: they never send a transaction.
export type Network = "base-sepolia" | "local";
export interface Target { network: Network; chainId: number; confirmations: number; usdc?: Address }
export const TARGETS: Record<Network, Target> = {
  // Circle's official Base Sepolia USDC (verified in PAY-04; see const.md). Never taken from env.
  "base-sepolia": { network: "base-sepolia", chainId: 84532, confirmations: 2, usdc: USDC },
  // Local Hardhat node rehearsal: a fresh MockUSDC is deployed instead.
  local: { network: "local", chainId: 31337, confirmations: 1 },
};
export interface Artifact { abi: Abi; bytecode: Hex }
export interface Report { errors: string[]; warnings: string[] }
export interface Deployment {
  network: Network; chainId: number; deployer: Address; usdc: Address; platform: Address; rewardPool: Address;
  registry: Address; marketplace: Address; registryDeployBlock: string; registryTx: Hex; marketplaceTx: Hex; deployedAt: string;
}

const checkAbi = parseAbi([
  "function usdc() view returns (address)", "function registry() view returns (address)",
  "function platform() view returns (address)", "function rewardPool() view returns (address)",
  "function hasRole(bytes32 role, address account) view returns (bool)", "function nextId() view returns (uint256)",
  "function paused() view returns (bool)",
]);
const same = (a?: string, b?: string) => !!a && !!b && a.toLowerCase() === b.toLowerCase();

export function parseRecipients(platform?: string, reward?: string, deployer?: Address): Report & { platform?: Address; rewardPool?: Address } {
  const r: Report = { errors: [], warnings: [] };
  const valid = (v: string | undefined, name: string) => {
    if (!v || !isAddress(v)) { r.errors.push(`${name} geçerli bir adres değil.`); return undefined; }
    if (same(v, zeroAddress)) { r.errors.push(`${name} sıfır adres olamaz.`); return undefined; }
    return getAddress(v);
  };
  const platformAddr = valid(platform, "PLATFORM_ADDRESS"), rewardAddr = valid(reward, "REWARD_POOL_ADDRESS");
  if (platformAddr && rewardAddr && same(platformAddr, rewardAddr)) r.errors.push("PLATFORM_ADDRESS ve REWARD_POOL_ADDRESS farklı olmalı; aksi halde %10/%5 payları ayırt edilemez.");
  for (const [a, n] of [[platformAddr, "PLATFORM_ADDRESS"], [rewardAddr, "REWARD_POOL_ADDRESS"]] as const)
    if (a && deployer && same(a, deployer)) r.warnings.push(`${n} deployer adresiyle aynı. Testnet için çalışır, ancak payları ayrı izlemek zorlaşır.`);
  return { ...r, platform: platformAddr, rewardPool: rewardAddr };
}

async function checkUsdc(client: PublicClient, usdc: Address, r: Report) {
  if (!(await client.getCode({ address: usdc }))) { r.errors.push(`USDC adresinde kontrat yok: ${usdc}`); return; }
  const [decimals, symbol] = await Promise.all([
    client.readContract({ address: usdc, abi: erc20Abi, functionName: "decimals" }),
    client.readContract({ address: usdc, abi: erc20Abi, functionName: "symbol" }),
  ]);
  if (decimals !== 6) r.errors.push(`USDC decimals 6 değil: ${decimals}`);
  if (symbol !== "USDC") r.errors.push(`USDC sembolü beklenmedik: ${symbol}`);
}

// Read-only: chain id, USDC contract, recipients and whether the deployer can pay for both deployments.
export async function preflight(o: { client: PublicClient; target: Target; deployer: Address; platform?: string; reward?: string; registry: Artifact; marketplace: Artifact; usdc?: Address }) {
  const rec = parseRecipients(o.platform, o.reward, o.deployer);
  const r: Report & { estimatedCost?: bigint; balance?: bigint } = { errors: [...rec.errors], warnings: [...rec.warnings] };
  const chainId = await o.client.getChainId();
  if (chainId !== o.target.chainId) { r.errors.push(`Ağ ${chainId}; ${o.target.network} için ${o.target.chainId} bekleniyordu.`); return r; }
  const usdc = o.target.usdc ?? o.usdc;
  if (usdc) await checkUsdc(o.client, usdc, r);
  const [balance, gasPrice, gasRegistry] = await Promise.all([
    o.client.getBalance({ address: o.deployer }), o.client.getGasPrice(),
    o.client.estimateGas({ account: o.deployer, data: deployData(o.registry, [o.deployer]) }),
  ]);
  // The marketplace constructor reads USDC decimals; without a USDC yet (local) use a fixed upper bound.
  const gasMarket = usdc && !r.errors.length
    ? await o.client.estimateGas({ account: o.deployer, data: deployData(o.marketplace, [usdc, o.deployer, rec.platform ?? o.deployer, rec.rewardPool ?? o.deployer, o.deployer]) })
    : 3_000_000n;
  // 2x margin for gas price movement between preflight and inclusion.
  r.estimatedCost = (gasRegistry + gasMarket) * gasPrice * 2n; r.balance = balance;
  if (balance < r.estimatedCost) r.errors.push(`Deployer bakiyesi yetersiz: ${balance} wei var, tahmini ${r.estimatedCost} wei gerekli (2x pay dahil).`);
  return r;
}

function deployData(a: Artifact, args: unknown[]): Hex { return encodeDeployData({ abi: a.abi, bytecode: a.bytecode, args }); }

// Read-only: the deployed pair is wired to the right token, registry and recipients.
export async function checkDeployment(o: { client: PublicClient; target: Target; registry: Address; marketplace: Address; usdc?: Address; platform?: Address; rewardPool?: Address; admin?: Address; deployBlock?: bigint }) {
  const r: Report = { errors: [], warnings: [] };
  const chainId = await o.client.getChainId();
  if (chainId !== o.target.chainId) { r.errors.push(`Ağ ${chainId}; ${o.target.chainId} bekleniyordu.`); return r; }
  for (const [a, n] of [[o.registry, "Registry"], [o.marketplace, "Marketplace"]] as const)
    if (!(await o.client.getCode({ address: a }))) r.errors.push(`${n} adresinde kontrat yok: ${a}`);
  if (r.errors.length) return r;
  const m = (fn: "usdc" | "registry" | "platform" | "rewardPool" | "paused") => o.client.readContract({ address: o.marketplace, abi: checkAbi, functionName: fn });
  const wiring = await Promise.all([m("usdc"), m("registry"), m("platform"), m("rewardPool"), m("paused")]).catch(() => undefined);
  if (!wiring) { r.errors.push(`Marketplace adresi StrategyMarketplace değil: ${o.marketplace}`); return r; }
  const [usdc, registry, platform, rewardPool, paused] = wiring;
  const expectedUsdc = o.target.usdc ?? o.usdc;
  if (expectedUsdc && !same(usdc as string, expectedUsdc)) r.errors.push(`Marketplace USDC adresi ${usdc}; beklenen ${expectedUsdc}.`);
  if (!same(registry as string, o.registry)) r.errors.push(`Marketplace başka bir registry'ye bağlı: ${registry}.`);
  if (o.platform && !same(platform as string, o.platform)) r.errors.push(`Platform adresi ${platform}; beklenen ${o.platform}.`);
  if (o.rewardPool && !same(rewardPool as string, o.rewardPool)) r.errors.push(`Reward pool adresi ${rewardPool}; beklenen ${o.rewardPool}.`);
  if (paused) r.warnings.push("Marketplace duraklatılmış (paused); satın alma çalışmaz.");
  await checkUsdc(o.client, usdc as Address, r);
  await o.client.readContract({ address: o.registry, abi: checkAbi, functionName: "nextId" }).catch(() => r.errors.push("Registry nextId okunamadı; adres StrategyRegistry değil."));
  if (o.admin) for (const [a, n] of [[o.registry, "Registry"], [o.marketplace, "Marketplace"]] as const)
    if (!(await o.client.readContract({ address: a, abi: checkAbi, functionName: "hasRole", args: [zeroHash, o.admin] }))) r.errors.push(`${n} admin rolü ${o.admin} adresinde değil.`);
  if (o.deployBlock !== undefined) {
    // The recovery scan starts at REGISTRY_DEPLOY_BLOCK: the registry must exist there and not one block earlier.
    try {
      const at = await o.client.getCode({ address: o.registry, blockNumber: o.deployBlock });
      const before = o.deployBlock > 0n ? await o.client.getCode({ address: o.registry, blockNumber: o.deployBlock - 1n }) : undefined;
      // Too late misses StrategyCreated events (error); too early only lengthens the scan (warning).
      if (before) r.errors.push(`Registry ${o.deployBlock - 1n} bloğunda zaten var: REGISTRY_DEPLOY_BLOCK gerçek deploy bloğundan sonra, bu yüzden önceki yayınlar kurtarma taramasında görünmez.`);
      else if (!at) r.warnings.push(`Registry ${o.deployBlock} bloğunda henüz yok: REGISTRY_DEPLOY_BLOCK gerçek deploy bloğundan önce. Güvenli, ama tarama gereksiz uzar.`);
    } catch { r.warnings.push("RPC geçmiş blok durumunu vermedi; REGISTRY_DEPLOY_BLOCK doğrulanamadı."); }
  }
  return r;
}

// Sends transactions. Callers must run preflight first and stop on any error.
export async function deployPair(o: { client: PublicClient; wallet: WalletClient; target: Target; registry: Artifact; marketplace: Artifact; usdc: Address; platform: Address; rewardPool: Address; log?: (s: string) => void }): Promise<Deployment> {
  const account = o.wallet.account!;
  async function send(a: Artifact, args: unknown[], name: string) {
    const hash = await o.wallet.deployContract({ abi: a.abi, bytecode: a.bytecode, args, account, chain: o.wallet.chain ?? null });
    o.log?.(`${name} gönderildi: ${hash}`);
    const receipt = await o.client.waitForTransactionReceipt({ hash, confirmations: o.target.confirmations });
    if (receipt.status !== "success" || !receipt.contractAddress) throw new Error(`${name} deploy başarısız: ${hash}`);
    o.log?.(`${name}: ${receipt.contractAddress} (blok ${receipt.blockNumber})`);
    return { address: receipt.contractAddress, hash, block: receipt.blockNumber };
  }
  const reg = await send(o.registry, [account.address], "StrategyRegistry");
  const market = await send(o.marketplace, [o.usdc, reg.address, o.platform, o.rewardPool, account.address], "StrategyMarketplace");
  return {
    network: o.target.network, chainId: o.target.chainId, deployer: account.address, usdc: o.usdc, platform: o.platform, rewardPool: o.rewardPool,
    registry: reg.address, marketplace: market.address, registryDeployBlock: reg.block.toString(), registryTx: reg.hash, marketplaceTx: market.hash, deployedAt: new Date().toISOString(),
  };
}

export function envLines(d: Deployment) {
  return [`NEXT_PUBLIC_REGISTRY_ADDRESS=${d.registry}`, `NEXT_PUBLIC_MARKETPLACE_ADDRESS=${d.marketplace}`, `REGISTRY_DEPLOY_BLOCK=${d.registryDeployBlock}`];
}

const purchaseAbi = parseAbi([
  "event CopyPurchased(address indexed buyer, uint256 indexed strategyId, uint256 indexed version, uint256 price, uint256 creatorShare, uint256 platformShare, uint256 rewardShare)",
  "event Transfer(address indexed from, address indexed to, uint256 value)",
  "function hasAccess(address buyer, uint256 id, uint256 version) view returns (bool)",
  "function getStrategy(uint256 id) view returns ((address creator, uint256 price, uint256 latestVersion, bytes32 metadataHash))",
]);
// Read-only E2E evidence for one purchase tx: event, the three USDC transfers, the 85/10/5 split and onchain access.
export async function verifyPurchase(o: { client: PublicClient; registry: Address; marketplace: Address; usdc: Address; platform: Address; rewardPool: Address; tx: Hex; expectedPrice?: bigint }) {
  const r: Report & { purchase?: { buyer: Address; creator: Address; strategyId: bigint; version: bigint; price: bigint; creatorShare: bigint; platformShare: bigint; rewardShare: bigint; block: bigint } } = { errors: [], warnings: [] };
  const receipt = await o.client.getTransactionReceipt({ hash: o.tx });
  if (receipt.status !== "success") { r.errors.push("İşlem başarısız (reverted)."); return r; }
  if (!same(receipt.to ?? undefined, o.marketplace)) { r.errors.push(`İşlem Marketplace'e gönderilmemiş: ${receipt.to}`); return r; }
  const events = parseEventLogs({ abi: purchaseAbi, logs: receipt.logs, eventName: "CopyPurchased" }).filter(l => same(l.address, o.marketplace));
  if (events.length !== 1) { r.errors.push(`Beklenen 1 CopyPurchased event'i, bulunan ${events.length}.`); return r; }
  const e = events[0].args;
  const s = await o.client.readContract({ address: o.registry, abi: purchaseAbi, functionName: "getStrategy", args: [e.strategyId] });
  const transfers = parseEventLogs({ abi: purchaseAbi, logs: receipt.logs, eventName: "Transfer" }).filter(l => same(l.address, o.usdc)).map(l => l.args);
  const paid = (to: Address) => transfers.filter(t => same(t.from, e.buyer) && same(t.to, to)).reduce((a, t) => a + t.value, 0n);
  if (o.expectedPrice !== undefined && e.price !== o.expectedPrice) r.errors.push(`Fiyat ${e.price}; beklenen ${o.expectedPrice}.`);
  if (e.creatorShare + e.platformShare + e.rewardShare !== e.price) r.errors.push("Paylar toplamı fiyata eşit değil.");
  if (e.platformShare !== (e.price * 1000n) / 10000n || e.rewardShare !== (e.price * 500n) / 10000n) r.errors.push("Paylar %85/%10/%5 kuralına uymuyor.");
  if (transfers.length !== 3) r.errors.push(`Beklenen 3 USDC transferi, bulunan ${transfers.length}.`);
  if (same(e.buyer, s.creator)) r.errors.push("Alıcı ve creator aynı cüzdan; E2E iki ayrı cüzdan ister.");
  const legs: [Address, bigint, string][] = [[s.creator, e.creatorShare, "creator"], [o.platform, e.platformShare, "platform"], [o.rewardPool, e.rewardShare, "reward pool"]];
  for (const [to, amount, name] of legs) if (paid(to) !== amount) r.errors.push(`${name} adresine giden USDC ${paid(to)}; event'te ${amount}.`);
  if (!(await o.client.readContract({ address: o.marketplace, abi: purchaseAbi, functionName: "hasAccess", args: [e.buyer, e.strategyId, e.version] }))) r.errors.push("Alıcının zincirde erişimi yok.");
  if (s.latestVersion > e.version && await o.client.readContract({ address: o.marketplace, abi: purchaseAbi, functionName: "hasAccess", args: [e.buyer, e.strategyId, e.version + 1n] })) r.warnings.push("Alıcının sonraki sürüme de erişimi var (ayrıca satın almış olabilir).");
  r.purchase = { buyer: e.buyer, creator: s.creator, strategyId: e.strategyId, version: e.version, price: e.price, creatorShare: e.creatorShare, platformShare: e.platformShare, rewardShare: e.rewardShare, block: receipt.blockNumber };
  return r;
}
