"use client";
import {useState} from "react";
import type {contactsFor} from "./contacts";
import styles from "./calendar.module.css";
type Lookup=NonNullable<Awaited<ReturnType<typeof contactsFor>>>;
export function Agent({lookup,index,property,follow=false}:{follow?:boolean;lookup:Lookup;index:number;property:string}){
  const [agent,setAgent]=useState<Awaited<ReturnType<Lookup>>>();
  const [pending,setPending]=useState(false);
  const [draft,setDraft]=useState("");
  const [note,setNote]=useState("");
  async function open(){
    setPending(true);
    try{
      const person=await lookup(index);
      setAgent(person);
      if(person)setDraft("Hi "+person.name+", I’m following up about "+(person.property||property)+(follow?". Did you receive everything, and is there anything we should correct?":". "));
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
      <>{agent.property&&<p>{agent.property}</p>}<strong>{agent.name}</strong><p>{agent.email} · {agent.phone||"No verified phone number"}</p>
        <label>Message draft<textarea rows={3} value={draft} onChange={e=>setDraft(e.target.value)}/></label>
        <div className={styles.period}>
          {agent.clientUrl&&<a href={agent.clientUrl} target="_blank" rel="noopener noreferrer">Open client in HD Photo Hub ↗</a>}
          {follow&&agent.siteUrl&&<a href={agent.siteUrl} target="_blank" rel="noopener noreferrer">Open site in HD Photo Hub ↗</a>}
          <a href={"mailto:"+agent.email+"?subject="+encodeURIComponent(agent.property||property)+"&body="+encodeURIComponent(draft)}>Email draft</a>
          {agent.phone&&<><button onClick={()=>copy(draft)}>Text · copy draft</button>
          <button onClick={()=>copy(agent.phone!)}>Call · copy number</button></>}
        </div>
        <small role="status">{note||"Use your business line for calls and texts."}</small>
      </>}
  </div>;
}
