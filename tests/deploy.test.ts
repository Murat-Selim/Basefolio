import { test } from "node:test";
import assert from "node:assert/strict";
import hre from "hardhat";
import { createPublicClient, createWalletClient, custom, type Abi, type Address, type Hex, type PublicClient } from "viem";
import { generatePrivateKey, mnemonicToAccount, privateKeyToAccount } from "viem/accounts";
import { TARGETS, checkDeployment, deployPair, parseRecipients, preflight, type Artifact, type Target } from "../scripts/deploy-lib";

test("recipient addresses must be valid, non-zero and distinct", () => {
  const a = "0x1111111111111111111111111111111111111111", b = "0x2222222222222222222222222222222222222222";
  assert.deepEqual(parseRecipients(a, b).errors, []);
  assert.equal(parseRecipients(a, a).errors.length, 1);
  assert.equal(parseRecipients("0x0000000000000000000000000000000000000000", b).errors.length, 1);
  assert.equal(parseRecipients("not-an-address", undefined).errors.length, 2);
  assert.equal(parseRecipients(a, b, a).warnings.length, 1, "deployer as platform is allowed but flagged");
  assert.equal(TARGETS["base-sepolia"].usdc, "0x036CbD53842c5426634e7929541eC2318f3dCF7e", "official Circle Base Sepolia USDC, never from env");
});

// In-process Hardhat chain (chain id 31337). This is a rehearsal, not a Base Sepolia run.
test("preflight, deploy and post-deploy checks against a local chain", async () => {
  const connection = await hre.network.create("hardhatMainnet"), provider = connection.provider;
  const transport = custom(provider as never), client = createPublicClient({ transport, cacheTime: 0 }) as unknown as PublicClient;
  try {
    const accounts = await provider.request({ method: "eth_accounts", params: [] }) as Address[];
    const [deployer, platform, reward] = accounts;
    // Public Hardhat fixture mnemonic; never use these accounts on a live network.
    const account = mnemonicToAccount("test test test test test test test test test test test junk", { addressIndex: 0 });
    const wallet = createWalletClient({ account, transport });
    const art = async (n: string) => (await hre.artifacts.readArtifact(n)) as unknown as Artifact;
    const registry = await art("StrategyRegistry"), marketplace = await art("StrategyMarketplace"), mock = await art("MockUSDC");
    const token = async (decimals: number) => (await client.waitForTransactionReceipt({ hash: await wallet.deployContract({ abi: mock.abi as Abi, bytecode: mock.bytecode as Hex, args: [decimals], chain: null }) })).contractAddress!;
    const usdc = await token(6), badUsdc = await token(18);
    // Like base-sepolia: a pinned USDC, but on the local chain id.
    const pinned: Target = { network: "local", chainId: 31337, confirmations: 1, usdc };
    const base = { client, deployer, platform, reward, registry, marketplace };

    const ok = await preflight({ ...base, target: pinned });
    assert.deepEqual(ok.errors, [], ok.errors.join("; ")); assert.ok(ok.estimatedCost! > 0n && ok.balance! > ok.estimatedCost!);
    assert.match((await preflight({ ...base, target: TARGETS["base-sepolia"] })).errors[0], /84532/);
    assert.ok((await preflight({ ...base, target: { ...pinned, usdc: badUsdc } })).errors.some(e => /decimals/.test(e)));
    assert.ok((await preflight({ ...base, target: { ...pinned, usdc: platform } })).errors.some(e => /kontrat yok/.test(e)), "an EOA is not USDC");
    const poor = privateKeyToAccount(generatePrivateKey()).address;
    assert.ok((await preflight({ ...base, deployer: poor, target: pinned })).errors.some(e => /bakiyesi yetersiz/.test(e)));
    assert.ok((await preflight({ ...base, reward: platform, target: pinned })).errors.length > 0);
    assert.equal(await client.getTransactionCount({ address: deployer }), 2, "preflight sends no transaction");

    const d = await deployPair({ client, wallet, target: pinned, registry, marketplace, usdc, platform, rewardPool: reward });
    assert.equal(d.deployer, account.address); assert.equal(d.usdc, usdc);
    const check = { client, target: pinned, registry: d.registry, marketplace: d.marketplace, platform, rewardPool: reward, admin: deployer };
    const block = BigInt(d.registryDeployBlock);
    assert.deepEqual(await checkDeployment({ ...check, deployBlock: block }), { errors: [], warnings: [] });
    assert.ok((await checkDeployment({ ...check, deployBlock: block + 1n })).errors.some(e => /REGISTRY_DEPLOY_BLOCK/.test(e)), "a late deploy block would hide earlier publishes");
    assert.equal((await checkDeployment({ ...check, deployBlock: block - 1n })).warnings.length, 1, "an early deploy block is safe, just slower");
    assert.ok((await checkDeployment({ ...check, platform: reward, rewardPool: platform })).errors.length === 2);
    assert.ok((await checkDeployment({ ...check, registry: d.marketplace, marketplace: d.registry })).errors.length > 0);
    assert.ok((await checkDeployment({ ...check, target: { ...pinned, usdc: badUsdc } })).errors.some(e => /USDC adresi/.test(e)));
    assert.ok((await checkDeployment({ ...check, admin: platform })).errors.length === 2);
  } finally { await connection.close(); }
});
