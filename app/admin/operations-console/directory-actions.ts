"use server";
import {morningFor} from "./morning";
export async function attentionWork(){
 const session=await requireAdminSession();
 return morningFor(session.role==="OWNER",[],true);
}
import {policies} from "./policy-store";
import {requireAdminSession} from "@/lib/auth/session";
import {prisma} from "@/lib/prisma";
import {positiveId,directoryPage,directoryContact,readHubOwnerSchedule,recentColoradoOrders} from "@/lib/team-pay-schedule-reader";
import {actorFilter,allowed} from "./tracking";
import {lookupFor} from "./contacts";
import {assignedNames} from "./photographers";
import {flags,normalize,outcomeChange,searchText,tiles} from "./directory-policy";
import {localDay,move} from "./period";
import {missing,followDue} from "./delivery-policy";
import {productionFor} from "./production";
import {createHash} from "node:crypto";

async function scope(){
 const s=await requireAdminSession(),env=process.env;
 const a={workspaceId:s.workspaceId,userId:s.userId,sessionVersion:s.sessionVersion,owner:s.role==="OWNER",brandId:positiveId(env.HDPH_SUMMARY_BRAND_ID)};
 if(!a.workspaceId||env.OPS_CONTACTS!=="staff"||!(env.OPS_DIRECTORY==="staff"||a.owner&&env.OPS_DIRECTORY==="owner")||!await allowed(a))throw Error("Check directory access");
 return a;
}
const whereFor=(a:Awaited<ReturnType<typeof scope>>)=>({workspaceId:a.workspaceId,market:"CO",brandId:a.brandId});
const keyFor=(r:{orderId:number;clientId:number;siteId:number})=>({order:r.orderId,client:r.clientId,site:r.siteId});
export async function refreshPage(month:string,offset:number){
 const a=await scope();
 if(!a.owner||process.env.OPS_DIRECTORY_IMPORT!=="1"||typeof month!=="string"||!/^20\d\d-(0[1-9]|1[012])$/.test(month))throw Error("Import disabled");
 const token=process.env.HDPH_V3_TOKEN!,brandId=a.brandId;
 const {keys,next,skipped}=await directoryPage(token,brandId,month,offset);
 const result=await indexKeys(a,keys,next);
 return {...result,skipped:skipped+result.skipped};
}
type Key=Parameters<typeof directoryContact>[0]["key"];
export async function refreshWork(offset:number){
 const a=await scope();
 if(!Number.isSafeInteger(offset)||offset<0||offset>700||process.env[a.owner?"OPS_OWNER_PLANNING":"OPS_STAFF_PLANNING"]!=="1")throw Error();
 const now=new Date(),tomorrow=move(localDay(now,"America/Denver"),1);
 const token=process.env.HDPH_V3_TOKEN!,brandId=a.brandId;
 const [book,plan,deliveries]=await Promise.all([
  recentColoradoOrders(token,brandId,now),
  readHubOwnerSchedule({token,brandId,from:tomorrow,through:tomorrow,coloradoOnly:"owner-history"}),
  prisma.operationsDelivery.findMany({where:{...whereFor(a),completedAt:null},orderBy:{orderId:"asc"},take:500})
 ]);
 const unique=new Map<number,Key>();
 for(const k of [...plan.visits.filter(v=>!v.cancelled&&v.date===tomorrow).map(v=>v.contactKey),...book.orders.map(o=>o.key),...deliveries.map(keyFor)]){
  if(!k)continue;
  const prior=unique.get(k.order);
  if(prior&&(prior.client!==k.client||prior.site!==k.site))throw Error("Conflicting order");
  unique.set(k.order,k);
 }
 const keys=[...unique.values()].sort((x,y)=>x.order-y.order);
 const result=await indexKeys(a,keys.slice(offset,offset+5),keys.length>offset+5?offset+5:null);
 return {...result,partial:book.partial||plan.state==="partial"||deliveries.length===500};
}
async function indexKeys(a:Awaited<ReturnType<typeof scope>>,keys:Key[],next:number|null){
 const token=process.env.HDPH_V3_TOKEN!,brandId=a.brandId;
 let count=0;
 for(const key of keys){
  const verified=await directoryContact({token,brandId,key});
  if(!verified||!await allowed(a))continue;
  const identity={...whereFor(a),orderId:key.order};
  const data={search:searchText(verified.contact,key.order,key.site),shoots:verified.shoots,bookedAt:verified.bookedAt,verifiedAt:new Date()};
  await prisma.$transaction(async db=>{
   if(!await db.adminUser.findFirst({where:actorFilter(a)}))throw Error();
   const where={workspaceId_market_brandId_orderId:identity};
   const old=await db.operationsContact.findUnique({where});
   if(old&&(old.clientId!==key.client||old.siteId!==key.site))throw Error("Order changed");
   await db.operationsContact.upsert({where,create:{...identity,clientId:key.client,siteId:key.site,...data},update:data});
  },{isolationLevel:"Serializable"});
  count++;
 }
 return {count,next,skipped:keys.length-count};
}
export async function directory(query="",filter=-1,page=0,related=""){
 const a=await scope(),where=whereFor(a),now=new Date();
 if(typeof query!=="string"||query.length>120||typeof related!=="string"||related.length>80||
  !Number.isInteger(filter)||filter< -1||filter>=tiles.length||!Number.isSafeInteger(page)||page<0||page>20000)throw Error();
 const term=normalize(query);
 if(query.trim()&&(!term||/[%\\]/.test(term)))throw Error("Check search");
 const anchor=related?await prisma.operationsContact.findFirst({where:{...where,id:related}}):null;
 if(related&&!anchor)throw Error();
 const rows=await prisma.operationsContact.findMany({where:{...where,...(anchor?{clientId:anchor.clientId}:{}),
  ...(term?{search:{contains:term.replaceAll("_","\\_")}}:{})},orderBy:[{bookedAt:"desc"},{id:"asc"}],select:{id:true,orderId:true,clientId:true,siteId:true,bookedAt:true,shoots:true,outcome:true,recordedAt:true,nextAt:true,revision:true}});
 const deliveries=await prisma.operationsDelivery.findMany({where});
 const {rules}=await policies(a.workspaceId,"CO");
 const byOrder=new Map(deliveries.map(d=>[d.orderId,d]));
 const list=rows.map(r=>{
  const d=byOrder.get(r.orderId);
  const delivery=d&&d.siteId===r.siteId&&d.clientId===r.clientId?d:null;
  const due=delivery&&!delivery.completedAt&&!delivery.issues.length?followDue(delivery,rules):null;
  const active=flags(r,due,now,rules.grace);
  return {r,delivery,due,active};
 });
 const recent=list.filter(x=>x.active[0]);
 const identifiers=recent.map(({r})=>createHash("sha256").update(JSON.stringify([a.workspaceId,a.brandId,"CO","contact",keyFor(r),""])).digest("hex"));
 if(identifiers.length){
  const history=await prisma.auditEvent.findMany({where:{entityType:"OperationsMorning",entityId:{in:identifiers}},select:{entityId:true,action:true},orderBy:[{createdAt:"desc"},{id:"desc"}],distinct:["entityId"]});
  const confirmed=new Set(history.filter(h=>h.action==="verified").map(h=>h.entityId));
  recent.forEach((x,i)=>{if(confirmed.has(identifiers[i]))x.active[0]=false});
 }
 const counts=tiles.map((_,i)=>list.filter(v=>v.active[i]).length);
 const matches=list.filter(v=>filter===-1||v.active[filter]).sort((x,y)=>Number(y.active[4])-Number(x.active[4])||Number(y.active[2])-Number(x.active[2]));
 const batch=matches.slice(page*5,page*5+5);
 const lookup=await lookupFor(batch.map(v=>keyFor(v.r)),a.owner);
 if(!lookup)throw Error();
 const results=await Promise.all(batch.map(async({r,delivery,due,active},index)=>{
  const key=keyFor(r);
  const verified=await directoryContact({token:process.env.HDPH_V3_TOKEN!,brandId:a.brandId,key}).catch(()=>null);
  if(!verified||term&&!searchText(verified.contact,key.order,key.site).includes(term))return null;
  const {contact,shoots}=verified;
  const names=await assignedNames(shoots.map(s=>({...s,cancelled:false}))).catch(()=>new Map<number,string>());
  const membership=await prisma.communicationClientWorkspace.findFirst({where:{workspaceId:a.workspaceId,
   client:{hdPhotoHubUserId:r.clientId,normalizedEmail:contact.email,archivedAt:null}},select:{brokerage:true}});
  const gaps=delivery?missing(delivery):[];
  return {id:r.id,index,name:contact.name,property:contact.property||"Check property in Hub",brokerage:membership?.brokerage,
   shoots:shoots.map(s=>({time:s.time,team:s.staffIds.map(id=>names.get(id)||"Check photographer in Hub").join(", ")})),
   outcome:r.outcome,recordedAt:r.recordedAt,nextAt:r.nextAt,due,revision:r.revision,active,
   delivery:gaps.length?"Missing · "+gaps.join(", "):delivery?.completedAt?"Receipt confirmed":delivery?.releasedAt?"Final delivery confirmed":"Delivery not confirmed"};
 }));
 if(!await allowed(a))throw Error();
 return {lookup,counts,rows:results.filter(r=>r!==null),partial:results.includes(null),more:matches.length>(page+1)*5,
  canImport:a.owner&&process.env.OPS_DIRECTORY_IMPORT==="1"};
}
export async function recordContact(id:string,revision:number,outcome:string,next:string){
 const a=await scope();
 if(typeof id!=="string"||typeof next!=="string"||next.length>30||!Number.isSafeInteger(revision))return false;
 const where={...whereFor(a),id,revision};
 const r=await prisma.operationsContact.findFirst({where});
 if(!r)return false;
 const key=keyFor(r);
 const lookup=await lookupFor([key],a.owner);
 if(!lookup||!await lookup(0)||!await allowed(a))return false;
 const data=outcomeChange(outcome,next,new Date());
 return prisma.$transaction(async db=>{
  if(!await db.adminUser.findFirst({where:actorFilter(a),select:{id:true}}))return false;
  if(!(await db.operationsContact.updateMany({where,data:{...data,revision:{increment:1},recordedBy:a.userId}})).count)return false;
  await db.auditEvent.create({data:{entityType:"OperationsContact",entityId:id,actorId:a.userId,action:outcome,summary:"Client contact outcome recorded"}});
  if(outcome==="Contacted"){
   const entityId=createHash("sha256").update(JSON.stringify([a.workspaceId,a.brandId,"CO","contact",key,""])).digest("hex");
   await db.auditEvent.create({data:{entityType:"OperationsMorning",entityId,actorId:a.userId,action:"verified",summary:"Booking contact confirmed"}});
  }
  return true;
 },{isolationLevel:"Serializable"});
}

export async function followWork(){
 const a=await scope();
 if(process.env[a.owner?"OPS_OWNER_PLANNING":"OPS_STAFF_PLANNING"]!=="1")return null;
 return productionFor(a,[],new Date(),true);
}
