import {uploaderMedia} from "./uploader";
import {policies} from "./policy-store";
import {createHash} from "node:crypto";
import {requireAdminSession} from "@/lib/auth/session";
import {prisma} from "@/lib/prisma";
import {positiveId,readAppointmentContact} from "@/lib/team-pay-schedule-reader";
import type {ScheduleVisit} from "@/lib/owner-dashboard-core";
import {lookupFor} from "./contacts";
import {change,followDue,type RecordState} from "./delivery-policy";


type Key=NonNullable<ScheduleVisit["contactKey"]>;
type Entry={key:Key;shootDay:string};
export type Item=RecordState & {shootDay:string;index:number;reference:string};
type Scope={workspaceId:string;userId:string;sessionVersion:number;brandId:number;owner:boolean};
export async function allowed(a:Scope){
  const s=await requireAdminSession();
  const e=process.env;
  if(e.OPS_DELIVERY_TRACKING!=="1"||e.VERCEL_ENV!=="production"||!e.HDPH_V3_TOKEN?.trim()||
    e.OPS_SAMPLE_ENABLED!=="1"||e.OPS_OWNER_CO_READ!=="today-first-page"||e.PORTAL_TEAM_HDPH_TIME_ZONE!=="America/Denver"||
    !a.brandId||a.brandId!==positiveId(e.HDPH_SUMMARY_BRAND_ID)||!a.workspaceId||
    a.workspaceId!==e.OPS_SAMPLE_WORKSPACE_ID||a.workspaceId!==e.HDPH_SUMMARY_WORKSPACE_ID||
    a.workspaceId!==s.workspaceId||a.userId!==s.userId||a.sessionVersion!==s.sessionVersion)return false;
  if(a.owner?s.role!=="OWNER"||e.OPS_OWNER_CALENDAR!=="1"||a.userId!==e.OPS_SAMPLE_OWNER_ID:
    s.role==="OWNER"||e.OPS_STAFF_READ!=="1"||e.OPS_STAFF_VERIFIED_CO_BRAND!==String(a.brandId))return false;
  return !!await prisma.adminUser.findFirst({where:actorFilter(a),select:{id:true}});
}
export function actorFilter(a:Scope){
  const {workspaceId,userId,sessionVersion}=a;
  return {id:userId,workspaceId,sessionVersion,active:true,state:"ACTIVE" as const,
    ...(a.owner?{role:"OWNER" as const}:{role:{not:"OWNER" as const},consoleGrants:{some:{workspaceId,userId,market:"CO"}}})};
}
export async function trackingFor(visits:ScheduleVisit[],owner:boolean,observed=visits){
  if(process.env.OPS_DELIVERY_TRACKING!=="1")return null;
  const {workspaceId,userId,sessionVersion}=await requireAdminSession();
  if(!workspaceId)return null;
  const brandId=positiveId(process.env.HDPH_SUMMARY_BRAND_ID);
  const a={workspaceId,userId,sessionVersion,brandId,owner};
  if(!await allowed(a))return null;
  const scope={workspaceId,brandId,market:"CO"};
  const entries:Entry[]=[];
  const add=(entry:Entry)=>{
    const index=entries.findIndex(x=>x.key.order===entry.key.order);
    if(index<0)return entries.push(entry)-1;
    const key=entries[index].key;
    return key.client===entry.key.client&&key.site===entry.key.site?index:-1;
  };
  const rows=await prisma.operationsDelivery.findMany({where:{...scope,OR:[{completedAt:null},{NOT:{issues:{isEmpty:true}}},{completedAt:{gte:new Date(Date.now()-30*86400000)}}]},
    orderBy:[{dueAt:"asc"},{shootDay:"asc"}],take:501});
  if(!await allowed(a))return null;
  const {rules}=await policies(workspaceId,"CO");
  const items:Item[]=rows.slice(0,500).map(({orderId,clientId,siteId,shootDay,promised,released,issues,releasedAt,dueAt,outcome,completedAt,revision})=>({
    reference:owner?"Order #"+orderId:"Check "+createHash("sha256").update(workspaceId+":"+brandId+":"+orderId).digest("hex").slice(0,8),index:add({key:{order:orderId,client:clientId,site:siteId},shootDay}),shootDay,promised,released,issues,releasedAt,dueAt:followDue({releasedAt,dueAt,outcome,completedAt},rules),outcome,completedAt,revision
  }));
  const links=visits.filter(v=>!v.cancelled).sort((a,b)=>a.date.localeCompare(b.date)||a.minute-b.minute)
    .map(v=>v.contactKey?add({key:v.contactKey,shootDay:v.date}):-1);
  const expires=Date.now()+30*60000;
  async function update(index:number,revision:number,form:FormData){
    "use server";
    if(!Number.isSafeInteger(index)||!entries[index]||Date.now()>expires||!await allowed(a))return "Refresh the console and check your access.";
    const {key,shootDay}=entries[index];
    const token=process.env.HDPH_V3_TOKEN!.trim();
    const verified=await readAppointmentContact({token,brandId,key}).catch(()=>null);
    if(!verified||!await allowed(a))return "Order or contact could not be verified. Nothing saved.";
    const match={...scope,orderId:key.order,clientId:key.client,siteId:key.site};
    const old=await prisma.operationsDelivery.findFirst({where:match});
    if((old?.revision??0)!==revision)return "This order changed. Refresh before saving.";
    let changes;
    try{changes=change(old,form,old?.shootDay??shootDay,new Date(),userId,(await policies(workspaceId,"CO")).rules);}
    catch(error){return error instanceof Error?error.message:"Check the submitted values.";}
    try{
      await prisma.$transaction(async db=>{
        if(!await db.adminUser.findFirst({where:actorFilter(a),select:{id:true}}))throw Error();
        if(old){
          const result=await db.operationsDelivery.updateMany({where:{...match,revision},data:{...changes,updatedBy:userId,revision:{increment:1}}});
          if(result.count!==1)throw Error();
        }else if("promised" in changes&&changes.promised){
          await db.operationsDelivery.create({data:{...match,shootDay,updatedBy:userId,...changes,promised:changes.promised,released:changes.released!,issues:[]}});
        }else throw Error();
      },{isolationLevel:"Serializable"});
    }catch{return "Couldn’t save this order. Refresh and check its latest status.";}

    return "";
  }
  const entityType="OperationsAutoHDR";
  const active=visits.filter(v=>v.cancelled===false).sort((x,y)=>x.date.localeCompare(y.date)||x.minute-y.minute);
  const uploads=await uploaderMedia(workspaceId,active,observed);
  if(!await allowed(a))return null;
  const keys=active.map(v=>v.appointment&&v.contactKey&&v.siteId===v.contactKey.site?createHash("sha256").update(JSON.stringify([
      workspaceId,brandId,scope.market,v.contactKey.order,v.contactKey.site,v.contactKey.client,v.date,v.minute,v.id
    ])).digest("hex"):"");
  const ids=keys.filter(k=>k&&keys.indexOf(k)===keys.lastIndexOf(k));
  const records=ids.length?await prisma.auditEvent.findMany({
    where:{entityType,entityId:{in:ids}},orderBy:[{createdAt:"desc"},{id:"desc"}],
    distinct:["entityId"],select:{entityId:true,id:true,metadata:true}
  }).catch(()=>null):[];
  const galleries=keys.map((key,i)=>{
    if(!records||!ids.includes(key))return null;
    const record=records?.find(r=>r.entityId===key);
    const id=(record?.metadata as {shoot?:unknown}|null)?.shoot;
    const manual=typeof id==="string"&&/^[1-9][0-9]{0,14}$/.test(id)?id:null;
    const media=uploads[i];
    const conflict=!!(manual&&media.id&&manual!==media.id);
    return {id:conflict?null:media.id??manual,manual:!!manual,conflict,media,version:record?.id??null};
  });
  async function setGallery(row:number,url:string,remove:boolean){
    "use server";
    if(!a.owner||!Number.isSafeInteger(row)||!galleries[row]||Date.now()>expires||!await allowed(a))
      return "Refresh and check your access.";
    const shoot=remove===true?null:typeof url==="string"&&/^https:\/\/www\.autohdr\.com\/edit\/([1-9][0-9]{0,14})\/?$/.exec(url.trim())?.[1];
    if(!shoot&&remove!==true)return "Paste the AutoHDR edit URL for this shoot.";
    const where={entityType,entityId:keys[row]};
    try{
      await prisma.$transaction(async db=>{
        if(!await db.adminUser.findFirst({where:actorFilter(a),select:{id:true}}))throw Error();
        const last=await db.auditEvent.findFirst({where,orderBy:[{createdAt:"desc"},{id:"desc"}],select:{id:true}});
        if((last?.id??null)!==galleries[row]?.version)throw Error();
        await db.auditEvent.create({data:{...where,actorId:userId,action:"update",
          summary:shoot?"Linked AutoHDR shoot":"Removed AutoHDR link",metadata:{shoot:shoot||null}}});
      },{isolationLevel:"Serializable"});
    }catch{return "Refresh and check the latest link before saving.";}
    return "";
  }
  return {galleries,setGallery:owner&&records?setGallery:null,rules,items,links,partial:rows.length>500,now:new Date(),update,lookup:await lookupFor(entries.map(v=>v.key),owner)};
}
