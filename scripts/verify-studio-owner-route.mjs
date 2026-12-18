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

  async function signIn(role){
    const token=createSessionToken({userId:"fixture-"+role.toLowerCase(),role,sessionVersion:1,
      displayName:"Fixture User",email:"fixture@example.invalid"});
    await context.addCookies([{name:SESSION_COOKIE,value:token,url:origin}]);
  }
  await signIn("OWNER");
  for(const width of [1440,390]){
    await page.setViewportSize({width,height:900});
    for(const scenario of ["busy","return","quiet","unavailable","overnight","tomorrow"]){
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
        const eyebrow=page.getByText(/Mountain Time$/).filter({visible:true}).first();
        assert.equal(await eyebrow.evaluate(el=>getComputedStyle(el).color),theme==="Day"?"rgb(154, 64, 13)":"rgb(240, 138, 76)");
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        const cards=page.getByRole("navigation",{name:"Owner dashboard summaries"}).getByRole("link");
        assert.equal(await cards.count(),4);
        const expected={tomorrow:["0","0","0","0"],overnight:["0","—","0","0"],busy:["4","1+","1+","1"],return:["1","—","0","0"],quiet:["0","0","0","0"],unavailable:["—","—","—","—"]};
        assert.deepEqual(await cards.locator("strong").allTextContents(),expected[scenario]);
        const tomorrow={tomorrow:"1",busy:"1+ · partial",return:"Unverified · partial",overnight:"Unverified · partial",quiet:"0",unavailable:"Unavailable"};
        assert(await cards.nth(1).getByText("Due tomorrow · "+tomorrow[scenario],{exact:true}).isVisible());
        if(scenario==="unavailable")assert((await cards.nth(2).innerText()).includes("Last check stale"));
        if(scenario==="overnight"){
          const detail=page.getByRole("region",{name:"Production & client commitments"});
          assert((await detail.innerText()).includes("Showcase Film · Open · No verified due date"));
          const content=await detail.innerText();
          assert.match(content,/1 verified open service line\b/i);
          assert.match(content,/Photos visible on released site/);
          assert.match(content,/No verified handoff exceptions/);
          assert(!(await detail.innerText()).includes("Showcase package"));
        }
        if(scenario==="quiet" || scenario==="overnight")assert.equal(await page.getByRole("heading",{name:"Decisions for Jake"}).count(),0);
        for(const card of await cards.all()){
          const target=await card.getAttribute("href");
          await card.focus();
          await page.keyboard.press("Enter");
          await page.locator(target).waitFor({state:"visible"});
          assert.equal(new URL(page.url()).hash,target);
        }
        await page.mouse.move(0,0);
        await cards.first().evaluate(card=>{
          document.activeElement?.blur();
          document.querySelectorAll("details[open]").forEach(panel=>panel.open=false);
          for(let parent=card.parentElement;parent;parent=parent.parentElement)parent.scrollTop=0;
          window.scrollTo(0,0);
        });
        await page.waitForFunction(()=>{const card=document.querySelector('nav[aria-label="Owner dashboard summaries"] a');
          const bounds=card.getBoundingClientRect();
          return card.contains(document.elementFromPoint(bounds.left+10,bounds.top+10));
        });
        if(["busy","return","tomorrow"].includes(scenario))await page.screenshot({path:`.studio-appearance-qa/owner-${scenario}-${width}-${theme}.png`});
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
  await signIn("VIEWER");
  await page.goto(origin+"/admin");
  await page.getByRole("heading",{name:"Dashboard",exact:true}).waitFor();
  assert.equal(await page.getByRole("heading",{name:"Owner dashboard",exact:true}).count(),0);
  assert.equal((await context.request.get(origin+"/admin/owner-dashboard-preview")).status(),404);
  console.log("Owner and viewer routes, anonymous redirect, six scenarios, twenty-four viewport/theme combinations and fixture drilldowns passed.");
}finally{
  await browser.close();
}
