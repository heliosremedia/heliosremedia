import "server-only";
import {createHmac} from "node:crypto";
import {managedOperationsConfig} from "@/lib/managed-operations";
import type {ScheduleVisit} from "@/lib/owner-dashboard-core";

const path="/team-portal/internal/operations-media";
type RequestRow={site:number;order:number;day:string};
const photos={ready:"Photos processed",submitted:"Photos submitted",uploading:"Photo upload in progress",review:"Check photo upload",unknown:""};
const videos={sent:"Editor email sent",stored:"Video stored · email pending",review:"Check video handoff",sent_review:"Editor email marked sent · check transfer",uploading:"Video upload in progress",unknown:""};
export type Media={noUpload?:boolean;pendingPhoto?:boolean;pendingVideo?:boolean;unknown?:boolean;id:string|null;label:string;review:boolean;retention:boolean};
function notice(label:string,review=false):Media{return {id:null,label,review,retention:false}}
function parse(item:{state:string;photo:keyof typeof photos;video:keyof typeof videos;id:number|null;retentionRisk:boolean}):Media{
 if(item.state==="missing")return {...notice("No matching upload recorded"),noUpload:true};
 if(item.state==="review")return notice("Check upload pairing",true);
 if(item.state!=="matched"||!Object.hasOwn(photos,item.photo)||!Object.hasOwn(videos,item.video)||
   typeof item.retentionRisk!=="boolean"||item.id!==null&&(!Number.isSafeInteger(item.id)||item.id<1||!["ready","submitted"].includes(item.photo)))throw Error();
 return {pendingPhoto:item.photo==="uploading",pendingVideo:item.video==="uploading",id:item.id===null?null:String(item.id),label:[photos[item.photo],videos[item.video]].filter(Boolean).join(" · ")||"No confirmed handoff",
  retention:!!item.id&&item.retentionRisk,review:item.photo==="review"||item.video.endsWith("review")};
}
export async function uploaderMedia(workspace:string,visits:ScheduleVisit[],observed=visits){
 const config=managedOperationsConfig();
 const result=visits.map(()=>notice(""));
 const seen=new Map<string,Set<string>>();
 for(const v of observed){
  if(v.cancelled||!v.siteId)continue;
  const key=v.siteId+":"+v.date;
  if(!seen.has(key))seen.set(key,new Set());
  seen.get(key)!.add(v.id);
 }
 const requests:{data:RequestRow;index:number}[]=[];
 visits.forEach((v,index)=>{
  const k=v.contactKey;
  if(!v.appointment||!k||k.site!==v.siteId||k.order!==v.appointment.order||v.cancelled)return;
  if(seen.get(k.site+":"+v.date)?.size!==1){result[index]=notice("Check repeat visit",true);return;}
  requests.push({index,data:{site:k.site,order:k.order,day:v.date}});
  result[index]={...notice("Check Uploader · status not loaded"),unknown:true};
 });
 if(process.env.VERCEL_ENV!=="production"||!config||config.workspace!==workspace)return result;
 for(let offset=0;offset<Math.min(120,requests.length);offset+=40){
  const chunk=requests.slice(offset,offset+40);
  const body=JSON.stringify({workspace,market:"CO",visits:chunk.map(r=>r.data)});
  const ts=String(Math.floor(Date.now()/1000));
  const signature=createHmac("sha256",config.secret).update(path+"\n"+ts+"\n"+body).digest("hex");
  try{
   const response=await fetch(config.uploader+path,{method:"POST",body,redirect:"error",cache:"no-store",signal:AbortSignal.timeout(4000),
    headers:{"content-type":"application/json","x-helios-ops-time":ts,"x-helios-ops-signature":signature}});
   if(!response.ok)break;
   const {items}=await response.json();
   if(!Array.isArray(items)||items.length!==chunk.length)break;
   items.map(parse).forEach((m,i)=>{result[chunk[i].index]=m});
  }catch{break;}
 }
 return result;
}
