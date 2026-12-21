import {orderWindow} from "./operations-window.ts";
import {openServices} from "./owner-commitments.ts";
import {daysFrom, mountainTime, type OwnerDashboard,type WeeklyBooking} from "./owner-dashboard-core.ts";
import {suggestVisitPay,type HubTask,type VisitSuggestions} from "./team-pay-assignment-suggestions.ts";
import {classifyProductionTask,type ProductionService,type ProductionServices} from "./team-production-services.ts";
// Only a single documented V3 read operation is reachable; HTTP POST is its search protocol.
// Neither caller parameters nor upstream responses are returned verbatim to the client.
const ENDPOINT="https://api.hd.pics/order-views/search";
const PAGE=25,MAX_PAGES=4,MAX_TASKS=250,MAX_VISITS=99,MAX_BYTES=1_250_000;
const dayMs=86_400_000;
const row=(v:unknown):Record<string,unknown>|null=>v!==null&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:null;
export const positiveId=(v:unknown)=>typeof v==="string"&&!/^[1-9]\d{0,15}$/.test(v)?0:
  (typeof v==="number"||typeof v==="string")&&Number.isSafeInteger(Number(v))&&Number(v)>0?Number(v):0;
const date=(v:unknown)=>{
 if(typeof v!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(v))return null;
 const d=new Date(v+"T00:00:00Z");
 return Number.isFinite(+d)&&d.toISOString().slice(0,10)===v?d:null;
};
export function payWeek(weekStart:unknown){
 const start=date(weekStart);
 if(!start||start.getUTCDay()!==1||typeof weekStart!=="string")return null;
 return {from:weekStart,through:new Date(+start+6*dayMs).toISOString().slice(0,10)};
}
const localDate=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Denver",year:"numeric",month:"2-digit",day:"2-digit"});
export function currentPayWeek(now:Date){
 const parts=Object.fromEntries(localDate.formatToParts(now).map(({type,value})=>[type,value]));
 const current=date(parts.year+"-"+parts.month+"-"+parts.day)!;
 return new Date(+current-((current.getUTCDay()+6)%7)*dayMs).toISOString().slice(0,10);
}
const value=(v:unknown,max:number)=>typeof v==="string"&&!/[\u0000-\u001f\u007f]/.test(v)?v.trim().slice(0,max):"";
function clockLabel(minute:number){
 const hour=Math.floor(minute/60);
 return (hour%12||12)+":"+String(minute%60).padStart(2,"0")+" "+(hour<12?"AM":"PM");
}
function dateRangeIncludes(d:string,week:{from:string;through:string}){return d>=week.from&&d<=week.through;}
const parseLocal=(v:unknown,week:{from:string;through:string})=>{
 if(typeof v!=="string")throw Error();
 const m=/^(\d{4}-\d\d-\d\d)(?:T([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d)(\.\d{1,7})?)?)?$/.exec(v);
 if(!m)throw Error();
 const d=date(m[1]);
 if(!d)throw Error();
 if(!dateRangeIncludes(m[1],week))return null;
 if(m[2]===undefined)throw Error(); // in-scope date-only lines do not prove a clocked visit
 const hour=Number(m[2]), minute=hour*60+Number(m[3]);
 // US Mountain local DST has one skipped or repeated hour. No offset was supplied.
 if(d.getUTCDay()===0&&((d.getUTCMonth()===2&&d.getUTCDate()>=8&&d.getUTCDate()<=14&&hour===2)||
   (d.getUTCMonth()===10&&d.getUTCDate()<=7&&hour===1)))throw Error();
 return {date:m[1],minute,second:Number(m[4]||0)+Number(m[5]||0)};
};
async function replyJSON(response:Response){
 if(!response.ok||!response.body||Number(response.headers.get("content-length"))>MAX_BYTES)throw Error();
 const reader=response.body.getReader();const decoder=new TextDecoder("utf-8",{fatal:true});
 let size=0,out="";
 try{
  for(;;){
   const {value,done}=await reader.read();
   if(done)break;
   size+=value.byteLength;
   if(size>MAX_BYTES){await reader.cancel();throw Error();}
   out+=decoder.decode(value,{stream:true});
  }
 }finally{reader.releaseLock();}
 return JSON.parse(out+decoder.decode());
}
export type HubVisit={orderId:number,date:string,minute:number,staffId:number,taskIds:number[],anchors:string[],
 address:string,city:string,timeLabel:string,timeRange:string,productionServices?:ProductionServices;paySuggestions?:VisitSuggestions};
type WeekResponse={state:"ready"|"unavailable";visits:HubVisit[]};
export async function readHubPayWeek({token,brandId,hubStaffId,weekStart,fetcher=fetch,forProduction=false,payOwnerStaffId=0}:{
  token:string;brandId:number;hubStaffId:number;weekStart:string;fetcher?:typeof fetch;forProduction?:boolean;payOwnerStaffId?:number;
}):Promise<WeekResponse>{
 const week=payWeek(weekStart);
 const unavailable:WeekResponse={state:"unavailable",visits:[]};
 // The configured provider contract uses a GUID, never infer from request data.
 if(!week||!positiveId(brandId)||!positiveId(hubStaffId)||!/^\S{8,250}$/.test(token))return unavailable;
 const deadline=AbortSignal.timeout(12_000), visits=new Map<string,HubVisit>(), secondByVisit=new Map<string,number>();
 const orders=new Set<number>(), seenTaskIds=new Set<number>();
 let offset=0;
 try{
  for(let page=0;page<MAX_PAGES;page++){
   if(deadline.aborted)return unavailable;
   const response=await fetcher(ENDPOINT,{method:"POST",redirect:"error",cache:"no-store",signal:deadline,credentials:"omit",
    headers:{"Content-Type":"application/json","Accept":"application/json","hd-token":token},
    body:JSON.stringify({shootDateFrom:week.from,shootDateTo:week.through,users:[hubStaffId],offset,quantity:PAGE,sort:"orderdate"})});
   const payload=row(await replyJSON(response));
   if(!payload||!Array.isArray(payload.data)||payload.data.length>PAGE)return unavailable;
   for(const result of payload.data){
    const item=row(result);
    if(!item||!positiveId(item.brandId))return unavailable;
    if(positiveId(item.brandId)!==brandId)continue; // Search includes accessible sub-brands.
    const orderId=positiveId(item.orderId);
    if(!orderId||orders.has(orderId)||!["incomplete","complete"].includes(String(item.status)))return unavailable;
    orders.add(orderId);
    if(!Array.isArray(item.tasks)||!item.tasks.length||item.tasks.length>MAX_TASKS)return unavailable;
    const loc=row(item.location);
    const booked=new Set<ProductionService>();
    const productionVisits=new Set<HubVisit>();
    const payVisits=new Set<HubVisit>(), payTasks:HubTask[]=[];
    const siteId=positiveId(item.siteId);
    for(const candidate of item.tasks){
     const task=row(candidate);
     if(!task||!positiveId(task.taskId))return unavailable;
     const taskId=positiveId(task.taskId);
     if(seenTaskIds.has(taskId))return unavailable;
     seenTaskIds.add(taskId);
     if(task.taskStatus==="cancelled"||task.taskStatus==="system")continue;
     if(!["undone","done"].includes(String(task.taskStatus)))return unavailable;
     const service=forProduction?classifyProductionTask(task,positiveId(task.productId)):null;
     if(service)booked.add(service);
     if(payOwnerStaffId)payTasks.push({taskId,productId:positiveId(task.productId),parentTaskId:task.parentTaskId===null?0:positiveId(task.parentTaskId)||-1,
      teamMemberId:positiveId(task.teamMemberId),shoot:typeof task.shoot==="string"?task.shoot:null,type:typeof task.type==="string"?task.type:"",done:task.taskStatus==="done"});
     // The two order-level predicates can match different tasks. Only this single row decides.
     if(positiveId(task.teamMemberId)!==hubStaffId||task.shoot==null)continue;
     const appointment=parseLocal(task.shoot,week);
     if(!appointment)continue;
     const key=JSON.stringify([orderId,appointment.date,appointment.minute]);
     let existing=visits.get(key);
     if(existing){
      if(secondByVisit.get(key)!==appointment.second)return unavailable;
      existing.taskIds.push(taskId);existing.anchors.push(orderId+":"+taskId);
     }else{
      if(visits.size>=MAX_VISITS)return unavailable;
      secondByVisit.set(key,appointment.second);
      const label=clockLabel(appointment.minute);
      existing={orderId,date:appointment.date,minute:appointment.minute,staffId:hubStaffId,
        taskIds:[taskId],anchors:[orderId+":"+taskId],address:value(loc?.address,160),city:value(loc?.city,70),
        timeLabel:label,timeRange:label};
      if(forProduction) {
       existing.productionServices={assigned:[],booked:[],unmappedAssigned:0,...(siteId?{siteId}:{})};
       productionVisits.add(existing);
      }
      if(payOwnerStaffId)payVisits.add(existing);
      visits.set(key,existing);
     }
     if(existing.productionServices){
      if(service && !existing.productionServices.assigned.includes(service))
        existing.productionServices.assigned.push(service);
      if(service===undefined)existing.productionServices.unmappedAssigned++;
     }
    }
    for(const visit of payVisits)
     visit.paySuggestions=suggestVisitPay(payTasks,visit.taskIds,hubStaffId,payOwnerStaffId);
    for(const visit of productionVisits){
     visit.productionServices!.booked=[...booked].sort();
     visit.productionServices!.assigned.sort();
    }
   }
   if(payload.nextOffset==null){
    // The spec guarantees that only a short page is the end; otherwise completeness is unknown.
    if(payload.data.length===PAGE)return unavailable;
    return {state:"ready",visits:[...visits.values()].sort((a,b)=>a.date.localeCompare(b.date)||a.minute-b.minute||a.orderId-b.orderId)};
   }
   const next=positiveId(payload.nextOffset);
   if(next!==offset+payload.data.length||!payload.data.length)return unavailable;
   offset=next;
  }
 }catch{}
 return unavailable;
}

/** Brand-scoped appointment search for the Studio owner. A shoot task is the source, not the order timestamp. */
export async function readHubOwnerSchedule({token, brandId, from, through, fetcher=fetch, coloradoOnly=false}:{
  coloradoOnly?:boolean|"owner-history";
  token:string; brandId:number; from:string; through:string; fetcher?:typeof fetch;
}):Promise<{state:"ready"|"partial";visits:import("./owner-dashboard-core.ts").ScheduleVisit[]}> {
 const historical=coloradoOnly==="owner-history";
 if(historical){
  const start=date(from),end=date(through);
  if(!start||!end||+end<+start||+end-+start>30*dayMs)throw Error("Invalid history range");
 }
 const visits=new Map<string,import("./owner-dashboard-core.ts").ScheduleVisit>();
 const deadline=AbortSignal.timeout(9_000);
 const orders=new Set<number>(), tasks=new Set<number>();
 let offset=0, partial=false;
 for(let page=0;page<MAX_PAGES;page++){
  const response=await fetcher(ENDPOINT,{method:"POST",redirect:"error",cache:"no-store",signal:deadline,credentials:"omit",
   headers:{"Content-Type":"application/json","Accept":"application/json","hd-token":token},
   body:JSON.stringify({shootDateFrom:from,shootDateTo:through,offset,quantity:PAGE,sort:"orderdate"})});
  const data=row(await replyJSON(response));
  if(!data||!Array.isArray(data.data)||data.data.length>PAGE)throw Error("Schedule could not be verified");
  for(const raw of data.data){
   const order=row(raw);
   if(!order||!positiveId(order.brandId)){partial=true;continue;}
   if(positiveId(order.brandId)!==brandId){if(coloradoOnly)partial=true;continue;}
   if(coloradoOnly&&(row(order.location)?.region!=="CO"||typeof order.status!=="string")){partial=true;continue;}
   const orderId=positiveId(order.orderId);
   if(!["incomplete","complete","cancelled"].includes(String(order.status))){partial=true;continue;}
   if(!orderId||orders.has(orderId)||!Array.isArray(order.tasks)||order.tasks.length>MAX_TASKS){partial=true;continue;}
   orders.add(orderId);
   const location=row(order.location);
   const property=[value(location?.address,160),value(location?.city,70)].filter(Boolean).join(", ")||`Appointment #${orderId}`;
   const openTasks=historical?[]:openServices(order.tasks);
   const windowInfo=coloradoOnly?orderWindow(order.tasks):undefined;
   for(const rawTask of order.tasks){
    const task=row(rawTask);
    if(!task){partial=true;continue;}
    if(task.shoot==null||task.taskStatus==="system")continue;
    const taskId=positiveId(task.taskId);
    if((coloradoOnly&&typeof task.taskStatus!=="string")||!taskId||tasks.has(taskId)||!["done","undone","cancelled"].includes(String(task.taskStatus))){partial=true;continue;}
    tasks.add(taskId);
    let appointment;
    try{appointment=parseLocal(task.shoot,{from,through});}catch{partial=true;continue;}
    if(!appointment)continue;
    const staffId=positiveId(task.teamMemberId), cancelled=order.status==="cancelled"||task.taskStatus==="cancelled";
    const uncovered=!cancelled&&task.taskStatus==="undone"&&(task.teamMemberId===null||task.teamMemberId===0||task.teamMemberId==="0");
    if(!staffId&&!uncovered&&!cancelled)partial=true;
    const id=`${orderId}:${appointment.date}:${appointment.minute}:${appointment.second}:${cancelled?"cancelled":"scheduled"}`;
    const visit=visits.get(id);
    if(visit){
     if(staffId&&!visit.staffIds.includes(staffId))visit.staffIds.push(staffId);
     visit.uncovered &&= uncovered;
    }else{
     visits.set(id,{id,openTasks,siteId:positiveId(order.siteId)||undefined,date:appointment.date,minute:appointment.minute,property,staffIds:staffId?[staffId]:[],uncovered,cancelled,
      href:`/admin/shoots/${orderId}?date=${appointment.date}`});
    }
    if(coloradoOnly&&!cancelled){
     const target=visits.get(id)!;
     if(windowInfo)target.hubWindow=windowInfo;
     const client=positiveId(order.clientId),site=positiveId(order.siteId);
     if(client&&site&&order.parentOrderId==null)target.contactKey={order:orderId,client,site};
     const info=target.appointment??={order:orderId,tasks:0,done:0,unassigned:0,unknown:0,services:[] as string[]};
     info.tasks++;
     if(task.taskStatus==="done")info.done++;
     if(uncovered)info.unassigned++;
     else if(!staffId)info.unknown++;
     const service=classifyProductionTask(task,positiveId(task.productId));
     const name=typeof task.productName==="string"?task.productName.trim().replace(/\s+/g," ").slice(0,160):"";
     (target.taskLines??=[]).push({name,service:service||"",staffId:staffId||0,done:task.taskStatus==="done",unassigned:uncovered});
     if(service&&!info.services.includes(service))info.services.push(service);
    }
   }
  }
  if(coloradoOnly===true)return {state:"partial",visits:[...visits.values()]}; // Qualification only. No pagination or claim of completeness.
  if(data.nextOffset==null)return {state:partial||(historical&&data.nextOffset!==null)||data.data.length===PAGE?"partial":"ready",visits:[...visits.values()]};
  const next=positiveId(data.nextOffset);
  if(next!==offset+data.data.length||!data.data.length)throw Error("Schedule pagination could not be verified");
  offset=next;
 }
 return {state:"partial",visits:[...visits.values()]};
}

/** Orders created this Mountain week, independent of the appointment calendar. */
export async function readWeeklyBookings(token:string,brandId:number,start:string,now:Date,fetcher=fetch):Promise<OwnerDashboard["bookings"]> {
 const bookings = new Map<number,WeeklyBooking>();
 const signal = AbortSignal.timeout(9000);
 let offset=0, partial=false;
 for(let page=0;page<MAX_PAGES;page++){
  const response=await fetcher(ENDPOINT,{method:"POST",cache:"no-store",redirect:"error",signal,
   headers:{"Content-Type":"application/json","hd-token":token},
   body:JSON.stringify({createDateFrom:daysFrom(start,-1)+"T00:00:00",createDateTo:daysFrom(mountainTime(now).day,2)+"T00:00:00",offset,quantity:PAGE,sort:"orderdate"})});
  const payload=row(await replyJSON(response));
  if(!Array.isArray(payload?.data)||payload.data.length>PAGE)throw Error("Invalid order page");
  for(const raw of payload.data){
   const order=row(raw);
   if(!order||!positiveId(order.brandId)){partial=true;continue;}
   if(positiveId(order.brandId)!==brandId||order.status==="cancelled"||order.status==="archived"||order.parentOrderId!=null)continue;
   const id=positiveId(order.orderId), timestamp=String(order.createDate);
   if(!id||!["active","complete","incomplete"].includes(String(order.status))||!/(Z|[+-]\d{2}:\d{2})$/i.test(timestamp)||!Number.isFinite(Date.parse(timestamp))){partial=true;continue;}
   const created=new Date(timestamp),day=mountainTime(created).day;
   if(day<start||created>now)continue;
   const tasks=Array.isArray(order.tasks)?order.tasks.map(row):[];
   if(!tasks.length){partial=true;continue;}
   if(!tasks.some(t=>["done","undone"].includes(String(t?.taskStatus)))){if(tasks.some(t=>!["system","cancelled"].includes(String(t?.taskStatus))))partial=true;continue;}
   bookings.set(id,{id,day,siteId:positiveId(order.siteId)||undefined,openTasks:openServices(order.tasks as unknown[]),property:value(row(order.location)?.address,160)||"Property unavailable"});
  }
  if(payload.nextOffset==null){partial ||=payload.data.length===PAGE;break;}
  if(positiveId(payload.nextOffset)!==offset+payload.data.length||!payload.data.length)throw Error("Invalid order pagination");
  offset+=payload.data.length;
  if(page===MAX_PAGES-1)partial=true;
 }
 const values=[...bookings.values()].sort((a,b)=>b.day.localeCompare(a.day));
 return partial?{state:"partial",value:values,note:"Some bookings could not be verified."}:{state:"ready",value:values};
}

// Only called with keys bound by a server-rendered, authorized Colorado schedule.
export async function readAppointmentContact(input:Parameters<typeof directoryContact>[0]){
 const result=await directoryContact(input);
 if(!result)return null;
 return result.contact;
}
export async function directoryContact({token,brandId,key,fetcher=fetch}:{
 token:string;brandId:number;key:{order:number;client:number;site:number};fetcher?:typeof fetch
}){
 if(!token||![brandId,key.order,key.client,key.site].every(v=>Number.isSafeInteger(v)&&v>0))return null;
 const signal=AbortSignal.timeout(9000);
 async function get(path:string){
   const response=await fetcher("https://api.hd.pics"+path,{method:"GET",cache:"no-store",redirect:"error",credentials:"omit",signal,
     headers:{"hd-token":token,Accept:"application/json"}});
   return row(await replyJSON(response))?.data;
 }
 const order=row(await get("/orders/"+key.order+"?expand=tasks,allowance"));
 if(!order||positiveId(order.orderId)!==key.order||positiveId(order.brandId)!==brandId||
    positiveId(order.siteId)!==key.site||positiveId(order.clientId)!==key.client||order.parentOrderId!=null||
    row(order.location)?.region!=="CO"||!["complete","incomplete","active"].includes(String(order.status)))return null;
 const records=await get("/clients/"+key.client);
 const client=Array.isArray(records)&&records.length===1?row(records[0]):null;
 if(!client||positiveId(client.brandId)!==brandId||positiveId(client.clientId)!==key.client||
    client.status!=="active"||!(client.type==="client"||client.type==="groupadmin"))return null;
 const email=typeof client.email==="string"?client.email.trim().toLowerCase():"";
 if(typeof order.clientEmail!=="string"||order.clientEmail.trim().toLowerCase()!==email||
    !/^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email)||email.length>254)return null;
 const name=value(client.name,100);
 if(!name)return null;
 const phone=[client.mobile,client.phone].find(v=>typeof v==="string"&&/^\+?[\d ().-]{10,24}$/.test(v)&&/^1?\d{10}$/.test(v.replace(/\D/g,"")));
 const location=row(order.location);
 const property=[value(location?.address,160),value(location?.city,70)].filter(Boolean).join(", ");
 const visits=new Map<string,number[]>();
 for(const raw of Array.isArray(order.tasks)?order.tasks.slice(0,MAX_TASKS):[]){
  const t=row(raw);
  if(!t||!["done","undone"].includes(String(t.taskStatus)))continue;
  try{
   const a=parseLocal(t.shoot,{from:"1900-01-01",through:"2200-01-01"});
   if(!a)continue;
   const time=a.date+"T"+String(t.shoot).slice(11,16);
   const team=visits.get(time)??[],id=positiveId(t.teamMemberId);
   if(id&&!team.includes(id))team.push(id);
   visits.set(time,team);
  }catch{continue;}
 }
 const stamp=String(order.createDate);
 const bookedAt=/^\d{4}-\d\d-\d\dT.*(Z|[+-]\d\d:\d\d)$/.test(stamp)&&Number.isFinite(Date.parse(stamp))?new Date(stamp):null;
 return {bookedAt,shoots:[...visits].sort(([a],[b])=>a.localeCompare(b)).map(([time,staffIds])=>({time,staffIds})),
  contact:{name,email,phone:typeof phone==="string"?phone:null,...(property?{property}:{})}};

}

// One bounded creation-date page. Appointment dates never stand in for booking dates.
export async function recentColoradoOrders(token:string,brandId:number,now:Date,fetcher=fetch){
 if(!token||!positiveId(brandId))throw Error("Missing scope");
 const today=mountainTime(now).day, start=daysFrom(today,-6);
 const result=row(await replyJSON(await fetcher(ENDPOINT,{method:"POST",cache:"no-store",redirect:"error",credentials:"omit",
  signal:AbortSignal.timeout(9000),headers:{"Content-Type":"application/json","hd-token":token},
  body:JSON.stringify({createDateFrom:daysFrom(start,-1)+"T00:00:00",createDateTo:daysFrom(today,2)+"T00:00:00",offset:0,quantity:PAGE,sort:"orderdate"})})));
 if(!Array.isArray(result?.data)||result.data.length>PAGE)throw Error("Check bookings in Hub");
 let partial=result.nextOffset!==null||result.data.length===PAGE;
 const orders=new Map<number,{key:{order:number;client:number;site:number};property:string;created:string}>();
 const seen=new Set<number>();
 for(const raw of result.data){
  const o=row(raw),location=row(o?.location);
  if(!o||positiveId(o.brandId)!==brandId||location?.region!=="CO"){partial=true;continue;}
  const order=positiveId(o.orderId),client=positiveId(o.clientId),site=positiveId(o.siteId);
  if(seen.has(order)){orders.delete(order);partial=true;continue;}
  seen.add(order);
  if(o.parentOrderId!=null||o.status==="cancelled"||o.status==="archived")continue;
  const stamp=String(o.createDate);
  if(!order||!client||!site||!["incomplete","complete","active"].includes(String(o.status))||
    !date(stamp.slice(0,10))||!/^.{10}T\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)$/.test(stamp)||
    !Number.isFinite(Date.parse(stamp))||!Array.isArray(o.tasks)||!o.tasks.length||o.tasks.length>MAX_TASKS){partial=true;continue;}
  const created=new Date(stamp);
  if(created>now||mountainTime(created).day<start)continue;
  if(!o.tasks.some(t=>["done","undone"].includes(String(row(t)?.taskStatus)))){
   if(!o.tasks.every(t=>["cancelled","system"].includes(String(row(t)?.taskStatus))))partial=true;
   continue;
  }
  orders.set(order,{key:{order,client,site},created:created.toISOString(),property:[value(location.address,160),value(location.city,70)].filter(Boolean).join(", ")||"Check address"});
 }
 return {partial,orders:[...orders.values()].sort((a,b)=>a.created.localeCompare(b.created))};
}

// Owner-initiated directory refresh. One small creation-date page per request.
export async function directoryPage(token:string,brandId:number,month:string,offset:number,fetcher=fetch){
 return directoryRange(token,brandId,month,offset,fetcher);
}
export async function directoryRange(token:string,brandId:number,month:string,offset:number,fetcher:typeof fetch,historyEnd?:string){
 const start=date(month+"-01");
 if(!token||!positiveId(brandId)||!start||!Number.isSafeInteger(offset)||offset<0||offset>100000)throw Error("Invalid page");
 const end=new Date(+start);
 end.setUTCMonth(end.getUTCMonth()+1);
 const quantity=historyEnd?25:5;
 const page=row(await replyJSON(await fetcher(ENDPOINT,{method:"POST",cache:"no-store",redirect:"error",credentials:"omit",
  signal:AbortSignal.timeout(9000),headers:{"Content-Type":"application/json","hd-token":token},
  body:JSON.stringify({createDateFrom:month+"-01T00:00:00",createDateTo:historyEnd??end.toISOString().slice(0,10)+"T00:00:00",offset,quantity,sort:"orderdate"})})));
 if(!Array.isArray(page?.data)||page.data.length>quantity)throw Error("Unexpected directory page");
 const next=page.nextOffset??(page.data.length===quantity?offset+quantity:null);
 if(next!==null&&(typeof next!=="number"||!Number.isSafeInteger(next)||next<=offset||next>100000))throw Error("Invalid continuation");
 const keys=[];
 let skipped=0;
 const seen=new Set<number>();
 for(const raw of page.data){
  const o=row(raw);
  if(!o||positiveId(o.brandId)!==brandId||row(o.location)?.region!=="CO")continue;
  if(o.parentOrderId!=null||!["active","complete","incomplete"].includes(String(o.status))){skipped++;continue;}
  const order=positiveId(o.orderId),client=positiveId(o.clientId),site=positiveId(o.siteId);
  if(!order||!site||!client){skipped++;continue;}
  if(seen.has(order))throw Error("Duplicate order");
  seen.add(order);
  keys.push({order,site,client});
 }
 return {keys,next,skipped};
}
