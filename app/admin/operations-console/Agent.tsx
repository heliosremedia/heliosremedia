"use client";
import {useState,type ReactNode} from "react";
import type {contactsFor} from "./contacts";
import styles from "./calendar.module.css";
type Lookup=NonNullable<Awaited<ReturnType<typeof contactsFor>>>;
function Icon({kind}:{kind:"Email"|"Text"|"Call"}){
  const paths={Email:"M2 5h20v14H2z M2 5l10 8 10-8",Text:"M3 4h18v13H9l-6 4z M7 9h10 M7 12h6",Call:"M4 3h4l2 5-3 2q2 5 7 7l2-3 5 2v4q-1 3-8-1T4 10Q1 3 4 3Z"};
  return <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"><path d={paths[kind]}/></svg>;
}
export function Agent({lookup,index,property,follow=false,actions,status}:{actions?:ReactNode;status?:ReactNode;follow?:boolean;lookup:Lookup;index:number;property:string}){
  const [agent,setAgent]=useState<Awaited<ReturnType<Lookup>>>();
  const [pending,setPending]=useState(false);
  const [draft,setDraft]=useState("");
  const [mode,setMode]=useState<"Email"|"Text"|"Call"|null>(null);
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
  const client=agent?.clientUrl&&<a href={agent.clientUrl} target="_blank" rel="noopener noreferrer">Open client in HD Photo Hub</a>;
  const contact=<div className={styles.contact}>
    {!agent?<><button disabled={pending} onClick={open}>{pending?"Checking order…":"Agent contact"}</button>
      {agent===null&&<p>Couldn’t verify this order’s contact. Refresh or check HD Photo Hub.</p>}</>:
      <>{agent.property&&agent.property!==property&&<p>{agent.property}</p>}<strong>{agent.name}</strong>
        <p>{agent.email}</p><p>{agent.phone?.replace(/^(?:1)?(\d{3})(\d{3})(\d{4})$/,"($1) $2-$3")||"No verified phone number"}</p>
        <div className={styles.channels}>
          {(["Email","Text","Call"] as const).map(k=>(k==="Email"||agent.phone)&&<button key={k} aria-expanded={mode===k} onClick={()=>{setMode(mode===k?null:k);setNote("");}}><Icon kind={k}/>{k}</button>)}
        </div>
        {mode&&mode!=="Call"&&<label>{mode} draft<textarea rows={3} value={draft} onChange={e=>setDraft(e.target.value)}/></label>}
        {mode==="Email"&&<a href={"mailto:"+agent.email+"?subject="+encodeURIComponent(agent.property||property)+"&body="+encodeURIComponent(draft)}>Open email draft</a>}
        {mode==="Text"&&<button onClick={()=>copy(draft)}>Copy text draft</button>}
        {agent.phone&&(mode==="Text"||mode==="Call")&&<><button onClick={()=>copy(agent.phone!)}>Copy number</button>
          <small role="status">{note||"Use your business line for calls and texts."}</small></>}
        {!actions&&<div className={styles.period}>{client}
          {follow&&agent.siteUrl&&<a href={agent.siteUrl} target="_blank" rel="noopener noreferrer">Open site in HD Photo Hub</a>}
        </div>}
      </>}
  </div>;
  if(!actions)return contact;
  return <div className={styles.columns}>
    <div>{agent&&<span className={styles.caption}>Agent contact</span>}{contact}</div>
    {status}
    <div className={styles.quick}><span className={styles.caption}>Quick actions</span>{client}{actions}</div>
  </div>;
}
