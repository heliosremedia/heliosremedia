import {localDay,move} from "./period.ts";
import {zone,localTime} from "./delivery-policy.ts";
export const tiles=["New bookings","Tomorrow’s shoots","Follow-ups due","Awaiting response","Overdue"];
export const outcomes=["Contacted","Left voicemail","Awaiting response","Follow up later","Resolved"];
export function normalize(value:string){
 const s=value.trim().toLowerCase().replace(/^#/,"");
 return /^[+() .\d-]+$/.test(s)?s.replace(/\D/g,""):s.replace(/\s+/g," ");
}
export function searchText(c:{name:string;phone:string|null;email:string;property?:string},order:number,site:number){
 return [c.name,c.phone||"",c.email,c.property||"",String(order),String(site)].map(normalize).join("\n");
}
export function outcomeChange(outcome:string,next:string,now:Date){
 if(!outcomes.includes(outcome))throw Error();
 const nextAt=["Left voicemail","Awaiting response","Follow up later"].includes(outcome)?localTime(next):null;
 if(nextAt&&(!Number.isFinite(+nextAt)||nextAt<=now))throw Error();
 return {outcome,nextAt,recordedAt:now};
}
export function flags(row:{bookedAt:Date|null;shoots:unknown;nextAt:Date|null;outcome:string|null},due:Date|null,now:Date,grace=0){
 const today=localDay(now,zone),tomorrow=move(today,1);
 const pending=[row.nextAt,due].filter((d):d is Date=>!!d);
 return [!row.outcome&&!!row.bookedAt&&row.bookedAt<=now&&localDay(row.bookedAt,zone)>=move(today,-6),
  Array.isArray(row.shoots)&&row.shoots.some(s=>s.time.slice(0,10)===tomorrow),
  pending.some(d=>d<=now),["Left voicemail","Awaiting response"].includes(row.outcome||""),pending.some(d=>+d+grace*60000<+now)];
}
