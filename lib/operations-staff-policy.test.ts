import test from "node:test";
import assert from "node:assert/strict";
import {staffToday} from "./operations-staff-policy.ts";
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
 assert.deepEqual(await staffToday(session,server,now),{day:"2026-06-16",state:"partial",rows:[{minute:600,property:"Sample 0",coverage:"Assigned"}]});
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
