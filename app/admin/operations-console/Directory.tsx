"use client";
import {useSection} from "./Portal";
import {useEffect,useRef,useState} from "react";
import {useRouter} from "next/navigation";
import {FollowWork} from "./Priorities";
import {directory,recordContact,refreshPage,refreshWork} from "./directory-actions";
import {tiles,outcomes} from "./directory-policy";
import {Agent} from "./Agent";
import s from "./calendar.module.css";
import d from "./directory.module.css";
type Data=Awaited<ReturnType<typeof directory>>;
type Row=Data["rows"][number];
const date=(v:Date)=>v.toLocaleString("en-US",{timeZone:"America/Denver",month:"short",day:"numeric",year:"numeric",hour:"numeric",minute:"2-digit"});
const shoot=(v:string)=>new Date(v+"Z").toLocaleString("en-US",{timeZone:"UTC",month:"short",day:"numeric",year:"numeric",hour:"numeric",minute:"2-digit"});
export default function DirectoryView({children}:{children:React.ReactNode}){
 const section=useSection();
 if(section==="follow"||section==="delivery")return <FollowWork key={section} delivery={section==="delivery"}/>;
 return section==="contacts"?<Directory/>:children;
}
function Directory(){
 const router=useRouter();
 const [data,setData]=useState<Data>();
 const [term,setTerm]=useState("");
 const [params,setParams]=useState({query:"",filter:-1,page:0,related:"",version:0});
 const [selected,select]=useState<Row>();
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [note,setNote]=useState("");
 const [outcome,setOutcome]=useState("");
 const [workOffset,setWorkOffset]=useState(0);
 const [month,setMonth]=useState("");
 const [offset,setOffset]=useState(0);
 const dialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{
  let active=true;
  directory(params.query,params.filter,params.page,params.related).then(result=>{
   if(active)setData(result);
  }).catch(()=>{if(active)setError("Couldn’t load verified contacts. Check your access or retry.");});
  return ()=>{active=false};
 },[params]);
 function load(query=term,filter=-1,page=0,related=""){
  setError("");setData(undefined);setTerm(query);setParams({query,filter,page,related,version:params.version+1});
 }
 function open(row:Row){
  select(row);setOutcome("");setError("");dialog.current?.showModal();
 }
 return <section className={s.day+" "+d.directory}>
  <header><p className="eyebrow">Operations Console</p><h1>Client Contacts</h1>
  <p>Colorado · Mountain time · Indexed orders only. Coverage may be partial.</p></header>
  <form className={d.search} onSubmit={e=>{e.preventDefault();load()}}>
   <input type="search" aria-label="Find a Colorado agent" maxLength={120} placeholder="Agent, phone, email, property, order or site #" value={term} onChange={e=>setTerm(e.target.value)}/>
   <button>Search</button><button type="button" onClick={()=>load("")}>Reset</button>
  </form>
  <div className={d.tiles}>{tiles.map((t,i)=><button key={t} aria-pressed={params.filter===i} onClick={()=>load(params.query,params.filter===i?-1:i,0,params.related)}>
   {t}<strong>{data?.counts[i]??"—"}</strong></button>)}</div>
  <section className={s.panel}>
   <div className={d.line}><h2>{params.related?"Agent’s shoots":tiles[params.filter]||"All contacts"}</h2>
   <button disabled={busy||!data} onClick={async()=>{
    setBusy(true);setNote("");
    try{
     const page=await refreshWork(workOffset);
     setWorkOffset(page.next??0);
     setNote(page.count+" orders updated · "+page.skipped+" unverified"+(page.partial?" · Partial Hub coverage":"")+(page.next?" · More orders remain":""));
     load("");
    }catch{setError("Couldn’t refresh the worklist. Check Hub and retry.");}finally{setBusy(false)}
   }}>{workOffset?"Refresh next five":"Refresh current work"}</button>
   {params.related&&<button onClick={()=>load("")}>All contacts</button>}</div>
   <p>Refresh checks recent bookings, tomorrow’s shoots and open deliveries in groups of five.</p>
   <div role="status">{!selected&&error||note||(!data?"Checking contacts…":"")}</div>
   {data?.partial&&<p>Some orders couldn’t be verified. Check HD Photo Hub for missing contacts.</p>}
   {data&&!data.rows.length&&<p>No verified matches on this page. Try another search or check HD Photo Hub.</p>}
   {data?.rows.map(r=><button key={r.id} className={d.row} onClick={()=>open(r)}>
     <span><b>{r.name}</b><small>{r.brokerage}</small></span>
     <span>{r.property}<small>{r.shoots.length?shoot(r.shoots[0].time):"Check schedule in Hub"}</small></span>
     <span>{r.active[4]?"Overdue":r.outcome||tiles[r.active.indexOf(true)]||"View contact"}<small>{r.delivery}</small></span>
     <span>Details →</span></button>)}
   <div className={d.line}>
    {params.page>0&&<button onClick={()=>load(params.query,params.filter,params.page-1,params.related)}>Previous</button>}
    {data?.more&&<button onClick={()=>load(params.query,params.filter,params.page+1,params.related)}>Next contacts</button>}
   </div>
  </section>
  {data?.canImport&&<details><summary>Owner · Update directory</summary>
    <label>Booking month <input type="month" value={month} onChange={e=>{setMonth(e.target.value);setOffset(0)}}/></label>
    <button disabled={busy||!month} onClick={async()=>{
     setBusy(true);
     try{
      const p=await refreshPage(month,offset);
      setOffset(p.next??0);setNote(p.count+" indexed orders · "+p.skipped+" unverified · "+(p.next===null?"End of month":"More pages remaining"));load("");
     }catch{setError("Couldn’t finish this page. Retry the same page.");}finally{setBusy(false)}
    }}>{offset?"Index next page":"Index first page"}</button></details>}
  <dialog ref={dialog} className={d.drawer} aria-label="Client details" onClose={()=>{select(undefined);setError("")}}>
   {selected&&data&&<>
    <div className={d.line}><h2>Agent contact</h2><button onClick={()=>dialog.current?.close()}>Close</button></div>
    <p>{selected.brokerage||"Brokerage not verified"}</p>
    <Agent key={selected.id} lookup={data.lookup} index={selected.index} property={selected.property} follow={!!selected.due} initialOpen/>
    <h3>Shoot details</h3><b>{selected.property}</b>
    {selected.shoots.map(v=><p key={v.time}>{shoot(v.time)} MT · {v.team||"Check assignment in Hub"}</p>)}
    <p>{selected.delivery}</p>
    {selected.due&&<p>Delivery follow-up · {date(selected.due)} MT · <a href="#follow">Open follow-ups</a></p>}
    <button onClick={()=>{dialog.current?.close();load("",-1,0,selected.id)}}>Recent and upcoming shoots</button>
    <h3>Contact outcome</h3>
    {selected.due&&<p>Record receipt in Follow-ups. Saving an outcome here keeps the delivery check open.</p>}
    <p>{selected.recordedAt?selected.outcome+" · "+date(selected.recordedAt):"No contact outcome recorded"}</p>
    {selected.nextAt&&<p>Next contact · {date(selected.nextAt)} MT</p>}
    <form onSubmit={async e=>{
     e.preventDefault();setBusy(true);setError("");
     const next=String(new FormData(e.currentTarget).get("next")||"");
     try{
      if(!await recordContact(selected.id,selected.revision,outcome,next))throw Error();
      dialog.current?.close();setNote("Outcome saved. No message sent.");load(params.query,params.filter,params.page,params.related);router.refresh();
     }catch{setError("Couldn’t save. Check the follow-up time and refresh the contact.")}finally{setBusy(false)}
    }}>
     <select aria-label="Contact outcome" required value={outcome} onChange={e=>setOutcome(e.target.value)}><option value="">Choose outcome</option>{outcomes.map(o=><option key={o}>{o}</option>)}</select>
     {outcomes.slice(1,4).includes(outcome)&&<label>Next contact · Mountain time<input required type="datetime-local" name="next"/></label>}
     <button disabled={busy}>Save outcome</button><p role="alert">{error}</p>
    </form>
   </>}
  </dialog>
 </section>
}
