import assert from "node:assert/strict";
import test from "node:test";
import {directoryPage,directoryContact} from "./team-pay-schedule-reader.ts";
import {flags,normalize,searchText,outcomeChange} from "../app/admin/operations-console/directory-policy.ts";
const order={brandId:7,orderId:41,siteId:32,clientId:9,location:{region:"CO"},status:"complete",clientEmail:"test@example.test"};
const now=new Date("2026-12-21T04:00:00Z");
test("only expected brand, explicit CO and independent active orders qualify",async()=>{
 const data=[order,{...order,orderId:42,brandId:8},{...order,orderId:43,location:{region:"CA"}},{...order,orderId:44,location:{}},{...order,orderId:45,parentOrderId:1}];
 const page=await directoryPage("fixture",7,"2026-12",0,async()=>Response.json({data,nextOffset:5}));
 assert.deepEqual(page,{keys:[{order:41,client:9,site:32}],next:5,skipped:1});
 await assert.rejects(directoryPage("fixture",7,"2026-12",5,async()=>Response.json({data,nextOffset:5})));
});
test("cross-market reassignment blocks lookup before reading agent",async()=>{
 let calls=0;
 const result=await directoryContact({token:"fixture",brandId:7,key:{order:41,client:9,site:32},fetcher:async()=>{
  calls++;return Response.json({data:{...order,location:{region:"CA"}}});
 }});
 assert.equal(result,null);assert.equal(calls,1);
});
test("phone, name, address, email, site and order search without calendar",()=>{
 const text=searchText({name:"Sample Agent",phone:"+1 303-555-0101",email:"test@example.test",property:"7 Sample Ave"},41,32);
 for(const term of ["(303) 555-0101","AGENT","test@example","7 Sample","#41","32"])assert.ok(text.includes(normalize(term)));
});
test("Mountain tomorrow, outcomes, next date and independent delivery",()=>{
 const r={bookedAt:now,shoots:[{time:"2026-12-21T10:00"}],outcome:null,nextAt:null};
 assert.deepEqual(flags(r,null,now),[true,true,false,false,false]);
 const update=outcomeChange("Left voicemail","2026-12-22T11:00",now);
 assert.deepEqual(flags({...r,...update},null,now),[false,true,false,true,false]);
 assert.deepEqual(flags({...r,...outcomeChange("Resolved","",now)},new Date(+now-1),now),[false,true,true,false,true]);
 for(const time of ["","2026-12-01T00:30","2027-03-14T02:15","2027-11-07T01:15"])assert.throws(()=>outcomeChange("Follow up later",time,now));
});
