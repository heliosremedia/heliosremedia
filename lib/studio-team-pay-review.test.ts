import assert from "node:assert/strict";
import test from "node:test";
import { createHmac } from "node:crypto";
import { createStudioPayBridge, TeamPayBridgeError, UPLOADER_PAY_BRIDGE, type Actor, type Bridge } from "./studio-team-pay-bridge.ts";
import { handleStudioPay, STUDIO_ORIGIN } from "./studio-team-pay-review.ts";
import { RECIPIENTS_ACTION_BODY, RECIPIENTS_PATH, teamPayRecipients } from "./studio-team-pay-recipients.ts";

const owner: Actor = { userId:"studio-owner", role:"OWNER", email:"owner@example.test" };
const admin: Actor = { userId:"studio-admin", role:"ADMIN", email:"admin@example.test" };
const clock = () => new Date("2026-11-23T17:00:00Z");
const weekStart = "2026-11-16";
const memberId = "verified-photographer";
const line = { date:"2026-11-17", label:"<x> Completed service", cents:15000, kind:"basic" as const, serviceRef:"123:456" };
const existing = { memberId,weekStart,revision:3,status:"submitted" as const,ready:true,lines:[line] };
const target = `/admin/team-pay?week=${weekStart}&memberId=${memberId}`;
const bridge: Bridge = async (_actor, req) => req.action==="list" ? {enrolled:[{id:memberId,name:"Photographer & team"}],weeks:[existing]} : {week:existing};
const form = (action: string, data: Record<string,string> = {}, origin = STUDIO_ORIGIN) =>
  new Request(STUDIO_ORIGIN+"/admin/team-pay", {
    method:"POST",headers:{origin},body:new URLSearchParams({action,memberId,weekStart,expectedRevision:"3",...data}),
  });
const get = (path=target) => new Request(STUDIO_ORIGIN+path);

test("signed-out exact revision link preserves its authenticated destination without fetching pay data", async()=>{
  const r = await handleStudioPay(get(target+"&revision=3"),{readActor:async()=>null,bridge:async()=>assert.fail("no lookup on unauthenticated link"),clock});
  assert.equal(r.status,303);
  assert.equal(new URL(r.headers.get("location")!,STUDIO_ORIGIN).searchParams.get("next"),target+"&revision=3");
  assert.equal(r.headers.get("cache-control"),"private, no-store");
});

test("admin sees exact protected submission without authority to submit a forged approval",async()=>{
  const opts = {readActor:async()=>admin,bridge,clock};
  const r = await handleStudioPay(get(target+"&revision=3"),opts);
  const html = await r.text();
  assert.equal(r.headers.get("Referrer-Policy"),"no-referrer");
  assert.match(html,/Awaiting owner approval/);
  assert.match(html,/\$150\.00/);
  assert.match(html,/&lt;x&gt; Completed service/);
  assert.doesNotMatch(html,/<x>|Approve signed revision/);
  const attempt = await handleStudioPay(form("review",{confirmApproval:"yes"}),{...opts,bridge:async()=>assert.fail("read-only admin mutation reached bridge")});
  assert.equal(attempt.status,403);
});

test("owner sees stale notice and stale writer never appears successful",async()=>{
  let writes=0;
  const opts={readActor:async()=>owner,clock,writesEnabled:true,bridge: (async(a,q)=>{
    if(q.action==="review"){writes++; assert.equal(q.expectedRevision,2); throw new TeamPayBridgeError(409);}
    return bridge(a,q);
  }) as Bridge};
  const staleLink = await handleStudioPay(get(target+"&revision=2"),opts);
  const html = await staleLink.text();
  assert.equal(staleLink.headers.get("Referrer-Policy"),"no-referrer");
  assert.match(html,/no longer current/);
  assert.doesNotMatch(html,/Approve signed revision|Completed service/);
  const stalePost = await handleStudioPay(form("review",{confirmApproval:"yes",expectedRevision:"2"}),opts);
  assert.equal(stalePost.status,409);
  assert.equal(writes,1);
  assert.doesNotMatch(await stalePost.text(),/signed revision is approved/);
});

test("owner posts confirmation only after close and only from Studio origin",async()=>{
  const writes:unknown[]=[];
  const opts={clock,readActor:async()=>owner,writesEnabled:true,bridge:(async(a,q)=>{writes.push(q); return bridge(a,q);}) as Bridge};
  const noCheck=await handleStudioPay(form("review"),opts);
  assert.equal(noCheck.status,422);
  const current=await handleStudioPay(form("review",{weekStart:"2026-11-23",confirmApproval:"yes"}),opts);
  assert.equal(current.status,422);
  const foreign=await handleStudioPay(form("review",{confirmApproval:"yes"},"https://another.heliosrealestatemedia.com"),opts);
  assert.equal(foreign.status,403);
  assert.equal((await handleStudioPay(form("review",{confirmApproval:"yes"},"null"),opts)).status,403);
  assert.equal((await handleStudioPay(new Request(STUDIO_ORIGIN+"/admin/team-pay",{method:"POST",body:new URLSearchParams({confirmApproval:"yes"})}),opts)).status,403);
  assert.equal(writes.length,0);
  const approved=await handleStudioPay(form("review",{confirmApproval:"yes"}),opts);
  assert.equal(approved.status,303);
  assert.match(approved.headers.get("location")!,/saved=approved/);
  assert.deepEqual(writes,[{action:"review",memberId,weekStart,expectedRevision:3,decision:"approve"}]);
});

test("only form-bearing pay-review pages permit the browser to preserve same-origin POST Origin",async()=>{
  const opts = {readActor:async()=>owner,clock,writesEnabled:true,bridge};
  const verify = async (label: RegExp, fixture = opts) => {
    const r=await handleStudioPay(get(),fixture);
    assert.equal(r.headers.get("Referrer-Policy"),"same-origin");
    assert.match(r.headers.get("Content-Security-Policy")??"",/form-action 'self'/);
    assert.match(await r.text(),label);
  };
  await verify(/Approve signed revision/);
  await verify(/Save weekly draft/,{...opts,bridge:async(a,q)=>q.action==='get'?{week:{...existing,status:'draft'}}:bridge(a,q)});
  const list=await handleStudioPay(get(`/admin/team-pay?week=${weekStart}`),opts);
  assert.equal(list.headers.get("Referrer-Policy"),"no-referrer");
  assert.doesNotMatch(await list.text(),/<form/);
  const readOnly=await handleStudioPay(get(),{...opts,writesEnabled:false});
  assert.equal(readOnly.headers.get("Referrer-Policy"),"no-referrer");
});

test("owner can save a specialty review hold, not release it or attribute duplicate/future lines",async()=>{
  const writes:unknown[]=[];
  const opts={clock,readActor:async()=>owner,writesEnabled:true,bridge:(async(a,q)=>{writes.push(q); return bridge(a,q);}) as Bridge};
  const specialty={line_0_date:"2026-11-17",line_0_label:"Twilight",line_0_kind:"real_twilight",line_0_serviceRef:"123:456",line_0_amount:""};
  const release=(fields:Record<string,string>)=>handleStudioPay(form("save",{...specialty,ready:"yes",reconciled:"yes",...fields}),opts);
  assert.equal((await release({})).status,422);
  assert.equal((await release({line_0_amount:"175"})).status,422);
  assert.equal((await release({line_0_amount:"175",line_0_reason:"verified",line_0_date:"2026-11-24"})).status,422);
  const duplicate = {...specialty,line_0_amount:"175",line_0_reason:"verified",line_1_date:"2026-11-18",line_1_label:"duplicate",line_1_kind:"basic",line_1_serviceRef:"123:456",line_1_amount:"150"};
  assert.equal((await release(duplicate)).status,422);
  assert.equal(writes.length,0);
  assert.equal((await handleStudioPay(form("save",specialty),opts)).status,303);
  assert.deepEqual(writes,[{action:"save",memberId,weekStart,expectedRevision:3,lines:[{date:"2026-11-17",label:"Twilight",kind:"real_twilight",serviceRef:"123:456",cents:null}],ready:false,noWork:false,reconciled:false}]);
});

test("empty no-work release requires positive reconciliation, not an absent draft treated as $0",async()=>{
  let submitted: unknown;
  const opts={clock,readActor:async()=>owner,writesEnabled:true,bridge:(async(a,q)=>{submitted=q;return bridge(a,q);}) as Bridge};
  assert.equal((await handleStudioPay(form("save",{ready:"yes",reconciled:"yes"}),opts)).status,422);
  assert.equal((await handleStudioPay(form("save",{ready:"yes",noWork:"yes"}),opts)).status,422);
  assert.equal((await handleStudioPay(form("save",{ready:"yes",noWork:"yes",reconciled:"yes"}),opts)).status,303);
  assert.deepEqual(submitted,{action:"save",memberId,weekStart,expectedRevision:3,lines:[],ready:true,noWork:true,reconciled:true});
});

test("bridge signs and pins exact bytes without crossing cookie or provider data",async()=>{
  const secret="a".repeat(43), ts=String(Math.floor(clock().getTime()/1000));
  const fetcher:typeof fetch=async(url,init)=>{
    assert.equal(url,UPLOADER_PAY_BRIDGE);
    assert.equal(init?.credentials,"omit");
    assert.equal(init?.redirect,"error");
    const h = new Headers(init?.headers), body = String(init?.body);
    assert.equal(h.get("cookie"),null);
    assert.equal(h.get("x-helios-pay-ts"),ts);
    assert.equal(h.get("x-helios-pay-signature"),createHmac("sha256",secret).update(ts+"\n"+body).digest("hex"));
    assert.deepEqual(JSON.parse(body),{action:"get",memberId,weekStart,actorId:owner.userId,actorRole:owner.role,email:owner.email});
    return Response.json({week:existing});
  };
  const b=createStudioPayBridge({secret,clock:()=>clock().getTime(),fetcher});
  assert.deepEqual(await b(owner,{action:"get",memberId,weekStart}),{week:existing});
  await assert.rejects(()=>b(admin,{action:"review",memberId,weekStart,expectedRevision:3,decision:"approve"}),e=>e instanceof TeamPayBridgeError&&e.status===403);
});

test("recipients route rejects wrong scope and stale requests before touching the workspace roster",async()=>{
  const secret="b".repeat(43), now=clock().getTime(), ts=String(Math.floor(now/1000));
  let reads=0;
  const opts={secret,workspaceId:"private-workspace",ownerId:owner.userId,clock:()=>now,fetchRoster:async(workspace:string)=>{
    reads++;assert.equal(workspace,"private-workspace");
    return [{id:owner.userId,email:owner.email,role:owner.role},{id:admin.userId,email:admin.email,role:admin.role}];
  }};
  const req=(stamp=ts,scope=RECIPIENTS_PATH,body=RECIPIENTS_ACTION_BODY)=>{
    const sig=createHmac("sha256",secret).update(scope+"\n"+stamp+"\n"+body).digest("hex");
    return new Request(STUDIO_ORIGIN+RECIPIENTS_PATH,{method:"POST",body,headers:{"content-type":"application/json","x-helios-pay-ts":stamp,"x-helios-pay-signature":sig}});
  };
  assert.equal((await teamPayRecipients(req(ts,"/team-portal/internal/v1"),opts)).status,403);
  assert.equal((await teamPayRecipients(req(String(Number(ts)-46)),opts)).status,403);
  assert.equal((await teamPayRecipients(req(ts,RECIPIENTS_PATH,"{}"),opts)).status,403);
  assert.equal(reads,0);
  const r=await teamPayRecipients(req(),opts);
  assert.equal(r.status,200);
  assert.equal(r.headers.get("cache-control"),"private, no-store");
  assert.deepEqual(await r.json(),{admins:[{id:owner.userId,email:owner.email,role:owner.role}]});
  const designated=await teamPayRecipients(req(),{...opts,adminIds:JSON.stringify([admin.userId])});
  assert.deepEqual(await designated.json(),{admins:[{id:owner.userId,email:owner.email,role:owner.role},{id:admin.userId,email:admin.email,role:admin.role}]});
  const wrongOwner=await teamPayRecipients(req(),{...opts,ownerId:'Other-owner'});
  assert.equal(wrongOwner.status,503);
  assert.equal(reads,3);
});

test("bridge refuses to present a merely successful HTTP status as exact approval or draft receipt", async () => {
  const b = createStudioPayBridge({secret:"a".repeat(43),env:{TEAM_PAY_WRITES_ENABLED:"true"},fetcher:async()=>Response.json({week:existing})});
  await assert.rejects(
    ()=>b(owner,{action:"review",memberId,weekStart,expectedRevision:3,decision:"approve"}),
    e=>e instanceof TeamPayBridgeError && e.status===503,
  );
  await assert.rejects(
    ()=>b(owner,{action:"save",memberId,weekStart,expectedRevision:3,lines:[line],ready:false,noWork:false,reconciled:false}),
    e=>e instanceof TeamPayBridgeError && e.status===503,
  );
  const exact = createStudioPayBridge({secret:"a".repeat(43),env:{TEAM_PAY_WRITES_ENABLED:"true"},fetcher:async()=>Response.json({week:{...existing,status:"approved"}})});
  const receipt = await exact(owner,{action:"review",memberId,weekStart,expectedRevision:3,decision:"approve"});
  assert.ok("week" in receipt && receipt.week?.status==="approved");
});

test("assignments load on explicit request and show only escaped, scoped references beside the review", async () => {
  let calls=0;
  const opts={clock,readActor:async()=>admin,bridge:(async(a,q)=>{
    if(q.action!=="sources") return bridge(a,q);
    calls++;
    assert.deepEqual(q,{action:"sources",memberId,weekStart});
    return {source:{state:"ready",visits:[{date:"2026-11-17",address:"<private property>",timeLabel:"11:30 AM",refs:["12:34","12:56"]}]}};
  }) as Bridge};
  const plain=await handleStudioPay(get(target),opts);
  assert.match(await plain.text(),/Load assignments/);
  assert.equal(calls,0);
  const r=await handleStudioPay(get(target+"&source=1&revision=3"),opts);
  const html=await r.text();
  assert.match(html,/scheduled assignments, not proof of attendance or pay/);
  assert.match(html,/&lt;private property&gt;/);
  assert.match(html,/<code>12:34<\/code>, <code>12:56<\/code>/);
  assert.doesNotMatch(html,/<private property>|Approve signed revision/);
  assert.equal(calls,1);
  const stale=await handleStudioPay(get(target+"&source=1&revision=2"),opts);
  assert.doesNotMatch(await stale.text(),/HDPhotoHub assignments/);
  assert.equal(calls,1);
});

test("source failure never presents a no-work week or prevents exact owner approval", async () => {
  const opts={clock,readActor:async()=>owner,writesEnabled:true,bridge:(async(a,q)=>{
    if(q.action==="sources") throw new TeamPayBridgeError(503);
    return bridge(a,q);
  }) as Bridge};
  const html=await (await handleStudioPay(get(target+"&source=1"),opts)).text();
  assert.match(html,/Assignments are unavailable/);
  assert.doesNotMatch(html,/No eligible work was confirmed/);
  assert.match(html,/Approve signed revision/);
});

test("source bridge fails closed on malformed visit or out-of-week response",async()=>{
  const b=createStudioPayBridge({secret:"a".repeat(43),fetcher:async()=>Response.json({
    source:{state:"ready",visits:[{date:"2026-11-24",address:"Other week",timeLabel:"3PM",refs:["12:34"]}]},
  })});
  await assert.rejects(()=>b(owner,{action:"sources",memberId,weekStart}),e=>e instanceof TeamPayBridgeError&&e.status===503);
});

test("designated owner can open the isolated training demo, and read-only admins do not see the link", async () => {
  const trainingLink = '<a href="/admin/team-portal-sample/my-pay.html"><span>My Pay Training (Sample)</span></a>';
  for (const path of ["/admin/team-pay", target]) {
    for (const actor of [owner, admin]) {
      const response = await handleStudioPay(get(path), {readActor:async()=>actor, bridge, clock});
      assert.equal(response.status, 200);
      assert.equal((await response.text()).includes(trainingLink), actor === owner);
    }
  }
});

test("Team Pay tools move into the owner sidebar and Production Standards opens separately",async()=>{
  const url=get("/admin/team-pay");
  const exact=async (actor:Actor,rateCardsEnabled=true)=>await (await handleStudioPay(url,{readActor:async()=>actor,bridge,clock,rateCardsEnabled})).text();
  const html=await exact(owner);
  const rail=html.split('<aside class="studio-rail">')[1].split('</aside>')[0];
  assert.match(rail,/aria-label="Team Pay tools"[\s\S]*Rate Cards[\s\S]*View as Photographer[\s\S]*My Pay Training \(Sample\)/);
  assert.match(rail,/production-standards\?open=operations" target="_blank" rel="noopener noreferrer"/);
  assert.doesNotMatch(html.split('<main id="main"')[1],/View as Photographer|My Pay Training \(Sample\)/);
  assert.doesNotMatch(await exact(admin),/aria-label="Team Pay tools"/);
  assert.doesNotMatch(await exact(owner,false),/<span>Rate Cards<\/span>/);
});


test("manual pay and source reference are grouped, closed by default, and stay open after requesting more rows", async()=>{
  const draft = {...existing,status:"draft" as const};
  const opts = {readActor:async()=>owner,clock,writesEnabled:true,bridge:(async (_a,q)=>{
    if(q.action==="list") return {enrolled:[{id:memberId,name:"Austin"}],weeks:[draft]};
    if(q.action==="sources") return {source:{state:"ready",visits:[]}};
    return {week:draft};
  }) as Bridge};
  const plain = await (await handleStudioPay(get(),opts)).text();
  assert.match(plain,/<details class="card pay-manual" id="manual-pay-entry"><summary>Manual pay entry/);
  assert.ok(plain.indexOf('id="manual-pay-entry"') < plain.indexOf('id="assigned-visits"'));
  assert.match(plain,/expanded=1#manual-pay-entry/);
  assert.match(plain,/name="line_5_label"/);
  assert.doesNotMatch(plain,/name="line_39_label"/);
  const expanded = await (await handleStudioPay(get(target+"&expanded=1"),opts)).text();
  assert.match(expanded,/id="manual-pay-entry" open><summary>Manual pay entry/);
  assert.match(expanded,/name="line_39_label"/);
  const sources = await (await handleStudioPay(get(target+"&source=1"),opts)).text();
  assert.match(sources,/id="manual-pay-entry" open><summary>Manual pay entry/);
  assert.match(sources,/No matching scheduled assignments/);
  const submitted = await (await handleStudioPay(get(),{...opts,bridge})).text();
  assert.match(submitted,/Approve signed revision[\s\S]+id="manual-pay-entry"><summary>Assignment reference/);
  assert.doesNotMatch(submitted,/Save weekly draft/);
});

test("both Studio menus keep Rate Cards visible and group preview and training in a closed disclosure", async()=>{
  const opts={readActor:async()=>owner,bridge,clock,rateCardsEnabled:true};
  const html = await (await handleStudioPay(get(),opts)).text();
  const menus = Array.from(html.matchAll(/<nav aria-label="Studio destinations">([\s\S]*?)<\/nav>/g),m=>m[1]);
  assert.equal(menus.length,2);
  for(const nav of menus){
    const disclosure=nav.match(/<details class="studio-pay-preview"><summary>Preview &amp; training[\s\S]*?<\/details>/);
    assert.ok(disclosure);
    assert.match(disclosure[0],/View as Photographer[\s\S]+My Pay Training \(Sample\)/);
    assert.match(nav.split(disclosure[0])[0],/Rate Cards/);
    assert.match(nav.split(disclosure[0])[1],/Production Standards[\s\S]+Uploader/);
  }
  const adminHtml = await (await handleStudioPay(get(),{...opts,readActor:async()=>admin})).text();
  assert.doesNotMatch(adminHtml,/<details class="studio-pay-preview">/);
});

test("one-time tip and bonus are manual weekly entries, not rate card fields", async()=>{
 const writes:unknown[]=[];
 const opts={clock,readActor:async()=>owner,writesEnabled:true,rateCardsEnabled:true,bridge:(async(a,q)=>{
  if(q.action==="rate-cards") return {cards:[],legacyRates:{}};
  if(q.action==="photographer-preview-members") return {photographers:[{id:memberId,name:"Fixture photographer"}]};
  if(q.action==="save") writes.push(q);
  if(q.action==="get") return {week:{...existing,status:"draft"}};
  return bridge(a,q);
 }) as Bridge};
 const rates=await (await handleStudioPay(get("/admin/team-pay?view=rates&memberId="+memberId),opts)).text();
 assert.match(rates,/Tips &amp; bonuses/);
 assert.match(rates,/extras=1#pay-extras/);
 const edit=await (await handleStudioPay(get("/admin/team-pay?view=rates&memberId="+memberId+"&edit=1"),opts)).text();
 assert.doesNotMatch(edit,/name="rate_(tip|bonus)"/);
 const body=await (await handleStudioPay(get(target+"&extras=1"),opts)).text();
 assert.match(body,/id="manual-pay-entry" open/);
 assert.match(body,/<option value="tip">Tip/);
 assert.match(body,/<option value="bonus">Bonus/);
 const lines={
  line_0_date:"2026-11-17",line_0_kind:"tip",line_0_amount:"30.25",line_0_reason:"Client gratuity",
  line_1_date:"2026-11-18",line_1_kind:"bonus",line_1_amount:"125.00",line_1_reason:"Training coverage",
 };
 for(const invalid of [{line_0_amount:"0"},{line_0_amount:""},{line_0_reason:""},{line_0_serviceRef:"123:456"},{line_0_date:"2026-11-24"}]){
  assert.equal((await handleStudioPay(form("save",{...lines,...invalid}),opts)).status,422);
 }
 assert.equal(writes.length,0);
 assert.equal((await handleStudioPay(form("save",{...lines,reconciled:"yes",ready:"yes"}),opts)).status,303);
 const save=writes[0] as {lines:{kind:string;label:string;cents:number;serviceRef:string}[]};
 assert.deepEqual(save.lines.map(l=>[l.kind,l.label,l.cents]),[["tip","Tip",3025],["bonus","Bonus",12500]]);
 assert.equal(new Set(save.lines.map(l=>l.serviceRef)).size,2);
 assert.ok(save.lines.every(l=>/^manual:extra-/.test(l.serviceRef)));
});

test("owner can navigate to a separate Quarterly Bonus plan from Rate Cards",async()=>{
 const calls:unknown[]=[];
 const opts={clock,readActor:async()=>owner,writesEnabled:true,rateCardsEnabled:true,bonusEnabled:true,bridge:(async(a,q)=>{
  if(q.action==="photographer-preview-members")return {photographers:[{id:memberId,name:"Fixture photographer"}]};
  if(q.action==="rate-cards")return {cards:[],legacyRates:{}};
  if(q.action.startsWith("quarter-bonus")){calls.push(q);return {bonus:null};}
  return bridge(a,q);
 }) as Bridge};
 const path="/admin/team-pay?view=bonus&memberId="+memberId+"&quarter=2027-01-01";
 assert.match(await (await handleStudioPay(get("/admin/team-pay?view=rates&memberId="+memberId),opts)).text(),/Manage quarterly bonus/);
 assert.equal((await handleStudioPay(get(path),{...opts,readActor:async()=>admin})).status,403);
 assert.equal((await handleStudioPay(get(path),{...opts,readActor:async()=>null})).headers.get("location"),"/login?next="+encodeURIComponent(path));
 const edit=await handleStudioPay(get(path),opts);
 assert.equal(edit.status,200);
 assert.equal(edit.headers.get("referrer-policy"),"same-origin");
 assert.match(await edit.text(),/Save quarter settings/);
 const submit={quarter:"2027-01-01",expectedRevision:"0",tier:"3",target:"3000.00",percent:"10.00",cap:"500.00"};
 assert.equal((await handleStudioPay(form("quarter-bonus-save",submit),opts)).status,303);
 assert.deepEqual(calls.at(-1),{action:"quarter-bonus-save",memberId,quarter:"2027-01-01",expectedRevision:0,tier:3,targetCents:300000,rateBps:1000,capCents:50000});
 assert.equal((await handleStudioPay(form("quarter-bonus-save",{...submit,percent:"101"}),opts)).status,422);
 assert.equal((await handleStudioPay(form("quarter-bonus-approve",{quarter:"2026-07-01",sourceKey:"a".repeat(32)}),opts)).status,422);
 assert.equal((await handleStudioPay(form("quarter-bonus-approve",{quarter:"2026-07-01",sourceKey:"a".repeat(32),confirmQuarterBonus:"yes"}),opts)).status,303);
});
