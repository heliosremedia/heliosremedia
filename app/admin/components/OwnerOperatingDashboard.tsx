import {dueLabel} from "@/lib/owner-commitments";
import Link from "next/link";
import { type Attention, type OwnerDashboard, type ScheduleVisit, type Source,
  daysFrom, attentionQueue, localClock, OWNER_DASHBOARD_TIME_ZONE, scheduleForDay } from "@/lib/owner-dashboard-core";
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
  const ready=data.schedule.state==="ready";
  const groups=Map.groupBy(upcoming,visit=>visit.date);
  const sources={
    "Weekly bookings":data.bookings,"Team Shoots":data.schedule,"Production / Uploader":data.production,"Team Pay":data.pay,
    "Inquiries":data.leads, "Commitments":data.commitments,
    ...(data.studioAlerts && {"Studio alerts": data.studioAlerts}),
  };
  const needsVerification=[data.pay,data.schedule].some(source=>source.state!=="ready");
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
          <p>{localClock(next.minute)} MT{next.staffIds.length?` · ${next.staffIds.map(id=>data.staff[id]||"Name unavailable").join(", ")}`:next.uncovered?" · No staff assigned":" · Assignment not verified"}</p>
        </div>}
        {data.schedule.state!=="ready"&&<p className={styles.callout}>{data.schedule.note}</p>}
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
        {data.commitments.value?.slice(0,2).map(record=><article key={record.id} className={styles.nextVisit}>
          <Link href={record.href}>{record.property}</Link>
          <p>{record.media.join(" · ") || "Final media availability unverified"}</p>
          <ul>{record.tasks.map((task,i)=><li key={i}>{task.label} · Open · {dueLabel(task.dueDay,day)}{data.staff[task.staffId] && ` · ${data.staff[task.staffId]}`}</li>)}</ul>
          <p>Client notification unverified</p>
        </article>)}
        {data.commitments.value && data.commitments.value.length>2 && <details><summary>More client commitments</summary>{data.commitments.value.slice(2).map(row=><p key={row.id}><Link href={row.href}>{row.property}</Link> · {row.tasks.map(t=>t.label).join(", ")||"No verified open services"}</p>)}</details>}
        <p className={styles.callout}>{data.commitments.note}</p>
        {data.production.value?.length ? <><ActionRows items={data.production.value.slice(0,2)}/>{data.production.value.length>2 && <details><summary>More production exceptions</summary><ActionRows items={data.production.value.slice(2)}/></details>}</> : <p className={styles.empty}>{data.production.value?"No verified handoff exceptions.":data.production.note}</p>}
        {data.production.value && <p className={styles.callout}>{data.production.note || "Due today or tomorrow and late handoffs cannot be verified without deadlines."}</p>}
      </section>
    </div>
    <section className={styles.panel} aria-labelledby="pipeline">
      <div className={styles.panelHeading}><h2 id="pipeline">Inquiries &amp; bookings</h2></div>
      <details><summary>{data.leads.value ? `${data.leads.value.length} verified new ${data.leads.value.length===1?"inquiry":"inquiries"} awaiting follow-up${data.leads.state==="partial"?" · partial coverage":""}` : "Inquiry count unavailable"} · as of {businessDate(day)}</summary>
        <p className={styles.callout}>{data.leads.note}</p>{data.leads.value && <ActionRows items={data.leads.value}/>}
      </details>
      <details><summary>{data.bookings.value ? `${data.bookings.value.length} ${data.bookings.state==="partial"?"verified ":""}new ${data.bookings.value.length===1?"booking":"bookings"}` : "Booking count unavailable"} · {businessDate(monday)} – {businessDate(daysFrom(monday,6))} MT · week to date</summary>
        <p className={styles.callout}>{data.bookings.note || "Orders created this week in the connected brand."}</p>
        <ul>{data.bookings.value?.map(order=><li key={order.id}>{businessDate(order.day)} · <Link href={order.href||`/admin/bookings/${order.id}`}>{order.property}</Link></li>)}</ul>
      </details>
    </section>
    <section className={styles.panel} aria-labelledby="owner-attention">
      <div className={styles.panelHeading}><h2 id="owner-attention">Decisions for Jake</h2></div>
      {items.length ? <details open={items.length===1} className={styles.decisions}>
        <summary>{items[0].title}{items.length>1 && ` · ${items.length-1} more`}</summary>
        <ul>{items.map(item=><li key={item.id}><div><strong>{item.title}</strong><p>{item.detail}</p></div>
          <Link href={item.href}>{item.action} →</Link></li>)}</ul>
      </details> : <p className={styles.empty}>{needsVerification?"No decisions identified in the sources checked.":"No decisions pending."}</p>}
      <Notes sources={sources}/>
    </section>
  </div>;
}

export { businessDate };
