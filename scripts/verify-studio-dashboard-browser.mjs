/** Real DashboardOrganizer, hydrated with synthetic cards and a stubbed layout endpoint. */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createServer } from 'node:http';
import { build } from 'esbuild';
import postcss from 'postcss';
import tailwind from '@tailwindcss/postcss';
import { chromium } from 'playwright';

const fixture = `
import React from 'react';
import { createRoot } from 'react-dom/client';
import DashboardOrganizer from './app/admin/components/DashboardOrganizer';
const initialPreferences = {
  order: ['action-required','todays-operations','performance-snapshot','recent-activity','platform-health','quick-actions'],
  rows: [['action-required','todays-operations'], ['performance-snapshot'], ['recent-activity'], ['platform-health'], ['quick-actions']],
  collapsed: ['action-required'],
};
const cards = [
  ['action-required', 'Action Required', 'Review the next deadline and confirm who owns the follow-up before sending an update to the client.'],
  ['todays-operations', 'Today & Upcoming', 'Scheduled work for the next 14 days.'],
  ['performance-snapshot', 'Studio Overview', 'Verified studio performance.'],
  ['recent-activity', 'Recent Activity', 'Recent verified workspace events.'],
  ['platform-health', 'Platform Health', 'Verified service status.'],
  ['quick-actions', 'Quick Actions', 'Open Studio work.'],
].map(([id,title,summary]) => ({id,title,summary,content:<div>{title} fixture content<p>Next step with details.</p></div>}));
createRoot(document.getElementById('root')).render(<DashboardOrganizer initialPreferences={initialPreferences} cards={cards} />);
`;
const result = await build({ stdin: { contents:fixture, resolveDir:process.cwd(), loader:'tsx' }, bundle:true, write:false, jsx:'automatic', platform:'browser', logLevel:'error' });
const compile = async file => (await postcss([tailwind()]).process(await fs.readFile(file,'utf8'),{from:file})).css;
const css = (await Promise.all(['app/globals.css','app/admin/studio-appearance.css'].map(compile))).join('\n');
const output = path.resolve('.studio-appearance-qa');
await fs.mkdir(output,{recursive:true});
const server = createServer(async (req,res) => {
 if (req.url === '/client.js') {
  res.setHeader('content-type','text/javascript');
  return res.end(result.outputFiles[0].text);
 }
 if (req.url === '/api/admin/dashboard-layout' && req.method === 'PATCH') {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  res.setHeader('content-type','application/json');
  return res.end(JSON.stringify({success:true,preferences:JSON.parse(Buffer.concat(chunks).toString('utf8'))}));
 }
 const mode = new URL(req.url,'http://localhost').searchParams.get('theme') === 'day' ? 'day' : 'night';
 res.setHeader('content-type','text/html');
 res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style></head><body><div class="admin-form-scope" data-studio-appearance="${mode}"><main class="mx-auto max-w-6xl p-4 sm:p-8"><div id="root"></div></main></div><script src="/client.js"></script></body></html>`);
});
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
let browser;
try {
 browser=await chromium.launch(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? {executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH} : {});
 const dimensions = [[320,740],[390,844],[1440,1000]];
 for (const [width,height] of dimensions) {
  for (const mode of ['day','night']) {
   const label = width + '-' + mode;
   const page = await browser.newPage({viewport:{width,height},colorScheme:mode === 'day' ? 'light' : 'dark',reducedMotion:'reduce'});
   await page.goto(`http://127.0.0.1:${server.address().port}/?theme=${mode}`);
   const card = page.getByRole('region',{name:'Action Required'});
   const panel = page.locator('#dashboard-action-required-content');
   const toggle = card.locator('header > button[aria-controls="dashboard-action-required-content"]');
   const checkGeometry = () => card.evaluate(el => {
    const rect = selector => {
     const {x,y,width,height,right,bottom} = el.querySelector(selector).getBoundingClientRect();
     return {x,y,width,height,right,bottom};
    };
    return {header:rect('header'),heading:rect('h2'),toggle:rect('header > button'),overflow:document.documentElement.scrollWidth>innerWidth};
   });
   await toggle.waitFor();
   await page.evaluate(() => document.fonts.ready);
   const before = await checkGeometry();
   assert.ok(!before.overflow,label+': page overflow');
   assert.equal(before.toggle.width,44,label+': touch width');
   assert.equal(before.toggle.height,44,label+': touch height');
   assert.ok(Math.abs(before.heading.y-before.toggle.y)<2,label+': inline top alignment');
   assert.ok(before.toggle.x-before.heading.right>=11,label+': reserved column');
   assert.ok(before.header.right-before.toggle.right>=19,label+': right card inset');
   assert.equal(await toggle.getAttribute('aria-expanded'),'false');
   assert.ok(!(await panel.isVisible()));
   assert.equal(await toggle.innerText(),'+');
   const scrollBefore = await page.evaluate(() => scrollY);
   await toggle.focus();
   await toggle.press('Enter');
   await panel.waitFor();
   await page.getByRole('status').filter({hasText:'Action Required expanded.'}).waitFor();
   assert.equal(await toggle.getAttribute('aria-expanded'),'true');
   assert.equal(await toggle.innerText(),'−');
   assert.deepEqual((await checkGeometry()).toggle,before.toggle,label+': toggle moved after expanding');
   assert.equal(await page.evaluate(() => scrollY),scrollBefore,label+': page jumped while expanding');
   assert.ok(await toggle.evaluate(button=>document.activeElement===button));
   await toggle.press('Space');
   await panel.waitFor({state:'hidden'});
   await page.getByRole('status').filter({hasText:'Action Required collapsed.'}).waitFor();
   assert.equal(await toggle.getAttribute('aria-expanded'),'false');
   assert.deepEqual((await checkGeometry()).toggle,before.toggle,label+': toggle moved after collapsing');
   assert.equal(await page.evaluate(() => scrollY),scrollBefore,label+': page jumped while collapsing');
   await page.screenshot({path:path.join(output,`dashboard-disclosure-${label}.png`),animations:'disabled'});
   await page.getByRole('button',{name:'Organize Dashboard',exact:true}).click();
   const organizing = await checkGeometry();
   assert.equal(organizing.toggle.x,before.toggle.x,label+': organizing displaced the toggle');
   const actions = card.getByRole('button',{name:'Move Action Required down',exact:true});
   assert.ok((await actions.boundingBox()).y>=organizing.toggle.bottom,label+': organizing tools should sit below header controls');
   await page.close();
  }
 }
 console.log('PASS: actual DashboardOrganizer, 320/390/1440 widths, Day and Night, keyboard, stable 44px toggle, and no overflow.');
} finally {
 await browser?.close();
 await new Promise(resolve=>server.close(resolve));
}
