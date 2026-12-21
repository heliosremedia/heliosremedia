"use client";
import {hour,urgency} from "./deadlines";
import Priorities from "./Priorities";
import {useState} from "react";
import {useSection} from "./Portal";
import {Agent} from "./Agent";
import type {morningFor} from "./morning";
import s from "./calendar.module.css";
type Data=Awaited<ReturnType<typeof morningFor>>;
const time=(m:number)=>(Math.floor(m/60)%12||12)+":"+String(m%60).padStart(2,"0")+(m<720?" AM":" PM");
export default function Morning({data}:{data:Data}){
 const section=useSection();
 const [saving,setSaving]=useState(false);
 const [error,setError]=useState("");
 if(section!=="dashboard")return null;
 if(!data)return <p>Check new bookings and tomorrow’s schedule in HD Photo Hub. Studio couldn’t verify this list.</p>;
 async function save(i:number){
  setSaving(true);
  try{if(await data!.mark(i)){window.location.reload();return;}}catch{}
  setError("Refresh and verify this order before saving again.");
  setSaving(false);
 }
 return <><Priorities data={data}/><div className={s.morning}>
 {["contact","access"].map(kind=>{
  const booking=kind==="contact", state=booking?data.book:data.plan;
  const urgent=(x:NonNullable<Data>["items"][number])=>x.flags.length?0:x.done?2:1;
  const items=data.items.filter(x=>x.kind===kind).sort((a,b)=>urgent(a)-urgent(b));
  const pending=items.filter(x=>urgent(x)<2).length;
  return <details key={kind} className={s.panel}>
   <summary><strong>{booking?"New bookings":"Tomorrow · "+new Date(data.tomorrow).toLocaleDateString("en-US",{month:"short",day:"numeric",timeZone:"UTC"})}</strong>
    <span>{state==="error"||(!items.length&&state==="partial")?"Check Hub":pending+(booking?" to contact":" to review")+(state==="partial"?" · partial":"")}</span>
    {pending>0&&<small>{items.slice(0,Math.min(2,pending)).map(x=>booking?(x.name||x.property):time(+x.stamp)+" · "+(x.flags[0]||"Check access")).join("  /  ")}{pending>2?" +"+(pending-2):""}</small>}</summary>
   <p>{booking?"Call within one hour of booking. Add notes in Hub. Showing recent orders from the last seven days.":"Mountain time · Confirm access in Hub. Assignment checks cover exact start times."}</p>
   {state==="error"?<p>Couldn’t load these records. Check HD Photo Hub.</p>:state==="partial"?<p>Some records may be missing. Counts cover the rows shown.</p>:!items.length?<p>{booking?"No new orders in this period.":"No shoots scheduled for tomorrow."}</p>:null}
   {items.map(x=><details key={x.i} className={s.task}>
    <summary><strong>{booking?new Date(x.stamp).toLocaleDateString("en-US",{month:"short",day:"numeric",timeZone:"America/Denver"}):time(+x.stamp)} · {x.property}</strong>
     <p>{x.crew&&x.crew+" · "}{x.name&&x.name+" · "}{[...x.flags,x.done?(booking?"Contacted":"Access confirmed"):(booking?"Confirm booking":"Check property access")].join(" · ")}</p></summary>
    {booking&&<p>{x.done&&x.confirmed?"Contact recorded "+(x.confirmed>Date.parse(x.stamp)+hour?"after the deadline":"on time"):urgency(Date.parse(x.stamp)+hour,data.now)} · Due {new Date(Date.parse(x.stamp)+hour).toLocaleString("en-US",{month:"short",day:"numeric",hour:"numeric",minute:"2-digit",timeZone:"America/Denver"})} MT</p>}
    <div className={s.period}>
     {x.url&&<a href={x.url} target="_blank" rel="noopener noreferrer">Site & notes in HD Photo Hub</a>}
     {x.linked&&<button disabled={saving} onClick={()=>save(x.i)}>{x.done?"Reopen":booking?"Mark contacted":"Confirm access"}</button>}
    </div>
    {x.linked&&<Agent lookup={data.lookup} index={x.i} property={x.property}/>}
   </details>)}
  </details>;
 })}
 {!!data.reminders&&<a href="#contacts">{data.reminders} client reminders due →</a>}
 {error&&<p role="alert">{error}</p>}
 </div></>;
}
