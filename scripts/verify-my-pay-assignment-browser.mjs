/** Paired local Studio and Uploader QA: all actors, assignments and rates are synthetic.
 * Requires Node 24+, Playwright/Chromium and PAY_UPLOADER_CHECKOUT pointing to Uploader draft.
 * Only the test server listens on a loopback port. All service fetches use in-process mocks.
 */
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {mkdir,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
import {handleStudioPay} from '../lib/studio-team-pay-review.ts';
import {createStudioPayBridge,UPLOADER_PAY_BRIDGE} from '../lib/studio-team-pay-bridge.ts';
import {studioTeamPaySchedule} from '../lib/team-pay-schedule-service.ts';
import {readHubPayWeek} from '../lib/team-pay-schedule-reader.ts';

const require=createRequire(import.meta.url);
const {chromium}=require('playwright');
const uploader=process.env.PAY_UPLOADER_CHECKOUT;
assert.ok(uploader,'Set PAY_UPLOADER_CHECKOUT to the Uploader candidate checkout.');
const {makeTeamPayRouter}=await import(pathToFileURL(resolve(uploader,'lib/team-pay/server/team-pay-router.mjs')));
const owner={id:'fixture-owner',role:'OWNER',email:'owner@example.test'};
const admin={id:'fixture-admin',role:'ADMIN',email:'admin@example.test'};
const memberId='12345678-0000-0000-0000-000000000001';
const ownerMemberId='12345678-0000-0000-0000-000000000002';
const photographerId=111222,ownerStaffId=333444;
const now=new Date('2027-01-05T18:00:00Z');
const clock=()=>now;
const teamMap=JSON.stringify({[memberId]:photographerId});
const secret='fixture-only-pairing-secret-'.repeat(3);
const studioPreview='https://heliosremedia-fixture-helios-real-estate-media.vercel.app';
const uploaderPreview='https://helios-upload-portal-fixture-helios-real-estate-media.vercel.app';
const env={VERCEL_ENV:'preview',TEAM_PAY_LIVE_ENABLED:'true',TEAM_PAY_ACTIVATION_WEEK:'2026-12-21',
 TEAM_PAY_WRITES_ENABLED:'false',TEAM_PAY_RATE_CARDS_ENABLED:'true',TEAM_PAY_HUB_SUGGESTIONS_ENABLED:'true',
 TEAM_PAY_OWNER_USER_ID:owner.id,TEAM_PAY_HD_OWNER_STAFF_ID:String(ownerStaffId),TEAM_PAY_BRIDGE_SECRET:secret,
 TEAM_PAY_SCHEDULE_SOURCE:'studio',TEAM_PAY_STUDIO_SCHED_ENABLED:'true',TEAM_PAY_STUDIO_PREVIEW_ORIGIN:studioPreview,
 TEAM_PAY_UPLOADER_PREVIEW_ORIGIN:uploaderPreview,PORTAL_TEAM_HDPH_STAFF_MAP:teamMap,PORTAL_TEAM_HDPH_TIME_ZONE:'America/Denver',
 TEAM_PAY_WORKSPACE_ID:'fixture-workspace',HDPH_SUMMARY_WORKSPACE_ID:'fixture-workspace',HDPH_SUMMARY_BRAND_ID:'987',
 HDPH_V3_TOKEN:'fixture-no-production-token'};
const week='2026-12-28',closed='2026-12-21';
const cards=[
 {effectiveOn:'2027-01-01',revision:2,tier:3,rates:{basic:15200,pro:23000,luxe:35000,split_photo:19000,split_video:21000,drone_only:7500}},
 {effectiveOn:'2026-12-01',revision:1,tier:2,rates:{basic:12000,pro:18000,luxe:27500,split_photo:13000,split_video:15000}},
];
const approved={memberId,weekStart:closed,status:'approved',revision:7,ready:true,lines:[
 {date:'2026-12-22',label:'Protected approved pay',kind:'pro',serviceRef:'81:1',cents:18100}]};
let writes=0,requestCount=0;
const store={enrolledMembers:async({memberIds})=>memberIds.includes(memberId)?[{memberId,name:'Fixture photographer'}]:[],
 getWeek:async (id,w)=>id===memberId&&w===closed?approved:null,ratesForWeek:async()=>cards,
 saveDraft:async()=>{writes++;throw Error('No pay updates in this fixture.');},
 approveWeek:async()=>{writes++;throw Error('No pay approvals in this fixture.');},
};
const tasks=(orderId,parent,slot,members,extras=[])=>{
 let taskId=orderId*100;
 const t=(productId,teamMemberId,parentTaskId,shoot,type='product')=>({taskId:++taskId,productId,parentTaskId,teamMemberId,shoot,type,taskStatus:'done'});
 const wrapper=t(parent,ownerStaffId,null,null,'package');
 return [wrapper,...members.map(([p,s])=>t(p,s,wrapper.taskId,slot)),...extras.map(([p,s])=>t(p,s,null,slot))];
};
const order=(id,address,t,brandId=987)=>({orderId:id,brandId,status:'complete',siteId:id+1000,location:{address,city:'Fixture City'},tasks:t,
  clientName:'PRIVATE CUSTOMER CANARY',created:'2026-12-01T10:00:00-07:00'});
const privateUnexpected='OTHER PHOTOGRAPHER ADDRESS';
const orders=[
 order(91,'Pro split before new card',tasks(91,261091,'2026-12-30T09:30:00',[[261096,ownerStaffId],[261099,photographerId]])),
 order(92,'Pro split after new card',tasks(92,271118,'2027-01-01T09:30:00',[[261096,ownerStaffId],[261099,photographerId],[314650,photographerId],[261098,photographerId]])),
 order(93,'Luxe photo split',tasks(93,261092,'2027-01-02T08:30:00',[[261128,photographerId],[273318,ownerStaffId]])),
 order(94,'Full Pro package',tasks(94,314606,'2027-01-02T09:30:00',[[261128,photographerId],[261099,photographerId],[261097,photographerId]])),
 order(95,'Separate drone and unrated twilight',tasks(95,314557,'2027-01-02T13:30:00',[[264438,photographerId]],[[262077,photographerId],[264345,photographerId]])),
 order(96,'Unknown package needs review',tasks(96,998877,'2027-01-02T15:30:00',[[261096,photographerId]])),
 order(97,privateUnexpected,tasks(97,261091,'2027-01-02T16:30:00',[[261096,ownerStaffId],[261099,ownerStaffId]])),
 order(98,'OTHER BRAND CANARY',tasks(98,261091,'2027-01-02T17:30:00',[[261096,photographerId],[261099,photographerId]]),998),
];
const provider=async(url,init)=>{
 assert.equal(url,'https://api.hd.pics/order-views/search');
 assert.equal(init.headers['hd-token'],env.HDPH_V3_TOKEN);
 const query=JSON.parse(init.body);
 assert.deepEqual(query.users,[photographerId]);
 assert.ok([week,closed].includes(query.shootDateFrom));
 requestCount++;
 return Response.json({data:query.shootDateFrom===week?orders:[]});
};
const uploaderFetch=async(url,init)=>{
 assert.ok(url.startsWith(studioPreview), 'Only mock preview Studio may be called');
 return studioTeamPaySchedule(new Request(url,init),{env,clock,readWeek:params=>readHubPayWeek({...params,fetcher:provider})});
};
const uploaderRoute=makeTeamPayRouter({env,clock,identity:async()=>null,openStore:async()=>store,fetcher:uploaderFetch,
 adminLookup:async()=>[owner,admin]});
const studioFetch=async (url,init)=>{
 assert.equal(url,uploaderPreview+new URL(UPLOADER_PAY_BRIDGE).pathname);
 const headers=new Headers();
 let status=200,body;
 const out={setHeader(k,v){headers.set(k,v);},status(code){status=code;return this;},end(value){body=value;return this;}};
 const request={method:init.method,body:init.body,headers:Object.fromEntries(new Headers(init.headers))};
 assert.ok(await uploaderRoute(request,out,new URL(url)));
 return new Response(body,{status,headers});
};
const bridge=createStudioPayBridge({env,clock:()=>+now,secret,fetcher:studioFetch});
const webRoot=resolve(process.env.PAY_STUDIO_PUBLIC||'public');
const server=createServer(async(req,out)=>{
 const url=new URL(req.url,'http://127.0.0.1:'+server.address().port);
 if(['/fonts/','/brand/'].some(p=>url.pathname.startsWith(p))&&/^\/(?:fonts|brand)\/[a-z0-9-]+\.(?:otf|ttf|woff2|png|svg)$/i.test(url.pathname)){
  try{
   const bytes=await readFile(resolve(webRoot,url.pathname.slice(1)));
   out.setHeader('Content-Type',url.pathname.endsWith('.png')?'image/png':url.pathname.endsWith('.svg')?'image/svg+xml':url.pathname.endsWith('.woff2')?'font/woff2':url.pathname.endsWith('.otf')?'font/otf':'font/ttf');
   out.end(bytes);return;
  }catch{}
 }
 if(url.pathname==='/login'){out.setHeader('Content-Type','text/html; charset=utf-8');out.end('<h1>Fixture login required</h1>');return;}
 if(url.pathname==='/favicon.ico'){out.statusCode=204;out.end();return;}
 if(url.pathname!=='/admin/team-pay'){out.statusCode=404;out.end();return;}
 if(req.method!=='GET'){out.statusCode=405;out.end();return;}
 const cookie=String(req.headers.cookie??'');
 const who=cookie.includes('qa-role=owner')?owner:cookie.includes('qa-role=admin')?admin:null;
 const res=await handleStudioPay(new Request(url),{bridge,clock,writesEnabled:true,rateCardsEnabled:true,
 activationWeek:env.TEAM_PAY_ACTIVATION_WEEK,readActor:async()=>who?{userId:who.id,role:who.role,email:who.email}:null});
 out.statusCode=res.status;for(const [k,v] of res.headers)out.setHeader(k,v);
 out.end(await res.text());
});
server.listen(0,'127.0.0.1');
await once(server,'listening');
const base='http://127.0.0.1:'+server.address().port;
const path=(w=week,mid=memberId)=>'/admin/team-pay?week='+w+'&memberId='+mid;
const output=resolve(process.env.PAY_BROWSER_OUTPUT||'.my-pay-browser');
await mkdir(output,{recursive:true});
const browser=await chromium.launch(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? {executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH} : {});
try{
 for(const [width,label] of [[1280,'desktop'],[390,'mobile'],[320,'compact']]){
  for(const colorScheme of ['light','dark']){
   const context=await browser.newContext({viewport:{width,height:920},colorScheme});
   await context.addCookies([{name:'qa-role',value:'owner',url:base}]);
   const page=await context.newPage(),errors=[];
   page.on('pageerror',error=>errors.push(error.message));
   await page.goto(base+path());
   await page.getByRole('link',{name:'Load assignments'}).click();
   const list=page.locator('#assigned-visits');
   await list.getByRole('heading',{name:'HDPhotoHub assignments'}).waitFor();
   assert.ok(await page.evaluate(()=>document.querySelector('#assigned-visits').getBoundingClientRect().top >= document.querySelector('.studio-top').getBoundingClientRect().bottom),'sticky header must not cover the assignment destination');
   const contents=await list.innerText();
   assert.match(contents,/Pro split before new card[\s\S]*Split video · \$150\.00/);
   assert.match(contents,/Pro split after new card[\s\S]*Split video · \$210\.00/);
   assert.match(contents,/Luxe photo split[\s\S]*Split photo · \$190\.00/);
   assert.match(contents,/Full Pro package[\s\S]*Pro · \$230\.00/);
   assert.match(contents,/Separate drone and unrated twilight[\s\S]*Base · \$152\.00[\s\S]*Drone only · \$75\.00[\s\S]*Real twilight · Rate needs review/);
   assert.match(contents,/Unknown package needs review[\s\S]*Unmapped package or unlinked task/);
   assert.doesNotMatch(contents,/PRIVATE CUSTOMER|OTHER PHOTOGRAPHER ADDRESS|OTHER BRAND CANARY|9102|9202|9303/);
   assert.equal((contents.match(/Drone only/g)||[]).length,1,'bundled drone must not yield another rate');
   assert.equal(await page.getByRole('group',{name:'Team Pay tools',includeHidden:true}).count(),1);
   await page.evaluate(()=>document.fonts.ready);
   assert.equal(await page.locator('html').getAttribute('data-pay-theme'),colorScheme==='dark'?'night':'day');
   async function select(name){
    await page.getByRole('button',{name:/^Appearance:/}).click();
    await page.getByRole('menuitemradio',{name,exact:true}).click();
   }
   await select('Night');
   assert.equal(await page.locator('html').getAttribute('data-pay-theme'),'night');
   if(label!=='compact')await list.screenshot({path:resolve(output,label+'-night-assignments.png'),animations:'disabled'});
   await select('Day');
   assert.equal(await page.locator('html').getAttribute('data-pay-theme'),'day');
   if(label!=='compact')await list.screenshot({path:resolve(output,label+'-day-assignments.png'),animations:'disabled'});
   await select('System');
   assert.equal(await page.locator('html').getAttribute('data-pay-theme'),colorScheme==='dark'?'night':'day');
   await page.getByRole('link',{name:'Prefill a review draft'}).click();
   const form=page.locator('#edit-pay-draft');
   await form.getByRole('heading',{name:'Prepare a weekly draft'}).waitFor();
   assert.ok(await page.evaluate(()=>document.querySelector('#edit-pay-draft').getBoundingClientRect().top >= document.querySelector('.studio-top').getBoundingClientRect().bottom),'sticky header must not cover the draft destination');
   assert.deepEqual(await form.locator('select').evaluateAll(items=>items.map(i=>i.value).filter(Boolean)),
    ['split_video','split_video','split_photo','pro','basic','drone_only','real_twilight']);
   assert.ok((await form.locator('input[name$="_amount"]').evaluateAll(items=>items.map(i=>i.value))).every(v=>v===''));
   assert.equal(await form.getByRole('button',{name:'Save weekly draft'}).count(),1);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   if(label==='mobile'&&colorScheme==='light')await page.screenshot({path:resolve(output,'mobile-day-prefill.png'),animations:'disabled'});
   await page.goto(base+path(closed)+'&source=1&prefill=1');
   assert.match(await page.locator('main').innerText(),/Protected approved pay[\s\S]*\$181\.00/);
   assert.equal(await page.getByRole('link',{name:'Prefill a review draft'}).count(),0);
   assert.equal(await page.getByRole('button',{name:'Save weekly draft'}).count(),0);
   assert.deepEqual(errors,[]);
   await context.close();
  }
 }
 const noCookie=await browser.newContext();
 const anon=await noCookie.newPage();
 await anon.goto(base+path()+'&source=1');
 assert.match(anon.url(),/\/login\?next=/);
 assert.match(await anon.locator('h1').innerText(),/Fixture login required/);
 await noCookie.addCookies([{name:'qa-role',value:'admin',url:base}]);
 await anon.goto(base+path()+'&source=1&prefill=1');
 assert.equal(await anon.getByRole('group',{name:'Team Pay tools',includeHidden:true}).count(),0);
 assert.doesNotMatch(await anon.locator('#assigned-visits').innerText(),/Split video|\$210\.00/);
 assert.equal(await anon.getByRole('link',{name:'Prefill a review draft'}).count(),0);
 await noCookie.addCookies([{name:'qa-role',value:'owner',url:base}]);
 const bad=await anon.goto(base+path(week,ownerMemberId)+'&source=1');
 assert.equal(bad.status(),404);
 assert.equal(writes,0);
 assert.ok(requestCount>0);
 console.log('PASS 6 paired browser viewport/theme combinations, signed read-only source, owner-only prefill, x-staff/brand isolation, Jan 1 rates, approved history and no writes.');
}finally{
 await browser.close();
 await new Promise(resolve=>server.close(resolve));
}
