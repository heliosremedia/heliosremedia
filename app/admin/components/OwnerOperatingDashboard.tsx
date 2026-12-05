import Link from "next/link";
import { type Attention, type OwnerDashboard, type ScheduleVisit, type Source,
  attentionQueue, localClock, OWNER_DASHBOARD_TIME_ZONE, scheduleForDay } from "@/lib/owner-dashboard-core";
import styles from "./owner-operating-dashboard.module.css";

const displayDay = new Intl.DateTimeFormat("en-US", {weekday:"long",month:"long",day:"numeric",timeZone:OWNER_DASHBOARD_TIME_ZONE});
const shortDay = new Intl.DateTimeFormat("en-US", {weekday:"short",month:"short",day:"numeric",timeZone:"UTC"});
const businessDate = (date:string) => shortDay.format(new Date(`${date}T12:00:00Z`));
const priorities = ["Urgent", "Needs action", "Your review", "Coming up"] as const;

function Notes({sources}:{sources:Record<string,Source<unknown>>}) {
  const notes=Object.entries(sources).filter(([,source])=>source.state!=="ready");
  if(!notes.length)return null;
  return <details className={styles.sourceNotes}>
    <summary>What has been checked</summary>
    <dl>{notes.map(([name,source])=><div key={name}>
      <dt>{name}</dt><dd>{source.note}</dd>
    </div>)}</dl>
  </details>;
}

export function VisitRows({visits,staff}:{visits:ScheduleVisit[];staff:OwnerDashboard["staff"]}) {
  return <ul className={styles.visits}>{visits.map(visit=><li key={visit.id}>
    <time>{localClock(visit.minute)}</time>
    <div><Link href={visit.href}>{visit.property}</Link>
      <p>{visit.staffIds.length?visit.staffIds.map(id=>staff[id]||`Assigned staff #${id}`).join(", "):visit.uncovered?"No staff assigned":"Assignment not verified"}</p></div>
    {visit.cancelled?<span className={styles.tag}>Cancelled</span>:visit.uncovered?<span className={styles.warning}>Coverage gap</span>:null}
  </li>)}</ul>;
}

function ActionRows({items}:{items:Attention[]}) {
  return <ol className={styles.actions}>{items.map(item=><li key={item.id}>
    <div className={styles.actionLabel}><span className={item.priority===0?styles.urgent:styles.tag}>{priorities[item.priority]}</span><span>{item.area}</span></div>
    <h3>{item.title}</h3><p>{item.detail}</p>
    <Link href={item.href}>{item.action}<span aria-hidden="true"> →</span></Link>
  </li>)}</ol>;
}

export default function OwnerOperatingDashboard({data}:{data:OwnerDashboard}) {
  const {today, upcoming, changes, next, day}=scheduleForDay(data.schedule,data.now);
  const items=attentionQueue(data);
  const ready=data.schedule.state==="ready";
  const groups=Map.groupBy(upcoming,visit=>visit.date);
  const sources={
    "Team Shoots":data.schedule,"Production / Uploader":data.production,"Team Pay":data.pay,
    "Website and booking":data.website,"Inquiries":data.leads,"Content approvals":data.content,
    ...(data.studioAlerts && {"Studio alerts": data.studioAlerts}),
  };
  const needsVerification=Object.values(sources).some(source=>source.state!=="ready");
  return <div className={styles.root}>
    <header className={styles.header}>
      <div><p className={styles.label}>{displayDay.format(data.now)} · Mountain Time</p><h1>Owner dashboard</h1></div>
      <p>Checked <time dateTime={data.now.toISOString()}>{new Intl.DateTimeFormat("en-US",{timeZone:OWNER_DASHBOARD_TIME_ZONE,hour:"numeric",minute:"2-digit",timeZoneName:"short"}).format(data.now)}</time></p>
    </header>
    <div className={styles.columns}>
      <section className={styles.panel} aria-labelledby="today-shoots">
        <div className={styles.panelHeading}><h2 id="today-shoots">Today’s shoots</h2><span className={styles.tag}>{ready?`${today.length} scheduled`:today.length?`${today.length} verified`:"Check needed"}</span></div>
        {next&&<div className={styles.nextVisit}>
          <p className={styles.label}>Next {next.date===day?"today":businessDate(next.date)}</p>
          <Link href={next.href}>{next.property}</Link>
          <p>{localClock(next.minute)} MT{next.staffIds.length?` · ${next.staffIds.map(id=>data.staff[id]||`Assigned staff #${id}`).join(", ")}`:""}</p>
        </div>}
        {data.schedule.state!=="ready"&&<p className={styles.callout}>{data.schedule.note}</p>}
        {today.length?<VisitRows visits={today} staff={data.staff}/>:ready?<p className={styles.empty}>No shoots scheduled today.</p>:null}
        {changes.length>0&&<details className={styles.sourceNotes}><summary>Schedule changes ({changes.length})</summary>
          <ul className={styles.changes}>{changes.map(visit=><li key={visit.id}>
            <Link href={visit.href}>{visit.property}</Link><p>{businessDate(visit.date)} · {localClock(visit.minute)} MT · Cancelled appointment</p>
          </li>)}</ul>
        </details>}
        {upcoming.length>0&&<details className={styles.sourceNotes}><summary>Upcoming shoots ({upcoming.length})</summary>
          {[...groups].map(([date,visits])=><div key={date}><h3>{businessDate(date)}</h3><VisitRows visits={visits} staff={data.staff}/></div>)}</details>}
      </section>
      <section className={styles.panel} aria-labelledby="owner-attention">
        <div className={styles.panelHeading}><h2 id="owner-attention">Needs your attention</h2>{items.length>0&&<span className={styles.tag}>{items.length} verified</span>}</div>
        {items.length?<ActionRows items={items.slice(0,8)}/>:<p className={styles.empty}>{needsVerification?"No actionable items in the sources that could be checked.":"Nothing needs your attention right now."}</p>}
        {items.length>8&&<details className={styles.sourceNotes}><summary>Show {items.length-8} more</summary><ActionRows items={items.slice(8)}/></details>}
        <Notes sources={sources}/>
      </section>
    </div>
  </div>;
}

export { businessDate };
