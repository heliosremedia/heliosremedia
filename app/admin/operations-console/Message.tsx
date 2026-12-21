"use client";
import {useEffect,useState} from "react";
import type {templatesFor} from "./templates";
import {personalize,validateTemplates,type Channel,type Template} from "./template-policy";
import s from "./calendar.module.css";

type Store=ReturnType<typeof templatesFor>;
const blank:Template={name:"",subject:"",body:"",primary:false};
export default function Message({channel,store,name,address,email,follow,phone,copy,onDraft}:{
 onDraft?:(body:string)=>void;
 channel:Channel;store:Store;name:string;address:string;email:string;phone?:string|null;follow:boolean;copy:(text:string)=>void
}){
 const [library,setLibrary]=useState<NonNullable<Awaited<ReturnType<Store>>>>();
 const [selected,setSelected]=useState(-1);
 const [edit,setEdit]=useState<{index:number;value:Template}>();
 const [notice,setNotice]=useState("");
 const [busy,setBusy]=useState(false);
 const [failed,setFailed]=useState(false);
 const [subject,setSubject]=useState(address);
 const [body,setBody]=useState("");
 useEffect(()=>{onDraft?.(edit?"":body);},[onDraft,body,edit]);
 const mail=channel==="Email";
 const items=library?.items??[];
 function apply(t:Template|undefined,index:number){
  setSelected(index);
  setSubject(personalize(t?.subject||"{address}",name,address));
  setBody(personalize(t?.body||("Hi {firstName}, I’m following up about {address}."+(follow?" Did you receive everything, and is there anything we should correct?":"")),name,address));
 }
 useEffect(()=>{
  let active=true;
  store(channel).catch(()=>null).then(result=>{
   if(!active)return;
   if(result)setLibrary(result);
   else setFailed(true);
   const index=result?.items.findIndex(t=>t.primary)??-1;
   setSelected(index);
   const t=result?.items[index];
   setSubject(personalize(t?.subject||"{address}",name,address));
   setBody(personalize(t?.body||("Hi {firstName}, I’m following up about {address}."+(follow?" Did you receive everything, and is there anything we should correct?":"")),name,address));
  });
  return ()=>{active=false;};
 },[channel,store,name,address,follow]);
 async function save(next:Template[],index:number,replace=true){
  if(!library||busy)return;
  const clean=validateTemplates(next,channel);
  if(!clean){setNotice("Use a unique name and a message. Up to 30 templates per channel.");return;}
  setBusy(true);
  const result=await store(channel,{items:clean,revision:library.revision}).catch(()=>null);
  setBusy(false);
  if(!result){setNotice("Couldn’t save. Refresh to check your latest templates before retrying.");return;}
  setLibrary(result);setEdit(undefined);setNotice("Saved to your Studio account.");
  if(replace)apply(result.items[index],index);
 }
 if(!library&&!failed)return <p role="status">Loading your {channel.toLowerCase()} templates…</p>;
 const chosen=items[selected];
 const editor=edit?.value;
 return <div className={s.message}>
  {failed?<p>Templates couldn’t load. You can still edit this draft.</p>:<fieldset disabled={busy}>
   {!edit||!editor?<div className={s.channels}><strong>{channel} draft</strong>
    {items.length>0&&<label>{channel} template
    <select value={selected} onChange={e=>{const i=Number(e.target.value);apply(items[i],i);setNotice("");}}>
     <option value={-1}>Standard draft</option>
     {items.map((t,i)=><option key={t.name} value={i}>{t.name}{t.primary?" · Default":""}</option>)}
    </select></label>}
     <button onClick={()=>{setNotice("");setEdit({index:-1,value:{...blank,body:"Hi {firstName}, ",subject:mail?"{address}":""}});}}>New template</button>
     {chosen&&<><button onClick={()=>{setNotice("");setEdit({index:selected,value:chosen});}}>Edit</button>
     <button onClick={()=>save(items.map((t,i)=>({...t,primary:i===selected&&!t.primary})),selected,false)}>{chosen.primary?"Clear default":"Set default"}</button></>}
    </div>:<>
    <label>Template name<input maxLength={60} value={editor.name} onChange={e=>setEdit({...edit,value:{...editor,name:e.target.value}})}/></label>
    {mail&&<label>Template subject<input maxLength={160} value={editor.subject} onChange={e=>setEdit({...edit,value:{...editor,subject:e.target.value}})}/></label>}
    <label>Template message<textarea rows={5} maxLength={2000} value={editor.body} onChange={e=>setEdit({...edit,value:{...editor,body:e.target.value}})}/></label>
    <small>Use {"{firstName}"}, {"{name}"} or {"{address}"} instead of client details.</small>
    <label><input type="checkbox" checked={editor.primary} onChange={e=>setEdit({...edit,value:{...editor,primary:e.target.checked}})}/> Default for {channel.toLowerCase()}</label>
    <div className={s.channels}>
     <button onClick={()=>{
      const next=items.map(t=>editor.primary?{...t,primary:false}:t);
      const i=edit.index<0?next.length:edit.index;
      next[i]=editor;void save(next,i);
     }}>Save template</button>
     <button onClick={()=>{setEdit(undefined);setNotice("");}}>Cancel</button>
     {edit.index>=0&&<button onClick={()=>{if(window.confirm("Delete this personal template?"))void save(items.filter((_,i)=>i!==edit.index),-1);}}>Delete</button>}
    </div></>}
  </fieldset>}
  <small role="status">{busy?"Saving…":notice}</small>
  {!edit&&<>
   {mail&&<label>Subject<input value={subject} onChange={e=>setSubject(e.target.value)}/></label>}
   <textarea aria-label={channel+" draft"} rows={3} value={body} onChange={e=>setBody(e.target.value)}/>
   {mail?<a href={"mailto:"+email+"?subject="+encodeURIComponent(subject.replace(/[\r\n]/g," "))+"&body="+encodeURIComponent(body)}>Open email draft</a>:<div className={s.channels}><button onClick={()=>copy(body)}>Copy text draft</button>{phone&&<button onClick={()=>copy(phone)}>Copy number</button>}</div>}
  </>}
 </div>;
}
