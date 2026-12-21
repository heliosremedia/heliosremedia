"use client";
import type {contactsFor} from "./contacts";
import {useState} from "react";
import type {appointmentRows} from "./appointments";
import {useSection} from "./Portal";
import Badge from "../components/AdminStatusBadge";
import styles from "./calendar.module.css";

type Rows=ReturnType<typeof appointmentRows>;
const filters=["All shoots","Unassigned","Check assignment","Assigned"];
function clock(m:number){return (Math.floor(m/60)%12||12)+":"+String(m%60).padStart(2,"0")+(m<720?" AM":" PM");}
function dayLabel(date:string){
  return new Date(date).toLocaleDateString("en-US",{weekday:"short",month:"short",day:"numeric",timeZone:"UTC"});
}
function action(v:Rows[number],past:boolean){
  if(v.conflict)return "A team member has another shoot at this time. Check both assignments in HD Photo Hub.";
  if(v.coverage==="Unassigned")return past?"Check who covered this shoot in HD Photo Hub.":"Assign a photographer in HD Photo Hub before the shoot.";
  if(v.unassigned)return "Check the unassigned tasks in HD Photo Hub with the scheduled team.";
  if(v.coverage==="Check assignment")return "Confirm who is responsible for each task in HD Photo Hub.";
  if(v.tasks&&v.tasks===v.done)return "All scheduled tasks are marked done. Verify delivery separately in HD Photo Hub.";
  return past?"Check the remaining tasks in HD Photo Hub before closing the order.":"Confirm the team has access instructions and the full service list.";
}
export default function Schedule({contact,rows,partial,today,grouped=false,owner=false,earliest="",home="/admin/operations-console"}:{
  contact?:Awaited<ReturnType<typeof contactsFor>>;rows:Rows;partial:boolean;today:string;grouped?:boolean;owner?:boolean;earliest?:string;home?:string;
}){
  const section=useSection();
  return <Section key={section} {...{section,contact,rows,partial,today,grouped,owner,earliest,home}}/>;
}
function Section({section,contact,rows,partial,today,grouped,owner,earliest="",home}:Parameters<typeof Schedule>[0]&{section:string}){
  const [filter,setFilter]=useState(filters[0]);
  const [search,setSearch]=useState("");
  const found=rows.filter(v=>[v.property,...v.services.map(s=>s.replaceAll("-"," ")),v.order?"#"+v.order:""].join(" ").toLowerCase().includes(search.trim().toLowerCase()));
  const review=section==="coverage";
  const contacts=section==="contacts";
  const overview=section==="dashboard";
  const visible=found.filter(v=>review?v.coverage!=="Assigned":filter===filters[0]||v.coverage===filter);
  const dates=Array.from(new Set(visible.map(v=>v.date)));
  const gaps=found.filter(v=>v.coverage!=="Assigned");
  return <section className={styles.panel}>
    <div className={styles.line}>
      <h2>{overview?"Schedule overview":review?"Review assignments":contacts?"Order contacts":"Team schedule"}</h2>
      <input type="search" aria-label="Search schedule" placeholder={owner?"Address, service or order #":"Address or service"} value={search} onChange={e=>setSearch(e.target.value)}/>
    </div>
    {partial&&<p>Some shoots may be missing. Counts reflect only the appointments shown.</p>}
    {contacts&&<p>Find a property and expand the appointment to verify its order contact.</p>}
    {overview&&rows.length>0&&<div className={styles.snapshot}>
      <div><strong>{rows.length}</strong> scheduled · {new Set(rows.map(v=>v.date)).size} shoot {new Set(rows.map(v=>v.date)).size===1?"day":"days"}</div>
      <a href="#coverage">{rows.filter(v=>v.coverage!=="Assigned").length} need review →</a>
      <a href="#contacts">Find a contact →</a>
    </div>}
    {!review&&!contacts&&<div className={styles.filters} role="group" aria-label="Filter by assignment">
      {filters.map(f=><button key={f} aria-pressed={filter===f} onClick={()=>setFilter(f)}>
        {f}<strong>{f===filters[0]?found.length:found.filter(v=>v.coverage===f).length}</strong>
      </button>)}
    </div>}
    {overview&&gaps.length>0&&filter===filters[0]&&<div className={styles.alert}>
      <strong>Needs attention</strong> · {dayLabel(gaps[0].date)} at {clock(gaps[0].minute)} · {gaps[0].property}
      <div>{action(gaps[0],gaps[0].date<today)}</div>
    </div>}
    {!visible.length&&<p>{!rows.length?partial?"No shoots found in this part of the schedule. Check HD Photo Hub.":"No shoots scheduled for this period.":review&&!search?"No assignment gaps found in the appointments shown.":"No matching shoots."}</p>}
    {(filter!==filters[0]||search)&&<button className={styles.reset} onClick={()=>{setSearch("");setFilter(filters[0]);}}>Clear filters</button>}
    {dates.map(date=>{
      const group=visible.filter(v=>v.date===date);
      return <div key={date}>
        {grouped&&<h3 className={styles.date}>{date>=earliest?<a href={home+"?period=day&date="+date}>{dayLabel(date)} →</a>:dayLabel(date)} · {group.length} {group.length===1?"shoot":"shoots"}</h3>}
        {group.map((v)=><details className={styles.entry} key={rows.indexOf(v)}>
          <summary>
            <time>{clock(v.minute)}</time>
            <div><strong>{v.property}</strong><p>{v.services.length?v.services.map(x=>x.replaceAll("-"," ")).join(" · "):v.tasks+" scheduled task"+(v.tasks===1?"":"s")}{v.order?" · #"+v.order:""}</p></div>
            <Badge tone={v.coverage==="Assigned"?"neutral":"warning"}>{v.coverage}</Badge>
            <span className={styles.toggle}>{contacts?"Contact":"Details"}</span>
          </summary>
          <div className={styles.detail}>
            <strong>{dayLabel(date)} · {clock(v.minute)} MT</strong>
            {!contacts&&<p>{v.team} team {v.team===1?"member":"members"} assigned · {v.done} of {v.tasks} tasks marked done{v.unassigned?" · "+v.unassigned+" unassigned":""}</p>}
            {!contacts&&v.services.length>0&&<p>Identified services only. Check the order for the full list.</p>}
            {!contacts&&<strong>{action(v,date<today)}</strong>}
            {contact&&<Agent lookup={contact} index={rows.indexOf(v)} property={v.property}/>}
          </div>
        </details>)}
      </div>;
    })}
    <p>HD Photo Hub · Current assignments and task status. Canceled visits excluded. Completion and delivery require separate confirmation.</p>
  </section>;
}

type Lookup=NonNullable<Awaited<ReturnType<typeof contactsFor>>>;
function Agent({lookup,index,property}:{lookup:Lookup;index:number;property:string}){
  const [agent,setAgent]=useState<Awaited<ReturnType<Lookup>>>();
  const [pending,setPending]=useState(false);
  const [draft,setDraft]=useState("");
  const [note,setNote]=useState("");
  async function open(){
    setPending(true);
    try{
      const person=await lookup(index);
      setAgent(person);
      if(person)setDraft("Hi "+person.name+", I’m following up about "+property+". ");
    }catch{setAgent(null);}
    finally{setPending(false);}
  }
  async function copy(text:string){
    try{await navigator.clipboard.writeText(text);setNote("Copied. Nothing sent or dialed.");}
    catch{setNote("Select the text to copy it manually.");}
  }
  return <div className={styles.contact}>
    {!agent?<><button disabled={pending} onClick={open}>{pending?"Checking order…":"Show order contact"}</button>
      {agent===null&&<p>Couldn’t verify this order’s contact. Refresh or check HD Photo Hub.</p>}</>:
      <><strong>{agent.name}</strong><p>{agent.email} · {agent.phone||"No verified phone number"}</p>
        <label>Message draft<textarea rows={3} value={draft} onChange={e=>setDraft(e.target.value)}/></label>
        <div className={styles.period}>
          <a href={"mailto:"+agent.email+"?subject="+encodeURIComponent(property)+"&body="+encodeURIComponent(draft)}>Email draft</a>
          {agent.phone&&<><button onClick={()=>copy(draft)}>Text · copy draft</button>
          <button onClick={()=>copy(agent.phone!)}>Call · copy number</button></>}
        </div>
        <small role="status">{note||"Use your business line for calls and texts."}</small>
      </>}
  </div>;
}
