import { test } from "node:test";
import assert from "node:assert/strict";
import { personalize, validateAllocation, parseUsdc, formatUsdc, splitFee, publicStrategy, type Policy, type Risk } from "../src/lib/domain";
import { seedState } from "../src/lib/seed";
test("validator rejects invalid sums, duplicate/unknown tokens and policy breaches",()=>{
  const policy:Policy={risk:"Conservative",minUsdc:5500,maxAsset:2500};
  assert.equal(validateAllocation([{token:"USDC",bps:5500},{token:"NVDAc",bps:2500},{token:"MSFTc",bps:2000}],policy).length,0);
  for(const a of [[{token:"USDC",bps:9999}],[{token:"DOGE",bps:10000}],[{token:"USDC",bps:5000},{token:"USDC",bps:5000}],[{token:"USDC",bps:5500},{token:"NVDAc",bps:4500}],[{token:"USDC",bps:2000},{token:"NVDAc",bps:2000},{token:"MSFTc",bps:3000},{token:"AAPLc",bps:3000}],[{token:"USDC",bps:10000.1}]]) assert.ok(validateAllocation(a,policy).length>0);
});
test("personalization preserves constraints across risk profiles and tight limits",()=>{
  for(const risk of ["Conservative","Balanced","Growth"] as Risk[]) for(const minUsdc of [0,3000,5500,9999,10000]) for(const maxAsset of [1,2000,4000,10000]) {
    const p={risk,minUsdc,maxAsset}, a=personalize([{token:"USDC",bps:2000},{token:"NVDAc",bps:5000},{token:"MSFTc",bps:3000}],p);
    assert.deepEqual(validateAllocation(a,p),[]); assert.equal(a.reduce((s,x)=>s+x.bps,0),10000);
  }
});
test("USDC integers and split rounding conserve every base unit",()=>{
  assert.equal(parseUsdc("0.50"),500000n);assert.equal(formatUsdc(425000n),"0.425");
  assert.deepEqual(splitFee(500000n),{creator:425000n,platform:50000n,reward:25000n});
  for(const n of [1n,3n,19n,101n,999999n,5000000n]){const s=splitFee(n);assert.equal(s.creator+s.platform+s.reward,n);}
  for(const value of ["-1","1.0000001","1e6","NaN","0x10","01","Infinity"])assert.throws(()=>parseUsdc(value));
});
test("public previews omit paid allocation and do not score sample returns",()=>{
  const s=seedState().strategies[0], p=publicStrategy(s,[]);
  assert.ok(!("versions" in p));assert.ok(!JSON.stringify(p).includes("allocation"));assert.equal(p.score,0);assert.equal(p.copies,0);
});
