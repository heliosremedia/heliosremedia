/** Synthetic browser QA: actual client components and stylesheet, no production data or APIs. */
import { build } from 'esbuild';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToString } from 'react-dom/server';
import postcss from 'postcss';
import tailwind from '@tailwindcss/postcss';
import { chromium } from 'playwright';
const output=path.resolve('.studio-appearance-qa');
await fs.mkdir(output,{recursive:true});
const nextMocks={name:'next-router-fixture',setup(b){
 b.onResolve({filter:/^next\/(navigation|link|image)$/},args=>({path:args.path,namespace:'mock'}));
 b.onLoad({filter:/.*/,namespace:'mock'},args=>({contents:args.path.endsWith('navigation')?'export const usePathname=()=>"/admin"; export const useRouter=()=>({replace(){},refresh(){}});':args.path.endsWith('image')?'import React from "react"; export default function Image({fill,sizes,...props}){return React.createElement("img",props)}':'import React from "react"; export default function Link({children,...props}){return React.createElement("a",props,children)}',resolveDir:process.cwd()}));
 b.onLoad({filter:/(?:UserManager|service-costs)\.module\.css$/},()=>({contents:'export default new Proxy({}, {get:(_target,key)=>String(key)});',loader:'js'}));
 b.onLoad({filter:/\.css$/},()=>({contents:'',loader:'js'}));
}};
const common={bundle:true,plugins:[nextMocks],jsx:'automatic',logLevel:'error'};
await build({...common,entryPoints:['scripts/fixtures/studio-appearance.tsx'],platform:'node',format:'cjs',external:['react','react-dom'],outfile:`${output}/fixture.cjs`});
await build({...common,stdin:{contents:'import React from "react"; import {hydrateRoot} from "react-dom/client"; import App from "./scripts/fixtures/studio-appearance"; hydrateRoot(document.getElementById("root"),React.createElement(App,{showCostRegister:location.pathname==="/admin/service-costs"}));',resolveDir:process.cwd(),loader:'tsx'},platform:'browser',outfile:`${output}/client.js`});
const App=createRequire(import.meta.url)(`${output}/fixture.cjs`).default;
const base=await postcss([tailwind()]).process(await fs.readFile('app/globals.css','utf8'),{from:'app/globals.css'});
const appearance=await postcss([tailwind()]).process(await fs.readFile('app/admin/studio-appearance.css','utf8'),{from:'app/admin/studio-appearance.css'});
const accountCss=await fs.readFile('app/admin/users/UserManager.module.css','utf8');
const serviceCostCss=await fs.readFile('app/admin/service-costs/service-costs.module.css','utf8');
const html=(showCostRegister=false)=>`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${base.css}\n${appearance.css}\n${accountCss}\n${serviceCostCss}</style></head><body><div id="root">${renderToString(React.createElement(App,{showCostRegister}))}</div><script src="/client.js"></script></body></html>`;
// Cache each synthetic SSR document. Re-rendering on every HTTP request makes
// dnd-kit’s process-level counters drift from its browser bundle on reload.
const fixtureHtml=html();
const costRegisterHtml=html(true);
const server=createServer(async(req,res)=>{
 if(['/fonts/helios.otf','/fonts/heliosbold.ttf','/fonts/heliosbolditalic.ttf'].includes(req.url)){res.setHeader('content-type',req.url.endsWith('.otf')?'font/otf':'font/ttf');res.end(await fs.readFile('public'+req.url));return;}
 res.setHeader('content-type',req.url==='/client.js'?'text/javascript; charset=utf-8':'text/html; charset=utf-8');res.end(req.url==='/client.js'?await fs.readFile(`${output}/client.js`):(new URL(req.url,'http://localhost').pathname==='/admin/service-costs'?costRegisterHtml:fixtureHtml))});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? {executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH} : {});
try {
 const context=await browser.newContext({viewport:{width:1440,height:1000},colorScheme:'light'});
 const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',message=>{if(message.type()==='error')errors.push(message.text())});
 const url=`http://127.0.0.1:${server.address().port}`;
 await page.goto(url);await page.evaluate(()=>document.fonts.ready);await page.getByRole('button',{name:'Appearance: System',exact:true}).waitFor();
 await page.getByRole('button',{name:'Operations',exact:true}).click();
 const launch=page.getByRole('link',{name:'Production Standards',exact:true});
 const launchHref=await launch.getAttribute('href');
 assert.equal(launchHref,'/admin/production-standards?open=operations');
 assert.equal(await launch.getAttribute('target'),'_blank');
 assert.match(await launch.getAttribute('rel'),/noopener/);
 await context.route('**/admin/production-standards?open=operations',route=>route.fulfill({status:200,contentType:'text/html',body:'<h1>Production Standards handoff</h1>'}));
 const launchTabPromise=page.waitForEvent('popup');
 await launch.click();
 const launchTab=await launchTabPromise;
 await launchTab.getByRole('heading',{name:'Production Standards handoff'}).waitFor();
 assert.equal(page.url(),url+'/');
 assert.equal(await launchTab.evaluate(()=>window.opener),null);
 await launchTab.close();
 const trigger=p=>p.getByRole('button',{name:/^Appearance:/});
 const option=(p,name)=>p.getByRole('menuitemradio',{name,exact:true});
 const choose=async(p,name)=>{await trigger(p).click();await option(p,name).click();};
 const surface=()=>page.locator('.admin-form-scope').first().evaluate(el=>getComputedStyle(el).backgroundColor);
 assert.equal(await surface(),'rgb(244, 244, 243)');
 await choose(page,'Night');assert.equal(await surface(),'rgb(9, 9, 10)');
 await page.reload();assert.equal(await trigger(page).getAttribute('aria-label'),'Appearance: Night');
 assert.equal(await surface(),'rgb(9, 9, 10)');
 await page.screenshot({path:`${output}/night-desktop.png`,fullPage:true,animations:"disabled"});
 await choose(page,'Day');assert.equal(await surface(),'rgb(244, 244, 243)');
 // Appearance and sign-out share every pointer-state treatment in the header.
 const iconStyle=locator=>locator.evaluate(el=>{const s=getComputedStyle(el);return [s.backgroundColor,s.borderColor,s.color,s.borderRadius,s.width,s.height]});
 for(const mode of ['Day','Night']) {
   await choose(page,mode);
   await trigger(page).hover();await page.waitForTimeout(250);const appearanceHover=await iconStyle(trigger(page));
   await page.getByRole('button',{name:'Sign out',exact:true}).hover();await page.waitForTimeout(250);
   assert.deepEqual(await iconStyle(page.getByRole('button',{name:'Sign out',exact:true})),appearanceHover);
 }
 await choose(page,'Day');

 assert.equal(await page.locator('main').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(244, 244, 243)');
 assert.equal(await page.getByLabel('Legacy solid black field').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(255, 255, 255)');
 assert.notEqual(await page.getByRole('checkbox').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(255, 255, 255)');
 await page.screenshot({path:`${output}/day-desktop.png`,fullPage:true,animations:"disabled"});
 // Keyboard navigation changes focus, not preference, until activated.
 await trigger(page).focus();await page.keyboard.press('ArrowDown');
 assert.equal(await option(page,'Day').evaluate(el=>el===document.activeElement),true);
 await page.keyboard.press('ArrowDown');
 assert.equal(await option(page,'Night').evaluate(el=>el===document.activeElement),true);
 assert.equal(await option(page,'Day').getAttribute('aria-checked'),'true');
 await page.keyboard.press('Enter');
 assert.equal(await trigger(page).getAttribute('aria-label'),'Appearance: Night');
 assert.equal(await trigger(page).evaluate(el=>el===document.activeElement),true);
 await trigger(page).click();await page.keyboard.press('End');
 assert.equal(await option(page,'System').evaluate(el=>el===document.activeElement),true);
 await page.keyboard.press('Home');
 assert.equal(await option(page,'Day').evaluate(el=>el===document.activeElement),true);
 await page.keyboard.press('Escape');assert.equal(await page.getByRole('menu').count(),0);
 assert.equal(await trigger(page).evaluate(el=>el===document.activeElement),true);
 await trigger(page).click();await page.keyboard.press('Tab');assert.equal(await page.getByRole('menu').count(),0);
 await trigger(page).click();await page.keyboard.press('Shift+Tab');assert.equal(await page.getByRole('menu').count(),0);
 assert.equal(await trigger(page).evaluate(el=>el===document.activeElement),true);
 await trigger(page).click();await page.locator('main').click({position:{x:300,y:20}});
 assert.equal(await page.getByRole('menu').count(),0);
 // Enter through the actual owner Studio sidebar. This route uses synthetic costs only.
 await choose(page,'System');
 const operations=page.getByRole('button',{name:'Operations',exact:true});
 if(await operations.getAttribute('aria-expanded')!=='true') await operations.click();
 const serviceCostsLink=page.getByRole('link',{name:'Service Costs',exact:true});
 assert.equal(await serviceCostsLink.getAttribute('href'),'/admin/service-costs');
 await Promise.all([page.waitForURL(url+'/admin/service-costs'),serviceCostsLink.click()]);
 await page.getByRole('heading',{name:'Service Costs',exact:true}).waitFor();
 assert.equal(await trigger(page).getAttribute('aria-label'),'Appearance: System');
 const register=page.getByRole('region',{name:'Active service costs',exact:true});
 const painted=locator=>locator.evaluate(el=>{
   const s=getComputedStyle(el); return {bg:s.backgroundColor,fg:s.color,border:s.borderTopColor,scheme:s.colorScheme};
 });
 const assertRegister=async(light,label)=>{
   const expected={bg:light?'rgb(255, 255, 255)':'rgb(24, 24, 26)',fg:light?'rgb(32, 33, 36)':'rgb(245, 245, 245)',border:light?'rgb(199, 201, 205)':'rgb(69, 69, 73)',scheme:light?'light':'dark'};
   assert.deepEqual(await painted(register),expected,label+' surface');
   assert.deepEqual(await painted(register.getByLabel('Sort by')),expected,label+' sort');
   assert.deepEqual(await painted(register.getByLabel('Cost per unit')),expected,label+' editable cost');
   assert.deepEqual(await painted(register.getByLabel('Cost name')),expected,label+' add-cost field');
 };
 await register.getByRole('button',{name:'Expand all',exact:true}).click();
 await register.getByRole('button',{name:'Add cost',exact:true}).click();
 await choose(page,'System');
 await page.emulateMedia({colorScheme:'light'});
 assert.equal(await surface(),'rgb(244, 244, 243)');
 await assertRegister(true,'System / OS light');
 await page.screenshot({path:`${output}/service-costs-system-light-desktop.png`,fullPage:true,animations:'disabled'});
 await register.screenshot({path:`${output}/cost-register-system-light-desktop.png`,animations:'disabled'});
 await page.emulateMedia({colorScheme:'dark'});
 assert.equal(await surface(),'rgb(9, 9, 10)');
 await assertRegister(false,'System / OS dark on the same page');
 await page.screenshot({path:`${output}/service-costs-system-dark-desktop.png`,fullPage:true,animations:'disabled'});
 await choose(page,'Day');
 await assertRegister(true,'Day / OS dark');
 await page.emulateMedia({colorScheme:'light'});
 await choose(page,'Night');
 await assertRegister(false,'Night / OS light');
 await choose(page,'System');
 await assertRegister(true,'Return to System / OS light');
 await page.setViewportSize({width:390,height:844});
 await assertRegister(true,'Mobile System / OS light');
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 await register.screenshot({path:`${output}/cost-register-system-light-mobile.png`,animations:'disabled'});
 await page.emulateMedia({colorScheme:'dark'});
 await assertRegister(false,'Mobile System / OS dark');
 await register.screenshot({path:`${output}/cost-register-system-dark-mobile.png`,animations:'disabled'});
 await page.setViewportSize({width:1440,height:1000});
 await page.emulateMedia({colorScheme:'light'});
 assert.deepEqual(errors,[]);
 await page.goto(url);
 console.log('PASS: owner Studio > Operations > Service Costs navigation and persisted appearance; Cost Register colors follow System OS changes, forced Day/Night, and mobile layout.');
 const tab=await context.newPage();await tab.goto(url);await choose(tab,'Night');
 await page.waitForFunction(()=>document.querySelector('.admin-form-scope').dataset.studioAppearance==='night');await tab.close();
 await choose(page,'Day');
 await page.setViewportSize({width:390,height:844});
 assert.equal(await page.locator('header').getByRole('button',{name:/^Appearance:/}).count(),1);
 await page.screenshot({path:`${output}/day-mobile.png`,fullPage:true,animations:"disabled"});
 assert.ok(await trigger(page).isVisible());
 await trigger(page).click();
 assert.equal(await option(page,'Day').getAttribute('aria-checked'),'true');
 const bounds=await page.getByRole('menu').boundingBox();
 assert.ok(bounds.x>=0&&bounds.y>=0&&bounds.x+bounds.width<=390);
 for(const name of ['Day','Night','System']) assert.ok((await option(page,name).boundingBox()).height>=44);
 await page.screenshot({path:`${output}/appearance-menu-mobile.png`,fullPage:true,animations:'disabled'});
 await option(page,'Night').click();assert.equal(await surface(),'rgb(9, 9, 10)');
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 // Header remains unclipped at narrow phone widths; the menu opens below it.
 for (const width of [320,375,768,1440]) {
   await page.setViewportSize({width,height:844});
   await trigger(page).click();
   const menu=await page.getByRole('menu').boundingBox();
   const button=await trigger(page).boundingBox();
   assert.ok(menu.x>=0 && menu.x+menu.width<=width && menu.y>=button.y+button.height);
   assert.ok(button.width>=44 && button.height>=44);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   await page.keyboard.press('Escape');
 }
 // Exercise the actual shell rather than clearing the open drawer with reload.
 for(const width of [320,390]){
  await page.setViewportSize({width,height:844});
  const menuButton=page.locator('button[aria-label="Open navigation"]');
  const drawer=page.getByRole('dialog',{name:'Studio navigation',exact:true});
  const drawerAside=page.locator('#studio-navigation');
  await drawerAside.waitFor({state:'hidden'});
  assert.equal(await drawerAside.getByRole('link',{name:'Dashboard',exact:true}).count(),0);
  assert.equal(await menuButton.getAttribute('aria-expanded'),'false');
  const topbar=menuButton.locator('xpath=ancestor::header');
  assert.ok((await topbar.boundingBox()).height<=64);
  for(const target of [menuButton,topbar.getByRole('button',{name:/^Appearance:/}),topbar.getByRole('button',{name:'Sign out'}),topbar.getByRole('link',{name:'New Project'})]){
   const rect=await target.boundingBox();
   assert.ok(rect.width>=44&&rect.height>=44&&rect.x>=0&&rect.x+rect.width<=width);
  }
  await menuButton.click();
  await drawer.waitFor();
  const close=drawer.getByRole('button',{name:'Close navigation',exact:true});
  await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='Close navigation');
  assert.equal(await menuButton.getAttribute('aria-expanded'),'true');
  assert.equal(await drawer.getAttribute('aria-modal'),'true');
  assert.ok((await close.boundingBox()).height>=44);
  assert.equal(await drawer.getByRole('button',{name:/^Appearance:/}).count(),0);
  assert.equal(await page.locator('main').evaluate(el=>!!el.closest('[inert]')),true);
  await page.waitForFunction(()=>document.body.style.overflow==='hidden');
  assert.equal(await drawer.locator(':scope > div').first().getByRole('link',{name:/release notes/}).count(),0);
  const releaseNotes=drawer.getByRole('link',{name:/^Studio release notes, version /});
  assert.match(await releaseNotes.getAttribute('href'),/^\/admin\/release-notes(?:\/[^/]+)?$/);
  await releaseNotes.focus();
  await page.keyboard.press('Tab');
  assert.equal(await drawer.getByRole('link',{name:'HELIOS',exact:true}).evaluate(el=>document.activeElement===el),true);
  await page.keyboard.press('Shift+Tab');
  assert.equal(await releaseNotes.evaluate(el=>document.activeElement===el),true);
  await page.keyboard.press('Escape');
  await drawerAside.waitFor({state:'hidden'});
  await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='Open navigation'&&document.body.style.overflow!=='hidden');
  assert.equal(await menuButton.getAttribute('aria-expanded'),'false');
  await menuButton.click();
  await drawer.waitFor();
  // Let the overlay leave the drawer's horizontal bounds before clicking it.
  await page.waitForFunction(()=>document.querySelector('#studio-navigation').getBoundingClientRect().left===0);
  await page.mouse.click(width-8,420);
  await drawerAside.waitFor({state:'hidden'});
  await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='Open navigation');
  await menuButton.click();
  await drawer.getByRole('button',{name:'Close navigation',exact:true}).click();
  await drawerAside.waitFor({state:'hidden'});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 }
 await page.getByRole('button',{name:'Open navigation',exact:true}).click();
 await page.setViewportSize({width:1280,height:844});
 await page.waitForFunction(()=>!document.querySelector('main')?.closest('[inert]')&&document.body.style.overflow!=='hidden');
 assert.equal(await page.getByRole('dialog',{name:'Studio navigation',exact:true}).count(),0);
 assert.equal(await page.locator('#studio-navigation').getByRole('navigation',{name:'Workspace'}).isVisible(),true);
 await page.setViewportSize({width:390,height:844});
 await trigger(page).waitFor();
 let invitationsCreated=0;
 await page.route('**/api/admin/users',async route=>{
  assert.equal(route.request().method(),'POST');
  assert.deepEqual(route.request().postDataJSON(),{displayName:'QA Teammate',title:'',email:'new-qa@example.test',role:'EDITOR'});
  invitationsCreated++;
  await route.fulfill({status:201,json:{success:true,invitationUrl:url+'/accept-invite?token=fixture-only'}});
 });
 const accounts=page.locator('#qa-workspace-accounts');
 const inviteButton=accounts.getByRole('button',{name:'Invite teammate',exact:true});
 const inviteDialog=accounts.getByRole('dialog',{name:'Invite teammate',exact:true});
 for(const [device,width,height] of [['desktop',1440,1000],['mobile',390,844],['compact',320,760]]){
  await page.setViewportSize({width,height});
  for(const mode of ['Day','Night']){
   await choose(page,mode);
   const workspace=accounts.locator('.accountsPanel');
   assert.equal(await workspace.evaluate(el=>Math.abs(el.getBoundingClientRect().width-el.parentElement.getBoundingClientRect().width)<2),true);
   assert.equal(await accounts.getByRole('textbox',{name:'Display name',exact:true}).isVisible(),false);
   assert.equal(await accounts.getByText('Fixture Pending Teammate',{exact:false}).isVisible(),false);
   if(device!=='compact')await workspace.screenshot({path:`${output}/invite-accounts-${device}-${mode.toLowerCase()}.png`,animations:'disabled'});
   await inviteButton.click();
   await inviteDialog.waitFor();
   assert.equal(await inviteDialog.getByLabel('Display name',{exact:true}).evaluate(el=>document.activeElement===el),true);
   const bounds=await inviteDialog.boundingBox();
   assert.ok(bounds.x>=0&&bounds.x+bounds.width<=width&&bounds.y>=0&&bounds.y+bounds.height<=height);
   if(device!=='compact')await inviteDialog.screenshot({path:`${output}/invite-dialog-${device}-${mode.toLowerCase()}.png`,animations:'disabled'});
   await page.keyboard.press('Escape');
   await inviteDialog.waitFor({state:'hidden'});
   assert.equal(await inviteButton.evaluate(el=>document.activeElement===el),true);
  }
 }
 await inviteButton.click();
 await inviteDialog.getByLabel('Display name',{exact:true}).fill('QA Teammate');
 await inviteDialog.getByLabel('Email',{exact:true}).fill('new-qa@example.test');
 await inviteDialog.getByRole('button',{name:'Create invitation',exact:true}).click();
 await inviteDialog.getByRole('button',{name:'Copy link',exact:true}).waitFor();
 assert.equal(await inviteDialog.getByLabel('Invitation link',{exact:true}).inputValue(),url+'/accept-invite?token=fixture-only');
 await inviteDialog.getByRole('button',{name:'Done',exact:true}).click();
 await inviteDialog.waitFor({state:'hidden'});
 assert.equal(await accounts.locator('.accountNotice').textContent(),'Invitation created. No email was sent.');
 assert.equal(invitationsCreated,1);
 await accounts.getByText('Pending invitations (1)',{exact:true}).click();
 await accounts.getByText('Fixture Pending Teammate',{exact:false}).waitFor();
 assert.deepEqual(errors,[]);
 // Projects tabs retain unsaved real editor state without any writes.
 await page.setViewportSize({width:1440,height:1000});
 await page.goto(url);
 const projectsTab=page.getByRole('tab',{name:'Projects',exact:true});
 const organizationTab=page.getByRole('tab',{name:'Portfolio Organization',exact:true});
 assert.equal(await projectsTab.getAttribute('aria-selected'),'true');
 assert.equal(await page.getByRole('button',{name:'Save Gallery Settings',exact:true}).isVisible(),false);
 await page.getByLabel('Search fixture projects').fill('Unsubmitted search');
 let writes=0;
 await page.route('**/api/admin/**',route=>{writes++;return route.abort();});
 await organizationTab.click();
 await page.locator('summary').filter({hasText:'Portfolio Discovery'}).click();
 await page.getByLabel('Photography button label').fill('Unsaved gallery label');
 await page.locator('summary').filter({hasText:'Featured Projects'}).click();
 await page.getByRole('button',{name:'Remove QA Villa from featured projects',exact:true}).click();
 await projectsTab.click();
 assert.equal(await page.getByLabel('Search fixture projects').inputValue(),'Unsubmitted search');
 await organizationTab.click();
 assert.equal(await page.getByLabel('Photography button label').inputValue(),'Unsaved gallery label');
 assert.equal(await page.getByRole('button',{name:'Remove QA Villa from featured projects',exact:true}).count(),0);
 assert.equal(writes,0);
 await organizationTab.focus();await page.keyboard.press('Home');
 assert.equal(await projectsTab.getAttribute('aria-selected'),'true');
 await page.keyboard.press('End');assert.equal(await organizationTab.getAttribute('aria-selected'),'true');
 for(const width of [320,390,1440]) {
   await page.setViewportSize({width,height:1000});
   for(const control of [projectsTab,organizationTab]){const box=await control.boundingBox();assert.ok(box.x>=0&&box.x+box.width<=width);}
 }
 await page.setViewportSize({width:1440,height:1000});
 await page.screenshot({path:`${output}/portfolio-organization-desktop.png`,fullPage:true,animations:'disabled'});
 await page.goto(url+'#project-results');
 assert.equal(await projectsTab.getAttribute('aria-selected'),'true');
 assert.equal(await page.locator('#project-results').isVisible(),true);
 await page.goto(url+'#projects-workspace-organization');
 await page.waitForFunction(()=>document.getElementById('projects-workspace-tab-organization')?.getAttribute('aria-selected')==='true');
 console.log('PASS: Projects/Organization tabs, real editor draft preservation, search preservation, no tab writes, keyboard, anchors, responsive tab bounds.');
 // Real ProjectListManager: one sortable dataset, mobile cards and desktop table.
 await projectsTab.click();
 const projectList=page.getByRole('table',{name:'Portfolio projects'});
 const published=projectList.locator('tr[data-project-id="fixture-current-project"]');
 const draft=projectList.locator('tr[data-project-id="fixture-draft-project"]');
 assert.equal(await projectList.getByRole('columnheader',{name:'Location'}).isVisible(),true);
 assert.equal(await published.evaluate(el=>getComputedStyle(el).display),'table-row');
 for(const width of [320,390]){
  await page.setViewportSize({width,height:844});
  assert.equal(await projectList.getByRole('columnheader',{name:'Location'}).count(),0);
  for(const mode of ['Day','Night']){
   await choose(page,mode);
   assert.equal(await published.evaluate(el=>getComputedStyle(el).display),'grid');
   await published.getByText('A long fixture listing title for mobile wrapping',{exact:true}).scrollIntoViewIfNeeded();
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   for(const control of [published.getByRole('link',{name:'Edit A long fixture listing title for mobile wrapping'}),published.getByRole('link',{name:/View Insights/}),published.getByText('Edit →'),draft.getByRole('button',{name:'Delete Draft'})]){
    const box=await control.boundingBox();
    assert.ok(box.width>0&&box.height>=44&&box.x>=0&&box.x+box.width<=width, `Project control ${control} at ${width}px (${mode}): ${JSON.stringify(box)}`);
    assert.equal(await control.evaluate(el=>!el.matches('.admin-btn-link,.admin-btn-link-destructive')||parseFloat(getComputedStyle(el).fontSize)>=10),true);
   }
   if(width===390)await projectList.screenshot({path:`${output}/projects-mobile-${mode.toLowerCase()}.png`,animations:'disabled'});
  }
 }
 await page.unroute('**/api/admin/**');
 let projectOrderWrites=0;
 await page.route('**/api/admin/projects/order',async route=>{
  assert.equal(route.request().method(),'PATCH');
  assert.deepEqual(route.request().postDataJSON(),{projectIds:['offscreen-a','fixture-draft-project','fixture-current-project','offscreen-b']});
  projectOrderWrites+=1;
  await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({success:true})});
 });
 await page.getByRole('button',{name:'Select',exact:true}).click();
 await draft.getByRole('checkbox',{name:'Select Fixture Secluded Orchard Draft'}).check();
 await draft.getByText('Fixture Secluded Orchard Draft',{exact:true}).scrollIntoViewIfNeeded();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 await page.getByRole('button',{name:'Move top',exact:true}).click();
 await page.getByText('Project order saved. The portfolio now uses this order.',{exact:true}).waitFor();
 assert.deepEqual(await projectList.locator('tr[data-project-id]').evaluateAll(rows=>rows.map(row=>row.dataset.projectId)),['fixture-draft-project','fixture-current-project']);
 assert.equal(projectOrderWrites,1);
 assert.deepEqual(errors,[]);
 console.log('PASS: same project rows reflow on mobile, actions fit, desktop table intact, and bulk selection/reorder keeps offscreen IDs.');
 // Bootstrap must also preserve stored Night before hydration can execute.
 const noHydration=await context.newPage();await noHydration.route('**/client.js',r=>r.abort());
 await noHydration.addInitScript(()=>localStorage.setItem('helios-studio-appearance','night'));
 await noHydration.goto(url);assert.equal(await noHydration.locator('.admin-form-scope').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(9, 9, 10)');
 console.log('PASS: hydrated actual shell, persistence/reload, keyboard menu navigation, Escape/Tab/outside dismissal, focus restoration, compact mobile menu touch targets, live system changes, cross-tab storage, mobile drawer, no overflow, no hydration errors, pre-hydration persisted theme.');
} finally {await browser.close();server.close();}
