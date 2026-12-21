import test from "node:test";
import assert from "node:assert/strict";
import {targets,updateStage,hour,urgency,editorStatus,type Stage} from "../app/admin/operations-console/deadlines.ts";
import {followDue} from "../app/admin/operations-console/delivery-policy.ts";
const now=Date.parse("2026-03-09T19:00Z");
function event(old:Stage|null,action:string,at="2026-03-07T19:00"){
 const form=new FormData();
 form.set("at",at);form.set("action",action);form.set("photos","on");form.set("video","on");
 return updateStage(old,form,"2026-03-07",now);
}
const stage=event(null,"wrap");
test("two elapsed deadlines across DST with staff-confirmed wrap, no inferred delivery",()=>{
 const [photo,video]=targets(stage,null);
 assert.equal(new Date(photo.due).toISOString(),"2026-03-08T14:00:00.000Z");
 assert.equal(video.due-stage.wrapped,48*hour);
 assert.equal(photo.actual,null);
 const released=event(stage,"photosAt","2026-03-07T20:30");
 assert.equal(targets(released,null)[1].actual,null);
 assert.throws(()=>event(released,"photosAt","2026-03-08T12:00"));
 assert.throws(()=>event(stage,"wrap"));
});
test("editor sent, confirmed and video released are independent events",()=>{
 assert.throws(()=>event(stage,"received"));
 const sent=event(stage,"sent","2026-03-07T20:00");
 assert.match(editorStatus(sent),/confirm receipt/);
 assert.throws(()=>event(sent,"received","2026-03-07T19:55"));
 const received=event(sent,"received","2026-03-07T20:10");
 assert.equal(editorStatus(received),"Receipt confirmed");
 assert.equal(received.videoAt,undefined);
 assert.throws(()=>event(stage,"videoAt","2026-03-12T10:00"));
 assert.throws(()=>event(stage,"videoAt","2026-03-08T02:00"));
});
test("12h applies to first contact only, preserving an explicit retry",()=>{
 const record={releasedAt:new Date(now),dueAt:new Date(now+24*hour),outcome:null,completedAt:null};
 assert.equal(followDue(record)?.getTime(),now+12*hour);
 assert.equal(followDue({...record,outcome:"Awaiting reply"}),record.dueAt);
 assert.equal(followDue({...record,completedAt:new Date(now+6*hour)}),record.dueAt);
 assert.match(urgency(now+hour,now),/Due soon/);
 assert.equal(urgency(now,now),"Due now");
 assert.match(urgency(now-1,now),/Overdue/);
});

import {defaults,deadline,parseRules,level} from "../app/admin/operations-console/rules.ts";
test("Mountain business hours pause across DST weekend, closed Monday and open Saturday",()=>{
 const fri=Date.parse("2026-03-06T23:30Z");
 const rules={...defaults,business:true,holidays:["2026-03-09"]};
 assert.equal(new Date(deadline(fri,"booking",rules)).toISOString(),"2026-03-10T14:30:00.000Z");
 assert.equal(new Date(deadline(fri,"booking",{...rules,days:[5,6]})).toISOString(),"2026-03-07T15:30:00.000Z");
 assert.equal(deadline(fri,"booking"),fri+hour);
});
test("photos only, rush selection, and a dynamic first follow-up",()=>{
 const f=new FormData();
 f.set("at","2026-03-07T19:00");f.set("action","wrap");f.set("photos","on");f.set("rush","on");
 const shoot=updateStage(null,f,"2026-03-07",now);
 const rules={...defaults,rushPhotos:2,follow:4};
 assert.deepEqual(targets(shoot,null,rules).map(x=>[x.label,x.due]),[["Photos",shoot.wrapped+2*hour]]);
 const record={releasedAt:new Date(now),dueAt:null,outcome:null,completedAt:null};
 assert.equal(+followDue(record,rules)!,now+4*hour);
});
test("warning, grace and in-console escalation respect exact thresholds",()=>{
 const r={...defaults,warning:15,grace:5,escalate:10};
 assert.deepEqual([-16,-15,0,5,6,15].map(n=>level(now,now+n*60000,r)),["Upcoming","Due soon","Due now","Due now","Overdue","Escalated"]);
 assert.equal(level(now,now+hour),"Overdue");
});
test("reject malformed policy, impossible holiday and slower rush timing",()=>{
 const form=new FormData();
 for(const [k,v] of Object.entries(defaults))if(!Array.isArray(v)&&typeof v!=="boolean")form.set(k,String(v));
 form.set("day","1");
 assert.equal(parseRules(form).photos,12);
 for(const [k,v] of [["booking","NaN"],["holidays","2027-02-29"],["rushPhotos","13"],["day","9"],["end","08:00"]]){
  const old=form.get(k);form.set(k,v);assert.throws(()=>parseRules(form));form.set(k,String(old??""));
 }
});

import {orderWindow} from "./operations-window.ts";
const line={taskId:1,type:"product",productId:261096,time:120,shoot:"2026-12-02T12:00:00",teamMemberId:1,taskStatus:"undone"};
test("single photo visit starts at the booked end regardless of task completion",()=>{
 for(const taskStatus of ["done","undone"]){
  const w=orderWindow([{...line,taskStatus},{...line,taskId:2,productId:261099,taskStatus:"cancelled"}]);
  assert.equal(w.end,Date.parse("2026-12-02T21:00:00Z"));
  assert.equal(w.photos,true);assert.equal(w.video,false);
  assert.equal(targets({...w,wrapped:w.end!},null)[0].due,Date.parse("2026-12-03T09:00:00Z"));
 }
});
test("mixed visit respects actual task minutes and rush applies only to photos",()=>{
 const w=orderWindow([line,{...line,productId:261099,taskId:2,time:55},{...line,productId:273904,taskId:3,time:0,shoot:null}]);
 assert.equal(w.end,Date.parse("2026-12-02T21:55:00Z"));
 assert.deepEqual(targets({...w,wrapped:w.end!},null,{...defaults,rushPhotos:3,rushVideo:6}).map(x=>x.due-w.end!),[3*hour,48*hour]);
});
test("ambiguous inputs require review and never fabricate a deadline",()=>{
 for(const v of [{time:undefined},{time:-5},{time:0},{productId:123},{shoot:null},{taskStatus:"cancelled"}])assert.equal(orderWindow([{...line,...v}]).end,null);
 for(const v of [{teamMemberId:2},{shoot:"2026-12-02T18:00"},{taskId:1}])assert.equal(orderWindow([line,{...line,taskId:2,...v}]).end,null);
});
test("unscheduled fulfillment lines preserve rush without extending the booked window",()=>{
 const shoot="2026-12-02T14:45:00";
 const visit=[{...line,shoot,time:120},{...line,shoot,taskId:2,productId:261099,time:123}];
 for(const time of [undefined,null,0,15]){
  const extras=[262048,273904,401887].map((productId,i)=>({...line,taskId:i+3,productId,shoot:null,time}));
  const w=orderWindow([...visit,...extras]);
  assert.equal(w.end,Date.parse("2026-12-03T01:48:00Z"));
  assert.equal(w.minutes,243);
  assert.deepEqual([w.photos,w.video,w.rushPhoto],[true,true,true]);
  assert.deepEqual(targets({...w,wrapped:w.end!},null).map(x=>x.due-w.end!),[12*hour,48*hour]);
 }
 for(const extra of [{shoot:null,time:20},{shoot,time:null},{shoot:null,productId:999999}]){
  assert.equal(orderWindow([...visit,{...line,taskId:3,...extra}]).end,null);
 }
});
