import { test } from "node:test";
import assert from "node:assert/strict";
import { personalize, validateAllocation, parseUsdc, type Policy, type Risk } from "../src/lib/domain";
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
test("USDC amounts parse to integer base units",()=>{
  assert.equal(parseUsdc("0.50"),500000n);
  for(const value of ["-1","1.0000001","1e6","NaN","0x10","01","Infinity"])assert.throws(()=>parseUsdc(value));
});
