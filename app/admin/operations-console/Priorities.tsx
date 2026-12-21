"use client";
import Gallery from "./Gallery";
import {useEffect,useState,type ReactNode} from "react";
import type {morningFor} from "./morning";
import {compareAttention,priority} from "./attention";
import {missing} from "./delivery-policy";
import {attentionWork,followWork} from "./directory-actions";
import {Agent} from "./Agent";
import {DeliveryStatus,label} from "./Delivery";
import {defaults,level} from "./rules";
import {urgency,editorStatus} from "./deadlines";
import s from "./calendar.module.css";
import p from "./priority.module.css";

type Data=NonNullable<Awaited<ReturnType<typeof morningFor>>>;
type Production=NonNullable<Data["production"]>;
type Shoot=Production["items"][number];
const stamp=(n:number)=>new Date(n).toLocaleString("en-US",{month:"short",day:"numeric",hour:"numeric",minute:"2-digit",timeZone:"America/Denver"});
const short=(day:string)=>new Date(day).toLocaleDateString("en-US",{month:"short",day:"numeric",timeZone:"UTC"});
type Task={assignment?:number;search?:string;media?:string[];clock?:string;group?:string;id:string;kind:string;property:string;action:string;due?:number;urgent?:boolean;details:ReactNode};

function ShootEvents({row,board}:{row:Shoot;board:Production}){
 const [notice,setNotice]=useState("");
 const [busy,setBusy]=useState(false);
 const t=row.stage,tracking=board.tracking;
 const choices=t?[
  t.video&&!t.sent&&["sent","Editor email sent"],
  t.video&&t.sent&&!t.received&&["received","Editor confirmed receipt"],
  t.photos&&!t.photosAt&&["photosAt","Photos released to client"],
  t.video&&!t.videoAt&&["videoAt","Video released to client"],
  !t.notes&&["notes","Notes updated in Hub"]
 ].filter((c):c is string[]=>Array.isArray(c)):[];
 return <>
  {!row.url&&tracking.lookup&&<Agent lookup={tracking.lookup} index={row.index} property={row.property} initialOpen/>}
  <p>{row.crew&&row.crew+" · "}{row.total?row.done+"/"+row.total+" Hub tasks done · ":""}{short(row.day)} · {row.services||"Check promised media in Hub"} · {row.url&&<a href={row.url} target="_blank" rel="noopener noreferrer">Site & notes in HD Photo Hub</a>}</p>
  {row.start!==null&&<Gallery board={tracking} row={row.i}/>}
  {row.reason&&(!t||t.source)&&<strong>{row.reason} · Verify in HD Photo Hub.</strong>}
  {t&&<>
   <p>{t.photos&&t.video?"Photos + video":t.photos?"Photos only":"Video only"} · {t.rush?"Rush · ":t.rushPhoto?"Rush photos · ":""}{t.source?"Hub window ended":"Verified window end"} {stamp(t.wrapped)} MT · {t.notes?"Notes updated":"Check Hub notes"}</p>
   {row.deadlines.map(x=><p key={x.label}>{x.label} due {stamp(x.due)} MT {x.actual?" · Released "+stamp(x.actual)+(x.actual>x.due?" · Late":" · On time"):""}</p>)}
   {t.video&&<p>Editor · {editorStatus(t)} {t.sent&&" · Sent "+stamp(t.sent)} {t.received&&" · Received "+stamp(t.received)}</p>}
  </>}
  {(!t||!!choices.length)&&<form className={p.form} onSubmit={async e=>{
   e.preventDefault();const form=new FormData(e.currentTarget);setBusy(true);
   try{const error=await board.record(row.i,form);if(!error)window.location.reload();else setNotice(error)}
   catch{setNotice("Couldn’t verify the update. Refresh and try again.")}finally{setBusy(false)}
  }}>
   {!t?<><input type="hidden" name="action" value="wrap"/><b>Verify missing or conflicting Hub details</b>
    <select aria-label="Purchased media" name="media" required defaultValue={row.hub?.photos&&row.hub.video?"both":""}>
     <option value="" disabled>Verify purchased media</option><option value="photos" disabled={!!row.hub?.video}>Photos only</option>
     <option value="video" disabled={!!row.hub?.photos}>Video only</option><option value="both">Photos + video</option>
    </select>
    <label><input type="checkbox" name="rushPhoto" defaultChecked={row.hub?.rushPhoto}/> Rush photos</label>
    <label><input type="checkbox" name="rush"/> Rush all media</label></>:
    <select aria-label="Verified event" name="action" defaultValue="" required><option value="" disabled>Choose verified event</option>{choices.map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>}
   <label>{t?"Event":"Scheduled end"} at (MT) <input type="datetime-local" name="at" required/></label>
   <button disabled={busy}>{t?"Record event":"Save verified window"}</button>
   <span role="status">{notice}</span>
  </form>}
  <p>{!t?"Check purchased media and the end of Time on Shoot.":"Use actual times."} Confirm final release only after all promised media reaches the client.</p>
  <DeliveryStatus tracking={tracking} index={row.index}/>
 </>;
}
export function FollowWork({delivery}:{delivery:boolean}){
 const [board,setBoard]=useState<Production|null>();
 useEffect(()=>{
  let active=true;
  followWork().catch(()=>null).then(r=>{if(active)setBoard(r)});
  return ()=>{active=false};
 },[]);
 return <div className={s.day}><p className="eyebrow">Operations Console</p>
  <h1 className={p.title}>{delivery?"Deliveries":"Follow-ups"}</h1>
  {board?<Queue view={delivery?"delivery":"follow"} board={board} loaded={+board.tracking.now}/>:
   <p role="status">{board===null?"Couldn’t verify recent shoots. Check HD Photo Hub and refresh.":"Checking Colorado shoots and tracked orders…"}</p>}
 </div>
}
export default function Priorities({data}:{data:Data}){
 return <Queue data={data} board={data.production} loaded={data.now} view="dashboard"/>;
}
export function Attention({assignments,partial}:{assignments:Task[];partial:boolean}){
 const [snapshot,setSnapshot]=useState<{data:Data|null;loaded:number}>();
 useEffect(()=>{
  let active=true;
  attentionWork().catch(()=>null).then(data=>{
   if(active)setSnapshot({data,loaded:data?.now??Date.now()});
  });
  return ()=>{active=false};
 },[]);
 if(!snapshot)return <p role="status">Checking assignments, bookings, uploads and deadlines…</p>;
 return <Queue view="attention" assignments={assignments} partial={partial} data={snapshot.data??undefined} loaded={snapshot.loaded} board={snapshot.data?.production??null}/>;
}
function Queue({data,board,loaded,view,assignments=[],partial}:{assignments?:Task[];partial?:boolean;data?:Data;board:Production|null;loaded:number;view:string}){
 const rules=board?.tracking.rules??data?.rules??defaults;
 const attention=view==="attention";
 const [search,setSearch]=useState("");
 const dashboard=view==="dashboard";
 const [filter,setFilter]=useState(view==="delivery"?"Verify delivery":"Open");
 const [expanded,setExpanded]=useState<string[]>([]);
 const [now,setNow]=useState(loaded);
 const [all,setAll]=useState(false);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),30000);return ()=>clearInterval(timer)},[]);

 const tasks:Task[]=assignments.map(a=>({...a,urgent:!a.assignment||a.assignment<=now+86400000}));
 const incompleteUploads=board?.items.some(row=>!row.final&&row.start!==null&&(!board.tracking.galleries[row.i]||board.tracking.galleries[row.i]?.media.unknown));

 const localClock=new Intl.DateTimeFormat("en-GB",{timeZone:"America/Denver",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(now);
 const minute=localClock.split(":").reduce((sum,x)=>sum*60+Number(x),0);
 if(data)for(const x of data.items.filter(x=>x.kind==="contact"&&!x.done)){
  const booked=Date.parse(x.stamp);
  tasks.push({search:x.name,group:"Booking calls",id:"book"+x.i,kind:"Booking call",due:x.due,property:x.property,action:"Call "+(x.name||"the agent")+" · Add shoot notes",details:<>
   <p>Booked {stamp(booked)} MT · Call by {stamp(x.due)} MT. {x.url&&<a href={x.url} target="_blank" rel="noopener noreferrer">Site & notes in HD Photo Hub</a>}</p>
   {x.linked?<><Agent lookup={data.lookup} index={x.i} property={x.property} initialOpen/>
    <button disabled={busy} onClick={async()=>{
     setBusy(true);try{if(await data.mark(x.i)){window.location.reload();return}}catch{}
     setError("Couldn’t confirm contact. Refresh and check the order.");setBusy(false);
    }}>Mark contacted</button></>:<p>Verify contact in Hub.</p>}
  </>});
 }
 if(board){
  const {tracking}=board;
  const included=new Set<number>();
  for(const row of board.items){
   if(row.final)continue;
   const t=row.stage;
   if(t&&t.wrapped>now)continue;
   const open=t?row.deadlines.filter(x=>!x.actual).sort((a,b)=>a.due-b.due):[];
   const first=open[0],editor=t?.video&&!t.received&&!t.videoAt;
   const item=tracking.items.find(v=>v.index===row.index);
   const yesterday=row.day===board.yesterday;
   const scheduled=row.day>board.yesterday&&!t&&!item;
   if(scheduled&&row.start!==null&&row.start>minute)continue;
   included.add(row.index);
   const gallery=tracking.galleries[row.i];
   const pending=attention&&open.some(o=>(gallery?.media.noUpload||(o.label==="Photos"?gallery?.media.pendingPhoto:gallery?.media.pendingVideo))&&level(o.due,now,rules)!=="Upcoming");
   const uploadIssue=gallery?.conflict?"Check AutoHDR pairing":gallery?.media.review?gallery.media.label:
    pending?gallery?.media.noUpload?"Verify missing upload":"Check upload progress":"";
   const action=row.reason&&(!t||t.source)?row.reason:item&&item.promised.some(x=>!item.released.includes(x))?label(item):!t?"Verify media & shoot window":first?first.label+" delivery":"Confirm final release";
   const missingMedia=item&&missing(item).length>0;
   tasks.push({search:row.crew,clock:first?.label,media:[...(missingMedia?["Missing media"]:[]),...(uploadIssue?["Uploads"]:[]),...open.map(o=>o.label),...(editor?["Editor handoff"]:[])],id:"shoot"+row.i,kind:attention?(missingMedia?"Missing media":uploadIssue?"Uploader":editor?"Editor handoff":"Delivery"):yesterday?"Yesterday":short(row.day),due:first?.due,property:row.property,
    action:attention?[short(row.day),action,missingMedia&&action!==label(item)&&label(item),
     uploadIssue&&"Review Uploader",editor&&t&&(t.sent?"Confirm editor receipt":"Verify editor handoff")].filter(Boolean).join(" · "):
     action+(uploadIssue?" · "+uploadIssue:"")+(editor&&t&&!uploadIssue?" · Editor email · "+editorStatus(t):""),urgent:!!uploadIssue||!!row.reason||!!item||!!editor||(!scheduled&&!t),
    details:<ShootEvents row={row} board={board}/>});
  }
  for(const i of tracking.items){
   if(included.has(i.index))continue;
   const closed=!!i.completedAt&&!i.issues.length;
   const follow=!!i.releasedAt&&!i.issues.length;
   tasks.push({media:!follow&&missing(i).length?["Missing media"]:[],group:closed?"Completed":!follow?"Verify delivery":i.outcome&&i.dueAt!>new Date(now)?"Waiting":"Contact client",id:"order"+i.index,kind:follow?"Client follow-up":"Delivery check",property:board.items.find(x=>x.index===i.index)?.property||i.reference,
    action:closed?"Receipt confirmed · "+stamp(+i.completedAt!):follow?i.outcome?"Check for a reply":"Confirm the client received everything":label(i),
    due:follow&&!closed?i.dueAt?.getTime():undefined,urgent:!follow,details:<>
     <p>Shoot · {short(i.shootDay)} {i.releasedAt&&" · Released "+stamp(+i.releasedAt)+" MT"}</p>
     {tracking.lookup&&<Agent lookup={tracking.lookup} index={i.index} property={"your "+i.shootDay+" shoot"} follow={follow} initialOpen/>}
     <DeliveryStatus index={i.index} tracking={tracking}/>
    </>});
  }
 }
 const rank=(t:Task)=>t.due&&level(t.due,now,rules)!=="Upcoming"?0:t.urgent?1:t.due?2:3;
 tasks.sort((a,b)=>attention?compareAttention(a,b,now,rules):rank(a)-rank(b)||(a.due??Infinity)-(b.due??Infinity));
 const matches=(t:Task,f:string)=>t.media?.includes(f)?true:f==="Open"?t.group!=="Completed":f==="Overdue"?!!t.due&&["Escalated","Overdue"].includes(level(t.due,now,rules)):(t.group||"Verify delivery")===f;
 const openTasks=tasks.filter(t=>t.group!=="Completed"&&[t.property,t.action,t.search,t.kind].join(" ").toLowerCase().includes(search.trim().toLowerCase()));
 const accepts=(t:Task,f:string)=>f==="Assignments"?t.kind==="Assignment":f==="Client follow-ups"?t.kind==="Client follow-up":f==="Due soon"?!!t.due&&["Due soon","Due now"].includes(level(t.due,now,rules)):matches(t,f);
 const visible=attention?openTasks.filter(t=>accepts(t,filter)):tasks.filter(t=>matches(t,filter));
 return <section className={s.panel+" "+p.focus}>
  <div className={p.head}><h2>{attention?"Priority queue":dashboard?"What needs action":view==="delivery"?"Production & handoffs":"Client calls & delivery checks"}</h2><button onClick={()=>window.location.reload()}>Refresh · {stamp(loaded)} MT</button></div>
  <p>{rules.business?"Working hours":"Elapsed hours"} · {dashboard||attention?"Booking call "+rules.booking+"h · ":""}Photos {rules.photos}h · Video {rules.video}h · Client follow-up {rules.follow}h</p>
  {now-loaded>15*60000&&<strong role="status">Refresh for new bookings and team updates.</strong>}
  {attention&&<>
   <p>Colorado · Assignments for the selected period. Bookings from the past week, shoots since seven days ago and tracked orders stay visible across dates.</p>
   {partial&&<p>Only verified appointments are shown. Check HD Photo Hub for assignment gaps.</p>}
   {data?.book!=="ok"&&<p role="status">Booking list incomplete. Check new orders in HD Photo Hub.</p>}
   {incompleteUploads&&<p role="status">Some Uploader statuses couldn’t be verified. Check transfers in Uploader.</p>}
   {!!data?.reminders&&<a href="#contacts">Client Contacts · {data.reminders} reminders due →</a>}
   <input type="search" aria-label="Search attention items" placeholder="Search property, person or issue" value={search} onChange={e=>setSearch(e.target.value)}/>
   <div className={p.filters}>{["Open","Overdue","Due soon","Assignments","Booking calls","Missing media","Uploads","Editor handoff","Photos","Video","Client follow-ups"].map(f=>
    <button key={f} aria-pressed={filter===f} onClick={()=>setFilter(f)}>{f} · {openTasks.filter(t=>accepts(t,f)).length}</button>)}</div>
  </>}
  {!dashboard&&!attention&&<><div className={p.filters}>{(view==="delivery"?["Verify delivery","Photos","Video","Editor handoff"]:["Open","Overdue","Verify delivery","Contact client","Waiting","Completed"]).map(f=>
    <button key={f} aria-pressed={filter===f} onClick={()=>setFilter(f)}>{f} · {tasks.filter(t=>matches(t,f)).length}</button>)}</div>
    <p>{view==="delivery"?"Delivery clocks start at the scheduled end in HD Photo Hub. Review flagged exceptions.":"Hub tasks show progress. Staff confirm actual releases. Completed covers the last 30 days."}</p></>}
  <div role="alert">{error}</div>
  {!board&&<p>Check recent shoots and delivery deadlines in Hub. Studio couldn’t load production tracking.</p>}
  {visible.slice(0,all||!dashboard?undefined:5).map(t=><details key={t.id} className={p.task} onToggle={e=>{if(e.currentTarget.open&&!expanded.includes(t.id))setExpanded(v=>[...v,t.id])}}>
   <summary>
    <span className={p.kind}>{t.kind}</span>
    <span><b>{t.property}</b><small>{t.action}</small></span>
    <span data-alert={attention?priority(t,now,rules)<3:rank(t)<2}>{t.clock&&t.clock+" · "}{t.group==="Completed"?"Done":t.group==="Waiting"?"Waiting until":t.due?urgency(t.due,now,rules):"Review"}{t.due&&<small>{stamp(t.due)} MT</small>}</span>
   </summary>
   <div className={p.body}>{expanded.includes(t.id)&&t.details}</div>
  </details>)}
  {dashboard&&visible.length>5&&<button onClick={()=>setAll(!all)}>{all?"Show top five":"Show all "+visible.length+" items"}</button>}
  {!visible.length&&board&&<p>No matching items in the records checked.</p>}
  {!attention&&<p>Today and the previous {dashboard?"three":"seven"} days, plus tracked orders. {board?.partial||data&&data.book!=="ok"||board?.tracking.partial?"Partial results · Check Hub for gaps.":""}</p>}
  {attention&&(board?.partial||board?.tracking.partial)&&<p>Some production records couldn’t be verified. Check Hub for gaps.</p>}
 </section>;
}
