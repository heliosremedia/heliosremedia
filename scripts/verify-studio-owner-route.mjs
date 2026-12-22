import assert from "node:assert/strict";
import {chromium} from "playwright";
import {createSessionToken, SESSION_COOKIE} from "../lib/auth/token.ts";

const origin="http://127.0.0.1:3094";
const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH});
try {
  const context=await browser.newContext();
  await context.route(/^https?:\/\/(?!127\.0\.0\.1:3094\/)/, route=>route.abort());
  const page=await context.newPage();
  const denied=await context.request.get(origin+"/admin",{maxRedirects:0});
  assert.equal(denied.status(),307);
  assert.equal(new URL(denied.headers().location,origin).pathname,"/login");

  async function signIn(role,id="fixture-"+role.toLowerCase()){
    const token=createSessionToken({userId:id,role,sessionVersion:1,
      displayName:"Fixture User",email:"fixture@example.invalid"});
    await context.addCookies([{name:SESSION_COOKIE,value:token,url:origin}]);
  }
  await signIn("OWNER");
  for(const width of [1440,390]){
    await page.setViewportSize({width,height:900});
    for(const scenario of ["busy","return","quiet","unavailable"]){
      await page.goto(origin+"/admin?scenario="+scenario,{timeout:120000});
      await page.getByRole("heading",{name:"Owner dashboard",exact:true}).waitFor();
      const root=page.locator("section").filter({has:page.getByRole("heading",{name:"Owner dashboard",exact:true})}).first();
      assert(!/Assigned staff #|Wind River|558325|Acadia Facebook/.test(await root.innerText()));
      for(const theme of ["Day","Night"]){
        const trigger=page.getByRole("button",{name:/^Appearance:/}).filter({visible:true}).first();
        // A server-rendered button can appear before hydration attaches its handlers.
        await trigger.click();
        const option=page.getByRole("menuitemradio",{name:theme,exact:true});
        try { await option.waitFor({timeout:1000}); }
        catch { await trigger.click(); }
        await option.click();
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        const summary=root.locator("summary").filter({hasText:/new inquir(?:y|ies) awaiting follow-up/}).first();
        if(await summary.count()){
          await summary.focus();
          await page.keyboard.press("Enter");
          assert(await summary.evaluate(s=>s.parentElement.open));
          await page.keyboard.press("Enter");
        }
        await page.getByRole("heading",{name:"Owner dashboard",exact:true}).scrollIntoViewIfNeeded();
        if(["busy","return"].includes(scenario))await page.screenshot({path:`.studio-appearance-qa/owner-${scenario}-${width}-${theme}.png`});
      }
      const links=await root.locator("a[href*='record=']").evaluateAll(nodes=>[...new Set(nodes.map(a=>a.href))]);
      for(const url of links){
        assert(url.startsWith(origin+"/admin?"));
        const record=await context.request.get(url);
        assert.equal(record.status(),200);
        assert((await record.text()).includes("Synthetic preview record"));
      }
    }
  }
  for(const [id,expected] of [["fixture-viewer",[]],["fixture-one",["UPLOADER"]],["fixture-ops",[]],["fixture-pay",["MY_PAY"]],["fixture-both",["UPLOADER","TEAM_PORTAL","TEAM_PORTAL","MY_PAY"]]]){
    // A former owner with an unexpired cookie must receive their current permissions.
    await signIn("OWNER",id);
    await page.goto(origin+"/admin");
    await page.getByRole("heading",{name:"Your portals"}).waitFor();
    assert.deepEqual(await page.locator("form input[name=permission]").evaluateAll(inputs=>inputs.map(i=>i.value)),expected);
    assert.equal(await page.getByRole("button",{name:"Sign out"}).count(),1);
    assert.equal(await page.locator('a[href^="/admin/"]').count(),0);
  }
  for(const path of ["/admin/team-pay","/admin/production-standards","/admin/clients","/admin/email-studio","/admin/settings","/admin/blog","/admin/client-portals","/admin/production-console","/api/admin/inquiries","/admin/operations-console/today"]){
    assert.equal((await context.request.get(origin+path)).status(),403,path);
  }
  assert.equal((await context.request.post(origin+"/admin")).status(),403);
  const launch = permission=>context.request.post(origin+"/api/portal-access/operations",{
    headers:{origin:"https://heliosremedia-fixture-helios-real-estate-media.vercel.app",host:"heliosremedia-fixture-helios-real-estate-media.vercel.app"},
    form:{action:"launch",permission},maxRedirects:0,
  });
  assert.equal((await launch("OPERATIONS")).status(),403);
  // The fixture drops the grant between rendering the tile and submitting it.
  const revoked=await launch("MY_PAY");
  assert.equal(revoked.status(),303);
  assert.equal(revoked.headers().location,"/portal-access?result=denied");
  for(const width of [390,1440]){
    await page.setViewportSize({width,height:900});
    for(const theme of ["Day","Night"]){
      await page.getByRole("button",{name:/^Appearance:/}).click();
      await page.getByRole("menuitemradio",{name:theme,exact:true}).click();
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await page.screenshot({path:`.studio-appearance-qa/viewer-${width}-${theme}.png`});
    }
  }
  assert.equal((await context.request.get(origin+"/client-portal")).status(),200);
  for(const slug of ["published","draft"]){
    const response=await context.request.get(origin+"/blog/"+slug);
    assert.equal((await response.text()).includes("Article "+slug),slug==="published");
  }
  await signIn("VIEWER","fixture-manager");
  await page.goto(origin+"/admin");
  await page.getByRole("link",{name:"Operation Console"}).click();
  await page.getByRole("heading",{name:"Morning worklist"}).waitFor();
  for(const role of ["ADMIN","EDITOR"]){
    await signIn(role);
    await page.goto(origin+"/admin");
    await page.getByRole("heading",{name:"Dashboard",exact:true}).waitFor();
    assert((await (await context.request.get(origin+"/blog/draft")).text()).includes("Article draft"));
  }
  await signIn("VIEWER","fixture-both");
  await page.goto(origin+"/admin");
  await page.getByRole("button",{name:"Sign out"}).click();
  await page.waitForURL(origin+"/login");
  assert(!(await context.cookies()).some(cookie=>cookie.name===SESSION_COOKIE));
  assert.equal((await context.request.get(origin+"/admin",{maxRedirects:0})).status(),307);
  console.log("Shared logout cleared the Viewer cookie and /admin required login.");
  console.log("Owner dashboard, Viewer grants and restrictions, scoped Console, blog visibility, public client portal and higher roles passed.");
}finally{
  await browser.close();
}
