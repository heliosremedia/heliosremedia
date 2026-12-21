import test from "node:test";
import assert from "node:assert/strict";
import {change,missing,localTime,type RecordState} from "../app/admin/operations-console/delivery-policy.ts";
const now=new Date("2026-03-07T20:00:00Z"),day="2026-03-06";
const form=(action:string,entries:Record<string,string[]>={})=>{
 const f=new FormData();f.set("action",action);
 for(const [k,a] of Object.entries(entries))for(const v of a)f.append(k,v);
 return f;
};
const lines={promised:["Photos","Video"],released:["Photos"]};
const final={...lines,released:lines.promised,release:["2026-03-07T09:00"],attest:["yes"]};
const empty={revision:1,dueAt:null,releasedAt:null,completedAt:null,outcome:null,issues:[],...lines};
const run=(old:RecordState|null,f:FormData)=>change(old,f,day,now,"operator");
test("partial release lists the exact gap and never schedules contact",()=>{
 assert.deepEqual(missing(empty),["Video"]);
 assert.equal("dueAt" in run(null,form("save",lines)),false);
 assert.throws(()=>run(empty,form("release",{...final,...lines})));
 assert.throws(()=>run(null,form("release",{...final,attest:[]})));
 assert.throws(()=>run(null,form("release",{...final,promised:[],released:[]})));
});
test("Saturday attestation starts one elapsed 12-hour clock across spring DST",()=>{
 const r=run(empty,form("release",final));
 assert.ok("dueAt" in r&&"confirmedAt" in r);
 assert.equal(r.confirmedAt,now);
 assert.equal(r.confirmedBy,"operator");
 assert.equal(r.releasedAt?.toISOString(),"2026-03-07T16:00:00.000Z");
 assert.equal(r.dueAt?.toISOString(),"2026-03-08T04:00:00.000Z");
});
test("future, pre-shoot, skipped and ambiguous local clocks are rejected",()=>{
 for(const release of ["2026-03-07T14:00","2026-03-05T23:00","bogus"])
  assert.throws(()=>run(empty,form("release",{...final,release:[release]})));
 for(const t of ["2026-03-08T02:10","2026-11-01T01:30"])assert.throws(()=>localTime(t));
});
test("retry, partial replay, correction, reschedule and completion preserve release",()=>{
 const r={...empty,...run(empty,form("release",final))} as RecordState;
 assert.throws(()=>run(r,form("release",final)));
 assert.throws(()=>run(r,form("save",lines)));
 const disputed={...r,issues:["Video"]};
 assert.deepEqual(missing(disputed),["Video"]);
 assert.throws(()=>run(disputed,form("complete")));
 assert.deepEqual(run(disputed,form("issues")),{issues:[]});
 assert.throws(()=>run(r,form("wait",{next:["2026-03-07T06:00"]})));
 const wait=run(r,form("wait",{next:["2026-03-09T10:00"]}));
 assert.equal("releasedAt" in wait,false);
 const done={...r,...run(r,form("complete"))} as RecordState;
 assert.throws(()=>run(done,form("complete")));
 assert.throws(()=>run(done,form("release",final)));
});
test("direct final release, corrections and resolved gaps keep one original due date",()=>{
 const confirm=form("confirm",{release:final.release,attest:["yes"]});
 const released={...empty,...run(null,confirm)} as RecordState;
 assert.equal(released.dueAt?.toISOString(),"2026-03-08T04:00:00.000Z");
 assert.throws(()=>run(released,confirm));
 const flag=form("flag",{part:["Video"]});
 const gap={...released,...run(released,flag)} as RecordState;
 assert.deepEqual(missing(gap),["Video"]);
 assert.throws(()=>run(gap,form("complete")));
 const resolve=form("",{resolved:["Video"]});
 const fixed={...gap,...run(gap,resolve)} as RecordState;
 assert.deepEqual(missing(fixed),[]);
 assert.equal(fixed.dueAt,released.dueAt);
 assert.throws(()=>run(empty,confirm));
 assert.throws(()=>run(null,form("confirm",{release:final.release})));
 assert.throws(()=>run(null,form("flag",{part:["bad"]})));
 assert.deepEqual({...empty,...run(empty,resolve)}.released,lines.promised);
});
