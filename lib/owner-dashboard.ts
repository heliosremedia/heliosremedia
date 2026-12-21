import "server-only";
import {commitmentOrders,recentVisitDays,mediaEvidence,type Commitment} from "./owner-commitments";
import { prisma } from "./prisma";

import { type Attention, type OwnerDashboard, type ScheduleVisit, type Source, daysFrom, mountainTime } from "./owner-dashboard-core";
import { currentPayWeek, positiveId, readWeeklyBookings, readHubOwnerSchedule } from "./team-pay-schedule-reader";
import { createStudioPayBridge } from "./studio-team-pay-bridge";
import { readStudioPayActor } from "./studio-team-pay-actor";
import type { Prisma } from "@/app/generated/prisma/client";

const connected = <T>(value: T): Source<T> => ({state:"ready",value});
const unavailable = (note: string) => ({state:"unavailable" as const,note});
const unconnected = (note: string) => ({state:"not-connected" as const,note});
const partial = <T>(value:T, note:string): Source<T> => ({state:"partial",value,note});

async function source<T>(name: string, read: () => Promise<Source<T>>): Promise<Source<T>> {
  try { return await read(); }
  catch { return unavailable(`${name} could not be verified. Refresh to check again.`); }
}

export async function ownerSchedule(workspaceId:string, from:string, through:string): Promise<Source<ScheduleVisit[]>> {
  return source("Team Shoots", async () => {
    const token=process.env.HDPH_V3_TOKEN?.trim(), brandId=positiveId(process.env.HDPH_SUMMARY_BRAND_ID);
    if(!token||!brandId||process.env.HDPH_SUMMARY_WORKSPACE_ID!==workspaceId||process.env.PORTAL_TEAM_HDPH_TIME_ZONE!=="America/Denver")
      return unconnected("The Mountain-time schedule is not connected for this workspace.");
    const result=await readHubOwnerSchedule({token,brandId,from,through});
    return result.state==="partial" ? partial(result.visits,"Some appointments could not be verified. Check Team Shoots for the complete schedule.") : connected(result.visits);
  });
}

const bridge = createStudioPayBridge({timeoutMs: 8_000});
type OwnerSource = Awaited<ReturnType<typeof readStudioPayActor>>;

export async function ownerProduction(actor:OwnerSource): Promise<Source<Attention[]>> {
  return source("Uploader", async () => {
    if(actor?.role!=="OWNER" || !process.env.TEAM_PAY_BRIDGE_SECRET) return unconnected("Uploader reporting is not connected for this owner account.");
    const result=await bridge(actor,{action:"owner-dashboard-production"});
    if(!("production" in result)) throw Error();
    const stages = {
      "verification": ["Upload verification needs attention", "Check the saved batch and its verification status."],
      "editor-handoff": ["Editor handoff needs attention", "Check the failed handoff and confirm the editor notification."],
      "triage": ["Uploader flagged a shoot", "Open the shoot and review the unresolved production flag."],
    };
    const items = result.production.items.map((row):Attention => ({
      id:`production:${row.siteId}`, area:"Production", priority:1, title:stages[row.stage][0],
      detail:[row.property,row.owners.length?row.owners.join(", "):null,stages[row.stage][1]].filter(Boolean).join(" · "),
      at:row.at, action:"Review shoot", href:`/admin/production-status/${row.siteId}`,
    }));
    const coverage="Uploader reports held uploads and editor handoffs. It does not supply deadlines for today, tomorrow or late work.";
    return partial(items,result.production.partial?`The Uploader list is capped. ${coverage}`:coverage);
  });
}

async function ownerPay(actor:OwnerSource):Promise<{pay:Source<Attention[]>;staff:Record<number,string>}> {
  const staff:Record<number,string>={};
  const pay=await source("Team Pay",async()=>{
    if(actor?.role!=="OWNER" || !process.env.TEAM_PAY_BRIDGE_SECRET) return unconnected("Team Pay reporting is not connected for this owner account.");
    const result=await bridge(actor,{action:"owner-dashboard-pay"});
    if(!("dashboardPay" in result))throw Error();
    const {enrolled,weeks,partial:truncated}=result.dashboardPay;
    let staffMap:Record<string,unknown>={};
    try{staffMap=JSON.parse(process.env.PORTAL_TEAM_HDPH_STAFF_MAP||"{}")||{};}catch{}
    const names=new Map(enrolled.map(person=>{
      const id=positiveId(staffMap[person.id]);
      if(id && Object.values(staffMap).filter(value=>positiveId(value)===id).length===1)staff[id]=person.name;
      return [person.id,person.name];
    }));
    const items=weeks.map((week):Attention=>({
      id:`pay:${week.memberId}:${week.weekStart}`, area:"Team Pay", priority:2,
      title:`${names.get(week.memberId)} submitted a week`, detail:`Week of ${week.weekStart}${week.submittedAt?` · Submitted ${mountainTime(new Date(week.submittedAt)).day}`:""}`,
      at:week.submittedAt||week.weekStart, action:"Open pay review",
      href:`/admin/team-pay?week=${week.weekStart}&memberId=${encodeURIComponent(week.memberId)}`,
    }));
    return truncated?partial(items,"Showing the first 100 submitted weeks."):connected(items);
  });
  return {pay,staff};
}

export function verifiedInquiryScope(workspaceId:string):Prisma.InquiryWhereInput {
  const recordedOwner = { action:"INQUIRY_CREATED", metadata:{path:["siteWorkspaceId"], equals:workspaceId} };
  const anyRecordedOwner = { action:"INQUIRY_CREATED", metadata:{path:["siteWorkspaceId"], string_starts_with:""} };
  return {OR:[
    {activities:{some:recordedOwner}},
    {activities:{none:anyRecordedOwner}, OR:[
      {assignedTo:{workspaceId}},
      {assignedToId:null,referralSubmissions:{
        some:{campaign:{createdBy:{workspaceId}}},
        every:{campaign:{createdBy:{workspaceId}}},
      }},
    ]},
  ]};
}

export function ownerBookings(workspaceId:string,now:Date){
  return source("Weekly bookings",async()=>{
      const token=process.env.HDPH_V3_TOKEN?.trim(), brand=positiveId(process.env.HDPH_SUMMARY_BRAND_ID);
      if(!token||!brand||process.env.HDPH_SUMMARY_WORKSPACE_ID!==workspaceId)return unconnected("Booking history is not connected for this workspace.");
      return readWeeklyBookings(token,brand,currentPayWeek(now),now);
    });
}

export async function getOwnerDashboard(workspaceId:string,now=new Date()):Promise<OwnerDashboard> {
  const {day}=mountainTime(now);
  const actor=readStudioPayActor().catch(()=>null);
  const [schedule,recentVisits,{pay,staff},production,leads,bookings]=await Promise.all([
    ownerSchedule(workspaceId,day,daysFrom(day,6)),
    ownerSchedule(workspaceId,daysFrom(day,-recentVisitDays),daysFrom(day,-1)),
    actor.then(ownerPay),
    actor.then(ownerProduction),
    source("Inquiries", async()=>{
      const rows=await prisma.inquiry.findMany({
        where:{status:"NEW",...verifiedInquiryScope(workspaceId)},orderBy:[{createdAt:"asc"},{id:"asc"}],take:31,
        select:{id:true,name:true,propertyAddress:true,createdAt:true,assignedTo:{select:{displayName:true}}},
      });
      return partial(rows.slice(0,30).map((row):Attention=>({
        id:`lead:${row.id}`,area:"Leads",priority:1,title:`Reply to ${row.name}`,
        detail:[row.propertyAddress,row.assignedTo?.displayName||"Unassigned"].filter(Boolean).join(" · "),
        at:row.createdAt.toISOString(),action:"Open inquiry",href:`/admin/inquiries?inquiry=${encodeURIComponent(row.id)}`,
      })),rows.length>30?"Showing the first 30 verified inquiries. Some unassigned inquiries have no workspace ownership record."
        :"Verified workspace inquiries only. Unassigned website submissions with no ownership record are outside this count.");
    }),
    ownerBookings(workspaceId,now),
  ]);
  const ownerId=positiveId(process.env.TEAM_PAY_HD_OWNER_STAFF_ID);
  const identity=await actor;
  if(ownerId && identity?.role==="OWNER" && identity.userId===process.env.TEAM_PAY_OWNER_USER_ID && process.env.TEAM_PAY_WORKSPACE_ID===workspaceId){
    const owner=await prisma.adminUser.findFirst({where:{id:identity.userId,workspaceId,role:"OWNER",active:true},select:{displayName:true}}).catch(()=>null);
    if(owner?.displayName?.trim())staff[ownerId]=owner.displayName.trim();
  }
  const commitments=await source<Commitment[]>("Client commitments",async()=>{
    if(!schedule.value && !bookings.value && !recentVisits.value)return unavailable("Appointment and booking records could not be verified.");
    const orders=commitmentOrders(day,bookings.value||[],[...(recentVisits.value||[]),...(schedule.value||[])]);
    // Limit remote gallery checks, not the list of known outstanding services.
    const rows=await Promise.all(orders.map(async (visit,index)=>{
      let media:string[]=[];
      if(visit.siteId && index<12){
        try {
          const response=await fetch(`https://api.hd.pics/sites/${visit.siteId}?expand=media`,{
            headers:{"hd-token":process.env.HDPH_V3_TOKEN!},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(4500)});
          if(response.ok)media=mediaEvidence((await response.json()).data,visit.siteId,positiveId(process.env.HDPH_SUMMARY_BRAND_ID));
        } catch { /* Preserve order evidence when the site read fails. */ }
      }
      return {id:visit.id,siteId:visit.siteId,property:visit.property,href:visit.href,media,tasks:visit.openTasks||[]};
    }));
    const deadline=(row:Commitment)=>row.tasks.map(task=>task.dueDay).filter((day):day is string=>Boolean(day)).sort()[0]||"9999";
    rows.sort((a,b)=>deadline(a).localeCompare(deadline(b)));
    return partial(rows,`This week’s bookings and visits today or in the previous seven days. ${recentVisits.state!=="ready"?"Recent visit coverage is incomplete. ":""}${orders.length>12?"Gallery checks cover the first 12 orders.":""}`);
  });
  return { commitments,bookings,now,schedule,staff,production,pay,leads };
}
