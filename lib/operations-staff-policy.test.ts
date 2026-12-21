import test from "node:test";
import assert from "node:assert/strict";
import {staffToday,appointmentRows} from "./operations-staff-policy.ts";
import {readHubOwnerSchedule} from "./team-pay-schedule-reader.ts";

const session={userId:"a",workspaceId:"example",sessionVersion:1};
const user={...session,active:true,state:"ACTIVE"};
const grant={...session,market:"CO",permission:"CONSOLE_READ" as const};
const now=new Date("2026-06-17T05:45Z");
type Server=Parameters<typeof staffToday>[1];
function setup(){
 let calls=0;
 const server:Server={enabled:true,workspaceId:"example",binding:{workspaceId:"example",brandId:7,regionField:"location.region",verified:true},
  lookup:async()=>({user,grant}),
  coloradoToday:async day=>{
    const {visits}=await readHubOwnerSchedule({from:day,through:day,brandId:7,token:"fixture",coloradoOnly:true,
      fetcher:async()=>{
        calls++;
        return Response.json({nextOffset:5,data:["CO","CA",null,"CO","CO"].map((region,i)=>({
          orderId:i+1,brandId:i===3?8:7,status:i===4?"cancelled":"complete",location:{region,address:"Sample "+i},
          tasks:[{taskId:i+1,teamMemberId:45,taskStatus:"done",shoot:"2026-06-16T10:00"}]
        }))});
      }});
    return {workspaceId:"example",market:"CO",brandId:7,day,visits};
  }};
 return {server,calls:()=>calls};
}
test("off, wrong tenant, expired, inactive and legacy-only cannot initiate a read",async()=>{
 const {server,calls}=setup();
 assert.equal(await staffToday(session,{...server,enabled:false},now),null);
 for(const who of [null,{...session,userId:"other"},{...session,workspaceId:"other"},{...session,sessionVersion:2}])
  assert.equal(await staffToday(who,server,now),null);
 for(const record of [{user,grant:null,OPERATIONS:true,UPLOADER:true},{user:{...user,active:false},grant},
   {user,grant:{...grant,workspaceId:"other"}},{user,grant:{...grant,market:"CA"}},{user,grant:{...grant,userId:"other"}}])
  assert.equal(await staffToday(session,{...server,lookup:async()=>record},now),null);
 assert.equal((await staffToday(session,{...server,binding:null},now))?.state,"unavailable");
 assert.equal(calls(),0);
});
test("same-day projection removes unrelated records, identifiers and Owner links",async()=>{
 const {server,calls}=setup();
 assert.deepEqual(await staffToday(session,server,now),{day:"2026-06-16",state:"partial",rows:[{date:"2026-06-16",minute:600,property:"Sample 0",summary:"Task 1 · Check name in Hub",lines:[{label:"Task 1 · Check name in Hub",assigned:"Assigned",done:true}],coverage:"Assigned",team:1,order:undefined,services:[],tasks:1,done:1,unassigned:0,conflict:false}]});
 assert.equal(calls(),1);
});
test("revoke during read and on subsequent direct request",async()=>{
 const {server,calls}=setup();
 let active=true;
 server.lookup=async()=>{const record={user,grant:active?grant:null};active=false;return record;};
 assert.equal(await staffToday(session,server,now),null);
 assert.equal(await staffToday(session,server,now),null);
 assert.equal(calls(),1);
});
test("wrong projection or empty first page stays unavailable",async()=>{
 const {server}=setup();
 for(const delta of [{workspaceId:"other"},{brandId:9},{day:"2026-06-15"},{visits:[]}]){
  const result=await staffToday(session,{...server,coloradoToday:async day=>({...await server.coloradoToday(day)!,...delta} as NonNullable<Awaited<ReturnType<Server["coloradoToday"]>>>)},now);
  assert.deepEqual(result,{state:"unavailable"});
 }
});
test("missing or unverified source and invalid brand never call the provider",async()=>{
 const {server,calls}=setup();
 for(const delta of [{verified:false},{brandId:0},{brandId:NaN},{workspaceId:"other"}]){
  const binding={...server.binding!,...delta};
  assert.deepEqual(await staffToday(session,{...server,binding},now),{state:"unavailable"});
 }
 assert.equal(calls(),0);
 assert.deepEqual(await staffToday(session,{...server,coloradoToday:async()=>{throw Error("offline");}},now),{state:"unavailable"});
});
test("no usable structured region produces no staff result or misleading zero",async()=>{
 const {server}=setup();
 for(const location of [null,{}, {address:"Denver CO"}, {region:"CA"}]){
  const result=await staffToday(session,{...server,coloradoToday:async day=>{
   const {visits}=await readHubOwnerSchedule({from:day,through:day,token:"fixture",brandId:7,coloradoOnly:true,
    fetcher:async()=>Response.json({data:[{orderId:1,brandId:7,status:"complete",location,
     tasks:[{taskId:1,taskStatus:"done",teamMemberId:1,shoot:day+"T09:00"}]}],nextOffset:null})});
   return {workspaceId:"example",brandId:7,market:"CO",day,visits};
  }},now);
  assert.deepEqual(result,{state:"unavailable"});
 }
});

test("mixed coverage, same-time conflicts and current service evidence stay visit-specific",async()=>{
 const day="2026-06-16";
 const task={type:"product",productId:261094,teamMemberId:7,taskStatus:"done",shoot:day+"T09:00"};
 const order={brandId:7,status:"complete",location:{region:"CO",address:"Test"}};
 const {visits}=await readHubOwnerSchedule({from:day,through:day,brandId:7,token:"fixture",coloradoOnly:true,
   fetcher:async()=>Response.json({nextOffset:null,data:[
     {...order,orderId:51,tasks:[{...task,taskId:1},{...task,taskId:2,taskStatus:"undone",teamMemberId:null},
       {...task,taskId:3,type:"package",shoot:day+"T11:00"}]},
     {...order,orderId:52,tasks:[{...task,taskId:4}]},
     {...order,orderId:53,tasks:[{...task,taskId:5,taskStatus:"cancelled"}]}
   ]})});
 const rows=appointmentRows(visits);
 assert.equal(rows.length,3);
 assert.deepEqual(rows.map(v=>v.conflict),[true,true,false]);
 assert.deepEqual(rows.map(v=>v.services),[["drone-photo"],["drone-photo"],[]]);
 assert.equal(rows[0].done,1);
 assert.equal(rows[0].unassigned,1);
 assert.equal(rows[0].tasks,2);
 assert.equal(appointmentRows(visits.slice(0,1))[0].coverage,"Check assignment");
 assert.equal(appointmentRows(visits,true)[0].order,51);
 assert.doesNotMatch(JSON.stringify(rows),/order|staffId|href|siteId/);
});
test("staff planning rejects historical, overly long and out-of-range requests before fetching",async()=>{
 const {server,calls}=setup();
 for(const [from,end] of [["2026-06-15","2026-06-17"],["2026-06-16","2026-07-17"],["2026-09-17","2026-09-18"]]){
   assert.equal((await staffToday(session,{...server,planning:{from,end}},now))?.state,"unavailable");
 }
 assert.equal(calls(),0);
 assert.equal((await staffToday(session,{...server,planning:{from:"2026-06-17",end:"2026-06-18"}},now))?.state,"unavailable");
 assert.equal(calls(),1);
});

import {siteUrl,clientUrl} from "../app/admin/operations-console/hub.ts";
test("Hub record links use distinct numeric keys and a fixed host",()=>{
 assert.equal(siteUrl(17),"https://heliosrealestatemedia.hd.pics/ux/studio/Sites/17/summary");
 assert.equal(clientUrl(23),"https://heliosrealestatemedia.hd.pics/ux/studio/Clients/23");
 for(const id of [0,-1,NaN,1.5,Number.MAX_SAFE_INTEGER+1]){
   assert.equal(siteUrl(id),undefined);
   assert.equal(clientUrl(id),undefined);
 }
 assert.equal(siteUrl(),undefined);
});

test("photographers follow each visit; duplicate tasks, cancelled and other-market assignments stay out",async()=>{
 const day="2026-06-16";
 const {visits}=await readHubOwnerSchedule({from:day,through:day,brandId:7,token:"test",coloradoOnly:true,
  fetcher:async()=>Response.json({nextOffset:null,data:["CO","CA"].map((region,i)=>({
   location:{region,address:"Sample"},orderId:i+1,brandId:7,status:"incomplete",
   tasks:[11,11,12,13,14,null].map((teamMemberId,j)=>({teamMemberId:i?15:teamMemberId,
    taskId:i*10+j+1,taskStatus:j===3?"cancelled":"undone",shoot:day+["T09:00","T09:00","T09:00","T09:00","T12:00","T14:00"][j]}))
  }))})});
 const rows=appointmentRows(visits,false,new Map([[11,"A"],[12,"B"],[13,"Cancelled"],[15,"Outside"]]));
 assert.deepEqual(rows.map(r=>r.photographers),[["A","B"],[null],[]]);
 assert.deepEqual(rows.map(r=>r.lines?.map(l=>l.assigned)),[["A","A","B"],["Assigned"],["Unassigned"]]);
 assert.deepEqual(rows.map(r=>r.coverage),["Assigned","Assigned","Unassigned"]);
 assert.doesNotMatch(JSON.stringify(rows),/staffIds|Cancelled|Outside|memberId/);
});

test("Hub labels stay attached to assignments and sort open first within the scoped visit",async()=>{
 const day="2026-06-16";
 const tasks=["Still photos - 1,000 sqft.","3D Tour","3D Tour","  ","Cancelled","Other visit"].map((productName,i)=>({
  productName,type:"product",productId:261094,taskId:i+1,teamMemberId:i+1,notes:"Private note",
  taskStatus:i===4?"cancelled":i===0?"done":"undone",shoot:day+(i===5?"T15:00":"T11:00")
 }));
 const order={orderId:2,brandId:7,status:"incomplete",location:{region:"CO"},tasks};
 const {visits}=await readHubOwnerSchedule({from:day,through:day,brandId:7,token:"fixture",coloradoOnly:true,
  fetcher:async()=>Response.json({nextOffset:null,data:[order,{...order,orderId:3,location:{region:"CA"},tasks:[{...tasks[0],taskId:99,productName:"Outside"}]}]})});
 for(const owner of [true,false]){
  const rows=appointmentRows(visits,owner,new Map([[1,"A"],[2,"B"],[3,"C"]]));
  assert.deepEqual(rows[0].lines?.map(t=>[t.label,t.assigned,t.done]),[
   ["3D Tour","B",false],["3D Tour","C",false],["Drone photo","Assigned",false],["Still photos - 1,000 sqft.","A",true]]);
  assert.equal(rows[1].summary,"Other visit");
  assert.doesNotMatch(JSON.stringify(rows),/Outside|Private note|Cancelled/);
 }
});
