import {notFound} from "next/navigation";
import {requireAdminSession} from "@/lib/auth/session";
import {prisma} from "@/lib/prisma";
import {staffToday} from "@/lib/operations-staff-policy";
import {positiveId,readHubOwnerSchedule} from "@/lib/team-pay-schedule-reader";
import Layout,{AdminPageHeader} from "../../components/AdminPageLayout";
import Badge from "../../components/AdminStatusBadge";
import styles from "../calendar.module.css";

export default async function Today({searchParams}:{searchParams:Promise<Record<string,unknown>>}){
  const s=await requireAdminSession();
  const env=process.env,workspaceId=env.OPS_SAMPLE_WORKSPACE_ID;
  if(!workspaceId||s.workspaceId!==workspaceId||Object.keys(await searchParams).length)notFound();
  const brandId=positiveId(env.HDPH_SUMMARY_BRAND_ID),token=env.HDPH_V3_TOKEN?.trim();
  const verified=!!token&&env.VERCEL_ENV==="production"&&env.OPS_OWNER_CO_READ==="today-first-page"&&
    env.HDPH_SUMMARY_WORKSPACE_ID===workspaceId&&env.PORTAL_TEAM_HDPH_TIME_ZONE==="America/Denver"&&
    env.OPS_STAFF_VERIFIED_CO_BRAND===String(brandId);
  const data=await staffToday({...s,workspaceId},{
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
      if(!verified||!token)return null;
      const {visits}=await readHubOwnerSchedule({token,brandId,from:day,through:day,coloradoOnly:true});
      return {workspaceId,brandId,market:"CO",day,visits};
    }
  });
  if(!data)notFound();
  return <Layout className={styles.day} header={<AdminPageHeader eyebrow="Operation Console" title="Today’s shoots"
    description={s.displayName+" · Colorado · Mountain time · Read only"}/>}>
    <section className={styles.panel}>
      {data.state==="partial"?<>
        <Badge tone="warning">{data.day} · Partial schedule · First page only</Badge>
        {data.rows.map((v,i)=><article key={i} className={styles.task}>
          <time>{Math.floor(v.minute/60)%12||12}:{String(v.minute%60).padStart(2,"0")} {v.minute<720?"AM":"PM"}</time>
          <strong>{v.property}</strong><Badge>{v.coverage}</Badge>
        </article>)}
      </>:<p>Schedule unavailable. No verified starts to display.</p>}
      <p>Booking, editor, delivery and follow-up status unavailable.</p>
    </section>
  </Layout>;
}
