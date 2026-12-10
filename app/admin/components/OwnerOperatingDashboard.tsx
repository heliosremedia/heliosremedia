import {dueLabel} from "@/lib/owner-commitments";
import Link from "next/link";
import { type Attention, type OwnerDashboard, type ScheduleVisit, type Source,
  daysFrom, sitesDueTomorrow, productionWorkload, attentionQueue, localClock, scheduleForDay } from "@/lib/owner-dashboard-core";
import styles from "./owner-operating-dashboard.module.css";

const shortDay = new Intl.DateTimeFormat("en-US", {weekday:"short",month:"short",day:"numeric",timeZone:"UTC"});
const businessDate = (date:string) => shortDay.format(new Date(`${date}T12:00:00Z`));
const priorities = ["Urgent", "Needs action", "Your review", "Coming up"] as const;

function CountCard({label, count, sources, period, empty, href, secondary}:{
  label:string;count:number;sources:Source<unknown>[];period:string;empty:string;href:string;secondary?:string;
}){
  const complete=sources.every(source=>source.state==="ready");
  const current=sources.some(source=>source.state==="ready" || source.state==="partial");
  const value=complete ? String(count) : current && count>0 ? String(count)+"+" : "—";
  const status=complete ? count===0?empty:"" : current?(count?"Partial coverage":"None verified · partial"):sources.some(s=>s.state==="stale")?"Last check stale":"Unavailable";
  return <a className={styles.metric} href={href}>
    <span className={styles.metricTitle}>{label}<span className={styles.chevron} aria-hidden="true"/></span>
    <strong className={styles.metricNumber}>{value}</strong>
    <span className={styles.metricPeriod}>{period}</span>
    {secondary && <span className={styles.metricPeriod}>{secondary}</span>}
    {status && <span className={styles.metricStatus}>{status}</span>}
  </a>;
}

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
      <p>{visit.staffIds.length?visit.staffIds.map(id=>staff[id]||"Name unavailable").join(", "):visit.uncovered?"No staff assigned":"Assignment not verified"}</p></div>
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
  const weekday=new Date(day+"T12:00:00Z").getUTCDay();
  const monday=daysFrom(day,-((weekday+6)%7));
  const items=attentionQueue(data);
  const openLines=data.commitments.value?.reduce((count,row)=>count+row.tasks.length,0);
  const ready=data.schedule.state==="ready";
  const groups=Map.groupBy(upcoming,visit=>visit.date);
  const sources={
    "Weekly bookings":data.bookings,"Team Shoots":data.schedule,"Production / Uploader":data.production,"Team Pay":data.pay,
    "Inquiries":data.leads, "Commitments":data.commitments,
    ...(data.studioAlerts && {"Studio alerts": data.studioAlerts}),
  };
  return <div className={styles.root}>
    <header className={styles.header}>
      <div><p className={styles.dateEyebrow}>{businessDate(day)} · Mountain Time</p>
        <h1>Owner dashboard</h1></div>
    </header>
    <nav className={styles.metrics} aria-label="Owner dashboard summaries">
      <CountCard label="Today’s Shoots" count={today.length} sources={[data.schedule]} period={businessDate(day)+" · MT"} empty="No visits booked" href="#today-shoots"/>
      <CountCard label="Production & Client Commitments" count={productionWorkload(data,day)} sources={[data.commitments,data.production]} period="Jobs due, overdue or held · today" empty="" secondary={`Due tomorrow · ${sitesDueTomorrow(data.commitments,day)}`} href="#commitments"/>
      <CountCard label="New Inquiries" count={data.leads.value?.length||0} sources={[data.leads]} period={"Awaiting reply · "+businessDate(day)} empty="Inbox clear" href="#inquiry-records"/>
      <CountCard label="New Bookings" count={data.bookings.value?.length||0} sources={[data.bookings]} period={businessDate(monday)+" – "+businessDate(daysFrom(monday,6))+" MT"} empty="None booked this week" href="#booking-records"/>
    </nav>
    <div className={styles.columns}>
      <section className={styles.panel} aria-labelledby="today-shoots">
        <div className={styles.panelHeading}><h2 id="today-shoots">Shoot schedule</h2><span className={styles.tag}>{ready?`${today.length} scheduled`:today.length?`${today.length} verified`:"Check needed"}</span></div>
        {next&&<div className={styles.nextVisit}>
          <p className={styles.label}>Next {next.date===day?"today":businessDate(next.date)}</p>
          <Link href={next.href}>{next.property}</Link>
          <p>{localClock(next.minute)} MT{next.staffIds.length?` · ${next.staffIds.map(id=>data.staff[id]||"Name unavailable").join(", ")}`:next.uncovered?" · No staff assigned":" · Assignment not verified"}</p>
        </div>}
        {!ready && <p className={styles.callout}>{data.schedule.state==="stale"?"Schedule is stale.":data.schedule.state==="partial"?"Partial schedule.":"Schedule unavailable."}</p>}
        {today.length>2?<><VisitRows visits={today.slice(0,1)} staff={data.staff}/><details><summary>All {today.length} visits today</summary><VisitRows visits={today} staff={data.staff}/></details></>:today.length?<VisitRows visits={today} staff={data.staff}/>:ready?<p className={styles.empty}>No shoots scheduled today.</p>:null}
        {changes.length>0&&<details className={styles.sourceNotes}><summary>Schedule changes ({changes.length})</summary>
          <ul className={styles.changes}>{changes.map(visit=><li key={visit.id}>
            <Link href={visit.href}>{visit.property}</Link><p>{businessDate(visit.date)} · {localClock(visit.minute)} MT · Cancelled appointment</p>
          </li>)}</ul>
        </details>}
        {!upcoming.length && ready && <p className={styles.empty}>No further booked visits in the next six days.</p>}
        {upcoming.length>0&&<details className={styles.sourceNotes}><summary>Next six days ({upcoming.length})</summary>
          {[...groups].map(([date,visits])=><div key={date}><h3>{businessDate(date)}</h3><VisitRows visits={visits} staff={data.staff}/></div>)}</details>}
      </section>
      <section className={styles.panel} aria-labelledby="commitments">
        <div className={styles.panelHeading}><h2 id="commitments">Production &amp; client commitments</h2></div>
        <p className={styles.callout}>This week’s bookings and visits from the past seven days through today. Older open work may be missing.</p>
        {openLines!==undefined && <p className={styles.label}>{openLines} verified open service {openLines===1?"line":"lines"}</p>}
        {data.commitments.value?.slice(0,2).map(record=><article key={record.id} className={styles.nextVisit}>
          <Link href={record.href}>{record.property}</Link>
          <p className={record.media.length?styles.confirmed:undefined}>{record.media.join(" · ") || "Final media availability unverified"}</p>
          <ul>{record.tasks.map((task,i)=><li key={i}>{task.label} · Open · {dueLabel(task.dueDay,day)}{data.staff[task.staffId] && ` · ${data.staff[task.staffId]}`}</li>)}</ul>
          <p>Client notification unverified</p>
        </article>)}
        {data.commitments.value && data.commitments.value.length>2 && <details><summary>More client commitments</summary>{data.commitments.value.slice(2).map(row=><p key={row.id}><Link href={row.href}>{row.property}</Link> · {row.tasks.map(t=>t.label).join(", ")||"No verified open services"}</p>)}</details>}
        {!data.commitments.value && <p className={styles.empty}>Commitment records unavailable.</p>}
        {data.production.value?.length ? <><ActionRows items={data.production.value.slice(0,2)}/>{data.production.value.length>2 && <details><summary>More production exceptions</summary><ActionRows items={data.production.value.slice(2)}/></details>}</> : <p className={styles.empty}>{data.production.value?"No verified handoff exceptions.":"Handoff status unavailable."}</p>}
      </section>
    </div>
    <div className={styles.recordLists}>
      <details><summary>Inquiry records</summary><div id="inquiry-records" tabIndex={-1}>
        <h3>Inquiries awaiting reply</h3>
        {data.leads.value?.length?<ActionRows items={data.leads.value}/>:<p>{data.leads.state==="ready"?"No new inquiries.":data.leads.state==="partial"?"No verified inquiries in the available records.":"Current inquiry count unavailable."}</p>}
      </div></details>
      <details><summary>Booking records</summary><div id="booking-records" tabIndex={-1}>
        <h3>Bookings this week</h3>
        {data.bookings.value?.length?<ul>{data.bookings.value.map(order=><li key={order.id}>{businessDate(order.day)} · <Link href={order.href||`/admin/bookings/${order.id}`}>{order.property}</Link></li>)}</ul>:<p>{data.bookings.state==="ready"?"No orders placed this week.":"No current total available."}</p>}
      </div></details>
    </div>
    {items.length>0 && <section className={styles.decisionStrip} aria-labelledby="owner-attention">
      <h2 id="owner-attention">Decisions for Jake</h2>
      <details className={styles.decisions}>
        <summary>{items[0].title}{items.length>1 && ` · ${items.length-1} more`}</summary>
        <ul>{items.map(item=><li key={item.id}><div><strong>{item.title}</strong><p>{item.detail}</p></div>
          <Link href={item.href}>{item.action} →</Link></li>)}</ul>
      </details>
    </section>}
    <Notes sources={sources}/>
  </div>;
}

export { businessDate };
