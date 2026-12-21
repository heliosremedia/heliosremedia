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
        <p>Delivered · {item.promised.join(", ")}</p>
        <details><summary>Report or clear missing items</summary>
          {item.promised.map(x=><label key={x}><input type="checkbox" name="issues" value={x} defaultChecked={item.issues.includes(x)}/> {x}</label>)}
          <button name="action" value="issues" formNoValidate>Save corrections</button>
        </details>
        {item.issues.length>0?<p>Resolve missing items before confirming receipt.</p>:item.completedAt?
          <p>Receipt confirmed {stamp(item.completedAt)}</p>:<>
          <p>{item.outcome||"Confirm the agent received everything"} · {stamp(item.dueAt!)}</p>
          <button name="action" value="complete" formNoValidate>Confirm receipt</button>
          <label>Next check · Mountain time <input type="datetime-local" name="next" required/></label>
          <button name="action" value="wait">Awaiting reply · reschedule</button>
        </>}
      </>:<>
        <legend>Delivery checklist · Entire order</legend>
        <p>Check the full order in HD Photo Hub. Select what was promised and what the client has received.</p>
        <div className={styles.grid}>
          <strong>Deliverable</strong><strong>Promised</strong><strong>Sent</strong>
          {options.map(x=><div key={x} className={styles.cells}>
            <span>{x}</span>
            <input type="checkbox" aria-label={x+" promised"} name="promised" value={x} defaultChecked={item?.promised.includes(x)}/>
            <input type="checkbox" aria-label={x+" sent"} name="released" value={x} defaultChecked={item?.released.includes(x)}/>
          </div>)}
        </div>
        <button name="action" value="save" formNoValidate>Save checklist</button>
        <details><summary>Record final delivery</summary>
          <label>Actual release · Mountain time <input type="datetime-local" name="release"/></label>
          <label><input type="checkbox" name="attest" value="yes"/> I verified all promised media was released to the client.</label>
          <p>One follow-up 24 hours after release, including weekends. No automatic messages.</p>
          <button name="action" value="release">Confirm final client release</button>
        </details>
      </>}
    </fieldset>
    <span role="status">{busy?"Saving…":notice}</span>
  </form>;
}
export function Checklist({tracking,index}:{tracking:Board;index:number}){
  const item=tracking.items.find(x=>x.index===index);
  if(index<0)return <p>Check delivery in HD Photo Hub. The order link could not be verified.</p>;
  return <details className={styles.check}><summary>{item?label(item):"Start delivery checklist"}</summary>
    <Check key={item?.revision??0} tracking={tracking} item={item} index={index}/>
  </details>;
}
export function Worklist({tracking}:{tracking:Tracking}){
  const section=useSection();
  const [done,setDone]=useState(false);
  const delivery=section==="delivery";
  if(!delivery&&section!=="follow"&&section!=="dashboard")return null;
  if(!tracking)return <p>Delivery tracking isn’t connected. Check the order in HD Photo Hub.</p>;
  const open=tracking.items.filter(i=>!i.releasedAt||i.issues.length);
  const follow=tracking.items.filter(i=>i.releasedAt&&!i.issues.length&&!i.completedAt);
  const due=follow.filter(i=>i.dueAt!<=tracking.now);
  if(section==="dashboard")return <div className={styles.snapshot}>
    <a href="#delivery">{open.length} delivery checks →</a>
    <a href="#follow">{due.length} follow-ups due · {follow.length-due.length} upcoming →</a>
    <small>{tracking.partial?"Partial list · ":""}Staff-tracked orders only</small>
  </div>;
  const items=delivery?open:done?tracking.items.filter(i=>i.completedAt&&!i.issues.length):follow;
  return <section className={styles.panel}>
    <div className={styles.line}><h2>{delivery?"Delivery checks":"Client follow-ups"}</h2>
      {!delivery&&<button onClick={()=>setDone(!done)}>{done?"Show open":"Show completed · last 30 days"}</button>}</div>
    <p>All tracked Colorado orders · Independent of schedule dates. {delivery?"Start a checklist under shoot details.":"First check due 24 hours after final release. No messages are sent automatically."}</p>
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
