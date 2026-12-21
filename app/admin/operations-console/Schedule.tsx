"use client";
import type {contactsFor} from "./contacts";
import d from "./directory.module.css";
import {useState,useRef,useEffect} from "react";
import type {appointmentRows} from "./appointments";
import {Attention} from "./Priorities";
import {appointmentTime} from "./attention";
import Gallery from "./Gallery";
import TeamCalendar from "./TeamCalendar";
import type {Range} from "./period";
import {useSection} from "./Portal";
import {Agent} from "./Agent";
import {DeliveryStatus,label,type Tracking} from "./Delivery";
import Badge from "../components/AdminStatusBadge";
import styles from "./calendar.module.css";
type Rows=ReturnType<typeof appointmentRows>;
function siteNumber(row:Rows[number]){
  return row.siteUrl?.split("/").at(-2);
}
const filters=["All shoots","Unassigned","Check assignment","Assigned"];
function clock(m:number){return (Math.floor(m/60)%12||12)+":"+String(m%60).padStart(2,"0")+(m<720?" AM":" PM");}
function dayLabel(date:string){
  return new Date(date).toLocaleDateString("en-US",{weekday:"long",month:"short",day:"numeric",timeZone:"UTC"});
}
function action(v:Rows[number],past:boolean){
  if(v.conflict)return "A team member has another shoot at this time. Check both assignments in HD Photo Hub.";
  if(v.coverage==="Unassigned")return past?"Check who covered this shoot in HD Photo Hub.":"Assign a photographer in HD Photo Hub before the shoot.";
  if(v.unassigned)return "Check the unassigned tasks in HD Photo Hub with the scheduled team.";
  if(v.coverage==="Check assignment")return "Confirm who is responsible for each task in HD Photo Hub.";
  if(v.tasks&&v.tasks===v.done)return "Verify delivery in HD Photo Hub.";
  return past?"Check the remaining tasks in HD Photo Hub before closing the order.":"Check access and services.";
}
export default function Schedule({attentionOnly,range,last,tracking,contact,rows,partial,today,grouped=false,owner=false,earliest="",home="/admin/operations-console"}:{
  attentionOnly?:boolean;range:Range;last:string;tracking?:Tracking;contact?:Awaited<ReturnType<typeof contactsFor>>;rows:Rows;partial:boolean;today:string;grouped?:boolean;owner?:boolean;earliest?:string;home?:string;
}){
  const section=useSection();
  if((attentionOnly&&section!=="coverage")||section==="delivery"||section==="follow")return null;
  if(section==="coverage")return <Attention partial={partial} assignments={rows.flatMap((v,i)=>v.coverage==="Assigned"?[]:[{
    id:"assignment"+i,kind:"Assignment",assignment:appointmentTime(v.date,v.minute),property:v.property,
    search:[v.order,siteNumber(v),...v.photographers??[]].join(" "),
    action:(v.conflict?"Same-time conflict":v.coverage)+" · "+dayLabel(v.date)+" · "+clock(v.minute),
    details:<><p>{action(v,v.date<today)}</p><Section {...{range,last,section:"selected",rows,partial:false,home,tracking,contact,today,owner}} selected={v}/></>
  }])}/>;
  if(section==="schedule")return <TeamCalendar key={range.label} {...{range,rows,partial,home,last}} first={earliest||today}
    details={v=><Section {...{range,last,section:"selected",rows,partial:false,home,tracking,contact,today,owner}} selected={v}/>}/>;
  return <Section key={section} {...{range,last,section,tracking,contact,rows,partial,today,grouped,owner,earliest,home}}/>;
}
function Section({selected,section,tracking,contact,rows,partial,today,grouped,owner,earliest="",home}:Parameters<typeof Schedule>[0]&{section:string;selected?:Rows[number]}){
  const [filter,setFilter]=useState(filters[0]);
  const [search,setSearch]=useState("");
  const found=rows.filter(v=>[v.property,...(v.lines?.map(l=>l.label)??[]),...(v.photographers??[]),...v.services.map(s=>s.replaceAll("-"," ")),v.order?"#"+v.order:"",v.siteUrl?"#"+siteNumber(v):""].join(" ").toLowerCase().includes(search.trim().toLowerCase()));
  const contacts=section==="contacts";
  const overview=section==="dashboard";
  const visible=selected?[selected]:found.filter(v=>filter===filters[0]||v.coverage===filter);
  const dates=Array.from(new Set(visible.map(v=>v.date)));
  const gaps=found.filter(v=>v.coverage!=="Assigned");
  return <section className={styles.panel}>
    {!selected&&<><div className={styles.line}>
      <h2>{overview?"Schedule overview":contacts?"Client Contacts":"Team schedule"}</h2>
      <input type="search" aria-label="Search schedule" placeholder={owner?"Address, photographer or #":"Address or photographer"} value={search} onChange={e=>setSearch(e.target.value)}/>
    </div>
    {partial&&<p>Showing verified shoots only. Check Hub for gaps.</p>}
    {contacts&&<p>Find a property and expand the appointment to verify its order contact.</p>}
    {!contacts&&<div className={styles.filters} role="group" aria-label="Filter by assignment">
      {filters.map(f=><button key={f} aria-pressed={filter===f} onClick={()=>setFilter(f)}>
        {f}<strong>{f===filters[0]?found.length:found.filter(v=>v.coverage===f).length}</strong>
      </button>)}
    </div>}
    {overview&&gaps.length>0&&filter===filters[0]&&<div className={styles.alert}>
      <strong>Needs attention</strong> · {dayLabel(gaps[0].date)} at {clock(gaps[0].minute)} · {gaps[0].property}
      <div>{action(gaps[0],gaps[0].date<today)}</div>
    </div>}
    {!visible.length&&<p>{!rows.length?partial?"No shoots returned. Check HD Photo Hub before assuming the day is clear.":"No shoots scheduled for this period.":"No matching shoots."}</p>}
    {(filter!==filters[0]||search)&&<button className={styles.reset} onClick={()=>{setSearch("");setFilter(filters[0]);}}>Clear filters</button>}
    </>}
    {dates.map(date=>{
      const group=visible.filter(v=>v.date===date);
      return <div key={date}>
        {grouped&&<h3 className={styles.date}>{date>=earliest?<a href={home+"?period=day&date="+date}>{dayLabel(date)} →</a>:dayLabel(date)} <small>{group.length} {group.length===1?"shoot":"shoots"}</small></h3>}
        {group.map((v)=>{
          const index=tracking?.links[rows.indexOf(v)]??-1;
          const item=tracking?.items.find(t=>t.index===index);
          const status=!contacts&&<div><span className={styles.caption}>Shoot status</span>
            <TaskCount visit={v}/>
            <strong className={styles.next}>{item?label(item):action(v,date<today)}</strong></div>;
          const actions=<>
            {v.siteUrl&&<a href={v.siteUrl} target="_blank" rel="noopener noreferrer">Site & notes in HD Photo Hub</a>}
            {tracking&&!contacts&&<Gallery board={tracking} row={rows.indexOf(v)}/>}
            {tracking&&!contacts&&<DeliveryStatus tracking={tracking} index={index}/>}
          </>;
          return <details open={selected?true:undefined} className={styles.entry+" "+styles.shoot} key={rows.indexOf(v)}>
          <summary>
            <time dateTime={v.date} className={styles.shootTime}><small>{new Date(v.date).toLocaleDateString("en-US",{weekday:"short",month:"short",day:"numeric",timeZone:"UTC"})}</small>{clock(v.minute)}</time>
            <div><strong>{v.property}</strong><p>{v.summary||v.tasks+" scheduled task"+(v.tasks===1?"":"s")}{v.order?" · Order #"+v.order:""}
              {v.siteUrl&&<> · <a href={v.siteUrl} target="_blank" rel="noopener noreferrer" className={styles.siteLink}
                aria-label={"Open site #"+siteNumber(v)+" in HD Photo Hub in a new tab"}>Site #{siteNumber(v)} ↗</a></>}
            </p>{item&&<p className={contacts?undefined:styles.summaryFlag}>{label(item)}</p>}</div>
            <span className={styles.crew}>
              <small>{v.team>1?"Photographers":"Photographer"}</small>
              {v.team?v.photographers?.map(name=>name||"Check name in Hub").join(" · "):v.coverage==="Unassigned"?"Needs coverage":"Check in Hub"}
            </span>
            <Badge tone={v.coverage==="Assigned"?"success":v.coverage==="Unassigned"?"error":"warning"}>{v.coverage}</Badge>
            <span className={styles.toggle}>{contacts?"Contact":"Details"}</span>
          </summary>
          <div className={styles.detail}>
            {contact?<Agent lookup={contact} index={rows.indexOf(v)} property={v.property} status={status} actions={actions}/>:<>{status}{actions}</>}
          </div>
        </details>})}
      </div>;
    })}
    {!selected&&<p>HD Photo Hub · Current assignments and task status. Canceled visits excluded. Completion and delivery require separate confirmation.</p>}
  </section>;
}

function TaskCount({visit:v}:{visit:Rows[number]}){
  const [open,setOpen]=useState(false);
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{if(open)ref.current?.showModal()},[open]);
  if(!v.tasks)return <p>Check tasks in HD Photo Hub</p>;
  const count=v.done+"/"+v.tasks+" tasks done";
  return <>
    <button type="button" aria-haspopup="dialog" className={styles.taskLink} onClick={()=>setOpen(true)}>{count} →</button>
    {v.unassigned? <span> · {v.unassigned} unassigned</span>:null}
    {open&&<dialog ref={ref} className={d.drawer} aria-label="Shoot tasks" onClose={()=>setOpen(false)}>
      <div className={d.directory}>
        <div className={d.line}><h2>Shoot tasks</h2><button onClick={()=>ref.current?.close()}>Close</button></div>
        <div><strong>{v.property}</strong><p>{dayLabel(v.date)} · {clock(v.minute)} MT</p></div>
        <div><span className={styles.caption}>{count}</span>
          {v.lines?.map((line,i)=>
            <div key={i} className={styles.taskRow}>
              <div><strong>{line.label}</strong><p>{line.assigned}</p></div>
              <span className={line.done?undefined:styles.next}>{line.done?"Done":"Open"}</span>
            </div>)}
          {!v.lines?.length&&<p>Check the task breakdown in HD Photo Hub.</p>}
        </div>
        <p>HD Photo Hub status when the schedule loaded. Completed tasks don’t confirm client delivery.</p>
        {v.siteUrl&&<a href={v.siteUrl} target="_blank" rel="noopener noreferrer">Open site in HD Photo Hub ↗</a>}
      </div>
    </dialog>}
  </>;
}
