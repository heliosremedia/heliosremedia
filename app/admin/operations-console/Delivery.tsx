"use client";
import {useState} from "react";
import {missing,options,zone} from "./delivery-policy";
import type {Item,trackingFor} from "./tracking";
import Badge from "../components/AdminStatusBadge";
import styles from "./calendar.module.css";
import {useSection} from "./Portal";
import {Agent} from "./Agent";
export type Tracking=Awaited<ReturnType<typeof trackingFor>>;
type Board=NonNullable<Tracking>;
const stamp=(d:Date)=>d.toLocaleString("en-US",{month:"short",day:"numeric",hour:"numeric",minute:"2-digit",timeZone:zone})+" MT";
export function label(item:Item){
  const owed=missing(item);
  return owed.length?(item.issues.length?"Correction · ":"Missing · ")+owed.join(", "):
    item.completedAt?"Receipt confirmed":item.releasedAt?"Final delivery confirmed":"Confirm final release";
}
function Check({tracking,index,item}:{tracking:Board;index:number;item?:Item}){
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
  const final=!!item?.releasedAt;
  async function submit(e:React.FormEvent<HTMLFormElement>){
    e.preventDefault();
    const form=new FormData(e.currentTarget,(e.nativeEvent as SubmitEvent).submitter);
    setBusy(true);
    try{
      const error=await tracking.update(index,item?.revision??0,form);
      if(error)setNotice(error);
      else {
        setNotice("Saved in Studio.");
        // Preserve the selected hash section when refreshing the read-only schedule.
        window.location.reload();
      }
    }
    catch{setNotice("Refresh to check whether your update was saved.");}
    finally{setBusy(false);}
  }
  return <form className={styles.check} onSubmit={submit}>
    <fieldset disabled={busy}>
      {final?<><legend>Final release · {stamp(item.releasedAt!)}</legend>
        {item.issues.length>0?<p>Resolve missing items before confirming receipt.</p>:item.completedAt?
          <p>Receipt confirmed {stamp(item.completedAt)}</p>:<>
          <p>{item.outcome||"Confirm the agent received everything"} · {stamp(item.dueAt!)}</p>
          <button name="action" value="complete" formNoValidate>Confirm receipt</button>
          <label>Next check · Mountain time <input type="datetime-local" name="next" required/></label>
          <button name="action" value="wait">Awaiting reply · reschedule</button>
        </>}
      </>:<>
        {item&&missing(item).length?<p>Resolve missing items before final release.</p>:<details><summary>Final delivery</summary>
          <label>Released at (MT) <input type="datetime-local" name="release"/></label>
          <label><input type="checkbox" name="attest" value="yes"/> All promised media was released to the client.</label>
          <p>Follow-up in 24 hours · No automatic messages.</p>
          <button name="action" value="confirm">Confirm final client release</button>
        </details>}
      </>}
      {item&&missing(item).map(x=><p key={x}>Missing · {x} <button name="resolved" value={x} formNoValidate>Resolve {x}</button></p>)}
      <details><summary>Missing item</summary>
        <label>Deliverable <select name="part" defaultValue=""><option value="" disabled>Choose item</option>
          {options.filter(x=>!item||!missing(item).includes(x)).map(x=><option key={x}>{x}</option>)}
        </select></label>
        <button name="action" value="flag" formNoValidate>Report missing item</button>
      </details>
    </fieldset>
    <span role="status">{busy?"Saving…":notice}</span>
  </form>;
}
export function DeliveryStatus({tracking,index}:{tracking:Board;index:number}){
  const item=tracking.items.find(x=>x.index===index);
  if(index<0)return <p>Check delivery in HD Photo Hub. The order link could not be verified.</p>;
  return <>
    <Check key={item?.revision??0} tracking={tracking} item={item} index={index}/>
  </>;
}
type SummaryProps={tracking:Tracking;rows:{coverage:string}[]|null;period:string;partial:boolean};
function Tile({href,title,count,note,icon,urgent=false}:{href:string;title:string;count:number|null;note:string;icon:string;urgent?:boolean}){
  return <a href={href} className={styles.tile} data-urgent={urgent&&!!count}>
    <span>{title}</span>
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icon}/></svg>
    <strong>{count??"—"}</strong>
    <small>{note}</small>
  </a>;
}
export function Worklist({tracking,rows,period,partial}:SummaryProps){
  const section=useSection();
  const [done,setDone]=useState(false);
  const delivery=section==="delivery";
  if(!delivery&&section!=="follow"&&section!=="dashboard")return null;
  const open=tracking?.items.filter(i=>!i.releasedAt||i.issues.length)??[];
  const follow=tracking?.items.filter(i=>i.releasedAt&&!i.issues.length&&!i.completedAt)??[];
  const due=tracking?follow.filter(i=>i.dueAt!<=tracking.now):[];
  if(section==="dashboard"){
    const schedule=rows&&(!partial||rows.length)?rows:null;
    const gaps=schedule?.filter(r=>r.coverage!=="Assigned").length??0;
    const unassigned=schedule?.filter(r=>r.coverage==="Unassigned").length??0;
    const range="Selected "+period+(partial?" · partial":"");
    const tracked=tracking?.partial?"Partial list":"Tracked orders";
    const missingCount=open.filter(i=>missing(i).length).length;
    return <nav className={styles.snapshot} aria-label="Operations status" onClick={()=>setDone(false)}>
      <Tile href="#schedule" title="Scheduled shoots" count={schedule?.length??null}
        note={schedule?range:"Check Hub schedule"} icon="M4 5h16v16H4z M8 3v4 M16 3v4 M4 10h16 M8 15h3"/>
      <Tile href="#coverage" title="Needs attention" count={schedule?gaps:null} urgent
        note={schedule?(gaps?unassigned+" unassigned · "+(gaps-unassigned)+" to check":"No gaps in shown shoots"):"Check assignments in Hub"}
        icon="M12 3L2 21h20z M12 10v4 M12 17v.2"/>
      <Tile href="#delivery" title="Delivery checks" count={tracking?open.length:null} urgent
        note={tracking?tracked+" · "+missingCount+" with gaps":"Check delivery tracking"}
        icon="M3 7l9-4 9 4v10l-9 4-9-4z M3 7l9 4 9-4 M12 11v10"/>
      <Tile href="#follow" title="Follow-ups due" count={tracking?due.length:null} urgent
        note={tracking?tracked+" · "+(follow.length-due.length)+" upcoming":"Check follow-up tracking"}
        icon="M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M12 7v5l3 2"/>
    </nav>;
  }
  if(!tracking)return <p>Delivery tracking isn’t connected. Check the order in HD Photo Hub.</p>;
  const items=delivery?open:done?tracking.items.filter(i=>i.completedAt&&!i.issues.length):follow.slice().sort((a,b)=>+a.dueAt! - +b.dueAt!);
  return <section className={styles.panel}>
    <div className={styles.line}><h2>{delivery?"Delivery checks":"Client follow-ups"}</h2>
      {!delivery&&<button onClick={()=>setDone(!done)}>{done?"Show open":"Show completed · last 30 days"}</button>}</div>
    <p>All tracked Colorado orders · Independent of schedule dates. {delivery?"Report missing items or confirm final release under shoot details.":"First check due 24 hours after final release. No messages are sent automatically."}</p>
    {tracking.partial&&<p>Only the first 500 records are shown.</p>}
    {!items.length&&<p>No matching tracked orders.</p>}
    {items.map(i=><details className={styles.entry} key={i.index}>
      <summary>
        <time>{i.shootDay}</time>
        <div><strong>{i.reference} · {label(i)}</strong><p>{i.completedAt?stamp(i.completedAt):i.dueAt?"Follow up · "+stamp(i.dueAt):"Check the remaining deliverables"}</p></div>
        <Badge tone={i.issues.length||(!i.completedAt&&i.dueAt&&i.dueAt<=tracking.now)?"warning":"neutral"}>
          {delivery?"Review":i.completedAt?"Done":i.dueAt!<=tracking.now?"Due now":i.outcome?"Waiting":"Upcoming"}</Badge>
        <span>Details +</span>
      </summary>
      {tracking.lookup&&<Agent lookup={tracking.lookup} index={i.index} property={"your "+i.shootDay+" shoot"} follow={!delivery}/>}
      <Check key={i.revision} tracking={tracking} item={i} index={i.index}/>
    </details>)}
  </section>;
}
