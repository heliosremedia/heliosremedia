import {ScheduleTitle} from "../Portal";
import DirectoryView from "../Directory";
import {scheduleRows} from "../photographers";
import Morning from "../Morning";
import {morningFor} from "../morning";
import {trackingFor} from "../tracking";
import {Worklist} from "../Delivery";
import {contactsFor} from "../contacts";
import type {ScheduleVisit} from "@/lib/owner-dashboard-core";
import PlanningBar from "../PlanningBar";
import {period,localDay,move} from "../period";
import {notFound} from "next/navigation";
import {requireAdminSession} from "@/lib/auth/session";
import {prisma} from "@/lib/prisma";
import {staffToday} from "@/lib/operations-staff-policy";
import {positiveId,readHubOwnerSchedule} from "@/lib/team-pay-schedule-reader";
import Layout,{AdminPageHeader} from "../../components/AdminPageLayout";
import Schedule from "../Schedule";
import styles from "../calendar.module.css";

export default async function Today({searchParams}:{searchParams:Promise<Record<string,unknown>>}){
  const s=await requireAdminSession();
  const env=process.env,workspaceId=env.OPS_SAMPLE_WORKSPACE_ID;
  const q=await searchParams;
  const planning=env.OPS_STAFF_PLANNING==="1";
  if(!workspaceId||s.workspaceId!==workspaceId||Object.keys(q).some(k=>!planning||!["period","date"].includes(k)))notFound();
  const today=localDay(new Date(),"America/Denver");
  const r=period(q.period as string|undefined,(q.date??today) as string,today,true);
  if(!r||r.anchor<today)notFound();
  const end=r.end<move(today,92)?r.end:move(today,92);
  const from=r.start<today?today:r.start;
  const future=r.mode!=="day"||r.anchor!==today;
  const brandId=positiveId(env.HDPH_SUMMARY_BRAND_ID),token=env.HDPH_V3_TOKEN?.trim();
  const verified=!!token&&env.VERCEL_ENV==="production"&&env.OPS_OWNER_CO_READ==="today-first-page"&&
    env.HDPH_SUMMARY_WORKSPACE_ID===workspaceId&&env.PORTAL_TEAM_HDPH_TIME_ZONE==="America/Denver"&&
    env.OPS_STAFF_VERIFIED_CO_BRAND===String(brandId);
  const scoped:ScheduleVisit[]=[];
  const data=await staffToday({...s,workspaceId},{
    planning:future?{from,end}:undefined,
    enabled:env.OPS_STAFF_READ==="1"&&env.OPS_SAMPLE_ENABLED==="1",workspaceId,
    binding:{workspaceId,brandId,regionField:"location.region",verified},
    async lookup({userId,sessionVersion}){
      const u=await prisma.adminUser.findFirst({where:{id:userId,workspaceId,sessionVersion,active:true,state:"ACTIVE",role:{not:"OWNER"}},
        select:{active:true,state:true,sessionVersion:true,consoleGrants:{where:{workspaceId,userId},select:{workspaceId:true,userId:true,market:true}}}});
      if(!u)return null;
      const grant=u.consoleGrants[0];
      return {user:{userId,workspaceId,sessionVersion:u.sessionVersion,active:u.active,state:u.state},
        grant:grant?{...grant,permission:"CONSOLE_READ"}:null};
    },
    async coloradoToday(day){
      if(!verified||!token||day!==today)return null;
      const {visits}=await readHubOwnerSchedule({token,brandId,from,through:end,coloradoOnly:future?"owner-history":true});
      scoped.push(...visits);
      return {workspaceId,brandId,market:"CO",day,visits};
    }
  });
  if(!data)notFound();
  const tracking=await trackingFor(scoped,false).catch(()=>null);
  const rows=data.state==="partial"?await scheduleRows(scoped):null;
  return <DirectoryView><Layout className={styles.day} header={<AdminPageHeader eyebrow="Operations Console" title={<ScheduleTitle title={future?"Upcoming shoots":"Morning worklist"}/>}
    description={s.displayName+" · Colorado · Mountain time · HD Photo Hub read only"}/>}>
    <Worklist tracking={tracking} rows={rows} period={r.mode} partial={true}/>
    {!future&&<Morning data={await morningFor(false,scoped).catch(()=>null)}/>}
    {planning&&<PlanningBar r={r} home="/admin/operations-console/today"/>}
    {future&&<p>Showing {from} through {end} · Scheduled visits only</p>}
    <Schedule range={r} last={end} tracking={tracking} contact={rows?await contactsFor(scoped,false):undefined} grouped={future} home="/admin/operations-console/today" rows={rows??[]} today={today} partial/>
  </Layout></DirectoryView>;
}
