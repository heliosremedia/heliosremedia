import {createServer} from 'node:http';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync} from 'node:fs';
import {chromium} from 'playwright';
import {renderStudioPayPage} from '../lib/studio-team-pay-review.ts';
import {serveStudioTeamPortalSample} from '../lib/team-portal-owner-sample.ts';

const app=createServer(async(req,res)=>{
 if(/^\/fonts\/(?:helios\.otf|heliosbold\.ttf|workspace-(?:display|body)\.woff2)$/.test(req.url??'')){
  const ext=req.url.split('.').at(-1);
  res.setHeader('Content-Type','font/'+ext);
  return res.end(readFileSync('public'+req.url));
 }
 if(req.url==='/brand/helios-logo.png'){
  res.setHeader('Content-Type','image/png');
  return res.end(readFileSync('public/brand/helios-logo.png'));
 }
 if(req.url?.startsWith('/admin/production-standards?')){
  res.setHeader('Content-Type','text/html; charset=utf-8');
  return res.end('<h1>Production Standards handoff</h1>');
 }
 if(req.url==='/admin/team-portal-sample'||req.url?.startsWith('/admin/team-portal-sample/')){
  const key=req.url.slice('/admin/team-portal-sample'.length).replace(/^\//,'');
  const result=await serveStudioTeamPortalSample(new Request('http://127.0.0.1'+req.url),key?[key]:[],async()=>({role:'OWNER',email:'fixture@example.test',workspaceId:'fixture'}),'fixture@example.test');
  for(const [name,value] of result.headers)res.setHeader(name,value);
  res.statusCode=result.status;return res.end(await result.text());
 }
 const rate=req.url?.includes('view=rates')??false;
 const result=renderStudioPayPage(rate?'Rate Cards':'Team Pay Review','<p>Fixture pay review</p>',200,false,false,rate,{ownerTools:true,rateCards:true});
 for(const [key,value] of result.headers)res.setHeader(key,value);
 res.end(await result.text());
});
app.listen(0,'127.0.0.1');await once(app,'listening');
const browser=await chromium.launch();
try {
 const base='http://127.0.0.1:'+app.address().port;
 mkdirSync('.studio-appearance-qa',{recursive:true});
 for(const [width,label] of [[1280,'desktop'],[390,'mobile'],[320,'compact']]){
  for(const colorScheme of ['light','dark']){
   const context=await browser.newContext({viewport:{width,height:850},colorScheme});
   const page=await context.newPage();
   await page.goto(base+'/admin/team-pay');
   await page.evaluate(async()=>{await document.fonts.load('400 14px Inter');await document.fonts.ready;});
   const logo=page.getByRole('img',{name:'Helios Real Estate Media'});
   await logo.evaluate(img=>img.decode());
   assert.ok(await logo.evaluate(img=>img.naturalWidth>0&&img.getBoundingClientRect().height>=34));
   const menu=page.locator('.studio-mobile-nav');
   assert.equal(await page.locator('.studio-brandbar').getByText(/v\d+\.\d+/i).count(),0);
   assert.equal(await page.locator('.studio-build a').count(),1);
   if(width<=760){
    assert.equal(await menu.evaluate(el=>el.open),false);
    assert.ok(await page.locator('main h1').evaluate(el=>el.getBoundingClientRect().top<155));
    await page.getByText('Portal menu',{exact:true}).click();
   }
   const nav=page.getByRole('navigation',{name:'Studio destinations'});
   const preview=nav.locator('details.studio-pay-preview');
   const trigger=preview.locator('summary');
   assert.equal(await preview.evaluate(el=>el.open),false);
   assert.deepEqual(await nav.getByRole('link').allTextContents(),['Team Pay Review','Rate Cards','Production Standards','Uploader']);
   await trigger.focus();
   await page.keyboard.press('Enter');
   assert.equal(await preview.evaluate(el=>el.open),true);
   assert.deepEqual(await nav.getByRole('link').allTextContents(),['Team Pay Review','Rate Cards','View as Photographer','My Pay Training (Sample)','Production Standards','Uploader']);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await trigger.click();
   assert.equal(await preview.evaluate(el=>el.open),false);
   assert.equal(await page.locator('main').getByRole('link',{name:'View as Photographer'}).count(),0);
   const origin=page.url();
   const [popup]=await Promise.all([page.waitForEvent('popup'),nav.getByRole('link',{name:'Production Standards'}).click()]);
   await popup.getByRole('heading',{name:'Production Standards handoff'}).waitFor();
   assert.equal(page.url(),origin);
   await popup.close();
   await nav.getByRole('link',{name:'Rate Cards'}).click();
   if(width<=760)await page.getByText('Portal menu',{exact:true}).click();
   assert.equal(await nav.getByRole('link',{name:'Rate Cards'}).getAttribute('aria-current'),'page');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   if(label==='mobile')await page.screenshot({path:'.studio-appearance-qa/team-pay-rate-menu-mobile-'+colorScheme+'.png',animations:'disabled'});
   if(label!=='compact')await page.screenshot({path:'.studio-appearance-qa/team-pay-sidebar-'+label+'-'+colorScheme+'.png',animations:'disabled'});
   if(width<=760)for(const [path,name] of [['','This Week'],['/my-pay.html','My Pay']]){
    const result=await page.goto(base+'/admin/team-portal-sample'+path);
    assert.equal(result?.status(),200);
    await page.getByRole('heading',{name,exact:true}).waitFor();
    await page.evaluate(()=>document.fonts.ready);
    assert.ok(await page.locator('nav[aria-label="Team Portal"] a').evaluateAll(links=>links.every(link=>{const r=link.getBoundingClientRect();return r.height>=43&&r.left>=0&&r.right<=innerWidth+1;})));
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   }
   await context.close();
  }
 }
} finally {await browser.close();await new Promise(resolve=>app.close(resolve));}
