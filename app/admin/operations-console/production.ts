import {createHash} from "node:crypto";
import {prisma} from "@/lib/prisma";
import {readHubOwnerSchedule} from "@/lib/team-pay-schedule-reader";
import type {ScheduleVisit} from "@/lib/owner-dashboard-core";
import {trackingFor,allowed,actorFilter} from "./tracking";
import {lookupFor} from "./contacts";
import {localDay,move} from "./period";
import {assignedNames} from "./photographers";
import {siteUrl} from "./hub";
import {updateStage,type Stage} from "./deadlines";

type Key=NonNullable<ScheduleVisit["contactKey"]>;
type Snapshot={key:Key;day:string;stage:Stage};
export async function productionFor(scope:Parameters<typeof allowed>[0],current:ScheduleVisit[],now:Date,full=false){
 const {workspaceId,brandId,owner,userId}=scope;
 if(!await allowed(scope))return null;
 const today=localDay(now,"America/Denver"),yesterday=move(today,-1);
 const token=process.env.HDPH_V3_TOKEN!;
 const past=await readHubOwnerSchedule({token,brandId,from:move(today,full?-7:-3),through:full?today:yesterday,coloradoOnly:"owner-history"}).catch(()=>null);
 const hash=(data:unknown)=>createHash("sha256").update(JSON.stringify(data)).digest("hex");
 const entityType="OpsProduction-"+hash([workspaceId,brandId,"CO"]);
 const id=(k:Key)=>hash([k.order,k.client,k.site]);
 const history=await prisma.auditEvent.findMany({where:{entityType},orderBy:[{createdAt:"desc"},{id:"desc"}],distinct:["entityId"],
  select:{entityId:true,id:true,metadata:true}});
 const latest=new Map(history.map(h=>[h.entityId,h]));
 const visits=new Map<string,ScheduleVisit>();
 let partial=!past||past.state==="partial";
 for(const v of [...(past?.visits??[]),...current]){
  if(v.cancelled||v.date>today)continue;
  if(!v.contactKey){partial=true;continue;}
  const code=id(v.contactKey),old=visits.get(code);
  if(!old||v.date>old.date||v.date===old.date&&v.minute>old.minute)visits.set(code,v);
 }
 const prior=await prisma.operationsDelivery.findMany({where:{workspaceId,market:"CO",brandId,releasedAt:{not:null}},
  select:{orderId:true,siteId:true,clientId:true}});
 const released=new Set(prior.map(r=>id({order:r.orderId,client:r.clientId,site:r.siteId})));
 const carry:Snapshot[]=[];
 for(const h of history){
  const snapshot=h.metadata as Snapshot|null;
  if(!snapshot?.key||h.entityId!==id(snapshot.key)||visits.has(h.entityId)||released.has(h.entityId))continue;
  carry.push(snapshot);
 }
 const extra=await lookupFor(carry.map(r=>r.key),owner);
 const verified=await Promise.all(carry.slice(0,4).map((_,i)=>extra?.(i).catch(()=>null)));
 for(const [i,r] of carry.entries()){
  const person=verified[i];
  if(i<4&&!person){partial=true;continue;}
  visits.set(id(r.key),{date:r.day,minute:0,property:person?.property||"Tracked shoot · "+r.day,contactKey:r.key,siteId:person?r.key.site:undefined,
   id:id(r.key),cancelled:false,staffIds:[],uncovered:false,href:"",openTasks:[]});
 }
 const list=[...visits.values()].sort((a,b)=>a.date.localeCompare(b.date)||a.minute-b.minute);
 const [tracking,names]=await Promise.all([trackingFor(list,owner),assignedNames(list).catch(()=>new Map<number,string>())]);
 if(!tracking||!await allowed(scope))return null;
 const entries=list.map((v,i)=>{
  const key=v.contactKey!,event=latest.get(id(key)),state=event?.metadata as Snapshot|undefined;
  return {key,version:event?.id,stage:state?.stage??null,day:state?.day??v.date,index:tracking.links[i]};
 });
 const lookup=await lookupFor(entries.map(r=>r.key),owner);
 const expires=Date.now()+30*60000;
 async function record(i:number,form:FormData){
  "use server";
  if(!Number.isSafeInteger(i)||!entries[i]||Date.now()>expires||!await allowed(scope)||!lookup||!await lookup(i))return "Refresh and verify the order before saving.";
  const {key,day,stage,version}=entries[i];
  const entityId=createHash("sha256").update(JSON.stringify([key.order,key.client,key.site])).digest("hex");
  let next;
  try{next=updateStage(stage,form,day,Date.now())}catch(e){return e instanceof Error?e.message:"Check the event time."}
  const metadata={key,day,stage:next};
  return prisma.$transaction(async db=>{
   if(!await db.adminUser.findFirst({where:actorFilter(scope),select:{id:true}}))return "Refresh your access.";
   const last=await db.auditEvent.findFirst({where:{entityType,entityId},orderBy:[{createdAt:"desc"},{id:"desc"}]});
   if(last?.id!==version)return "Another update was saved. Refresh this order.";
   const final=await db.operationsDelivery.findFirst({where:{workspaceId,brandId,market:"CO",orderId:key.order,releasedAt:{not:null}}});
   if(final)return "Final delivery is already recorded.";
   await db.auditEvent.create({data:{entityType,entityId,metadata,actorId:userId,action:String(form.get("action")),summary:"Staff-confirmed shoot milestone"}});
   return "";
  },{isolationLevel:"Serializable"});
 }
 return {tracking,record,yesterday,partial,items:entries.map(({stage,day,index,key},i)=>({
  stage,day,index,i,crew:list[i].staffIds.map(n=>names.get(n)).filter(Boolean).join(", "),property:list[i].property,url:siteUrl(list[i].siteId),done:list[i].appointment?.done,total:list[i].appointment?.tasks,services:list[i].appointment?.services.join(" · ")||"",
  start:list[i].id===id(key)?null:list[i].minute,final:released.has(id(key))
 }))};
}
