import { NextRequest, NextResponse } from "next/server";
import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { isAddress, verifyMessage, type Address, type Hex } from "viem";
import { z } from "zod";
import { TARGET_SOURCES, TOKENS, allocationSchema, policySchema, validateAllocation, type State, type Target } from "@/lib/domain";
import { ConfigError } from "@/lib/errors";
import { appMode, transact } from "@/lib/server/store";
import { isOnchain, networkFor } from "@/lib/network";
import { chainClient, contractAddresses, marketplaceAbi } from "@/lib/chain";
import { readWallet } from "@/lib/server/wallet";
import { TooManyReads, inspectWallet } from "@/lib/server/inspect";
import { recordAll, recordVisit } from "@/lib/server/history";
import { market } from "@/lib/server/market";
import { AGENTS, type AgentKind } from "@/lib/agents";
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
const targetOf=(s:State,user:string)=>s.targets?.find(t=>t.user===user);
const publicTarget=(t:Target|undefined)=>{ if(!t) return null; const {user:_user,...rest}=t; return rest; };
function saveTarget(s:State,user:string,next:Pick<Target,"name"|"source"|"allocation"|"policy">) {
  const errors=validateAllocation(next.allocation,next.policy); if(errors.length) throw new ApiError(errors.join(" "));
  const now=new Date().toISOString(), target:Target={user,...next,allocation:next.allocation.filter(a=>a.bps>0),createdAt:targetOf(s,user)?.createdAt ?? now,updatedAt:now};
  s.targets=[...(s.targets ?? []).filter(t=>t.user!==user),target];
  return publicTarget(target);
}
const targetSchema=z.object({name:z.string().trim().min(2).max(60),source:z.enum(TARGET_SOURCES),allocation:allocationSchema,policy:policySchema});
// Strategy versions bought before the marketplace was removed stay readable for the people who paid.
async function boughtVersion(s:State,user:string,strategyId:string,version:number) {
  const item=s.strategies.find(x=>x.id===strategyId), v=item?.versions.find(x=>x.version===version); if(!item || !v) throw new ApiError("Strategy version not found.",404);
  const bought=s.purchases.some(p=>p.user===user && p.strategyId===strategyId && p.version===version && p.mode===appMode());
  let ok=item.creator===user || bought;
  if(ok && item.creator!==user && isOnchain(appMode())) ok=!!item.chainId && isAddress(user) && await chainClient().readContract({address:contractAddresses().marketplace,abi:marketplaceAbi,functionName:"hasAccess",args:[user,BigInt(item.chainId),BigInt(version)]});
  if(!ok) throw new ApiError("This wallet has no access to that version.",403);
  return {name:item.name,risk:item.risk,version:v};
}
// The stored run without internal fields; the nonce stays server-side.
const publicRun=(r:NonNullable<State["agentRuns"]>[number])=>({id:r.id,agent:r.agent,amount:r.amount,payTo:r.payTo,status:r.status,failure:r.failure,tx:r.tx,report:r.report,applied:r.applied ?? [],createdAt:r.createdAt});
async function setRun(id:string,update:(r:NonNullable<State["agentRuns"]>[number])=>void) {
  await transact(s=>{ const r=s.agentRuns?.find(x=>x.id===id); if(r) update(r); });
}
// x402 flow: no PAYMENT-SIGNATURE -> 402 with PAYMENT-REQUIRED. With one: our checks, facilitator verify,
// reserve the nonce, run the agent, settle, and only then return the report with PAYMENT-RESPONSE.
async function agentRoute(req:NextRequest,body:Record<string,unknown>,kind:AgentKind,resourceUrl:string) {
  if(appMode()!=="mainnet") throw new ApiError("Agents run on Base mainnet only; this server is not in mainnet mode.",409);
  // The saved target brings its own limits; without one the caller chooses them.
  const {user,target}=await transact(s=>{ const user=walletUser(req,s); return {user,target:targetOf(s,user)}; });
  const policy=target?.policy ?? policySchema.parse(body.policy);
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
  await transact(s=>{
    s.agentRuns ??= [];
    if(s.agentRuns.some(r=>r.nonce===nonce)) throw new ApiError("This payment authorization was already used. Sign a new one.",409);
    s.agentRuns.push({id:runId,user,agent:kind,nonce,amount:reqs.amount,payTo:reqs.payTo,status:"pending",createdAt:new Date().toISOString()});
    const mine=s.agentRuns.filter(r=>r.user===user);
    if(mine.length>50) { const drop=new Set(mine.slice(0,mine.length-50).map(r=>r.id)); s.agentRuns=s.agentRuns.filter(r=>!drop.has(r.id)); }
  });
  let report;
  try {
    // Liquidity only adds findings, so a failed market read must not fail a paid run.
    const [snapshot,liquidity]=await Promise.all([readWallet(user),kind==="strategy"?market().then(m=>m.stocks,()=>undefined):undefined]);
    report=await buildReport(kind,{snapshot,policy,target:target && {name:target.name,allocation:target.allocation},market:liquidity});
  }
  catch(e) { await setRun(runId,r=>{r.status="failed"; r.failure="The agent could not finish; no payment was settled.";}); if(e instanceof ConfigError) throw e; throw new ApiError(`The agent could not finish (${e instanceof Error?e.message:"error"}). Nothing was charged.`,502); }
  let settled;
  try { settled=await fac.settle(payload,reqs); }
  catch { await setRun(runId,r=>{r.status="failed"; r.failure="Settlement did not answer; check the wallet's USDC history.";}); throw new ApiError(`The payment service did not confirm settlement. Check your USDC balance before trying again; run ID ${runId}.`,502); }
  if(!settled.success) { await setRun(runId,r=>{r.status="failed"; r.failure=settled.errorReason ?? "settlement failed";}); const res=unpaid(`The payment was not settled (${settled.errorReason ?? "failed"}). Nothing was charged.`); res.headers.set(HEADER_RESPONSE,encodeHeader(settled)); return res; }
  await setRun(runId,r=>{r.status="paid"; r.tx=settled.transaction; r.report=report;});
  return NextResponse.json({run:{id:runId,agent:kind,amount:reqs.amount,payTo:reqs.payTo,status:"paid",tx:settled.transaction,report,applied:[],createdAt:new Date().toISOString()}},{headers:{[HEADER_RESPONSE]:encodeHeader(settled),"Cache-Control":"no-store"}});
}
// Turns a sentence into weights through the optional AI adapter. The result is only a draft for the editor.
async function draftRoute(req:NextRequest,body:Record<string,unknown>) {
  await transact(s=>requireUser(req,s));
  const prompt=z.string().trim().min(5).max(2000).parse(body.prompt), policy=policySchema.parse(body.policy);
  if(!process.env.AI_ENDPOINT) throw new ConfigError("AI drafting is not set up on this server. Choose a template or set the weights yourself.");
  const failed=()=>new ApiError("The AI provider did not return a usable draft. Try again or set the weights yourself.",502);
  const r=await fetch(process.env.AI_ENDPOINT,{method:"POST",headers:{"Content-Type":"application/json",...(process.env.AI_API_KEY?{Authorization:`Bearer ${process.env.AI_API_KEY}`}:{})},body:JSON.stringify({prompt,policy,allowedTokens:TOKENS,units:"basis points, sum 10000"}),signal:AbortSignal.timeout(20000)}).catch(()=>{ throw failed(); });
  if(!r.ok) throw failed();
  const parsed=z.object({allocation:allocationSchema,explanation:z.string().max(2000)}).safeParse(await r.json().catch(()=>null));
  if(!parsed.success) throw failed();
  const errors=validateAllocation(parsed.data.allocation,policy); if(errors.length) throw new ApiError(`The AI draft broke your limits: ${errors.join(" ")}`,502);
  return NextResponse.json(parsed.data,{headers:{"Cache-Control":"no-store"}});
}
const digest=(v:string)=>createHash("sha256").update(v).digest();
async function handle(req:NextRequest) {
  const url=new URL(req.url), route=url.pathname.replace(/^\/api\//,"");
  const origin=process.env.APP_ORIGIN || `${url.protocol}//${req.headers.get("host") ?? url.host}`;
  // Called by the daily scheduled job, not by a browser: a shared secret replaces the origin check.
  if(req.method==="POST" && route==="cron/values") {
    const secret=process.env.CRON_SECRET?.trim(); if(!secret) throw new ApiError("Endpoint not found.",404);
    if(!timingSafeEqual(digest(req.headers.get("authorization") ?? ""),digest(`Bearer ${secret}`))) throw new ApiError("Not allowed.",401);
    return NextResponse.json(await recordAll(),{headers:{"Cache-Control":"no-store"}});
  }
  let body: Record<string,unknown>={};
  if(req.method==="POST") {
    if(req.headers.get("origin")!==origin) throw new ApiError("Invalid request origin.",403);
    const raw=await req.text(); if(raw.length>32000) throw new ApiError("Request too large.",413);
    body=JSON.parse(raw||"{}");
  }
  // Base mainnet and AI calls stay outside the storage transaction (it may be retried on conflict).
  if(req.method==="GET" && route==="market") return NextResponse.json(await market(),{headers:{"Cache-Control":"no-store"}});
  if(req.method==="GET" && route==="wallet/holdings") {
    const user=await transact(s=>walletUser(req,s));
    const snapshot=await readWallet(user);
    // Saving today's value must not stop the wallet from showing.
    const history=await recordVisit(snapshot).catch(e=>{ console.error("Value history not saved",(e as Error).message); return undefined; });
    return NextResponse.json({...snapshot,history},{headers:{"Cache-Control":"no-store"}});
  }
  if(req.method==="POST" && route==="wallet/inspect") {
    const address=z.string().trim().parse(body.address);
    if(!isAddress(address,{strict:false})) throw new ApiError("Enter a full wallet address: 0x followed by 40 characters.");
    const client=req.headers.get("x-nf-client-connection-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
    return NextResponse.json(await inspectWallet(address,client),{headers:{"Cache-Control":"no-store"}});
  }
  if(req.method==="POST" && route==="target/draft") return draftRoute(req,body);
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
      const purchases=user?s.purchases.filter(p=>p.user===user && p.mode===mode).map(p=>({strategyId:p.strategyId,version:p.version,name:s.strategies.find(x=>x.id===p.strategyId)?.name ?? "Strategy"})):[];
      return { mode, user, target:user?publicTarget(targetOf(s,user)):null, purchases, aiConfigured:!!process.env.AI_ENDPOINT, agents:agentInfo(mode) };
    }
    if(req.method==="POST" && route==="auth/demo") {
      if(mode!=="demo") throw new ApiError(`Demo sign-in is disabled in ${mode} mode.`,403);
      cookie=randomBytes(32).toString("hex"); const user="demo:guest";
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
    if(req.method==="POST" && route==="target") return {target:saveTarget(s,user,targetSchema.parse(body))};
    if(req.method==="POST" && route==="target/remove") { s.targets=(s.targets ?? []).filter(t=>t.user!==user); return {ok:true}; }
    if(req.method==="POST" && route==="target/apply") {
      if(body.approved!==true) throw new ApiError("Applying a suggestion requires explicit approval.");
      const run=(s.agentRuns ?? []).find(r=>r.id===z.string().parse(body.runId) && r.user===user && r.status==="paid"), report=run?.report;
      if(!run || !report?.policy) throw new ApiError("Suggestion not found.",404);
      if(run.applied?.includes("target")) throw new ApiError("This suggestion was already applied.",409);
      const target=saveTarget(s,user,{name:run.agent==="risk"?"Lower-risk target":"Agent target",source:"agent",allocation:report.allocation,policy:report.policy});
      run.applied=[...(run.applied ?? []),"target"]; return {target};
    }
    if(req.method==="GET" && route==="agents/runs") return {runs:(s.agentRuns ?? []).filter(r=>r.user===user && r.status!=="pending").slice(-20).reverse().map(publicRun)};
    const bought=route.match(/^purchases\/([^/]+)\/(\d{1,6})$/);
    if(req.method==="GET" && bought) return boughtVersion(s,user,bought[1],Number(bought[2]));
    throw new ApiError("Endpoint not found.",404);
  });
  const response=NextResponse.json(result,{headers:{"Cache-Control":"no-store"}});
  if(cookie!==undefined) response.cookies.set("bf-session",cookie,{httpOnly:true,sameSite:"strict",secure:new URL(origin).protocol==="https:",path:"/",maxAge:cookie?86400:0});
  return response;
}
async function handler(req:NextRequest) { try {return await handle(req);} catch(e) { if(e instanceof ApiError) return NextResponse.json({error:e.message},{status:e.status}); if(e instanceof TooManyReads) return NextResponse.json({error:e.message},{status:429}); if(e instanceof ConfigError) return NextResponse.json({error:e.message},{status:503}); if(e instanceof z.ZodError || e instanceof SyntaxError) return NextResponse.json({error:"Invalid request fields. Check the values."},{status:400}); console.error("API failure",e instanceof Error?e.message:"unknown"); return NextResponse.json({error:"The request could not be completed. Check the server configuration and try again."},{status:500}); } }
export const GET=handler;
export const POST=handler;
