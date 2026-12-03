/** Responsive browser QA on real components with only synthetic leads and guests. */
import { build } from 'esbuild';
import fs from 'node:fs/promises';
import { createServer } from 'node:http';
import assert from 'node:assert/strict';
import postcss from 'postcss';
import tailwind from '@tailwindcss/postcss';
import { chromium } from 'playwright';

const output='.studio-appearance-qa';
await fs.mkdir(output,{recursive:true});
const compile=async path=>(await postcss([tailwind()]).process(await fs.readFile(path,'utf8'),{from:path})).css;
const styles=(await Promise.all(['app/globals.css','app/admin/studio-appearance.css'].map(compile))).join('\n');
const mocks={name:'synthetic-next-client-components',setup(builder){
 builder.onResolve({filter:/^next\/(?:link|image|navigation)$/},args=>({path:args.path,namespace:'mock'}));
 builder.onLoad({filter:/.*/,namespace:'mock'},args=>({
  contents:args.path.endsWith('image')?'import React from "react"; export default function Image({fill,sizes,...props}){return React.createElement("img",props)}':
    args.path.endsWith('navigation')?'export const usePathname=()=>location.pathname; export const useRouter=()=>({refresh(){},replace(){}});':
    'import React from "react"; export default function Link({children,...props}){return React.createElement("a",props,children)}',
  resolveDir:process.cwd(),
 }));
 builder.onLoad({filter:/\.css$/},()=>({contents:'',loader:'js'}));
}};
const built=await build({bundle:true,write:false,platform:'browser',jsx:'automatic',plugins:[mocks],stdin:{
 contents:'import React from "react"; import {createRoot} from "react-dom/client"; import Fixture from "./scripts/fixtures/studio-client-mobile"; createRoot(document.getElementById("root")).render(React.createElement(Fixture,{events:location.pathname==="/admin/events"}));',
 resolveDir:process.cwd(),loader:'tsx',
}});
const script=built.outputFiles[0].text;
const server=createServer(async(req,res)=>{
 const target=new URL(req.url,'http://localhost');
 if(target.pathname==='/fixture.js'){res.setHeader('content-type','text/javascript');res.end(script);return;}
 if(/^\/fonts\/(?:helios\.otf|heliosbold\.ttf|heliosbolditalic\.ttf|workspace-(?:display|body)\.woff2)$/.test(target.pathname)){
  try{res.end(await fs.readFile('public'+target.pathname));return;}catch{}
 }
 if(!['/admin/events','/admin/inquiries'].includes(target.pathname)){res.statusCode=404;res.end();return;}
 res.setHeader('content-type','text/html; charset=utf-8');
 res.end(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${styles}</style></head><body><div id="root"></div><script src="/fixture.js"></script></body></html>`);
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch();
try {
 const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true});
 const page=await context.newPage();
 const pageErrors=[]; page.on('pageerror',error=>pageErrors.push(error.message));
 const longName='Fixture Guest with a Long Name and Second Surname';
 const recipients=[
  {id:'fixture-guest-pending',response:'PENDING',displayName:longName,email:'fixture-long-invite-address-for-wrapping@example.test'},
  {id:'fixture-guest-yes',response:'YES',displayName:'Fixture Yes Guest',email:'fixture-yes@example.test'},
  {id:'fixture-guest-shared',source:'SHARED_LINK',response:'MAYBE',additionalGuests:1,displayName:'Fixture Shared Link Guest'},
 ];
 const event={
  id:'fixture-only-event',title:'Synthetic owner event',description:'Local browser fixture. No live email.',location:'Synthetic venue',
  startsAt:'2099-12-15T18:00:00.000Z',endsAt:null,timeZone:'UTC',status:'SCHEDULED',mode:'ALL',invitations:recipients,
  deliveries:[{id:'fixture-original-delivery',stage:'INITIAL',status:'COMPLETED',scheduledAt:'2026-11-28T19:30:00.000Z',
   messages:recipients.slice(0,2).map(guest=>({id:'fixture-message-'+guest.id,invitationId:guest.id,status:'SENT'}))}],
 };
 let requests=[];
 await context.route('**/api/admin/**',async route=>{
  const req=route.request(), {pathname}=new URL(req.url());
  requests.push([req.method(),pathname]);
  const respond=body=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(body)});
  if(pathname==='/api/admin/events'&&req.method()==='GET')return respond({events:[event],clients:[],groups:[]});
  if(pathname==='/api/admin/events/'+event.id&&req.method()==='GET')return respond({event});
  if(pathname==='/api/admin/events/'+event.id+'/resend'&&req.method()==='POST'){
   const actual=req.postDataJSON();
   assert.deepEqual({...actual,requestId:'placeholder'},{invitationId:recipients[0].id,recipientEmail:recipients[0].email,requestId:'placeholder',confirm:true});
   assert.match(actual.requestId,/^[0-9a-f-]{36}$/i);
   return respond({success:true,message:'Synthetic resend queued for this guest only.',event:{...event,deliveries:[...event.deliveries,{id:'fixture-resend',stage:'RESEND_'+recipients[0].id+'_'+actual.requestId,status:'SCHEDULED',scheduledAt:'2026-11-29T19:30:00.000Z',messages:[]}]}});
  }
  throw Error('Unexpected fixture network request '+req.method()+' '+pathname);
 });
 const assertNoOverflow=async()=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 const assertContained=async(inner,outer)=>{
  const a=await inner.boundingBox(), b=await outer.boundingBox();
  assert.ok(a&&b&&a.width>0&&a.x>=b.x-.5&&a.x+a.width<=b.x+b.width+.5,`Outside visible container: ${JSON.stringify([a,b])}`);
 };
 await page.goto(base+'/admin/inquiries');
 const results=page.getByRole('region',{name:'Inquiry results'});
 const row=results.getByRole('button',{name:/Fixture Client/});
 for(const width of [320,390,640,768,1024,1280,1440]){
  await page.setViewportSize({width,height:844});
  await assertNoOverflow();
  await assertContained(row.getByText('QUALIFIED',{exact:true}),results);
  assert.equal(await row.getByText('Photography and Cinematic Film',{exact:true}).isVisible(),width>=1280);
  assert.equal(await results.getByText('Status',{exact:true}).isVisible(),true);
 }
 for(const mode of ['day','night']){
  await page.setViewportSize({width:320,height:780});
  await page.locator('[data-studio-appearance]').evaluate((el,value)=>el.dataset.studioAppearance=value,mode);
  await row.click();
  const dialog=page.getByRole('dialog',{name:/Fixture Client/});
  const close=dialog.getByRole('button',{name:'Close inquiry'});
  await assertContained(dialog.getByRole('heading',{name:/Fixture Client/}),dialog);
  assert.ok((await close.boundingBox()).height>=44);
  await assertNoOverflow();
  await close.click();
  await dialog.waitFor({state:'hidden'});
  await results.screenshot({path:`${output}/inquiries-mobile-${mode}.png`,animations:'disabled'});
 }
 assert.deepEqual(requests,[],'Opening an inquiry never changes its status.');
 await page.goto(base+'/admin/events');
 await page.getByRole('button',{name:/Synthetic owner event/}).click();
 await page.getByRole('button',{name:'Expand guest responses'}).click();
 const guests=page.locator('#rsvp-guests');
 const recipient=guests.getByRole('listitem').filter({hasText:longName});
 const resend=recipient.getByRole('button',{name:/Resend invite to/});
 const status=recipient.getByText('Awaiting reply',{exact:true});
 for(const width of [320,390,640,1024,1440]){
  await page.setViewportSize({width,height:844});
  await assertNoOverflow();
  await assertContained(resend,recipient);
  await assertContained(status,recipient);
  assert.ok((await resend.boundingBox()).height>=44);
  if(width<640){
   const [nameRect,statusRect,resendRect]=await Promise.all([recipient.getByText(longName,{exact:true}).boundingBox(),status.boundingBox(),resend.boundingBox()]);
   assert.ok(resendRect.y>=nameRect.y+nameRect.height && resendRect.y>=statusRect.y+statusRect.height && resendRect.height>=44);
   const [search,response,guestBounds]=await Promise.all([guests.getByLabel('Find a guest').boundingBox(),guests.getByRole('combobox',{name:'Filter guest responses'}).boundingBox(),guests.boundingBox()]);
   assert.ok(search.width>=guestBounds.width-1 && response.width>=guestBounds.width-1 && response.y>search.y+search.height);
  }
  assert.equal(await guests.getByRole('listitem').filter({hasText:'Fixture Shared Link Guest'}).getByRole('button',{name:/Resend invite/}).count(),0);
 }
 await page.setViewportSize({width:320,height:780});
 await resend.click();
 const group=recipient.getByRole('group',{name:'Confirm individual invitation resend'});
 await group.getByText(recipients[0].email,{exact:true}).waitFor();
 assert.equal(requests.filter(([m])=>m==='POST').length,0);
 await group.getByRole('button',{name:'Cancel',exact:true}).click();
 assert.equal(requests.filter(([m])=>m==='POST').length,0);
 await resend.click();
 await group.getByRole('button',{name:'Confirm resend'}).click();
 await recipient.getByText('Synthetic resend queued for this guest only.',{exact:true}).waitFor();
 assert.equal(requests.filter(([m])=>m==='POST').length,1);
 for(const mode of ['day','night']){
  await page.setViewportSize({width:390,height:844});
  await page.locator('[data-studio-appearance]').evaluate((el,value)=>el.dataset.studioAppearance=value,mode);
  await assertNoOverflow();
  await guests.screenshot({path:`${output}/event-guests-mobile-${mode}.png`,animations:'disabled'});
 }
 assert.deepEqual(pageErrors,[]);
 console.log('PASS: client rows fit phones, tablet, and desktop with sidebar allowance; guest actions and individual confirmation stay usable and cannot send outside the synthetic route.');
} finally {await browser.close();server.close();}
