import {ScheduleTitle} from "./Portal";
import DirectoryView from "./Directory";
import PlanningBar from "./PlanningBar";
import Morning from "./Morning";
import {morningFor} from "./morning";
import {trackingFor} from "./tracking";
import {Worklist} from "./Delivery";
import {contactsFor} from "./contacts";
import {notFound} from "next/navigation";
import {positiveId,readHubOwnerSchedule} from "@/lib/team-pay-schedule-reader";
import Layout,{AdminPageHeader} from "../components/AdminPageLayout";
import Schedule from "./Schedule";
import {scheduleRows} from "./photographers";
import {localDay,period,move} from "./period";
import styles from "./calendar.module.css";

const zone="America/Denver";
const home="/admin/operations-console";
const labels={timing:"Time on Shoot",shoots:"Scheduled shoots",bookings:"New bookings",editors:"With editors",follow:"Follow-ups due"};
type Query={period?:string;date?:string;view?:string};

async function schedule(day:string,historyEnd?:string){
  const env=process.env;
  if(env.OPS_OWNER_CO_READ!=="today-first-page"||env.VERCEL_ENV!=="production")return null;
  if(historyEnd&&env.OPS_OWNER_SHOOT_HISTORY!=="1")return null;
  const token=env.HDPH_V3_TOKEN?.trim(),brandId=positiveId(env.HDPH_SUMMARY_BRAND_ID);
  if(!token||!brandId||!env.OPS_SAMPLE_WORKSPACE_ID||env.HDPH_SUMMARY_WORKSPACE_ID!==env.OPS_SAMPLE_WORKSPACE_ID||
    env.PORTAL_TEAM_HDPH_TIME_ZONE!==zone)return null;
  try{
    const {visits,state}=await readHubOwnerSchedule({token,brandId,from:day,through:historyEnd??day,coloradoOnly:historyEnd?"owner-history":true});
    return {state,rows:visits.filter(v=>!v.cancelled).sort((a,b)=>a.date.localeCompare(b.date)||a.minute-b.minute)};
  }catch{return null;}
}

export default async function Calendar({query,name}:{query:Query;name:string}){
  const today=localDay(new Date(),zone);
  const planning=process.env.OPS_OWNER_PLANNING==="1";
  const latest=planning?move(today,92):today;
  const r=period(query.period,query.date??today,today,planning);
  const view=query.view;
  if(!r||Object.keys(query).some(k=>!["period","date","view"].includes(k))||
    (view!==undefined&&(typeof view!=="string"||!Object.hasOwn(labels,view))))notFound();
  const current=r.mode==="day"&&r.anchor===today;
  const through=r.end>latest?latest:r.end;
  if(view==="timing"){
    if(r.mode!=="week"||through<r.start)notFound();
    const check=await schedule(r.start,through);
    const clock=(at:number)=>new Date(at).toLocaleTimeString("en-US",{hour:"numeric",minute:"2-digit",timeZone:zone});
    return <Layout className={styles.day} header={<AdminPageHeader eyebrow="Operations Console" title="Time on Shoot"
      description="Owner check · Colorado · Mountain time"/>}>
      <section className={styles.panel}>
        <h2>{r.label}</h2>
        <p>Compare each scheduled end with HD Photo Hub. Only booked task minutes count. No deadlines or records change here.</p>
        {check?.state==="partial"&&<p>Partial schedule · Check only the appointments shown.</p>}
        {!check?.rows.length&&<p>No appointments verified. Check the connection and week.</p>}
        {check?.rows.map(v=>{
          const w=v.hubWindow;
          const start=(Math.floor(v.minute/60)%12||12)+":"+String(v.minute%60).padStart(2,"0")+(v.minute<720?" AM":" PM");
          return <div className={styles.task} key={v.id}>
            <div><strong>{v.date} · {start} → {w?.end?clock(w.end):"End unverified"}</strong>
              <p>{w?.end?w.minutes+" min · ":""}{w?.timed??0}/{w?.active??0} scheduled lines with minutes</p>
              <p>{v.property}</p>
            </div>
            <div>{w?.photos&&w.video?"Photos + video":w?.photos?"Photos":w?.video?"Video":"Verify services"}
              {w?.rushPhoto&&" · Rush photos"}
              <p>{!v.contactKey?"Check order link":w?.reason||(!w?.end?"Check duration":"")}</p>
            </div>
          </div>;
        })}
      </section>
      <a href={home}>Back to dashboard</a>
    </Layout>;
  }
  const result=current?await schedule(today):await schedule(r.start,through);
  const earliest=new Date(Date.parse(today)-92*86400000).toISOString().slice(0,10);
  const tracking=await trackingFor(result?.rows??[],true).catch(()=>null);
  const rows=result?await scheduleRows(result.rows,true):null;
  return <DirectoryView><Layout className={styles.day} header={<AdminPageHeader eyebrow="Operations Console"
    title={<ScheduleTitle title={current?"Morning worklist":"Shoot schedule"}/>} description={name+" · Colorado · Mountain time · HD Photo Hub read only"}/>}>
    <Worklist tracking={tracking} rows={rows} period={r.mode} partial={current||result?.state==="partial"}/>
    {current&&<Morning data={await morningFor(true,result?.rows??[]).catch(()=>null)}/>}
    <PlanningBar r={r} home={home} earliest={earliest} latest={latest}/>
    {r.end>latest&&<p>Showing appointments through {latest}. Later dates aren’t included.</p>}
    {view&&view!=="shoots"&&<p>This link opens the shoot schedule. Other activity isn’t tracked here.</p>}
    {result&&rows?<Schedule range={r} last={through} tracking={tracking} contact={await contactsFor(result.rows)} key={r.label} rows={rows} today={today} earliest={earliest}
      grouped={r.mode!=="day"} owner partial={result.state==="partial"||current}/>:
      <><section className={styles.panel}>We couldn’t verify this schedule. Check HD Photo Hub for this period.</section>
      <Schedule range={r} last={through} rows={[]} today={today} partial owner attentionOnly/></>}
  </Layout></DirectoryView>;
}
