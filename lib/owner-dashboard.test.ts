import assert from "node:assert/strict";
import test from "node:test";
import {attentionQueue,mountainTime,ownerStudioAlerts,scheduleForDay} from "./owner-dashboard-core.ts";
import {ownerDashboardFixture} from "./owner-dashboard-fixtures.ts";
import {readHubOwnerSchedule} from "./team-pay-schedule-reader.ts";

test("busy day separates cancellations and split visits, with business urgency and exact links",()=>{
  const data=ownerDashboardFixture("busy");
  const plan=scheduleForDay(data.schedule,data.now);
  assert.equal(plan.today.length,4);
  assert.equal(plan.next?.property,"450 Alpine Court");
  assert.deepEqual(plan.today.filter(visit=>visit.property==="82 South Willow Road").map(visit=>visit.minute),[750,930]);
  assert.equal(plan.changes[0].property,"36 Meadow View");
  assert.equal(plan.upcoming.length,1);
  const items=attentionQueue(data);
  assert.equal(items[0].area,"Shoots");
  assert.equal(new URL(items[0].href,"https://studio.example").pathname,"/admin/shoots/103");
  assert(items.some(item=>item.href==="/admin/team-pay?week=2026-11-30&memberId=sample"));
  assert(!items.some(item=>item.area==="Leads"));
  assert.equal(items.filter(item=>item.id==="booking").length,0);
});

test("quiet and failed sources retain distinct states; stale incidents do not become active tasks",()=>{
  const quiet=ownerDashboardFixture("quiet");
  const failed=ownerDashboardFixture("unavailable");
  assert.equal(quiet.schedule.state,"ready");
  assert.equal(failed.schedule.state,"unavailable");
  assert.equal(scheduleForDay(failed.schedule,failed.now).next,undefined);
  assert.equal(attentionQueue(failed).length,0);
  assert.deepEqual(mountainTime(new Date("2026-12-08T06:55:00Z")),{day:"2026-12-07",minute:1435});
});

test("August Acadia scheduled Facebook and AUDIT approved social entries stay outside owner decisions",()=>{
  const data=ownerDashboardFixture("quiet");
  const alert={severity:"critical" as const,message:"Review sample",date:data.now,href:"/admin/email-studio",action:"Review"};
  const studioAlerts=ownerStudioAlerts(true,[
    {...alert,id:"email:1",type:"Email"},
    {...alert,id:"social:1",message:"August Acadia Facebook scheduled",date:new Date("2026-08-10"),type:"Social",severity:"attention",href:"/admin/social-studio/campaigns/1"},
    {...alert,id:"audit",type:"Social",message:"AUDIT approved / ready"},
    {...alert,id:"job:1",type:"Scheduled job"},
  ]);
  const queue=attentionQueue({...data,studioAlerts});
  assert.deepEqual(queue,[]);
  assert.equal(ownerStudioAlerts(false,[]).state,"unavailable");
});

test("appointment reader uses shoot dates, verifies brand, and retains current coverage and cancellation evidence",async()=>{
  const tasks=[
    {taskId:2,taskStatus:"undone",shoot:"2026-12-07T08:15:00",teamMemberId:null},
    {taskId:3,taskStatus:"cancelled",shoot:"2026-12-07T07:15:00",teamMemberId:54},
    {taskId:4,taskStatus:"undone",shoot:"2026-12-07T10:15:00",teamMemberId:54},
    {taskId:5,taskStatus:"done",shoot:"2026-12-07T10:15:00",teamMemberId:58},
    {taskId:6,taskStatus:"undone",shoot:null,teamMemberId:null},
  ];
  const result=await readHubOwnerSchedule({token:"synthetic",brandId:12,from:"2026-12-07",through:"2026-12-13",
    fetcher:async(_,init)=>{
      const query=JSON.parse(String(init?.body));
      assert.equal(query.shootDateFrom,"2026-12-07");
      assert(!("users" in query));
      return Response.json({data:[
        {brandId:13,orderId:21,status:"incomplete",tasks},
        {brandId:12,orderId:22,status:"incomplete",orderDate:"2020-01-01",location:{address:"Sample home"},tasks},
      ]});
    }});
  assert.equal(result.state,"ready");
  assert.equal(result.visits.length,3);
  assert(result.visits.some(visit=>visit.uncovered&&visit.minute===495));
  assert(result.visits.some(visit=>visit.cancelled));
  assert.deepEqual(result.visits.find(visit=>visit.minute===615)?.staffIds,[54,58]);
  assert(result.visits.every(visit=>visit.href==="/admin/shoots/22?date=2026-12-07"));
});

test("failed source throws and ambiguous task data is partial",async()=>{
  const options={token:"synthetic",brandId:12,from:"2026-12-07",through:"2026-12-13"};
  await assert.rejects(()=>readHubOwnerSchedule({...options,fetcher:async()=>new Response(null,{status:503})}));
  const partial=await readHubOwnerSchedule({...options,fetcher:async()=>Response.json({data:[{
    brandId:12,orderId:22,status:"incomplete",tasks:[{taskId:2,taskStatus:"undone",shoot:"2026-12-07",teamMemberId:null}],
  }]})});
  assert.deepEqual(partial,{state:"partial",visits:[]});
});

test("a Monday visit does not imply a new booking or a due date",()=>{
  const data=ownerDashboardFixture("return");
  assert.equal(scheduleForDay(data.schedule,data.now).today.length,1);
  assert.equal(data.bookings.value?.length,0);
  assert.deepEqual(data.commitments.value?.[0].media,["Photos visible on released site","2D tour present","3D tour present"]);
  assert.deepEqual(data.commitments.value?.[0].tasks.map(t=>t.label),["Showcase Film"]);
  assert.equal(data.commitments.value?.[1].tasks[0].dueDay,undefined);
  assert.deepEqual(attentionQueue(data),[]);
});

test("open services exclude the package wrapper and cancelled add-ons",async()=>{
  const {openServices,dueLabel,mediaEvidence}=await import("./owner-commitments.ts");
  assert.deepEqual(openServices([{type:"package",productName:"Showcase",taskStatus:"undone"},
    {type:"product",productName:"Showcase Film",taskStatus:"undone",teamMemberId:1},
    {type:"product",productName:"Cancelled add-on",taskStatus:"cancelled"}]),[{label:"Showcase Film",staffId:1}]);
  assert.equal(dueLabel(undefined,"2026-12-07"),"No verified due date");
  assert.throws(()=>mediaEvidence({siteId:1,brandId:2,media:[]},1,3));
});

test("weekly bookings use created timestamps, Denver boundaries, and workspace brand",async()=>{
  const {readWeeklyBookings}=await import("./team-pay-schedule-reader.ts");
  const order={orderId:12,brandId:3,status:"complete",createDate:"2026-12-07T07:00:00Z",tasks:[{taskStatus:"done"}]};
  const result=await readWeeklyBookings("fixture",3,"2026-12-07",new Date("2026-12-08T17:00:00Z"),async(_,init)=>{
    assert(JSON.parse(String(init?.body)).createDateFrom);
    return Response.json({data:[order,{...order,orderId:13,createDate:"2026-12-07T06:59:59Z"},{...order,orderId:14,brandId:4},{...order,orderId:15,status:"cancelled"}]});
  });
  assert.deepEqual(result.value?.map(row=>row.id),[12]);
});

test("only explicit date evidence can place service work in a deadline bucket",async()=>{
  const {openServices,dueLabel}=await import("./owner-commitments.ts");
  const task={type:"product",taskStatus:"undone",productName:"Example film",shoot:"2026-12-05T08:45:00"};
  const dates=[undefined,"2026-12-06","2026-12-07","2026-12-08","2026-02-30","2026-12-08T06:00:00Z"];
  assert.deepEqual(openServices(dates.map(dueDate=>({...task,dueDate}))).map(row=>dueLabel(row.dueDay,"2026-12-07")),
    ["No verified due date","Late · 2026-12-06","Due today","Due tomorrow","No verified due date","Due today"]);
});

test("assigned and unassigned lines on one booked visit do not make an uncovered appointment",async()=>{
  const task={shoot:"2026-12-07T08:45:00",taskStatus:"undone"};
  const result=await readHubOwnerSchedule({token:"synthetic",brandId:12,from:"2026-12-07",through:"2026-12-13",
    fetcher:async()=>Response.json({data:[{brandId:12,orderId:23,status:"incomplete",tasks:[
      {...task,taskId:1,teamMemberId:null},{...task,taskId:2,teamMemberId:12}]}]})});
  assert.equal(result.visits.length,1);
  assert.equal(result.visits[0].uncovered,false);
});

test("production summary counts a site once across due tasks and handoff exceptions",async()=>{
  const {productionWorkload}=await import("./owner-dashboard-core.ts");
  const data=ownerDashboardFixture("busy");
  const row=data.commitments.value![0];
  const due={label:"Review",staffId:1,dueDay:"2026-12-07"};
  data.commitments={state:"ready",value:[{...row,siteId:208,tasks:[due,due]},
    {...row,id:"other-order",tasks:[{...due,dueDay:"2026-12-05"}]}, {...row,id:"later",tasks:[{...due,dueDay:"2026-12-08"}]}]};
  assert.equal(productionWorkload(data,"2026-12-07"),2);
  data.commitments={state:"stale",value:data.commitments.value};
  assert.equal(productionWorkload(data,"2026-12-07"),1);
});

test("prior-week order remains a single open film after Monday midnight Mountain",async()=>{
  const {commitmentOrders,openServices}=await import("./owner-commitments.ts");
  const {readWeeklyBookings}=await import("./team-pay-schedule-reader.ts");
  const {productionWorkload}=await import("./owner-dashboard-core.ts");
  const now=new Date("2026-12-08T07:01:00Z"), day=mountainTime(now).day;
  const tasks=[{type:"package",taskId:71,productName:"Showcase package",taskStatus:"undone"},
    {type:"product",taskId:72,productName:"Showcase Film",taskStatus:"undone",shoot:"2026-12-07T08:45:00",teamMemberId:1}];
  const order={orderId:106,brandId:9,siteId:42,status:"incomplete",createDate:"2026-12-04T17:00:00Z",tasks};
  const fetcher=async()=>Response.json({data:[order]});
  const bookings=await readWeeklyBookings("fixture",9,"2026-12-07",now,fetcher);
  assert.deepEqual(bookings.value,[]);
  const past=await readHubOwnerSchedule({token:"fixture",brandId:9,from:"2026-12-01",through:"2026-12-07",fetcher});
  assert.equal(past.visits.length,1);
  const rows=commitmentOrders(day,bookings.value!,past.visits);
  assert.equal(rows.length,1);
  assert.deepEqual(rows[0].openTasks,openServices([tasks[1]]));
  assert.equal(rows[0].href,"/admin/shoots/106?date=2026-12-07");
  assert.deepEqual(commitmentOrders("2026-12-15",[],past.visits),[]);
  const data=ownerDashboardFixture("overnight");
  assert.equal(data.commitments.value?.[0].tasks.length,1);
  assert.equal(data.commitments.value?.[0].tasks[0].dueDay,undefined);
  assert.equal(productionWorkload(data,day),0);
  assert.deepEqual(attentionQueue(data),[]);
});

test("tomorrow counts distinct verified sites across Mountain midnight",async()=>{
  const {sitesDueTomorrow}=await import("./owner-dashboard-core.ts");
  const {commitments}=ownerDashboardFixture("tomorrow");
  assert.equal(sitesDueTomorrow(commitments,mountainTime(new Date("2026-12-08T06:59:59Z")).day),"1");
  assert.equal(sitesDueTomorrow(commitments,mountainTime(new Date("2026-12-08T07:00:00Z")).day),"0");
  assert.equal(sitesDueTomorrow(ownerDashboardFixture("overnight").commitments,"2026-12-08"),"Unverified · partial");
  assert.equal(sitesDueTomorrow({state:"stale",value:[]},"2026-12-08"),"Stale");
});
