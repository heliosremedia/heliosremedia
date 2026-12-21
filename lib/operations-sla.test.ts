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
