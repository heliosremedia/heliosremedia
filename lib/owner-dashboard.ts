import "server-only";
import { prisma } from "./prisma";
import { getPublicMonitorSummary } from "./uptimerobot";
import { type Attention, type OwnerDashboard, type ScheduleVisit, type Source, daysFrom, mountainTime } from "./owner-dashboard-core";
import { positiveId, readHubOwnerSchedule } from "./team-pay-schedule-reader";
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
    const coverage="Uploader confirms its own handoffs. Final QC and client delivery are not verified here.";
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
      if(id)staff[id]=person.name;
      return [person.id,person.name];
    }));
    const items=weeks.map((week):Attention=>({
      id:`pay:${week.memberId}:${week.weekStart}`, area:"Team Pay", priority:2,
      title:`${names.get(week.memberId)} submitted a week`, detail:`Week of ${week.weekStart} · Owner review required`,
      at:week.submittedAt||week.weekStart, action:"Open pay review",
      href:`/admin/team-pay?week=${week.weekStart}&memberId=${encodeURIComponent(week.memberId)}`,
    }));
    return truncated?partial(items,"Showing the first 100 submitted weeks."):connected(items);
  });
  return {pay,staff};
}

export function verifiedInquiryScope(workspaceId:string):Prisma.InquiryWhereInput {
  return {OR:[
    {assignedTo:{workspaceId}},
    {assignedToId:null,referralSubmissions:{
      some:{campaign:{createdBy:{workspaceId}}},
      every:{campaign:{createdBy:{workspaceId}}},
    }},
  ]};
}

const pendingNewsletter={
  NEEDS_REVIEW:["Newsletter ready for your review","Review edition"],
  MISSED_APPROVAL:["Newsletter missed its approval deadline","Review edition"],
  GENERATION_FAILED:["Newsletter draft couldn’t be generated","Open edition"],
  SEND_FAILED:["Newsletter couldn’t be sent","Review delivery"],
  PARTIALLY_SENT:["Newsletter delivery was incomplete","Review delivery"],
} as const;

export async function getOwnerDashboard(workspaceId:string,now=new Date()):Promise<OwnerDashboard> {
  const {day}=mountainTime(now);
  const actor=readStudioPayActor().catch(()=>null);
  const [schedule,{pay,staff},production,website,leads,content]=await Promise.all([
    ownerSchedule(workspaceId,day,daysFrom(day,6)),
    actor.then(ownerPay),
    actor.then(ownerProduction),
    source("Website and booking", async()=>{
      const [monitor,settings]=await Promise.all([
        getPublicMonitorSummary(),
        prisma.siteSettings.findFirst({where:{workspaceId},select:{bookingMode:true}}).catch(()=>null),
      ]);
      const items:Attention[]=[];
      if(!monitor.stale&&monitor.tone==="OFFLINE")
        items.push({id:"site-down",area:"Website",priority:0,title:"The public website is down",
          detail:"Availability monitoring reported an outage.",action:"Check website status",href:"/admin/settings",at:now.toISOString()});
      if(settings&&settings.bookingMode!=="ONLINE")
        items.push({id:"booking",area:"Website",priority:0,title:"Online booking is unavailable",
          detail:`Booking is set to ${settings.bookingMode.toLowerCase()}.`,action:"Review booking settings",href:"/admin/settings",at:now.toISOString()});
      const monitorNote=monitor.stale?"Website check is stale.":monitor.tone==="NOT_CONFIGURED"?"Website monitoring is not connected.":monitor.tone==="UNKNOWN"||monitor.tone==="DEGRADED"?"Current public availability could not be confirmed.":"";
      const note=[monitorNote,!settings?"Booking settings could not be verified.":""].filter(Boolean).join(" ");
      return note?partial(items,note):connected(items);
    }),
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
    source("Content approvals", async()=>{
      const rows=await prisma.newsletterEdition.findMany({
        where:{series:{createdBy:{workspaceId}},status:{in:[
          "NEEDS_REVIEW","MISSED_APPROVAL","GENERATION_FAILED","SEND_FAILED","PARTIALLY_SENT",
        ]}},orderBy:[{intendedSendAt:"asc"},{id:"asc"}],take:30,
        select:{id:true,subject:true,status:true,intendedSendAt:true},
      });
      return partial(rows.map((row):Attention=>{
        const [title,action]=pendingNewsletter[row.status as keyof typeof pendingNewsletter];
        return {id:`newsletter:${row.id}`,area:"Content",priority:row.status==="NEEDS_REVIEW"?2:1,title,
          detail:row.subject||"Untitled edition",action,href:`/admin/newsletter-studio/editions/${row.id}`,at:row.intendedSendAt.toISOString()};
      }),"Newsletter reviews are verified. Projects and standalone blog drafts do not have a workspace-owned approval signal.");
    }),
  ]);
  return { now,schedule,staff,production,pay,website,leads,content };
}
