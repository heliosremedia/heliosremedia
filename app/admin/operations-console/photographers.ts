import "server-only";
import {prisma} from "@/lib/prisma";
import type {ScheduleVisit} from "@/lib/owner-dashboard-core";
import {positiveId} from "@/lib/team-pay-schedule-reader";
import {appointmentRows} from "./appointments";

// Only resolve staff on visits already scoped by the Colorado reader.
export async function assignedNames(visits:Pick<ScheduleVisit,"staffIds"|"cancelled">[]){
  const env=process.env,workspaceId=env.OPS_SAMPLE_WORKSPACE_ID;
  const names=new Map<number,string>();
  if(!workspaceId||workspaceId!==env.HDPH_SUMMARY_WORKSPACE_ID||workspaceId!==env.TEAM_PAY_WORKSPACE_ID)return names;
  const assigned=new Set(visits.filter(v=>v.cancelled===false).flatMap(v=>v.staffIds).filter(id=>positiveId(id)));
  if(!assigned.size)return names;
  const raw=JSON.parse(env.PORTAL_TEAM_HDPH_STAFF_MAP||"{}");
  if(!raw||Array.isArray(raw)||typeof raw!=="object"||Object.keys(raw).length>20)return names;
  const links=new Map<string,number>(),seen=new Set<number>();
  for(const [member,value] of Object.entries(raw)){
    const id=positiveId(value);
    if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(member)||!id||seen.has(id))return names;
    seen.add(id);
    if(assigned.has(id))links.set(member,id);
  }
  const owner=positiveId(env.TEAM_PAY_HD_OWNER_STAFF_ID);
  const ownerUser=env.TEAM_PAY_OWNER_USER_ID;
  const active={workspaceId,active:true,state:"ACTIVE" as const};
  const records=links.size?await prisma.studioPortalGrant.findMany({
    where:{memberId:{in:[...links.keys()]},permission:{in:["TEAM_PORTAL","MY_PAY","UPLOADER"]},user:active},
    select:{memberId:true,userId:true,user:{select:{displayName:true}}}
  }):[];
  for(const [member,id] of links){
    const matches=records.filter(r=>r.memberId===member);
    const name=matches[0]?.user.displayName.trim();
    if(name&&new Set(matches.map(r=>r.userId)).size===1&&id!==owner)names.set(id,name);
  }
  if(ownerUser&&assigned.has(owner)&&!seen.has(owner)){
    const account=await prisma.adminUser.findFirst({where:{...active,id:ownerUser,role:"OWNER"},select:{displayName:true}});
    if(account?.displayName.trim())names.set(owner,account.displayName.trim());
  }
  return names;
}

export async function scheduleRows(visits:ScheduleVisit[],owner=false){
  const names=await assignedNames(visits).catch(()=>new Map<number,string>());
  return appointmentRows(visits,owner,names);
}
