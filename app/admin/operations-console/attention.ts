import {level,defaults} from "./rules.ts";
import {localTime} from "./delivery-policy.ts";

export function appointmentTime(date:string,minute:number){
 try{
  return +localTime(date+"T"+String(Math.floor(minute/60)).padStart(2,"0")+":"+String(minute%60).padStart(2,"0"));
 }catch{return undefined;}
}
type Priority={due?:number;urgent?:boolean;assignment?:number};
export function priority(t:Priority,now:number,rules=defaults){
 if(t.due!==undefined){
  const state=level(t.due,now,rules);
  if(state==="Escalated"||state==="Overdue")return 0;
  if(state==="Due now"||state==="Due soon")return 1;
 }
 if(t.assignment!==undefined&&t.assignment>=now&&t.assignment-now<=3600000)return 1;
 return t.urgent?2:t.due!==undefined||t.assignment!==undefined?3:4;
}
export function compareAttention(a:Priority,b:Priority,now:number,rules=defaults){
 return priority(a,now,rules)-priority(b,now,rules)||
  (a.due??a.assignment??Infinity)-(b.due??b.assignment??Infinity)||0;
}
