import test from 'node:test';
import assert from 'node:assert/strict';
import {handleStudioPay,STUDIO_ORIGIN} from './studio-team-pay-review.ts';
import type {Actor,Bridge,RateCard} from './studio-team-pay-bridge.ts';
const owner:Actor={userId:'owner',role:'OWNER',email:'owner@example.test'};
const future:RateCard={revision:2,tier:3,effectiveOn:'2027-01-01',rates:{basic:17500,pro:22500}};
const current:RateCard={revision:1,tier:1,effectiveOn:'2026-11-23',rates:{basic:15000}};
const base='/admin/team-pay?view=rates&memberId=austin';
const path=base+'&export=pdf';
const clock=()=>new Date('2026-11-29T03:00:00Z');
function fixture(actor:Actor|null=owner){
 const actions:string[]=[];
 const bridge:Bridge=async(_,req)=>{actions.push(req.action);if(req.action==='photographer-preview-members')return {photographers:[{id:'austin',name:'Sample Photographer'}]};if(req.action==='rate-cards')return {cards:[future,current],legacyRates:{}};throw Error('Export may not write or contact anyone');};
 const get=(p:string)=>handleStudioPay(new Request(STUDIO_ORIGIN+p),{readActor:async()=>actor,bridge,clock,rateCardsEnabled:true,writesEnabled:true});
 return {get,actions};
}
test('download is on the read view and never exports an unsaved edit',async()=>{
 const f=fixture();
 assert.match(await (await f.get(base)).text(),/Download PDF<\/a>/);
 assert.doesNotMatch(await (await f.get(base+'&edit=1')).text(),/Download PDF<\/a>/);
 assert.match(await (await f.get(base)).text(),/export=pdf&amp;revision=2/);
});
test('downloads a private PDF pinned to the current or requested saved revision',async()=>{
 const f=fixture();
 for(const [query,file] of [['','2026-11-23-r1'],['&revision=2','2027-01-01-r2']]){
    const r=await f.get(path+query);assert.equal(r.status,200);
    assert.equal(r.headers.get('content-type'),'application/pdf');assert.equal(r.headers.get('cache-control'),'private, no-store');
    assert.match(r.headers.get('content-disposition')!,new RegExp('attachment; filename="Helios-Rate-Card-Sample-Photographer-'+file+'\\.pdf"'));
    const pdf=Buffer.from(await r.arrayBuffer());assert.equal(pdf.toString('ascii',0,5),'%PDF-');assert.match(pdf.toString('latin1'),/\/Type \/Pages\b[\s\S]*?\/Count 1\b/);
 }
 assert.deepEqual(f.actions,['photographer-preview-members','rate-cards','photographer-preview-members','rate-cards']);
 assert.equal((await f.get(path+'&revision=55')).status,404);assert.equal((await f.get(path+'&revision=0')).status,422);
 assert.equal((await f.get('/admin/team-pay?view=rates&export=pdf')).status,422);
});
test('a signed-out visitor or non-owner cannot get pay data from the PDF route',async()=>{
 const anon=fixture(null),admin=fixture({...owner,role:'ADMIN'});
 assert.equal((await anon.get(path)).status,303);assert.equal((await admin.get(path)).status,403);
 assert.deepEqual(anon.actions,[]);assert.deepEqual(admin.actions,[]);
});
