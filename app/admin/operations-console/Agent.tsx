"use client";
import {useEffect,useState,type ReactNode} from "react";
import type {contactsFor} from "./contacts";
import Message from "./Message";
import styles from "./calendar.module.css";
type Lookup=NonNullable<Awaited<ReturnType<typeof contactsFor>>>;
function Icon({kind}:{kind:"Email"|"Text"|"Call"}){
  const paths={Email:"M2 5h20v14H2z M2 5l10 8 10-8",Text:"M3 4h18v13H9l-6 4z M7 9h10 M7 12h6",Call:"M4 3h4l2 5-3 2q2 5 7 7l2-3 5 2v4q-1 3-8-1T4 10Q1 3 4 3Z"};
  return <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"><path d={paths[kind]}/></svg>;
}
export function Agent({lookup,index,property,follow=false,actions,status,initialOpen=false}:{initialOpen?:boolean;actions?:ReactNode;status?:ReactNode;follow?:boolean;lookup:Lookup;index:number;property:string}){
  const [agent,setAgent]=useState<Awaited<ReturnType<Lookup>>>();
  const [pending,setPending]=useState(false);
  const [emailOpened,setEmailOpened]=useState(false);
  const [mode,setMode]=useState<"Email"|"Text"|"Call"|null>(null);
  const [text,setText]=useState("");
  const [note,setNote]=useState("");
  async function open(){
    setPending(true);
    try{
      const person=await lookup(index);
      setAgent(person);
    }catch{setAgent(null);}
    finally{setPending(false);}
  }
  useEffect(()=>{
    if(!initialOpen)return;
    let active=true;
    lookup(index).catch(()=>null).then(person=>{if(active)setAgent(person)});
    return ()=>{active=false};
  },[initialOpen,index,lookup]);
  async function copy(text:string){
    try{await navigator.clipboard.writeText(text);setNote("Copied. Nothing sent or dialed.");}
    catch{setNote("Select the text to copy it manually.");}
  }
  const digits=agent?.phone?.replace(/\D/g,"")||"";
  const dial=/^1?\d{10}$/.test(digits)?"tel:+1"+digits.slice(-10):null;
  const client=agent?.clientUrl&&<a href={agent.clientUrl} target="_blank" rel="noopener noreferrer">Open client in HD Photo Hub</a>;
  const contact=<div className={styles.contact}>
    {!agent?<><button disabled={pending} onClick={open}>{pending?"Checking order…":agent===null?"Retry lookup":actions?"View contact":"Agent contact"}</button>
      {agent===null&&<p>Contact not verified. Check HD Photo Hub.</p>}</>:
      <>{agent.property&&agent.property!==property&&<p>{agent.property}</p>}<strong>{agent.name}</strong>
        <p>{agent.email}</p><p>{agent.phone?.replace(/^(?:1)?(\d{3})(\d{3})(\d{4})$/,"($1) $2-$3")||"No verified phone number"}</p>
        <div className={styles.channels}>
          <button aria-expanded={mode==="Email"} onClick={()=>{setEmailOpened(true);setMode(mode==="Email"?null:"Email");setNote("");}}><Icon kind="Email"/>Email</button>
          {dial&&text.trim()&&<a href={"sms:"+dial.slice(4)+"?body="+encodeURIComponent(text)} title="Open draft in Messages" onClick={()=>{setMode("Text");setNote("If Messages opens without the draft, copy and paste it. Check your sending line.");}}><Icon kind="Text"/>Text</a>}
          {agent.phone&&<button aria-expanded={mode==="Text"} onClick={()=>{setMode(mode==="Text"?null:"Text");setNote("");}}>{dial&&text.trim()?"Edit text":"Text draft"}</button>}
          {dial&&<a href={dial} title="Open calling app" onClick={()=>{setMode("Call");setNote("");}}><Icon kind="Call"/>Call</a>}
        </div>
        {!actions&&<div className={styles.period}>{client}
          {(follow||initialOpen)&&agent.siteUrl&&<a href={agent.siteUrl} target="_blank" rel="noopener noreferrer">Open site in HD Photo Hub</a>}
        </div>}
      </>}
  </div>;
  const composer=agent&&<div className={styles.contact} hidden={!mode}>
        {(["Email","Text"] as const).map(k=>(k==="Text"?!!agent.phone:emailOpened)&&<div key={k} hidden={mode!==k}>
          <Message onDraft={k==="Text"?setText:undefined} channel={k} store={agent.templates} name={agent.name} address={agent.property||property} email={agent.email} follow={follow} phone={agent.phone} copy={copy}/>
        </div>)}
        {agent.phone&&(mode==="Text"||mode==="Call")&&<>{mode==="Call"&&<button onClick={()=>copy(agent.phone!)}>Copy number</button>}
          <small role="status">{note||"Use your business line for calls and texts."}</small></>}
  </div>;
  if(!actions)return <>{contact}{composer}</>;
  return <><div className={styles.columns}>
    <div><span className={styles.caption}>Agent contact</span>{contact}</div>
    {status}
    <div className={styles.quick}><span className={styles.caption}>Quick actions</span>{client}{actions}</div>
  </div>{composer}</>;
}
