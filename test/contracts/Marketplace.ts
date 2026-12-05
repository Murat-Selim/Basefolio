import { test } from "node:test";
import assert from "node:assert/strict";
import hre from "hardhat";
import { createPublicClient, createWalletClient, custom, keccak256, toHex, zeroAddress, type Address, type Abi, type Hex } from "viem";

import { mnemonicToAccount } from "viem/accounts";

test("contracts: atomic split, access, version, decimals, authority, rollback, reentrancy and retired versions",async()=>{
  const artifacts = Object.fromEntries(await Promise.all(["StrategyRegistry","StrategyMarketplace","MockUSDC"].map(async name => [name, await hre.artifacts.readArtifact(name)])));
  const connection=await hre.network.create("hardhatMainnet");
  const provider=connection.provider;
  const transport=custom(provider as never), client=createPublicClient({transport});
  const addresses=await provider.request({method:"eth_accounts",params:[]}) as Address[];
  const [admin,buyer,platform,reward,other]=addresses;
  // Public, local Hardhat fixture mnemonic. Never use these accounts on a live network.
  const signer=(address:Address)=>mnemonicToAccount("test test test test test test test test test test test junk",{addressIndex:addresses.indexOf(address)});
  const wallet=createWalletClient({account:signer(admin),transport});
  const artifact=(name:string)=>artifacts[name] as {abi:Abi;bytecode:Hex};
  async function deploy(name:string,args:unknown[]) {const a=artifact(name);const hash=await wallet.deployContract({abi:a.abi,bytecode:a.bytecode,args,chain:null});const r=await client.waitForTransactionReceipt({hash});assert.equal(r.status,"success");return r.contractAddress!;}
  async function send(address:Address,name:string,fn:string,args:unknown[],account=admin) {const hash=await wallet.writeContract({address,abi:artifact(name).abi,functionName:fn,args,account:signer(account),chain:null,gas:5000000n});return client.waitForTransactionReceipt({hash});}
  const read=(address:Address,name:string,fn:string,args:unknown[]=[])=>client.readContract({address,abi:artifact(name).abi,functionName:fn,args});
  try {
    const registry=await deploy("StrategyRegistry",[admin]),token=await deploy("MockUSDC",[6]);
    const market=await deploy("StrategyMarketplace",[token,registry,platform,reward,admin]);
    const hash=keccak256(toHex("private-v1"));
    assert.equal((await send(registry,"StrategyRegistry","createStrategy",[hash,500000n,admin])).status,"success");
    assert.equal((await send(registry,"StrategyRegistry","publishVersion",[1n,hash])).status,"success");
    assert.equal((await send(registry,"StrategyRegistry","publishVersion",[1n,hash],other)).status,"reverted");
    assert.equal((await send(registry,"StrategyRegistry","updateStrategyPrice",[1n,1n],other)).status,"reverted");
    await send(token,"MockUSDC","mint",[buyer,5000000n]);await send(token,"MockUSDC","approve",[market,5000000n],buyer);
    assert.equal((await send(market,"StrategyMarketplace","purchaseCopy",[1n,0n,500000n],buyer)).status,"reverted");
    assert.equal((await send(market,"StrategyMarketplace","purchaseCopy",[1n,2n,500000n],buyer)).status,"reverted");
    assert.equal((await send(market,"StrategyMarketplace","purchaseCopy",[1n,1n,499999n],buyer)).status,"reverted");
    // Failure during second transfer rolls back the first transfer and access.
    await send(token,"MockUSDC","setFail",[platform]);
    assert.equal((await send(market,"StrategyMarketplace","purchaseCopy",[1n,1n,500000n],buyer)).status,"reverted");
    assert.equal(await read(token,"MockUSDC","balanceOf",[admin]),0n);
    assert.equal(await read(market,"StrategyMarketplace","hasAccess",[buyer,1n,1n]),false);
    await send(token,"MockUSDC","setFail",[zeroAddress]);await send(token,"MockUSDC","setAttack",[market,true]);
    assert.equal((await send(market,"StrategyMarketplace","purchaseCopy",[1n,1n,500000n],buyer)).status,"success");
    assert.equal(await read(token,"MockUSDC","blocked"),true);
    assert.equal(await read(token,"MockUSDC","balanceOf",[admin]),425000n);
    assert.equal(await read(token,"MockUSDC","balanceOf",[platform]),50000n);
    assert.equal(await read(token,"MockUSDC","balanceOf",[reward]),25000n);
    assert.equal(await read(market,"StrategyMarketplace","hasAccess",[buyer,1n,1n]),true);
    assert.equal((await send(market,"StrategyMarketplace","purchaseCopy",[1n,1n,500000n],buyer)).status,"reverted");
    await send(registry,"StrategyRegistry","publishVersion",[1n,keccak256(toHex("private-v2"))]);
    assert.equal(await read(registry,"StrategyRegistry","versionHashes",[1n,1n]),hash);
    assert.equal(await read(market,"StrategyMarketplace","hasAccess",[buyer,1n,2n]),false);
    await send(registry,"StrategyRegistry","updateStrategyPrice",[1n,101n]);
    assert.equal((await send(market,"StrategyMarketplace","purchaseCopy",[1n,2n,500000n],buyer)).status,"reverted");
    assert.equal((await send(market,"StrategyMarketplace","pause",[],other)).status,"reverted");
    await send(market,"StrategyMarketplace","pause",[]);
    assert.equal((await send(market,"StrategyMarketplace","purchaseCopy",[1n,2n,101n],buyer)).status,"reverted");
    await send(market,"StrategyMarketplace","unpause",[]);await send(token,"MockUSDC","setAttack",[market,false]);
    assert.equal((await send(market,"StrategyMarketplace","purchaseCopy",[1n,2n,101n],buyer)).status,"success");
    // Retired versions: creator-only, one-way, block new purchases, keep existing access.
    await send(registry,"StrategyRegistry","publishVersion",[1n,keccak256(toHex("abandoned-v3"))]);
    assert.equal(await read(registry,"StrategyRegistry","isPurchasable",[1n,3n]),true);
    assert.equal((await send(registry,"StrategyRegistry","retireVersion",[1n,3n],other)).status,"reverted");
    assert.equal((await send(registry,"StrategyRegistry","retireVersion",[1n,4n])).status,"reverted");
    assert.equal((await send(registry,"StrategyRegistry","retireVersion",[1n,0n])).status,"reverted");
    assert.equal((await send(registry,"StrategyRegistry","retireVersion",[1n,3n])).status,"success");
    assert.equal((await send(registry,"StrategyRegistry","retireVersion",[1n,3n])).status,"reverted");
    assert.equal(await read(registry,"StrategyRegistry","isPurchasable",[1n,3n]),false);
    assert.equal(await read(registry,"StrategyRegistry","isPurchasable",[1n,0n]),false);
    assert.equal((await send(market,"StrategyMarketplace","purchaseCopy",[1n,3n,101n],buyer)).status,"reverted");
    assert.equal(await read(market,"StrategyMarketplace","hasAccess",[buyer,1n,3n]),false);
    assert.equal((await send(registry,"StrategyRegistry","retireVersion",[1n,2n])).status,"success");
    assert.equal(await read(market,"StrategyMarketplace","hasAccess",[buyer,1n,2n]),true);
    await send(registry,"StrategyRegistry","publishVersion",[1n,keccak256(toHex("private-v4"))]);
    assert.equal(await read(registry,"StrategyRegistry","isPurchasable",[1n,4n]),true);
    const total=await Promise.all([admin,platform,reward].map(a=>read(token,"MockUSDC","balanceOf",[a]))) as bigint[];
    assert.equal(total.reduce((a,b)=>a+b,0n),500101n);
    const wrong=await deploy("MockUSDC",[18]);
    await assert.rejects(()=>deploy("StrategyMarketplace",[wrong,registry,platform,reward,admin]));
  } finally { await connection.close(); }
});
