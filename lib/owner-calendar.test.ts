import assert from "node:assert/strict";
import test from "node:test";
import {readHubOwnerSchedule} from "./team-pay-schedule-reader.ts";
import {localDay,period} from "../app/admin/operations-console/period.ts";

const day="2026-06-16";
function order(id:number,region?:string,brandId=8){
  return {orderId:id,brandId,status:"incomplete",location:{region,address:"Example "+id},
    tasks:[{taskId:id,taskStatus:"undone",shoot:day+"T10:00",teamMemberId:null}]};
}
test("Owner qualification rejects unverified location, brand and duplicate visits, never paginates",async()=>{
  let calls=0;
  const valid=order(1,"CO");
  const data=[valid,valid,order(2,"CA"),order(3),order(4,"CO",9),order(5,"Colorado"),
    {...order(6,"CO"),status:"cancelled"}];
  const result=await readHubOwnerSchedule({token:"example",brandId:8,from:day,through:day,coloradoOnly:true,
    fetcher:async(_,init)=>{
      assert.equal(++calls,1);
      assert.deepEqual(JSON.parse(String(init?.body)),{shootDateFrom:day,shootDateTo:day,quantity:25,offset:0,sort:"orderdate"});
      return Response.json({data,nextOffset:7});
    }});
  assert.equal(result.state,"partial");
  assert.deepEqual(result.visits.map(v=>[v.property,v.cancelled,v.uncovered]),[["Example 1",false,true],["Example 6",true,false]]);
});
test("Original Owner schedule keeps its brand-wide contract",async()=>{
  const result=await readHubOwnerSchedule({token:"example",brandId:8,from:day,through:day,
    fetcher:async()=>Response.json({data:[order(1,"CA"),order(2)],nextOffset:null})});
  assert.equal(result.state,"ready");
  assert.equal(result.visits.length,2);
});
test("Mountain day and bounded periods",()=>{
  assert.equal(localDay(new Date("2026-06-01T05:59Z"),"America/Denver"),"2026-05-31");
  assert.equal(localDay(new Date("2026-01-01T06:59Z"),"America/Denver"),"2025-12-31");
  assert.equal(period("month",day,day)?.prev,"2026-05-01");
  assert.equal(period("week",day,day)?.start,"2026-06-15");
  assert.equal(period("day","2026-02-31",day),null);
  assert.equal(period("day","2026-06-17",day),null);
});
