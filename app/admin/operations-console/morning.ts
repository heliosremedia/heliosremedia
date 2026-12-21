import {deadline} from "./rules";
import {policies} from "./policy-store";
import {createHash} from "node:crypto";
import {requireAdminSession} from "@/lib/auth/session";
import {prisma} from "@/lib/prisma";
import {positiveId,readHubOwnerSchedule,recentColoradoOrders} from "@/lib/team-pay-schedule-reader";
import {allowed,actorFilter} from "./tracking";
import {lookupFor} from "./contacts";
import {localDay,move} from "./period";
import {scheduleRows} from "./photographers";
import {siteUrl} from "./hub";

import {productionFor} from "./production";
import type {ScheduleVisit} from "@/lib/owner-dashboard-core";
export async function morningFor(owner:boolean,current:ScheduleVisit[],full=false){
 const {workspaceId,userId,sessionVersion}=await requireAdminSession();
 const env=process.env,token=env.HDPH_V3_TOKEN?.trim(),brandId=positiveId(env.HDPH_SUMMARY_BRAND_ID);
 if(!workspaceId||!token||env.OPS_CONTACTS!=="staff"||env[owner?"OPS_OWNER_PLANNING":"OPS_STAFF_PLANNING"]!=="1")return null;
 const scope={workspaceId,userId,sessionVersion,owner,brandId};
 if(!await allowed(scope))return null;
 const now=new Date(), tomorrow=move(localDay(now,"America/Denver"),1);
 const [production,book,plan]=await Promise.all([
  productionFor(scope,current,now,full).catch(()=>null),
  recentColoradoOrders(token,brandId,now).catch(()=>null),
  full?null:readHubOwnerSchedule({token,brandId,from:tomorrow,through:tomorrow,coloradoOnly:"owner-history"}).catch(()=>null)
 ]);
 const visits=(plan?.visits??[]).filter(v=>!v.cancelled&&v.date===tomorrow).sort((a,b)=>a.minute-b.minute);
 const rows=await scheduleRows(visits);
 const entries=[
  ...(book?.orders??[]).map(o=>({key:o.key,property:o.property,stamp:o.created,kind:"contact",crew:"",url:siteUrl(o.key.site),flags:[] as string[],visit:""})),
  ...rows.map((r,i)=>({key:visits[i].contactKey,property:r.property,stamp:String(r.minute),kind:"access",crew:r.photographers?.filter(Boolean).join(", ")||"",url:r.siteUrl,visit:visits[i].id,
   flags:[r.conflict?"Same-time conflict":"",r.coverage!=="Assigned"?r.coverage:"",r.property==="Address missing"?"Check address":"",!visits[i].contactKey?"Check order contact":""].filter(Boolean)}))
 ];
 const lookup=await lookupFor(entries.map(e=>e.key),owner);
 if(!lookup)return null;
 const ids=entries.map(({key,kind,visit})=>createHash("sha256").update(JSON.stringify([workspaceId,brandId,"CO",kind,key,visit])).digest("hex"));
 const entityType="OperationsMorning";
 const history=await prisma.auditEvent.findMany({where:{entityType,entityId:{in:ids}},select:{entityId:true,action:true,createdAt:true},orderBy:[{createdAt:"desc"},{id:"desc"}],distinct:["entityId"]});
 const status=ids.map(id=>history.find(x=>x.entityId===id)?.action==="verified");
 const names=new Map<number,string>();
 // Bound automatic name lookups. Other contacts remain available on demand.
 const priority=entries.map((e,i)=>({e,i})).filter(({e,i})=>e.key&&!status[i]);
 const selected=["access","contact"].flatMap(kind=>priority.filter(p=>p.e.kind===kind).slice(0,2));
 await Promise.all(selected.map(async({i})=>{
  const person=await lookup(i).catch(()=>null);
  if(person)names.set(i,person.name);
 }));
 if(!await allowed(scope))return null;
 async function mark(i:number){
  "use server";
  if(process.env[owner?"OPS_OWNER_PLANNING":"OPS_STAFF_PLANNING"]!=="1"||!Number.isSafeInteger(i)||i<0||i>=ids.length||!await allowed(scope)||!await lookup!(i))return false;
  return prisma.$transaction(async db=>{
   if(!await db.adminUser.findFirst({where:actorFilter(scope),select:{id:true}}))return false;
   const entityId=ids[i];
   const last=await db.auditEvent.findFirst({where:{entityType,entityId},orderBy:[{createdAt:"desc"},{id:"desc"}]});
   if((last?.action==="verified")!==status[i])return false;
   await db.auditEvent.create({data:{entityId,entityType,actorId:userId,action:status[i]?"reopened":"verified",
    summary:(entries[i].kind==="access"?"Property access":"Booking contact")+(status[i]?" reopened":" confirmed")}});
   return true;
  },{isolationLevel:"Serializable"});
 }
 const reminders=env.OPS_DIRECTORY==="staff"||owner&&env.OPS_DIRECTORY==="owner"?
  await prisma.operationsContact.count({where:{workspaceId,market:"CO",brandId,nextAt:{lte:now}}}).catch(()=>null):null;
 const policy=await policies(workspaceId,"CO");
 return {rules:policy.rules,production,now:now.getTime(),reminders,lookup,mark,tomorrow,book:book?(book.partial?"partial":"ok"):"error",plan:plan?.state??"error",
  items:entries.map(({key,kind,property,stamp,url,flags,crew},i)=>({due:kind==="contact"?deadline(Date.parse(stamp),"booking",policy.at(status[i]?history.find(h=>h.entityId===ids[i])?.createdAt.getTime():undefined)):0,kind,crew,property,stamp,url,flags,i,linked:!!key,name:names.get(i),done:status[i],confirmed:history.find(h=>h.entityId===ids[i])?.createdAt.getTime()}))};
}
