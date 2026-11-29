import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {handleStudioPay,STUDIO_ORIGIN} from './studio-team-pay-review.ts';
import {TeamPayBridgeError,type Actor,type Bridge,type RateCard} from './studio-team-pay-bridge.ts';
const owner:Actor={userId:'owner',role:'OWNER',email:'owner@example.test'};
const path='/admin/team-pay?view=rates';
const member={id:'synthetic',name:'Austin & Team'};
const future:RateCard={tier:1,revision:8,effectiveOn:'2027-01-04',rates:{basic:16000}};
const current:RateCard={tier:2,revision:7,effectiveOn:'2026-11-15',rates:{basic:15000,pro:17500}};
const clock=()=>new Date('2026-11-29T03:00:00Z');
function fixture(cards:RateCard[]=[],extraPeople=false){
 const calls:Parameters<Bridge>[1][]=[];
 const bridge:Bridge=async(_,req)=>{
  calls.push(req);
  if(req.action==='photographer-preview-members')return {photographers:[member,...(extraPeople?[{id:'another',name:'Another photographer'}]:[])]};
  if(req.action==='rate-cards')return {cards,legacyRates:{basic:15000,pro:17500}};
  if(req.action==='save-rate-card')return {card:{revision:req.expectedRevision+1,effectiveOn:req.effectiveOn,tier:req.tier,rates:req.rates}};
  throw Error('No other actions expected');
 };
 const opts={readActor:async()=>owner,bridge,clock,rateCardsEnabled:true,writesEnabled:true,activationWeek:'2026-11-30'};
 return {calls,opts,get:(p=path)=>handleStudioPay(new Request(STUDIO_ORIGIN+p),opts)};
}
test('one photographer opens directly to current legacy pay without implying a tier or writing anything',async()=>{
 const f=fixture(),r=await f.get(),html=await r.text();
 assert.equal(r.status,200);
 assert.match(html,/Austin &amp; Team/);
 assert.match(html,/Current tier<\/span><strong>Not assigned/);
 assert.match(html,/\$150<\/b>/);assert.match(html,/\$175<\/b>/);
 assert.match(html,/Edit rates/);assert.doesNotMatch(html,/method="post"|name="tier"/);
 assert.deepEqual(f.calls.map(c=>c.action),['photographer-preview-members','rate-cards']);
});
test('with multiple photographers do not read or infer a card before selection',async()=>{
 const f=fixture([],true),html=await (await f.get()).text();
 assert.match(html,/Choose a photographer/);assert.doesNotMatch(html,/Edit rates|Current rates/);
 assert.deepEqual(f.calls.map(c=>c.action),['photographer-preview-members']);
 assert.equal((await f.get(path+'&memberId=unknown')).status,404);
});
test('current rates do not display a scheduled revision as already active',async()=>{
 const h=await (await fixture([future,current]).get()).text();
 assert.match(h,/Current tier<\/span><strong>Tier 2/);assert.match(h,/Next scheduled: Tier 1/);
 assert.match(h,/\$150<\/b>/);assert.doesNotMatch(h,/\$160<\/b>/);
});
test('edit has exactly one selector and keeps CSP and draft revision protection',async()=>{
 const f=fixture([future,current]),r=await f.get(path+'&memberId=synthetic&edit=1'),html=await r.text();
 assert.equal((html.match(/<select[^>]+name="tier"/g)||[]).length,1);
 assert.match(html,/name="expectedRevision" value="8"/);
 assert.match(html,/name="confirmRateCard"/);
 assert.match(html,/This form starts with the latest scheduled rates/);
 assert.match(html,/name="effectiveOn"[^>]+min="2027-01-04"/);
 assert.equal(r.headers.get('referrer-policy'),'same-origin');
 for(const [,script] of html.matchAll(/<script>([\s\S]*?)<\/script>/g))assert.ok(r.headers.get('content-security-policy')!.includes(createHash('sha256').update(script).digest('base64')));
});
test('saving versioned rates still uses the existing owner write only, never a weekly mutation',async()=>{
 const f=fixture([future,current]);
 const body=new URLSearchParams({action:'save-rate-card',memberId:'synthetic',tier:'1',effectiveOn:'2027-01-11',expectedRevision:'8',confirmRateCard:'yes',rate_basic:'160'});
 const post=(origin:string,data:URLSearchParams)=>new Request(STUDIO_ORIGIN+'/admin/team-pay',{method:'POST',headers:{origin},body:data});
 assert.equal((await handleStudioPay(post('https://other.example',body),f.opts)).status,403);
 const duplicate=new URLSearchParams(body);duplicate.append('tier','3');
 assert.equal((await handleStudioPay(post(STUDIO_ORIGIN,duplicate),f.opts)).status,422);
 assert.equal(f.calls.length,0);
 const written=await handleStudioPay(post(STUDIO_ORIGIN,body),f.opts);
 assert.equal(written.status,303);
 assert.match(written.headers.get('location')!,/saved=rate-card/);
 assert.deepEqual(f.calls,[{action:'save-rate-card',memberId:'synthetic',expectedRevision:8,tier:1,effectiveOn:'2027-01-11',rates:{basic:16000}}]);
});
