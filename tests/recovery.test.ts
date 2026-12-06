import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import hre from "hardhat";
import { NextRequest } from "next/server";
import { createPublicClient, createWalletClient, custom, type Abi, type Address, type Hex } from "viem";
import { mnemonicToAccount } from "viem/accounts";
import { GET, POST } from "../src/app/api/[...path]/route";
import { metadataHash, versionHash } from "../src/lib/hash";
import { verifyPurchase } from "../scripts/deploy-lib";

// Testnet-mode API against an in-process Hardhat chain with MockUSDC. This is not a Base Sepolia run.
test("testnet mode: publish recovery, version gaps, price sync and paid access via a local chain", async () => {
  const artifacts = Object.fromEntries(await Promise.all(["StrategyRegistry", "StrategyMarketplace", "MockUSDC"].map(async n => [n, await hre.artifacts.readArtifact(n)])));
  const connection = await hre.network.create("hardhatMainnet"), provider = connection.provider;
  const transport = custom(provider as never), client = createPublicClient({ transport, cacheTime: 0 });
  const accounts = await provider.request({ method: "eth_accounts", params: [] }) as Address[];
  const [creator, buyer, platform, reward] = accounts;
  // Public Hardhat fixture mnemonic; never use these accounts on a live network.
  const signer = (a: Address) => mnemonicToAccount("test test test test test test test test test test test junk", { addressIndex: accounts.indexOf(a) });
  const wallet = createWalletClient({ account: signer(creator), transport });
  const art = (n: string) => artifacts[n] as { abi: Abi; bytecode: Hex };
  async function deploy(n: string, args: unknown[]) { const h = await wallet.deployContract({ abi: art(n).abi, bytecode: art(n).bytecode, args, chain: null }); return (await client.waitForTransactionReceipt({ hash: h })).contractAddress!; }
  async function send(address: Address, n: string, fn: string, args: unknown[], from = creator) {
    const hash = await wallet.writeContract({ address, abi: art(n).abi, functionName: fn, args, account: signer(from), chain: null, gas: 5000000n });
    const r = await client.waitForTransactionReceipt({ hash }); assert.equal(r.status, "success", fn); return hash;
  }
  const read = (address: Address, n: string, fn: string, args: unknown[] = []) => client.readContract({ address, abi: art(n).abi, functionName: fn, args });
  try {
    const registry = await deploy("StrategyRegistry", [creator]), usdc = await deploy("MockUSDC", [6]);
    const market = await deploy("StrategyMarketplace", [usdc, registry, platform, reward, creator]);
    Object.assign(process.env, { APP_MODE: "testnet", DATA_DIR: await mkdtemp(path.join(os.tmpdir(), "basefolio-recovery-")), NEXT_PUBLIC_REGISTRY_ADDRESS: registry, NEXT_PUBLIC_MARKETPLACE_ADDRESS: market, REGISTRY_DEPLOY_BLOCK: "0" });
    (globalThis as { basefolioChainClient?: unknown }).basefolioChainClient = client;

    async function call(route: string, body?: unknown, cookie = "") {
      const r = await (body === undefined ? GET : POST)(new NextRequest(`http://localhost:3000/api/${route}`, { method: body === undefined ? "GET" : "POST", headers: { origin: "http://localhost:3000", cookie, "Content-Type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }));
      return { status: r.status, json: await r.json(), cookie: r.cookies.get("bf-session")?.value };
    }
    async function login(a: Address) {
      const c = await call("auth/challenge", { address: a });
      const signature = await signer(a).signMessage({ message: c.json.message });
      return `bf-session=${(await call("auth/verify", { id: c.json.id, signature })).cookie}`;
    }
    const cc = await login(creator), bc = await login(buyer);
    const listing = { name: "Recovered Strategy", description: "A strategy whose publish flow was interrupted.", category: "US technology", risk: "Balanced" as const };
    const allocation = [{ token: "USDC", bps: 3000 }, { token: "NVDAc", bps: 4000 }, { token: "MSFTc", bps: 3000 }];
    const rules = "Monthly review; rebalance only with approval.";
    const body = { ...listing, price: "0.50", allocation, rules, chainId: "1" };

    // 1) createStrategy confirmed, publishVersion never sent.
    await send(registry, "StrategyRegistry", "createStrategy", [metadataHash(listing), 500000n, creator]);
    let report = await call("creator/recovery", undefined, cc);
    assert.equal(report.status, 200);
    assert.deepEqual(report.json.orphans.map((o: { chainId: string; latestVersion: number }) => [o.chainId, o.latestVersion]), [["1", 0]]);
    assert.equal(report.json.orphans[0].metadataHash, metadataHash(listing));
    assert.deepEqual((await call("creator/recovery", undefined, bc)).json.orphans, [], "other wallets do not see the creator's orphans");
    assert.equal((await call("strategies", body, cc)).status, 400, "no version onchain yet");

    // 2) Version published onchain, backend record missing -> completed with the same content only.
    await send(registry, "StrategyRegistry", "publishVersion", [1n, versionHash(allocation as never, rules)]);
    assert.equal((await call("strategies", { ...body, name: "Different name" }, cc)).status, 400);
    assert.equal((await call("strategies", { ...body, rules: "Other rules entirely." }, cc)).status, 400);
    assert.equal((await call("strategies", body, bc)).status, 400, "another wallet cannot claim the listing");
    const created = await call("strategies", body, cc);
    assert.equal(created.status, 200, JSON.stringify(created.json));
    const id = created.json.strategy.id;
    assert.equal((await call("strategies", body, cc)).status, 409);
    report = await call("creator/recovery", undefined, cc);
    assert.deepEqual(report.json.orphans, []); assert.deepEqual(report.json.drift, []);

    // 3) Price updated onchain only -> reported, and only the creator can sync it.
    await send(registry, "StrategyRegistry", "updateStrategyPrice", [1n, 750000n]);
    report = await call("creator/recovery", undefined, cc);
    assert.equal(report.json.drift[0].priceMismatch, true); assert.equal(report.json.drift[0].chainPrice, "750000");
    assert.equal((await call(`strategies/${id}/sync`, {}, bc)).status, 403);
    assert.equal((await call(`strategies/${id}/sync`, {}, cc)).json.price, "750000");

    // 4) Abandoned onchain v2 (content lost) followed by real v3: the backend records v3, reports v2.
    const rules3 = "Quarterly review; rebalance only with approval.";
    await send(registry, "StrategyRegistry", "publishVersion", [1n, versionHash(allocation as never, "lost draft")]);
    await send(registry, "StrategyRegistry", "publishVersion", [1n, versionHash(allocation as never, rules3)]);
    assert.equal((await call(`strategies/${id}/version`, { allocation, rules: "never published" }, cc)).status, 400);
    const v3 = await call(`strategies/${id}/version`, { allocation, rules: rules3 }, cc);
    assert.equal(v3.json.version.version, 3);
    assert.equal((await call(`strategies/${id}/version`, { allocation, rules: rules3 }, cc)).status, 400, "an onchain version is recorded once");
    report = await call("creator/recovery", undefined, cc);
    assert.deepEqual(report.json.drift[0].missingVersions, [2]);
    const listed = (await call("bootstrap", undefined, bc)).json.strategies[0];
    assert.deepEqual(listed.versionNumbers, [1, 3]); assert.equal(listed.latestVersion, 3);

    // SEC-01: the content-less v2 is still purchasable onchain until the creator retires it.
    assert.equal(await read(registry, "StrategyRegistry", "isPurchasable", [1n, 2n]), true);
    await send(registry, "StrategyRegistry", "retireVersion", [1n, 2n]);
    report = await call("creator/recovery", undefined, cc);
    assert.deepEqual(report.json.drift, [], "retired versions are no longer reported as missing");
    assert.equal((await call(`strategies/${id}/version`, { allocation, rules: "lost draft" }, cc)).status, 400, "a retired version cannot be recorded");
    await send(usdc, "MockUSDC", "mint", [buyer, 750000n]);
    await send(usdc, "MockUSDC", "approve", [market, 750000n], buyer);
    await assert.rejects(() => wallet.writeContract({ address: market, abi: art("StrategyMarketplace").abi, functionName: "purchaseCopy", args: [1n, 2n, 750000n], account: signer(buyer), chain: null }), "retired v2 cannot be bought");

    // 5) Paid access on the local chain: 0.75 USDC split 85/10/5, access for the paid version only.
    await send(usdc, "MockUSDC", "mint", [buyer, 5000000n]);
    await send(usdc, "MockUSDC", "approve", [market, 750000n], buyer);
    assert.equal((await call(`strategies/${id}/details?version=1`, undefined, bc)).status, 403);
    const tx = await send(market, "StrategyMarketplace", "purchaseCopy", [1n, 1n, 750000n], buyer);
    assert.equal((await call(`strategies/${id}/purchase`, { version: 1, txHash: tx }, bc)).status, 400, "waits for a second confirmation");
    await provider.request({ method: "evm_mine", params: [] });
    const wrong = await call(`strategies/${id}/purchase`, { version: 3, txHash: tx }, bc); assert.equal(wrong.status, 403, JSON.stringify(wrong.json));
    const paid = await call(`strategies/${id}/purchase`, { version: 1, txHash: tx }, bc);
    assert.equal(paid.status, 200, JSON.stringify(paid.json));
    assert.deepEqual(paid.json.split, { creator: "637500", platform: "75000", reward: "37500" });
    assert.equal(await read(usdc, "MockUSDC", "balanceOf", [creator]), 637500n);
    assert.equal(await read(usdc, "MockUSDC", "balanceOf", [platform]), 75000n);
    assert.equal(await read(usdc, "MockUSDC", "balanceOf", [reward]), 37500n);
    assert.deepEqual((await call(`strategies/${id}/details?version=1`, undefined, bc)).json.version.allocation, allocation);
    assert.equal((await call(`strategies/${id}/details?version=3`, undefined, bc)).status, 403);
    assert.equal((await call(`strategies/${id}/purchase`, { version: 1, txHash: tx }, bc)).status, 409);
    assert.equal((await call("creator/revenue", undefined, cc)).json.revenue, "637500");
    // The read-only E2E verifier (npm run e2e:verify) agrees with the API on this purchase.
    const evidence = await verifyPurchase({ client: client as never, registry, marketplace: market, usdc, platform, rewardPool: reward, tx, expectedPrice: 750000n });
    assert.deepEqual(evidence.errors, []);
    assert.deepEqual([evidence.purchase!.creatorShare, evidence.purchase!.platformShare, evidence.purchase!.rewardShare], [637500n, 75000n, 37500n]);
    assert.equal((await verifyPurchase({ client: client as never, registry, marketplace: market, usdc, platform: reward, rewardPool: platform, tx })).errors.length, 2, "swapped recipients are caught");
    assert.equal((await verifyPurchase({ client: client as never, registry, marketplace: market, usdc, platform, rewardPool: reward, tx, expectedPrice: 500000n })).errors.length, 1);
  } finally {
    delete (globalThis as { basefolioChainClient?: unknown }).basefolioChainClient;
    await connection.close();
  }
});
