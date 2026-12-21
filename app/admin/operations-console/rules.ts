import {zonedLocalToUtc} from "../../../lib/client-communications/scheduling.ts";
import {localDay,move} from "./period.ts";

export const defaults={
 booking:1,photos:12,video:48,follow:12,rushPhotos:12,rushVideo:48,
 warning:60,grace:0,escalate:0,business:false,start:"08:00",end:"17:00",
 days:[1,2,3,4,5],holidays:[] as string[]
};
export type Rules=typeof defaults;
export const services=["booking","photos","video","follow","rushPhotos","rushVideo"] as const;
export function parseRules(form:FormData):Rules{
 const r={...defaults,business:form.has("business")};
 for(const k of [...services,"warning","grace","escalate"] as const){
  const raw=String(form.get(k)??"");
  const hours=services.some(s=>s===k);
  const n=Number(raw);
  if(!raw.trim()||!Number.isFinite(n)||n<(hours?.25:0)||n>(hours?168:10080)||!Number.isInteger(n*(hours?4:1)))
   throw Error("Use quarter-hour increments up to 168 hours and whole minutes from 0 to 10,080.");
  r[k]=n;
 }
 if(r.rushPhotos>r.photos||r.rushVideo>r.video)throw Error("Rush deadlines must be equal to or shorter than standard deadlines.");
 r.start=String(form.get("start"));r.end=String(form.get("end"));
 const time=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
 const mins=(s:string)=>Number(s.slice(0,2))*60+Number(s.slice(-2));
 if(!time.test(r.start)||!time.test(r.end)||mins(r.end)-mins(r.start)<60)throw Error("Choose a same-day work window of at least one hour.");
 r.days=[...new Set(form.getAll("day").map(x=>/^[0-6]$/.test(String(x))?Number(x):-1))];
 if(!r.days.length||r.days.includes(-1))throw Error("Select at least one workday.");
 r.holidays=[...new Set(String(form.get("holidays")??"").split(/[,\s]+/).filter(Boolean))];
 if(r.holidays.length>100||r.holidays.some(d=>!/^20\d\d-\d\d-\d\d$/.test(d)||!Number.isFinite(Date.parse(d))||move(d,0)!==d))
  throw Error("Enter up to 100 holiday dates in YYYY-MM-DD format.");
 return r;
}
const zone="America/Denver";
const cache=new Map<string,number>();
function boundary(day:string,time:string){
 const key=day+"T"+time;
 const found=cache.get(key);
 if(found!==undefined)return found;
 // On the spring transition, a missing 02:xx boundary moves to 03:00.
 let value:number;
 try{value=+zonedLocalToUtc(key,zone)}
 catch(e){if(!time.startsWith("02:"))throw e;value=+zonedLocalToUtc(day+"T03:00",zone)}
 if(cache.size>4096)cache.clear();
 cache.set(key,value);
 return value;
}
export function deadline(at:number,key:typeof services[number],r=defaults){
 let left=r[key]*3600000;
 if(!r.business)return at+left;
 let day=localDay(new Date(at),zone);
 for(let i=0;i<2100;i++,day=move(day,1)){
  if(!r.days.includes(new Date(day).getUTCDay())||r.holidays.includes(day))continue;
  const start=Math.max(at,boundary(day,r.start)),end=boundary(day,r.end);
  if(end<=start)continue;
  if(left<=end-start)return start+left;
  left-=end-start;
 }
 throw Error("Check SLA business hours.");
}
export function level(due:number,now:number,r=defaults){
 const delta=(now-due)/60000;
 if(delta>r.grace)return r.escalate&&delta>=r.grace+r.escalate?"Escalated":"Overdue";
 if(delta>=0)return "Due now";
 return -delta<=r.warning?"Due soon":"Upcoming";
}
