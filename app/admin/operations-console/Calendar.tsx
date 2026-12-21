import {notFound} from "next/navigation";
import {positiveId,readHubOwnerSchedule} from "@/lib/team-pay-schedule-reader";
import Layout,{AdminPageHeader} from "../components/AdminPageLayout";
import Cards from "../components/AdminSummaryCards";
import Badge from "../components/AdminStatusBadge";
import {localDay,period} from "./period";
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
  const r=period(query.period,query.date??today,today);
  const view=query.view;
  if(!r||Object.keys(query).some(k=>!["period","date","view"].includes(k))||
    (view!==undefined&&(typeof view!=="string"||!Object.hasOwn(labels,view))))notFound();
  const current=r.mode==="day"&&r.anchor===today;
  const through=r.end>today?today:r.end;
  const result=(!view||view==="shoots")?(current?await schedule(today):await schedule(r.start,through)):null;
  const rows=result?.rows;
  const partial=result?.state==="partial"||through===today;
  const link=(mode:string,date:string,filter?:string)=>home+"?period="+mode+"&date="+date+(filter?"&view="+filter:"");
  const items=Object.entries(labels).map(([key,label])=>({
    label:key==="shoots"&&current?"Today’s shoots":label,
    value:key==="shoots"&&rows&&(rows.length||!partial)?rows.length:null,
    detail:key==="shoots"&&rows?(current?"Partial · non-cancelled starts":partial?"Partial · scheduled starts":"Scheduled starts"):current?"Source unverified":"History unavailable",
    href:link(r.mode,r.anchor,key)
  }));
  const reason=!current?"Historical coverage is unavailable. Current work is excluded.":
    view&&view!=="shoots"?"This source has not been verified.":"Schedule unavailable. Coverage has not been verified.";
  const gaps=rows?.filter(v=>v.uncovered||!v.staffIds.length);
  return <Layout className={styles.day} header={<AdminPageHeader eyebrow="Operation Console"
    title={current?"Morning worklist":"Activity history"} description={name+" · Colorado · "+r.label+" · Mountain time · Read only"}/>}
    summary={<><nav className={styles.period} aria-label="Schedule period">
      <a href={home} aria-current={current?"page":undefined}>Today</a>
      {["week","month"].map(m=><a key={m} href={link(m,r.anchor,view)} aria-current={m===r.mode?"page":undefined}>{m==="week"?"Week":"Month"}</a>)}
      {r.prev?<a href={link(r.mode,r.prev,view)}>Previous</a>:<span>Previous</span>}
      {r.next?<a href={link(r.mode,r.next,view)}>Next</a>:<span>Next</span>}
    </nav><Cards items={items} label="Filter work"/></>}>
    {!current?<section className={styles.panel}>
      <div className={styles.line}><h2>{view?labels[view as keyof typeof labels]:"Scheduled shoots"}</h2>
        {view&&<a href={link(r.mode,r.anchor)}>Clear filter</a>}</div>
      {!rows?<p>{reason}</p>:<>
        {partial&&<Badge tone="warning">Partial coverage · some starts may be missing</Badge>}
        <p>Through {through} · Mountain time. Current appointment records exclude cancellations. Assignment does not confirm completion.</p>
        {!rows.length&&<p>{partial?"No verified starts in the available records.":"No scheduled shoots in this period."}</p>}
        {rows.map(v=><article className={styles.task} key={v.id}>
          <div><strong>{v.property}</strong><p><time>{v.date} · {clock(v.minute)} MT</time></p></div>
          <Badge tone={v.staffIds.length?"neutral":"warning"}>{v.uncovered?"Unassigned":v.staffIds.length?"Assigned":"Unknown"}</Badge>
          {r.mode!=="day"&&<a href={link("day",v.date,"shoots")}>View day</a>}
        </article>)}
      </>}
    </section>:<div className={styles.board}>
      <section className={styles.panel}>
        <div className={styles.line}><h2>{view?labels[view as keyof typeof labels]:current?"Needs action":"Recorded events"}</h2>
          {view&&<a href={link(r.mode,r.anchor)}>Clear filter</a>}</div>
        {!rows?<p>{reason}</p>:<>
          <Badge tone="warning">Partial · first page only</Badge>
          {!gaps?.length&&<p>No verified gaps on this page. Other work may be outstanding.</p>}
          {gaps?.map(v=><article key={v.id} className={styles.task}>
            <div><strong>{v.property}</strong><p>{name} · Check coverage before the scheduled start at {clock(v.minute)} MT</p></div>
            <a href={v.href}>Review assignment</a></article>)}
        </>}
      </section>
      <section className={styles.panel}><h2>Team schedule</h2>
        {!rows?.length?<p>{view&&view!=="shoots"&&current?"Clear the filter to view the schedule.":"Verified starts unavailable"}</p>:
          rows.map(v=><a className={styles.visit} key={v.id} href={v.href}>
            <time>{clock(v.minute)}</time><span>{v.property}</span>
            <Badge tone={v.staffIds.length?"neutral":"warning"}>{v.uncovered?"Unassigned":v.staffIds.length?"Assigned":"Unknown"}</Badge>
          </a>)}
        <h2>Production and delivery</h2><p>Editor acceptance and final release unavailable.</p>
      </section>
    </div>}
  </Layout>;
}
function clock(m:number){return (Math.floor(m/60)%12||12)+":"+String(m%60).padStart(2,"0")+(m<720?" AM":" PM");}
