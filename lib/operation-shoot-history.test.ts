import test from "node:test";
import assert from "node:assert/strict";
import {readHubOwnerSchedule} from "./team-pay-schedule-reader.ts";
import {period} from "../app/admin/operations-console/period.ts";

const from="2026-11-01",through="2026-11-30";
const args={token:"fixture",brandId:7,from,through,coloradoOnly:"owner-history" as const};
function order(i:number){
 return {brandId:7,orderId:i,status:"complete",location:{region:"CO"},tasks:[
   {taskId:i,shoot:"2026-11-17T14:00",taskStatus:"done",teamMemberId:1}]};
}
test("previous month, complete second page, distinct starts and boundaries",async()=>{
 assert.equal(period("month","2026-12-20","2026-12-20")?.prev,from);
 const first=order(1),task=first.tasks[0];
 first.tasks.push({...task,taskId:100,teamMemberId:2},{...task,taskId:101,shoot:"2026-11-30T23:59"},
  {...task,taskId:102,shoot:"2026-12-01T00:00"},{...task,taskId:103,shoot:"2026-10-31T23:59"});
 const data=[first,...Array.from({length:26},(_,i)=>order(i+2))];
 const offsets:number[]=[];
 const result=await readHubOwnerSchedule({...args,fetcher:async(_,opt)=>{
   const q=JSON.parse(String(opt?.body));
   assert.equal(q.shootDateFrom,from);assert.equal(q.shootDateTo,through);
   assert.equal(q.quantity,25);offsets.push(q.offset);
   return Response.json({data:data.slice(q.offset,q.offset+25),nextOffset:q.offset?null:25});
 }});
 assert.deepEqual(offsets,[0,25]);assert.equal(result.state,"ready");
 assert.equal(result.visits.length,28);assert.equal(result.visits[0].staffIds.length,2);
});
test("market, brand, skipped clock, cancellation and absent pagination metadata",async()=>{
 const result=await readHubOwnerSchedule({...args,fetcher:async()=>Response.json({data:[
  {...order(1),location:{region:"CA"}},{...order(2),location:{}},{...order(3),brandId:9},
  {...order(4),status:"cancelled"},{...order(5),tasks:[{...order(5).tasks[0],shoot:"2026-11-01T01:30"}]}]})});
 assert.equal(result.state,"partial");assert.deepEqual(result.visits.map(x=>x.cancelled),[true]);
});
test("reject oversize ranges and invalid offsets, stop after four pages",async()=>{
 let calls=0;
 const fetcher=async()=>Response.json({data:[order(++calls)],nextOffset:calls});
 await assert.rejects(readHubOwnerSchedule({...args,from:"2026-10-01",fetcher}));
 assert.equal(calls,0);
 await assert.rejects(readHubOwnerSchedule({...args,fetcher:async()=>Response.json({data:[order(1)],nextOffset:3})}));
 assert.equal((await readHubOwnerSchedule({...args,fetcher})).state,"partial");
 assert.equal(calls,4);
});
