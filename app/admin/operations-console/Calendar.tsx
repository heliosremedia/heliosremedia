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
const labels={shoots:"Scheduled shoots",bookings:"New bookings",editors:"With editors",follow:"Follow-ups due"};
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
  const result=current?await schedule(today):await schedule(r.start,through);
  const link=(mode:string,date:string)=>home+"?period="+mode+"&date="+date;
  const earliest=new Date(Date.parse(today)-92*86400000).toISOString().slice(0,10);
  const tracking=await trackingFor(result?.rows??[],true).catch(()=>null);
  const rows=result?await scheduleRows(result.rows,true):null;
  return <Layout className={styles.day} header={<AdminPageHeader eyebrow="Operations Console"
    title={current?"Morning worklist":"Shoot schedule"} description={name+" · Colorado · Mountain time · HD Photo Hub read only"}/>}>
    <Worklist tracking={tracking} rows={rows} period={r.mode} partial={current||result?.state==="partial"}/>
    {current&&<Morning data={await morningFor(true).catch(()=>null)}/>}
    <nav className={styles.bar} aria-label="Schedule period">
      <div className={styles.period}>
        {["day","week","month"].map(m=><a key={m} href={link(m,r.anchor)} aria-current={m===r.mode?"page":undefined}>{m[0].toUpperCase()+m.slice(1)}</a>)}
      </div>
      <div className={styles.period}>
        {r.prev?<a aria-label={"Previous "+r.mode} href={link(r.mode,r.prev)}>←</a>:<span>←</span>}
        <strong>{r.label}</strong>
        {r.next?<a aria-label={"Next "+r.mode} href={link(r.mode,r.next)}>→</a>:<span>→</span>}
      </div>
      <form action={home} className={styles.period}>
        <a href={home}>Today</a>
        <input type="date" aria-label="Jump to day" name="date" min={earliest} max={latest} defaultValue={r.anchor} required/>
        <button>Go</button>
      </form>
    </nav>
    {r.end>latest&&<p>Showing appointments through {latest}. Later dates aren’t included.</p>}
    {view&&view!=="shoots"&&<p>This link opens the shoot schedule. Other activity isn’t tracked here.</p>}
    {result&&rows?<Schedule tracking={tracking} contact={await contactsFor(result.rows)} key={r.label} rows={rows} today={today} earliest={earliest}
      grouped={r.mode!=="day"} owner partial={result.state==="partial"||current}/>:
      <section className={styles.panel}>We couldn’t verify this schedule. Check HD Photo Hub for this period.</section>}
  </Layout>;
}
