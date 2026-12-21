"use client";
import {useRef,useState,type ReactNode} from "react";
import type {appointmentRows} from "./appointments";
import {move,type Range} from "./period";
import s from "./team-calendar.module.css";
type Row=ReturnType<typeof appointmentRows>[number];
const time=(m:number)=>(Math.floor(m/60)%12||12)+":"+String(m%60).padStart(2,"0")+(m<720?" AM":" PM");
const lanes=(v:Row)=>Array.from(new Set([...(v.photographers??[]).map(n=>n||"Check name in Hub"),
  ...(v.coverage==="Unassigned"||v.unassigned?["Unassigned"]:v.team?[]:["Check assignment"])]));
export default function TeamCalendar({range,rows,partial,home,first,last,details}:{
 range:Range;rows:Row[];partial:boolean;home:string;first:string;last:string;details:(v:Row)=>ReactNode;
}){
 const dialog=useRef<HTMLDialogElement>(null);
 const [selected,select]=useState<Row>();
 const [filter,setFilter]=useState("");
 const [search,setSearch]=useState("");
 const people=Array.from(new Set(rows.flatMap(lanes))).sort();
 const [reviewOnly,setReviewOnly]=useState(false);
 const columns=filter?[filter]:people;
 const visible=rows.filter(v=>(!reviewOnly||v.coverage!=="Assigned")&&(!filter||lanes(v).includes(filter))&&[v.property,...lanes(v),...v.services,v.order??""].join(" ").toLowerCase().includes(search.trim().toLowerCase()));
 const month=range.mode==="month",day=range.mode==="day";
 const startHour=Math.min(7,...visible.map(v=>Math.floor(v.minute/60)));
 const endHour=Math.max(18,...visible.map(v=>Math.floor(v.minute/60)));
 const offset=(new Date(range.start).getUTCDay()+6)%7;
 const count=Math.round((Date.parse(range.end)-Date.parse(range.start))/86400000)+1;
 const days=Array.from({length:Math.ceil((count+offset)/7)*7},(_,i)=>move(range.start,i-offset));
 function event(v:Row){
  const who=lanes(v).join(", ");
  const summary=time(v.minute)+" · "+v.property+" · "+who+" · "+v.coverage;
  return <button className={s.event} key={rows.indexOf(v)} title={summary} aria-label={summary}
   data-review={v.coverage!=="Assigned"} onClick={()=>{select(v);dialog.current?.showModal();}}>
    <strong>{time(v.minute)}</strong> <span>{v.property}</span>
    {!day&&<small>{who}</small>}
    {!month&&v.services.length>0&&<small>{v.services.join(", ").replaceAll("-"," ")}</small>}
    {v.coverage!=="Assigned"&&<small>{v.conflict?"Conflict":v.coverage}</small>}
  </button>;
 }
 return <section className={s.calendar}>
  <div className={s.head}><h2>Team schedule</h2>
   <select aria-label="Filter team schedule" value={filter} onChange={e=>setFilter(e.target.value)}>
    <option value="">All photographers</option>{people.map(p=><option key={p} value={p}>{p} · {rows.filter(v=>lanes(v).includes(p)).length}</option>)}
   </select>
   <button className={s.gaps} aria-pressed={reviewOnly} onClick={()=>setReviewOnly(!reviewOnly)}>{reviewOnly?"Show all":"Review assignments"} · {rows.filter(v=>v.coverage!=="Assigned").length}</button>
   <input type="search" aria-label="Search schedule" placeholder="Address, photographer or service" value={search} onChange={e=>setSearch(e.target.value)}/>
  </div>
  <p>{partial&&!rows.length?"Check HD Photo Hub · No shoots verified":(partial?"Partial schedule · ":"")+visible.length+(visible.length===1?" shoot shown":" shoots shown")} · Mountain start times · Empty slots don’t confirm availability.</p>
  <div className={s.scroll} tabIndex={0} role="region" aria-label="Team calendar">
   {day?<table className={s.day} style={{minWidth:6+columns.length*13+"rem"}}>
    <thead><tr><th>MT</th>{columns.length?columns.map(p=><th key={p} scope="col">{p} · {visible.filter(v=>lanes(v).includes(p)).length}</th>):<th>No verified assignments</th>}</tr></thead>
    <tbody>{Array.from({length:endHour-startHour+1},(_,i)=>startHour+i).map(hour=><tr key={hour}>
     <th scope="row">{time(hour*60)}</th>{columns.length?columns.map(person=><td key={person}>{visible.filter(v=>Math.floor(v.minute/60)===hour&&lanes(v).includes(person)).map(event)}</td>):<td/>}
    </tr>)}</tbody>
   </table>:<table className={month?s.month:s.week}>
    <thead><tr>{["Mon","Tue","Wed","Thu","Fri","Sat","Sun"].map(d=><th scope="col" key={d}>{d}</th>)}</tr></thead>
    <tbody>{Array.from({length:days.length/7},(_,i)=><tr key={i}>{days.slice(i*7,i*7+7).map(date=>{
      if(date<range.start||date>range.end)return <td key={date} className={s.outside}/>;
      const label=new Date(date).toLocaleDateString("en-US",{month:"short",day:"numeric",timeZone:"UTC"});
      return <td key={date} data-today={date===range.now}>
        {date<first||date>last?<small>{label} · Outside range</small>:<>
         <a aria-label={"Open "+label} href={home+"?period=day&date="+date+"#schedule"}>{month?Number(date.slice(-2)):label}</a>
         {visible.filter(v=>v.date===date).map(event)}
        </>}
      </td>;
    })}</tr>)}</tbody>
   </table>}
  </div>
  <dialog ref={dialog} className={s.dialog} aria-label="Shoot details" onClose={()=>select(undefined)}>
   <div className={s.head}><strong>{selected?.date} · Mountain time</strong><button onClick={()=>dialog.current?.close()}>Close</button></div>
   {selected&&details(selected)}
  </dialog>
 </section>;
}
