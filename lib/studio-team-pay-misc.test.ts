import test from 'node:test';
import assert from 'node:assert/strict';
import {handleStudioPay,STUDIO_ORIGIN} from './studio-team-pay-review.ts';
import type {Actor,Bridge} from './studio-team-pay-bridge.ts';
const actor:Actor={role:'OWNER',userId:'owner',email:'test@example.test'};
const clock=()=>new Date('2026-11-29T03:00:00Z');
const path='/admin/team-pay?view=rates&memberId=other';
const opts={clock,readActor:async()=>actor,writesEnabled:true,rateCardsEnabled:true};
test('edit and read views show Misc without altering existing assignments',async()=>{
 const bridge:Bridge=async(_,req)=>req.action==='photographer-preview-members'?{photographers:[{id:'other',name:'Example'}]}:{cards:[],legacyRates:{basic:15000}};
 const get=(suffix='')=>handleStudioPay(new Request(STUDIO_ORIGIN+path+suffix),{...opts,bridge});
 assert.match(await (await get()).text(),/Misc is an optional default for one-off work/);
 const edit=await (await get('&edit=1')).text();
 assert.match(edit,/data-photo-rate="yes"><span>Misc<\/span>[\s\S]*?name="rate_miscellaneous"[^>]*value=""/);
});
test('saving optional Misc targets only the owner rate card write',async()=>{
 const calls:Parameters<Bridge>[1][]=[];
 const bridge:Bridge=async(_,req)=>{calls.push(req);if(req.action!=='save-rate-card')throw Error('wrong action');return {card:{effectiveOn:req.effectiveOn,revision:1,tier:req.tier,rates:req.rates}};};
 const r=await handleStudioPay(new Request(STUDIO_ORIGIN+'/admin/team-pay',{method:'POST',headers:{origin:STUDIO_ORIGIN},body:new URLSearchParams({action:'save-rate-card',memberId:'other',expectedRevision:'0',tier:'3',effectiveOn:'2027-01-01',confirmRateCard:'yes',rate_miscellaneous:'65.50'})}),{...opts,bridge});
 assert.equal(r.status,303);assert.equal(calls.length,1);const write=calls[0];assert.ok(write.action==='save-rate-card');assert.deepEqual(write.rates,{miscellaneous:6550});
});
