import {test} from "node:test";
import assert from "node:assert/strict";
import {handleStudioPhotographerPreview} from "./studio-team-pay-photographer-preview.ts";
import {createStudioPayBridge, type Actor, type WorkRequest} from "./studio-team-pay-bridge.ts";

const owner:Actor={userId:"fixture",role:"OWNER",email:"fixture@example.test"};
const memberId="12345678-0000-0000-0000-000000000001";
const pre="https://www.heliosrealestatemedia.com/admin/team-pay/photographer-preview?memberId="+memberId;
const html='<!doctype html><html lang="en" data-brand="helios" data-appearance-surface="studio"><body>Fixture only</body></html>';

test("owner-only SOP preview forwards exact read scope and records the selected booking",async()=>{
 const requests:WorkRequest[]=[]; const audits:unknown[]=[];
 const bridge=createStudioPayBridge({secret:"a".repeat(50),env:{VERCEL_ENV:"production"},fetcher:async(_url,init)=>{
  const data=JSON.parse(String(init?.body));requests.push(data);
  return Response.json({preview:{memberId,section:data.section,weekStart:data.weekStart??null,html}});
 }});
 const open=(suffix:string,actor:Actor|null=owner,method="GET")=>handleStudioPhotographerPreview(new Request(pre+suffix,{method}),{readActor:async()=>actor,bridge,audit:async v=>{audits.push(v);}});
 const lib=await open("&section=sop");assert.equal(lib.status,200);
 assert.match(lib.headers.get("Content-Security-Policy")??"",/img-src 'self' https:\/\/www.heliosrealestatemedia.com/);
 const field=await open("&section=checklists&week=2026-11-30&booking=200%3A300");
 assert.equal(field.status,200);assert.match(field.headers.get("Content-Security-Policy")??"",/form-action 'none'/);
 assert.equal(requests.length,2);
 assert.equal((requests[1] as {booking?:string}).booking,"200:300");
 assert.equal((audits[1] as {booking?:string}).booking,"200:300");
 assert.equal((await open("&section=checklists&booking=200%3A300")).status,400);
 assert.equal((await open("&section=sop&booking=200%3A300")).status,400);
 assert.equal((await open("&section=checklists",{...owner,role:"ADMIN"})).status,403);
 assert.equal((await open("&section=checklists",owner,"POST")).status,405);
 assert.equal((await open("&section=sop",owner,"HEAD")).status,204);
 assert.equal(requests.length,2);
});

test("a named SOP guide stays within the authenticated read-only SOP preview",async()=>{
 const requests:WorkRequest[]=[];
 const bridge=createStudioPayBridge({secret:"a".repeat(50),env:{VERCEL_ENV:"production"},fetcher:async(_url,init)=>{
  const data=JSON.parse(String(init?.body));requests.push(data);
  return Response.json({preview:{memberId,section:data.section,weekStart:null,html}});
 }});
 const open=(suffix:string,actor:Actor|null=owner)=>handleStudioPhotographerPreview(new Request(pre+suffix),{readActor:async()=>actor,bridge,audit:async()=>{}});
 for(const guide of ["photography","cinematic"]){
  assert.equal((await open("&section=sop&guide="+guide)).status,200);
  const req=requests.at(-1);
  assert.ok(req?.action==="photographer-preview");
  assert.equal(req.section,"sop");
  assert.equal(req.guide,guide);
 }
 for(const suffix of ["&section=sop&guide=unknown","&section=week&guide=photography","&section=sop&guide=photography&guide=cinematic"]){
  assert.equal((await open(suffix)).status,400);
 }
 assert.equal(requests.length,2);
 const signedOut=await open("&section=sop&guide=photography",null);
 assert.equal(signedOut.status,303);
 assert.equal(new URL(signedOut.headers.get("location")!,pre).searchParams.get("next"),"/admin/team-pay/photographer-preview?memberId="+memberId+"&section=sop&guide=photography");
});
