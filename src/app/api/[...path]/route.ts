import { NextRequest, NextResponse } from "next/server";
import { randomBytes, randomUUID } from "node:crypto";
import { decodeEventLog, isAddress, verifyMessage, type Address, type Hex } from "viem";
import { z } from "zod";
import { TOKENS, allocationSchema, policySchema, riskSchema, validateAllocation, personalize, parseUsdc, splitFee, publicStrategy, type State, type Strategy, type StrategyVersion } from "@/lib/domain";
import { ConfigError } from "@/lib/errors";
import { metadataHash, versionHash } from "@/lib/hash";
import { appMode, transact } from "@/lib/server/store";
import { isOnchain, networkFor } from "@/lib/network";
import { buyHoldings, dayDate, dayIndex, rebalance, valuate } from "@/lib/paper";
import { chainClient, contractAddresses, marketplaceAbi, registryAbi } from "@/lib/chain";
import type { WalletSnapshot } from "@/lib/holdings";
import { MIN_SLEEVE_USDC, freeHoldings, isShort, proposeHoldings, sleevePlan, sleeveSnapshot, viewSleeves } from "@/lib/sleeves";
import { readWallet } from "@/lib/server/wallet";
import { AGENTS, type AgentKind, type AgentPortfolio } from "@/lib/agents";
import { agentInfo, buildReport, checkPayment, facilitator, paymentRequired, requirements } from "@/lib/server/agents";
import { HEADER_REQUIRED, HEADER_RESPONSE, HEADER_SIGNATURE, decodeHeader, encodeHeader, paymentPayloadSchema, type PaymentPayload } from "@/lib/x402";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
class ApiError extends Error { constructor(message:string, public status=400) {super(message);} }
function requireUser(req:NextRequest,s:State) {
  const token=req.cookies.get("bf-session")?.value;
  const session=s.sessions.find(x=>x.token===token && x.expires>Date.now());
  if(!session) throw new ApiError("Sign in first.",401);
  if(isOnchain(appMode()) && !isAddress(session.user)) throw new ApiError("Sign in again with your wallet.",401);
  return session.user;
}
// Wallet holdings need a wallet session (not a demo login): the address is read on Base mainnet.
function walletUser(req:NextRequest,s:State):Address {
  const user=requireUser(req,s);
  if(!isAddress(user)) throw new ApiError("Sign in with a wallet to read Base mainnet holdings.",400);
  return user;
}
function strategy(s:State,id:string) { const item=s.strategies.find(x=>x.id===id); if(!item) throw new ApiError("Strategy not found.",404); return item; }
async function allowed(user:string,item:Strategy,version:number,s:State) {
  if(item.creator===user) return true;
  const purchase=s.purchases.find(p=>p.user===user && p.strategyId===item.id && p.version===version && p.mode===appMode());
  if(!purchase) return false;
  if(appMode()==="demo") return true;
  if(!item.chainId || !isAddress(user)) return false;
  const {marketplace}=contractAddresses();
  return chainClient().readContract({ address:marketplace, abi:marketplaceAbi, functionName:"hasAccess", args:[user,BigInt(item.chainId),BigInt(version)] });
}
// Paper clock: real UTC day, plus a demo-only offset for showing simulated history.
function paperDay(s:State) { return dayIndex(Date.now()) + (appMode()==="demo" ? s.paperOffsetDays ?? 0 : 0); }
function withValuation(s:State,p:State["portfolios"][number]) { return {...p,events:undefined,valuation:valuate(p,paperDay(s))}; }
function safeVersion(item:Strategy,n:number) { const v=item.versions.find(x=>x.version===n); if(!v) throw new ApiError("Version not found.",404); return v; }
function agentPortfolios(s:State,user:string):AgentPortfolio[] {
  return s.portfolios.filter(p=>p.user===user).map(p=>{ const v=valuate(p,paperDay(s)); return {id:p.id,name:s.strategies.find(x=>x.id===p.strategyId)?.name ?? "Strategy",allocation:p.allocation,policy:p.policy,value:v.value,driftBps:v.driftBps,maxDrawdownBps:v.maxDrawdownBps,currentDrawdownBps:v.currentDrawdownBps,returnBps:v.returnBps}; });
}
// The stored run without internal fields; the nonce stays server-side.
const publicRun=(r:NonNullable<State["agentRuns"]>[number])=>({id:r.id,agent:r.agent,amount:r.amount,payTo:r.payTo,status:r.status,failure:r.failure,tx:r.tx,report:r.report,applied:r.applied ?? [],createdAt:r.createdAt});
// Sleeves: the parts of a wallet linked to copied strategies (src/lib/sleeves.ts). Bookkeeping only.
const sleevesOf=(s:State,user:string)=>(s.sleeves ?? []).filter(x=>x.user===user);
function sleeveViews(s:State,user:string,snapshot:WalletSnapshot) {
  return viewSleeves(sleevesOf(s,user),snapshot).map(v=>{ const item=s.strategies.find(x=>x.id===v.strategyId); return {...v,name:item?.name ?? "Strategy",latestVersion:item?.versions.at(-1)?.version ?? v.version}; });
}
const sleeveSchema=z.object({strategyId:z.string(),version:z.number().int().positive(),policy:policySchema,amount:z.string(),tokens:z.array(z.enum(TOKENS)).max(TOKENS.length).optional()});
// Preview or save the link between a purchased version and part of the wallet. There is one sleeve
// per strategy, so saving again (new amount, version or limits) replaces it.
async function sleeveRoute(req:NextRequest,body:Record<string,unknown>,save:boolean) {
  if(save && body.approved!==true) throw new ApiError("Linking a strategy to your wallet requires explicit approval.");
  const input=sleeveSchema.parse(body), amount=parseUsdc(input.amount);
  if(amount<MIN_SLEEVE_USDC) throw new ApiError("Link at least 10 USDC of value.");
  const {user,allocation}=await transact(async s=>{
    const user=walletUser(req,s), item=strategy(s,input.strategyId), v=safeVersion(item,input.version);
    if(!await allowed(user,item,v.version,s)) throw new ApiError("Purchase this version first.",403);
    const allocation=personalize(v.allocation,input.policy), errors=validateAllocation(allocation,input.policy);
    if(errors.length) throw new ApiError(errors.join(" "));
    return {user,allocation};
  });
  const snapshot=await readWallet(user);
  const result=await transact(s=>{
    const mine=sleevesOf(s,user), old=mine.find(x=>x.strategyId===input.strategyId);
    // Other sleeves keep their tokens; the one being replaced gives its own back first.
    const free=freeHoldings(snapshot,mine.filter(x=>x!==old));
    const tokens=input.tokens ?? allocation.map(a=>a.token);
    const proposal=proposeHoldings({allocation,amount,free,prices:snapshot.prices,tokens});
    if(!save) {
      const current=old && viewSleeves(mine,snapshot).find(x=>x.id===old.id);
      return {allocation,free,proposal,short:isShort(proposal),plan:sleevePlan(allocation,proposal.holdings,snapshot.prices),replaces:current?{version:current.version,value:current.value}:null};
    }
    if(isShort(proposal)) throw new ApiError("The free tokens you chose do not cover this amount. Lower it or choose more tokens.",409);
    const now=new Date().toISOString(), holdings=proposal.holdings.map(({asset,units})=>({asset,units}));
    const next={id:old?.id ?? randomUUID(),user,strategyId:input.strategyId,version:input.version,allocation,policy:input.policy,holdings,createdAt:old?.createdAt ?? now,updatedAt:now};
    s.sleeves=[...(s.sleeves ?? []).filter(x=>x!==old),next];
    return {sleeve:sleeveViews(s,user,snapshot).find(x=>x.id===next.id)};
  });
  return NextResponse.json(result,{headers:{"Cache-Control":"no-store"}});
}
async function setRun(id:string,update:(r:NonNullable<State["agentRuns"]>[number])=>void) {
  await transact(s=>{ const r=s.agentRuns?.find(x=>x.id===id); if(r) update(r); });
}
// x402 flow: no PAYMENT-SIGNATURE -> 402 with PAYMENT-REQUIRED. With one: our checks, facilitator verify,
// reserve the nonce, run the agent, settle, and only then return the report with PAYMENT-RESPONSE.
async function agentRoute(req:NextRequest,body:Record<string,unknown>,kind:AgentKind,resourceUrl:string) {
  if(appMode()!=="mainnet") throw new ApiError("Agents run on Base mainnet only; this server is not in mainnet mode.",409);
  const sleeveId=z.string().optional().parse(body.sleeveId), wholePolicy=sleeveId?undefined:policySchema.parse(body.policy);
  const findSleeve=(s:State,user:string)=>{ if(!sleeveId) return undefined; const x=sleevesOf(s,user).find(x=>x.id===sleeveId); if(!x) throw new ApiError("This strategy is no longer linked to your wallet.",404); return x; };
  const user=await transact(s=>{ const user=walletUser(req,s); findSleeve(s,user); return user; });
  const unpaid=(error:string,status=402)=>{ const pr=paymentRequired(resourceUrl,kind,error); return NextResponse.json({error,paymentRequired:pr},{status,headers:{[HEADER_REQUIRED]:encodeHeader(pr),"Cache-Control":"no-store"}}); };
  const header=req.headers.get(HEADER_SIGNATURE);
  if(!header) return unpaid("Payment required.");
  let payload:PaymentPayload;
  try { payload=decodeHeader(header,paymentPayloadSchema); } catch { return unpaid("The payment header could not be read.",400); }
  const reqs=requirements(), problem=checkPayment(payload,reqs,user);
  if(problem) return unpaid(problem);
  const fac=facilitator();
  const verified=await fac.verify(payload,reqs).catch(()=>{ throw new ApiError("The payment service did not answer. Nothing was charged; try again.",502); });
  if(!verified.isValid) return unpaid(verified.invalidReason==="insufficient_funds"?"Not enough USDC on Base in this wallet.":`The payment was rejected (${verified.invalidReason ?? "invalid"}). Nothing was charged.`);
  const runId=randomUUID(), nonce=payload.payload.authorization.nonce.toLowerCase();
  const portfolios=await transact(s=>{
    s.agentRuns ??= [];
    if(s.agentRuns.some(r=>r.nonce===nonce)) throw new ApiError("This payment authorization was already used. Sign a new one.",409);
    s.agentRuns.push({id:runId,user,agent:kind,nonce,amount:reqs.amount,payTo:reqs.payTo,status:"pending",createdAt:new Date().toISOString()});
    const mine=s.agentRuns.filter(r=>r.user===user);
    if(mine.length>50) { const drop=new Set(mine.slice(0,mine.length-50).map(r=>r.id)); s.agentRuns=s.agentRuns.filter(r=>!drop.has(r.id)); }
    return agentPortfolios(s,user);
  });
  let report;
  try {
    const snapshot=await readWallet(user);
    if(sleeveId) {
      const v=await transact(s=>{ findSleeve(s,user); return sleeveViews(s,user,snapshot).find(x=>x.id===sleeveId)!; });
      if(v.value==="0") throw new Error("the linked part of the wallet is empty");
      report=await buildReport(kind,{snapshot:sleeveSnapshot(v,snapshot),policy:v.policy,portfolios:[],sleeve:{sleeveId:v.id,name:v.name,version:v.version,allocation:v.allocation}});
    } else report=await buildReport(kind,{snapshot,policy:wholePolicy!,portfolios});
  }
  catch(e) { await setRun(runId,r=>{r.status="failed"; r.failure="The agent could not finish; no payment was settled.";}); if(e instanceof ConfigError) throw e; throw new ApiError(`The agent could not finish (${e instanceof Error?e.message:"error"}). Nothing was charged.`,502); }
  let settled;
  try { settled=await fac.settle(payload,reqs); }
  catch { await setRun(runId,r=>{r.status="failed"; r.failure="Settlement did not answer; check the wallet's USDC history.";}); throw new ApiError(`The payment service did not confirm settlement. Check your USDC balance before trying again; run ID ${runId}.`,502); }
  if(!settled.success) { await setRun(runId,r=>{r.status="failed"; r.failure=settled.errorReason ?? "settlement failed";}); const res=unpaid(`The payment was not settled (${settled.errorReason ?? "failed"}). Nothing was charged.`); res.headers.set(HEADER_RESPONSE,encodeHeader(settled)); return res; }
  await setRun(runId,r=>{r.status="paid"; r.tx=settled.transaction; r.report=report;});
  return NextResponse.json({run:{id:runId,agent:kind,amount:reqs.amount,payTo:reqs.payTo,status:"paid",tx:settled.transaction,report,applied:[],createdAt:new Date().toISOString()}},{headers:{[HEADER_RESPONSE]:encodeHeader(settled),"Cache-Control":"no-store"}});
}
const publishSchema=z.object({ name:z.string().trim().min(3).max(80), description:z.string().trim().min(10).max(500), category:z.string().trim().min(1).max(50), risk:riskSchema, price:z.string(), allocation:allocationSchema, rules:z.string().trim().min(5).max(1000), chainId:z.string().regex(/^\d+$/).optional() });
async function verifyVersion(item:Pick<Strategy,"chainId"|"creator">,v:StrategyVersion) {
  if(!item.chainId || !isAddress(item.creator)) throw new ApiError("An onchain strategy id is required.");
  const {registry}=contractAddresses(), client=chainClient();
  const [onchain,hash]=await Promise.all([
    client.readContract({address:registry,abi:registryAbi,functionName:"getStrategy",args:[BigInt(item.chainId)]}),
    client.readContract({address:registry,abi:registryAbi,functionName:"versionHashes",args:[BigInt(item.chainId),BigInt(v.version)]}),
  ]);
  if(onchain.creator.toLowerCase()!==item.creator.toLowerCase() || hash!==v.hash) throw new ApiError("The onchain creator or version hash does not match.");
  return onchain;
}
// Onchain version numbers are authoritative: a version may have been published onchain
// without a backend record. Match the content hash to the first unrecorded onchain version.
async function onchainVersionFor(item:Strategy,hash:Hex) {
  if(!item.chainId || !isAddress(item.creator)) throw new ApiError("An onchain strategy id is required.");
  const {registry}=contractAddresses(), client=chainClient(), id=BigInt(item.chainId);
  const onchain=await client.readContract({address:registry,abi:registryAbi,functionName:"getStrategy",args:[id]});
  if(onchain.creator.toLowerCase()!==item.creator.toLowerCase()) throw new ApiError("The onchain creator does not match.");
  const known=new Set(item.versions.map(x=>x.version));
  for(let n=1n;n<=onchain.latestVersion;n++) {
    if(known.has(Number(n))) continue;
    if(await client.readContract({address:registry,abi:registryAbi,functionName:"versionRetired",args:[id,n]})) continue;
    if(await client.readContract({address:registry,abi:registryAbi,functionName:"versionHashes",args:[id,n]})===hash) return Number(n);
  }
  throw new ApiError("This content does not match an unrecorded onchain version. Publish it onchain first.");
}
const SCAN_CHUNK=10000n, DEFAULT_SCAN=50000n;
async function recoveryReport(s:State,user:string) {
  if(!isAddress(user)) throw new ApiError("Sign in again with your wallet.",401);
  const {registry}=contractAddresses(), client=chainClient(), latest=await client.getBlockNumber();
  const configured=process.env.REGISTRY_DEPLOY_BLOCK;
  if(configured && !/^\d+$/.test(configured)) throw new ApiError("REGISTRY_DEPLOY_BLOCK must be a number.",500);
  const from=configured ? BigInt(configured) : latest>DEFAULT_SCAN ? latest-DEFAULT_SCAN : 0n;
  const created:{id:bigint;txHash:Hex}[]=[];
  for(let start=from;start<=latest;start+=SCAN_CHUNK) {
    const end=start+SCAN_CHUNK-1n<latest?start+SCAN_CHUNK-1n:latest;
    const logs=await client.getContractEvents({address:registry,abi:registryAbi,eventName:"StrategyCreated",args:{creator:user as Address},fromBlock:start,toBlock:end});
    for(const log of logs) if(log.args.id!==undefined) created.push({id:log.args.id,txHash:log.transactionHash});
  }
  const known=new Set(s.strategies.flatMap(x=>x.chainId?[x.chainId]:[]));
  const read=(id:bigint)=>client.readContract({address:registry,abi:registryAbi,functionName:"getStrategy",args:[id]});
  const orphans=await Promise.all(created.filter(c=>!known.has(c.id.toString())).map(async c=>{
    const x=await read(c.id);
    return {chainId:c.id.toString(),txHash:c.txHash,price:x.price.toString(),latestVersion:Number(x.latestVersion),metadataHash:x.metadataHash};
  }));
  const drift=(await Promise.all(s.strategies.filter(x=>x.creator===user && x.chainId).map(async item=>{
    const x=await read(BigInt(item.chainId!)), recorded=new Set(item.versions.map(v=>v.version));
    const unrecorded=Array.from({length:Number(x.latestVersion)},(_,i)=>i+1).filter(n=>!recorded.has(n));
    const retired=await Promise.all(unrecorded.map(n=>client.readContract({address:registry,abi:registryAbi,functionName:"versionRetired",args:[BigInt(item.chainId!),BigInt(n)]})));
    // Unrecorded and still purchasable onchain: a buyer could pay for content Basefolio cannot serve.
    const missingVersions=unrecorded.filter((_,i)=>!retired[i]), retiredVersions=unrecorded.filter((_,i)=>retired[i]);
    const chainPrice=x.price.toString();
    return {id:item.id,name:item.name,chainId:item.chainId!,chainPrice,backendPrice:item.price,priceMismatch:chainPrice!==item.price,missingVersions,retiredVersions};
  }))).filter(d=>d.priceMismatch || d.missingVersions.length);
  return {supported:true,scannedFrom:from.toString(),scannedTo:latest.toString(),fullScan:!!configured,orphans,drift};
}
async function handle(req:NextRequest) {
  const url=new URL(req.url), route=url.pathname.replace(/^\/api\//,"");
  const origin=process.env.APP_ORIGIN || `${url.protocol}//${req.headers.get("host") ?? url.host}`;
  let body: Record<string,unknown>={};
  if(req.method==="POST") {
    if(req.headers.get("origin")!==origin) throw new ApiError("Invalid request origin.",403);
    const raw=await req.text(); if(raw.length>32000) throw new ApiError("Request too large.",413);
    body=JSON.parse(raw||"{}");
  }
  // Wallet reads go to Base mainnet outside the storage transaction (it may be retried on conflict).
  if(req.method==="GET" && route==="wallet/holdings") {
    const user=await transact(s=>walletUser(req,s));
    const snapshot=await readWallet(user);
    const linked=await transact(s=>({sleeves:sleeveViews(s,user,snapshot),free:freeHoldings(snapshot,sleevesOf(s,user))}));
    return NextResponse.json({...snapshot,...linked},{headers:{"Cache-Control":"no-store"}});
  }
  if(req.method==="POST" && (route==="sleeves" || route==="sleeves/preview")) return sleeveRoute(req,body,route==="sleeves");
  const agentMatch=route.match(/^agents\/([a-z]+)\/run$/);
  if(agentMatch) {
    if(req.method!=="POST") throw new ApiError("Method not supported.",405);
    if(!(AGENTS as readonly string[]).includes(agentMatch[1])) throw new ApiError("Agent not found.",404);
    return agentRoute(req,body,agentMatch[1] as AgentKind,`${origin}/api/${route}`);
  }
  let cookie:string|undefined;
  const result=await transact(async s=> {
    const mode=appMode();
    s.sessions=s.sessions.filter(x=>x.expires>Date.now()); s.challenges=s.challenges.filter(x=>x.expires>Date.now());
    if(req.method==="GET" && route==="bootstrap") {
      const token=req.cookies.get("bf-session")?.value, user=s.sessions.find(x=>x.token===token)?.user ?? null;
      return { mode, user, strategies:s.strategies.map(x=>publicStrategy(x,s.purchases)), purchases:user?s.purchases.filter(x=>x.user===user):[], portfolios:user?s.portfolios.filter(x=>x.user===user).map(p=>withValuation(s,p)):[], paper:{simulated:true,day:paperDay(s),date:dayDate(paperDay(s)),offsetDays:mode==="demo"?s.paperOffsetDays ?? 0:0}, aiConfigured:!!process.env.AI_ENDPOINT, agents:agentInfo(mode) };
    }
    if(req.method==="POST" && route==="auth/demo") {
      if(mode!=="demo") throw new ApiError(`Demo sign-in is disabled in ${mode} mode.`,403);
      const role=z.enum(["creator","copier"]).parse(body.role);
      cookie=randomBytes(32).toString("hex"); const user=`demo:${role}`;
      s.sessions.push({token:cookie,user,expires:Date.now()+86400000}); return {user};
    }
    if(req.method==="POST" && route==="auth/challenge") {
      const address=z.string().refine(isAddress).parse(body.address).toLowerCase();
      if(s.challenges.length>=1000 || s.challenges.filter(c=>c.address===address).length>=5) throw new ApiError("Too many sign-in requests. Try again in a few minutes.",429);
      const id=randomBytes(24).toString("hex"), expires=Date.now()+300000;
      const message=`Basefolio wallet sign-in\nOrigin: ${origin}\nAddress: ${address}\nChain ID: ${networkFor(mode).chain.id}\nNonce: ${id}\nExpires: ${new Date(expires).toISOString()}\nThis signature does not authorize a payment.`;
      s.challenges.push({id,address,message,expires}); return {id,message};
    }
    if(req.method==="POST" && route==="auth/verify") {
      const id=z.string().parse(body.id), signature=z.string().regex(/^0x[\da-fA-F]+$/).parse(body.signature) as Hex;
      const c=s.challenges.find(x=>x.id===id); if(!c) throw new ApiError("The sign-in request is invalid or has expired.",401);
      if(!await verifyMessage({address:c.address as Address,message:c.message,signature})) throw new ApiError("The signature could not be verified.",401);
      s.challenges=s.challenges.filter(x=>x.id!==id); cookie=randomBytes(32).toString("hex");
      s.sessions.push({token:cookie,user:c.address,expires:Date.now()+86400000}); return {user:c.address};
    }
    if(req.method==="POST" && route==="auth/logout") { const t=req.cookies.get("bf-session")?.value; s.sessions=s.sessions.filter(x=>x.token!==t); cookie=""; return {ok:true}; }
    const user=requireUser(req,s);
    if(req.method==="GET" && route==="creator/revenue") {
      const ids=new Set(s.strategies.filter(x=>x.creator===user).map(x=>x.id));
      const purchases=s.purchases.filter(x=>ids.has(x.strategyId) && x.mode===mode);
      return {revenue:purchases.reduce((sum,p)=>sum+splitFee(BigInt(p.price)).creator,0n).toString(),copies:purchases.length};
    }
    if(req.method==="GET" && route==="creator/recovery") {
      if(!isOnchain(mode)) return {supported:false,orphans:[],drift:[]};
      return recoveryReport(s,user);
    }
    if(req.method==="POST" && route==="draft") {
      const prompt=z.string().trim().min(5).max(2000).parse(body.prompt), policy=policySchema.parse(body.policy);
      let allocation=personalize([{token:"USDC",bps:2000},{token:"NVDAc",bps:3500},{token:"AAPLc",bps:2500},{token:"MSFTc",bps:2000}],policy);
      let explanation="Demo draft generator: your risk profile and limits were applied. Check any extra constraints from your prompt manually; no live LLM was used.";
      if(process.env.AI_ENDPOINT) {
        const r=await fetch(process.env.AI_ENDPOINT,{method:"POST",headers:{"Content-Type":"application/json",...(process.env.AI_API_KEY?{Authorization:`Bearer ${process.env.AI_API_KEY}`}:{})},body:JSON.stringify({prompt,policy,allowedTokens:TOKENS,units:"basis points, sum 10000"}),signal:AbortSignal.timeout(20000)});
        if(!r.ok) throw new ApiError("The AI provider did not respond. You can use the manual allocation.",502);
        const response=z.object({allocation:allocationSchema,explanation:z.string().max(2000)}).parse(await r.json());
        allocation=response.allocation; explanation=response.explanation;
      }
      const errors=validateAllocation(allocation,policy); if(errors.length) throw new ApiError(errors.join(" "));
      return {allocation,explanation,source:process.env.AI_ENDPOINT?"provider":"demo"};
    }
    if(req.method==="POST" && route==="strategies") {
      const input=publishSchema.parse(body), price=parseUsdc(input.price); if(price<=0n) throw new ApiError("Price must be greater than zero.");
      const errors=validateAllocation(input.allocation,{risk:input.risk,minUsdc:0,maxAsset:10000}); if(errors.length) throw new ApiError(errors.join(" "));
      const v:StrategyVersion={version:1,allocation:input.allocation,rules:input.rules,hash:versionHash(input.allocation,input.rules),createdAt:new Date().toISOString()};
      if(isOnchain(mode)) {
        if(s.strategies.some(x=>x.chainId===input.chainId)) throw new ApiError("This onchain strategy is already registered.",409);
        const chain=await verifyVersion({chainId:input.chainId,creator:user},v); if(chain.price!==price) throw new ApiError("The onchain price does not match.");
        if(chain.metadataHash!==metadataHash(input)) throw new ApiError("Name, description, category or risk does not match the onchain record.");
      }
      const item:Strategy={id:randomUUID(),chainId:input.chainId,creator:user,creatorName:user.startsWith("demo:")?"you.base":`${user.slice(0,6)}…${user.slice(-4)}`,name:input.name,description:input.description,category:input.category,risk:input.risk,price:price.toString(),versions:[v],performance:null,createdAt:v.createdAt};
      s.strategies.push(item); return {strategy:publicStrategy(item,s.purchases)};
    }
    if(req.method==="POST" && route==="paper/advance") {
      if(mode!=="demo") throw new ApiError("The simulation clock can only be advanced in demo mode.",403);
      const days=z.number().int().min(1).max(90).parse(body.days), next=(s.paperOffsetDays ?? 0)+days;
      if(next>3650) throw new ApiError("The simulation can be advanced by at most 10 years.");
      s.paperOffsetDays=next; return {day:paperDay(s),date:dayDate(paperDay(s)),offsetDays:next};
    }
    const unlinkMatch=route.match(/^sleeves\/([^/]+)\/unlink$/);
    if(unlinkMatch) {
      if(req.method!=="POST") throw new ApiError("Method not supported.",405);
      const x=sleevesOf(s,user).find(x=>x.id===unlinkMatch[1]); if(!x) throw new ApiError("Linked strategy not found.",404);
      s.sleeves=s.sleeves!.filter(y=>y!==x); return {ok:true};
    }
    if(req.method==="GET" && route==="agents/runs") return {runs:(s.agentRuns ?? []).filter(r=>r.user===user && r.status!=="pending").slice(-20).reverse().map(publicRun)};
    const applyMatch=route.match(/^portfolios\/([^/]+)\/apply-suggestion$/);
    if(applyMatch) {
      if(req.method!=="POST") throw new ApiError("Method not supported.",405);
      if(body.approved!==true) throw new ApiError("Applying a suggestion requires explicit approval.");
      const p=s.portfolios.find(x=>x.id===applyMatch[1] && x.user===user); if(!p) throw new ApiError("Portfolio not found.",404);
      const run=(s.agentRuns ?? []).find(r=>r.id===z.string().parse(body.runId) && r.user===user && r.status==="paid");
      const suggestion=run?.report?.suggestions.find(x=>x.id===z.string().parse(body.suggestionId) && x.portfolioId===p.id);
      if(!run || !suggestion) throw new ApiError("Suggestion not found.",404);
      if(run.applied?.includes(suggestion.id)) throw new ApiError("This suggestion was already applied.",409);
      const day=paperDay(s); if(body.expectedDay!==day) throw new ApiError("Simulated prices changed. Refresh the page and review the suggestion again.",409);
      const errors=validateAllocation(suggestion.allocation,p.policy); if(errors.length) throw new ApiError(errors.join(" "));
      // Paper only: the new target is bought at today's simulated prices. No real trade.
      p.allocation=suggestion.allocation; rebalance(p,day); run.applied=[...(run.applied ?? []),suggestion.id];
      return {portfolio:withValuation(s,p)};
    }
    const paperMatch=route.match(/^portfolios\/([^/]+)\/rebalance$/);
    if(paperMatch) {
      if(req.method!=="POST") throw new ApiError("Method not supported.",405);
      const p=s.portfolios.find(x=>x.id===paperMatch[1] && x.user===user); if(!p) throw new ApiError("Portfolio not found.",404);
      if(body.approved!==true) throw new ApiError("Rebalancing requires explicit approval.");
      const day=paperDay(s), current=valuate(p,day);
      if(body.expectedDay!==day) throw new ApiError("Simulated prices changed. Refresh the page and review the proposal again.",409);
      if(!current.rebalance.needed) throw new ApiError("Drift is below the threshold; no rebalance needed.",409);
      const policyErrors=validateAllocation(p.allocation,p.policy); if(policyErrors.length) throw new ApiError(policyErrors.join(" "));
      rebalance(p,day); return {portfolio:withValuation(s,p)};
    }
    const match=route.match(/^strategies\/([^/]+)\/(details|purchase|personalize|execute|price|version|sync)$/);
    if(!match) throw new ApiError("Endpoint not found.",404);
    const item=strategy(s,match[1]), action=match[2];
    const n=z.coerce.number().int().positive().parse(body.version ?? url.searchParams.get("version") ?? item.versions.at(-1)!.version), v=safeVersion(item,n);
    if(action==="details" && req.method==="GET") { if(!await allowed(user,item,n,s)) throw new ApiError("Purchase access to this version first.",403); return {version:v}; }
    if(req.method!=="POST") throw new ApiError("Method not supported.",405);
    if(action==="purchase") {
      if(s.purchases.some(p=>p.user===user && p.strategyId===item.id && p.version===n)) throw new ApiError("You already purchased this version.",409);
      let txHash:Hex|undefined, price=item.price;
      if(isOnchain(mode)) {
        txHash=z.string().regex(/^0x[\da-fA-F]{64}$/).parse(body.txHash) as Hex;
        const {marketplace}=contractAddresses(), client=chainClient();
        const receipt=await client.getTransactionReceipt({hash:txHash});
        if(receipt.status!=="success" || (await client.getBlockNumber())<receipt.blockNumber+1n) throw new ApiError("Waiting for at least two block confirmations.");
        const events=receipt.logs.filter(log=>log.address.toLowerCase()===marketplace.toLowerCase()).flatMap(log=>{ try { const event=decodeEventLog({abi:marketplaceAbi,data:log.data,topics:log.topics}); return event.eventName==="CopyPurchased"?[event.args]:[]; } catch { return []; } });
        const event=events.find(e=>e.buyer.toLowerCase()===user && e.strategyId.toString()===item.chainId && e.version===BigInt(n));
        if(!event) throw new ApiError("This transaction is not a purchase of this strategy version by this wallet.",403);
        price=event.price.toString();
      } else if(body.expectedPrice!==item.price) throw new ApiError("The price changed. Refresh the page.",409);
      const p={id:randomUUID(),user,strategyId:item.id,version:n,price,txHash,mode,createdAt:new Date().toISOString()}; s.purchases.push(p);
      return {purchase:p,split:Object.fromEntries(Object.entries(splitFee(BigInt(price))).map(([k,v])=>[k,v.toString()]))};
    }
    if(action==="sync") {
      if(item.creator!==user) throw new ApiError("Only the creator can sync.",403);
      if(!isOnchain(mode) || !item.chainId) throw new ApiError("Chain sync is only for onchain strategies.");
      const {registry}=contractAddresses(), chain=await chainClient().readContract({address:registry,abi:registryAbi,functionName:"getStrategy",args:[BigInt(item.chainId)]});
      if(chain.creator.toLowerCase()!==user) throw new ApiError("The onchain creator does not match.",403);
      item.price=chain.price.toString(); return {price:item.price};
    }
    if(action==="price" || action==="version") {
      if(item.creator!==user) throw new ApiError("Only the creator can change this.",403);
      if(action==="price") { const price=parseUsdc(z.string().parse(body.price)); if(price<=0n) throw new ApiError("Price must be positive."); if(isOnchain(mode)) { const chain=await verifyVersion(item,v); if(chain.price!==price) throw new ApiError("Update the price onchain first."); } item.price=price.toString(); return {ok:true}; }
      const allocation=allocationSchema.parse(body.allocation), rules=z.string().trim().min(5).max(1000).parse(body.rules);
      const errors=validateAllocation(allocation,{risk:item.risk,minUsdc:0,maxAsset:10000}); if(errors.length) throw new ApiError(errors.join(" "));
      const hash=versionHash(allocation,rules), number=isOnchain(mode) ? await onchainVersionFor(item,hash) : item.versions.at(-1)!.version+1;
      const next:StrategyVersion={version:number,allocation,rules,hash,createdAt:new Date().toISOString()};
      item.versions.push(next); item.versions.sort((a,b)=>a.version-b.version); return {version:next};
    }
    if(!await allowed(user,item,n,s)) throw new ApiError("Purchase this version first.",403);
    const policy=policySchema.parse(body.policy), allocation=personalize(v.allocation,policy), errors=validateAllocation(allocation,policy);
    if(errors.length) throw new ApiError(errors.join(" "));
    if(action==="personalize") return {allocation,explanation:"The source strategy was adapted with deterministic rules for your cash floor, per-stock cap and risk profile. Any remaining weight moved to USDC.",source:"policy"};
    if(body.approved!==true) throw new ApiError("Creating a paper portfolio requires explicit approval.");
    const amount=parseUsdc(z.string().parse(body.amount)); if(amount<=0n) throw new ApiError("Portfolio amount must be positive.");
    const portfolio={id:randomUUID(),user,strategyId:item.id,version:n,allocation,policy,amount:amount.toString(),createdAt:new Date().toISOString(),events:[{day:paperDay(s),kind:"open" as const,holdings:buyHoldings(allocation,amount,paperDay(s)),value:amount.toString()}]}; s.portfolios.push(portfolio); return {portfolio:withValuation(s,portfolio)};
  });
  const response=NextResponse.json(result,{headers:{"Cache-Control":"no-store"}});
  if(cookie!==undefined) response.cookies.set("bf-session",cookie,{httpOnly:true,sameSite:"strict",secure:new URL(origin).protocol==="https:",path:"/",maxAge:cookie?86400:0});
  return response;
}
async function handler(req:NextRequest) { try {return await handle(req);} catch(e) { if(e instanceof ApiError) return NextResponse.json({error:e.message},{status:e.status}); if(e instanceof ConfigError) return NextResponse.json({error:e.message},{status:503}); if(e instanceof z.ZodError || e instanceof SyntaxError) return NextResponse.json({error:"Invalid request fields. Check the values."},{status:400}); console.error("API failure",e instanceof Error?e.message:"unknown"); return NextResponse.json({error:"The request could not be completed. Check the server configuration and try again."},{status:500}); } }
export const GET=handler;
export const POST=handler;
