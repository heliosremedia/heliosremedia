import test from 'node:test';
import assert from 'node:assert/strict';
import {suggestVisitPay,type HubTask} from './team-pay-assignment-suggestions.ts';
import {CAPTURE_PACKAGES} from './team-pay-assignment-catalog.ts';
const owner=11,austin=22,other=33;
const visit='2026-11-17T10:00:00';
const parent=(productId:number,taskId=1):HubTask=>({type:'package',taskId,productId,parentTaskId:0,teamMemberId:owner,shoot:null,done:true});
const task=(taskId:number,productId:number,teamMemberId:number,parentTaskId=1,shoot:string|null=visit):HubTask=>({type:'product',taskId,productId,parentTaskId,teamMemberId,shoot,done:true});
const suggest=(tasks:HubTask[],id=austin)=>suggestVisitPay(tasks,tasks.filter(t=>t.teamMemberId===id&&t.shoot===visit).map(t=>t.taskId),id,owner);
const kind=(tasks:HubTask[])=>suggest(tasks).suggestions.map(t=>t.kind);

test('the canonical 21 Base, Pro and Luxe packages have exact photo/film component IDs',()=>{
 const records=Object.values(CAPTURE_PACKAGES).filter(v=>v!==undefined);
 assert.equal(records.length,21);
 assert.deepEqual(['basic','pro','luxe'].map(kind=>records.filter(p=>p.kind===kind).length),[9,9,3]);
 assert.ok(records.every(p=>p.includes.includes(p.photo)));
 assert.ok(records.filter(p=>p.kind!=='basic').every(p=>p.film&&p.includes.includes(p.film)));
});

test('Pro video-only split ignores the parent assignment and the owner is never suggested pay',()=>{
 const tasks=[parent(271118),task(2,261096,owner),task(3,261099,austin),task(4,314650,austin),task(5,261098,austin)];
 assert.deepEqual(suggest(tasks),{suggestions:[{kind:'split_video',taskId:3,relatedTaskIds:[3]}],review:[]});
 assert.deepEqual(suggest(tasks,owner),{suggestions:[],review:[]});
});
test('Luxe photo split returns no unpublished bundle add-on rate and does not reveal photographer identities',()=>{
 const tasks=[parent(261092),task(2,261128,austin),task(3,273318,owner),task(4,317529,austin)];
 assert.deepEqual(suggest(tasks),{suggestions:[{kind:'split_photo',taskId:2,relatedTaskIds:[2]}],review:['unmapped_work']});
});
test('Austin owning both core Pro tasks returns exactly one package, not a package plus roles or bundled specialties',()=>{
 const tasks=[parent(314606),task(2,261128,austin),task(3,261099,austin),task(4,261097,austin),task(5,261098,austin)];
 assert.deepEqual(suggest(tasks),{suggestions:[{kind:'pro',taskId:2,relatedTaskIds:[2,3,4,5]}],review:[]});
});
test('Base, solo Luxe, supported standalone services, and independently booked outside-package add-ons',()=>{
 assert.deepEqual(kind([parent(314557),task(2,264438,austin)]),['basic']);
 assert.deepEqual(kind([parent(261092),task(2,261128,austin),task(3,273318,austin)]),['luxe']);
 assert.deepEqual(kind([task(2,261128,austin,0),task(3,273318,austin,0),task(4,264345,austin,0),
  task(5,261098,austin,0),task(6,262077,austin,0)]),['photos_only','video_only','real_twilight','zillow_3d','drone_only']);
 assert.deepEqual(kind([parent(314557),task(2,264438,austin),task(4,264345,austin,0)]),['basic','real_twilight']);
});
test('unclear ownership, replacement cores, multiple packages and different appointment times do not get a full rate guessed',()=>{
 for(const tasks of [[parent(261091),task(2,261096,austin)], [parent(261091),task(2,261096,austin),task(3,261099,0)],
   [parent(261091),task(2,261096,austin),task(3,261099,owner,1,'2026-11-18T10:00:00')],
   [parent(261091),task(2,261096,austin),task(3,261099,austin),task(4,261099,other)],
   [parent(261091),task(2,261096,austin),task(3,261099,austin),task(5,261128,other)],
   [parent(261091),task(2,261096,austin),task(3,261099,austin),parent(314606,10)]]){
  const report=suggest(tasks);
  assert.deepEqual(report.suggestions,[]);
  assert.ok(report.review.length);
 }
});
test('unknown wrapper, orphan, replacement shoot and detached copies never auto-pay',()=>{
 assert.deepEqual(suggest([parent(999999),task(2,261096,austin)]),{suggestions:[],review:['unknown_package']});
 assert.deepEqual(suggest([task(2,261096,austin,999)]),{suggestions:[],review:['unknown_package']});
 assert.deepEqual(suggest([task(2,296147,austin,0)]),{suggestions:[],review:['unmapped_work']});
 const ambiguous=suggest([parent(314606),task(2,261128,austin),task(3,261099,austin),task(4,261099,austin,0)]);
 assert.deepEqual(ambiguous,{suggestions:[],review:['ambiguous_package']});
});
