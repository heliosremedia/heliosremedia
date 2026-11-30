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
 const bridge=createStudioPayBridge({secret:"a".repeat(50),env:{NODE_ENV:"test",VERCEL_ENV:"production"},fetcher:async(_url,init)=>{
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
