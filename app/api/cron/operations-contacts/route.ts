import {authenticateReferralCron} from "@/lib/referrals/cron-auth";
import {prisma} from "@/lib/prisma";
import {directoryRange,directoryContact,positiveId} from "@/lib/team-pay-schedule-reader";
import {searchText} from "@/app/admin/operations-console/directory-policy";
import {randomUUID} from "node:crypto";

export const maxDuration=300;
const id="operations-contacts-initial-co-v1";
const entityType="OperationsDirectoryImport";
const expiry=Date.parse("2026-12-22T06:00:00Z");
const initial={offset:0,indexed:0,skipped:0,failures:0,until:"",lease:"",expires:0};
export async function GET(req:Request){
 const e=process.env;
 if(!authenticateReferralCron(req.headers.get("authorization"),e.CRON_SECRET).authenticated)return new Response(null,{status:401});
 const workspaceId=e.OPS_SAMPLE_WORKSPACE_ID,brandId=positiveId(e.HDPH_SUMMARY_BRAND_ID),token=e.HDPH_V3_TOKEN?.trim();
 if(Date.now()>=expiry||e.VERCEL_ENV!=="production"||e.OPS_DIRECTORY!=="staff"||e.OPS_CONTACTS!=="staff"||
    e.OPS_SAMPLE_ENABLED!=="1"||e.OPS_OWNER_CO_READ!=="today-first-page"||e.OPS_OWNER_CALENDAR!=="1"||
    !workspaceId||workspaceId!==e.HDPH_SUMMARY_WORKSPACE_ID||!brandId||String(brandId)!==e.OPS_STAFF_VERIFIED_CO_BRAND||
    !e.OPS_SAMPLE_OWNER_ID||!token||e.PORTAL_TEAM_HDPH_TIME_ZONE!=="America/Denver")return new Response(null,{status:403});
 const lease=randomUUID(),start=Date.now();
 let state={...initial,until:new Date(start).toISOString().slice(0,19)};
 const identity={workspaceId,brandId,market:"CO"};
 try{
  const claimed=await prisma.$transaction(async db=>{
   const old=await db.auditEvent.findUnique({where:{id}});
   if(old){
    if(old.entityType!==entityType||old.action==="complete"||old.action==="stopped")return false;
    state=old.metadata as typeof state;
    if(state.expires>Date.now())return false;
   }
   if(!await db.adminUser.findFirst({where:{workspaceId,id:e.OPS_SAMPLE_OWNER_ID,active:true,state:"ACTIVE",role:"OWNER"},select:{id:true}}))throw Error();
   state={...state,lease,expires:start+310000};
   const data={action:"running",metadata:state};
   if(old)await db.auditEvent.update({where:{id},data});
   else await db.auditEvent.create({data:{...data,id,entityType,entityId:id,summary:"One-time Colorado contact index"}});
   return true;
  },{isolationLevel:"Serializable"});
  if(!claimed)return new Response(null,{status:204});
 }catch{return new Response(null,{status:503});}
 async function checkpoint(action:string){
  const updated=await prisma.auditEvent.updateMany({where:{id,metadata:{path:["lease"],equals:lease}},data:{action,metadata:state}});
  if(!updated.count)throw Error();
 }
 try{
  for(let page=0;page<8&&Date.now()-start<150000;page++){
   const batch=await directoryRange(token,brandId,"2000-01",state.offset,fetch,state.until);
   let indexed=0,skipped=batch.skipped;
   for(const key of batch.keys){
    if(Date.now()-start>260000)throw Error();
    const verified=await directoryContact({token,brandId,key});
    if(!verified){skipped++;continue;}
    const where={workspaceId_market_brandId_orderId:{...identity,orderId:key.order}};
    const prior=await prisma.operationsContact.findUnique({where,select:{clientId:true,siteId:true}});
    if(prior&&(prior.clientId!==key.client||prior.siteId!==key.site)){skipped++;continue;}
    await prisma.operationsContact.upsert({where,create:{...identity,orderId:key.order,siteId:key.site,clientId:key.client,
     search:searchText(verified.contact,key.order,key.site),bookedAt:verified.bookedAt,shoots:verified.shoots,verifiedAt:new Date()},update:{}});
    indexed++;
    await new Promise(resolve=>setTimeout(resolve,250));
   }
   state={...state,offset:batch.next??state.offset,indexed:state.indexed+indexed,skipped:state.skipped+skipped,failures:0};
   await checkpoint(batch.next===null?"complete":"running");
   if(batch.next===null)return new Response(null,{status:204});
  }
  state.expires=0;
  await checkpoint("pending");
  return new Response(null,{status:204});
 }catch{
  state.failures++;
  state.expires=Date.now()+120000;
  await checkpoint(state.failures>=3?"stopped":"retry").catch(()=>{});
  return new Response(null,{status:503});
 }
}
