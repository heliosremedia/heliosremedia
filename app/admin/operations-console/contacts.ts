import {templatesFor} from "./templates";
import {clientUrl,siteUrl} from "./hub";
import {requireAdminSession} from "@/lib/auth/session";
import {prisma} from "@/lib/prisma";
import {positiveId,readAppointmentContact} from "@/lib/team-pay-schedule-reader";
import type {ScheduleVisit} from "@/lib/owner-dashboard-core";

export async function contactsFor(visits:ScheduleVisit[],owner=true){
  return lookupFor(visits.filter(v=>!v.cancelled).sort((a,b)=>a.date.localeCompare(b.date)||a.minute-b.minute).map(v=>v.contactKey),owner);
}
export async function lookupFor(keys:ScheduleVisit["contactKey"][],owner:boolean){
  const env=process.env;
  if(env.OPS_CONTACTS!==(owner?"owner":"staff")&&!(owner&&env.OPS_CONTACTS==="staff"))return;

  const session=await requireAdminSession();
  const {workspaceId,userId,sessionVersion}=session;
  const expectedBrand=positiveId(env.HDPH_SUMMARY_BRAND_ID);
  const expires=Date.now()+15*60*1000;
  async function lookup(index:number){
    "use server";
    if(!Number.isSafeInteger(index)||index<0||index>=keys.length||Date.now()>expires)return null;
    const key=keys[index];
    const config=process.env;
    const token=config.HDPH_V3_TOKEN?.trim();
    if(!key||!workspaceId||!token||config.VERCEL_ENV!=="production"||config.OPS_SAMPLE_ENABLED!=="1"||
      config.OPS_OWNER_CO_READ!=="today-first-page"||config.PORTAL_TEAM_HDPH_TIME_ZONE!=="America/Denver"||
      workspaceId!==config.OPS_SAMPLE_WORKSPACE_ID||workspaceId!==config.HDPH_SUMMARY_WORKSPACE_ID||
      !expectedBrand||positiveId(config.HDPH_SUMMARY_BRAND_ID)!==expectedBrand||
      !(config.OPS_CONTACTS==="staff"||owner&&config.OPS_CONTACTS==="owner"))return null;
    const allowed=async()=>{
      const s=await requireAdminSession();
      if(s.userId!==userId||s.workspaceId!==workspaceId||s.sessionVersion!==sessionVersion)return false;
      if(owner?config.OPS_OWNER_CALENDAR!=="1"||s.role!=="OWNER"||userId!==config.OPS_SAMPLE_OWNER_ID:
        s.role==="OWNER"||config.OPS_STAFF_READ!=="1"||config.OPS_STAFF_VERIFIED_CO_BRAND!==String(expectedBrand))return false;
      return !!await prisma.adminUser.findFirst({where:{workspaceId,id:userId,sessionVersion,role:s.role,active:true,state:"ACTIVE",
        ...(owner?{}:{consoleGrants:{some:{workspaceId,userId,market:"CO"}}})},select:{id:true}});
    };
    if(!await allowed())return null;
    const contact=await readAppointmentContact({token,brandId:expectedBrand,key}).catch(()=>null);
    return contact&&await allowed()?{...contact,templates:templatesFor({workspaceId,userId,sessionVersion,brandId:expectedBrand,owner}),clientUrl:clientUrl(key.client),siteUrl:siteUrl(key.site)}:null;
  }
  return lookup;
}
