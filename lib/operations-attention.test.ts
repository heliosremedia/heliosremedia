import test from "node:test";
import assert from "node:assert/strict";
import {appointmentTime,compareAttention,priority} from "../app/admin/operations-console/attention.ts";
import {defaults} from "../app/admin/operations-console/rules.ts";

test("attention sorts deadlines, imminent assignments, blockers and upcoming work",()=>{
 const now=Date.UTC(2026,11,21),minute=60000;
 const overdue={due:now-minute},late={due:now-240*minute},soon={due:now+45*minute};
 const assignment={assignment:now+20*minute},blocker={urgent:true},later={due:now+1440*minute};
 assert.deepEqual([blocker,soon,later,overdue,assignment,late].sort((a,b)=>compareAttention(a,b,now)),[late,overdue,assignment,soon,blocker,later]);
 assert.equal(priority(soon,now,{...defaults,warning:30}),3);
 assert.equal(priority(overdue,now,{...defaults,grace:5}),1);
});
test("assignment times respect Mountain daylight saving and flag ambiguous times",()=>{
 assert.equal(appointmentTime("2026-12-21",540),Date.parse("2026-12-21T16:00Z"));
 assert.equal(appointmentTime("2026-06-21",540),Date.parse("2026-06-21T15:00Z"));
 assert.equal(appointmentTime("2026-11-01",90),undefined);
});
