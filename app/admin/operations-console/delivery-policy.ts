import {zonedLocalToUtc} from "../../../lib/client-communications/scheduling.ts";
import {defaults,deadline} from "./rules.ts";
export const zone="America/Denver";
export const options=["Photos","Drone photos","Floor plan","Tour","Video","Reel","Twilight","Drone video","Marketing materials","Other"];
export type RecordState={
  promised:string[];released:string[];issues:string[];releasedAt:Date|null;dueAt:Date|null;
  outcome:string|null;completedAt:Date|null;revision:number;
};
export function missing(record:RecordState){
  return record.promised.filter(item=>!record.released.includes(item)||record.issues.includes(item));
}
export function localTime(text:string){
  const d=zonedLocalToUtc(text,zone);
  const fmt=new Intl.DateTimeFormat("en-US",{timeZone:zone,dateStyle:"short",timeStyle:"short"});
  if([-1,1].some(h=>fmt.format(new Date(+d+h*3600000))===fmt.format(d)))
    throw Error("This time occurs twice. Choose an unambiguous Mountain time.");
  return d;
}
export function change(old:RecordState|null,form:FormData,shootDay:string,now:Date,actor:string,rules=defaults){
  const action=form.has("resolved")?"resolve":form.get("action");
  const list=(name:string)=>options.filter(item=>form.getAll(name).includes(item));
  if(action==="flag"||action==="resolve"){
    const part=String(form.get(action==="flag"?"part":"resolved"));
    if(!options.includes(part))throw Error("Choose a deliverable.");
    const gaps=old?missing(old):[];
    if(action==="resolve"?!gaps.includes(part):gaps.includes(part))throw Error("Refresh this delivery.");
    const promised=Array.from(new Set([...(old?.promised??[]),part]));
    if(old?.releasedAt){
      const issues=action==="flag"?[...old.issues,part]:old.issues.filter(x=>x!==part);
      return {promised,released:promised,issues};
    }
    const released=(old?.released??[]).filter(x=>x!==part);
    if(action==="resolve")released.push(part);
    return {promised,released,issues:[] as string[]};
  }
  if(old?.releasedAt){
    if(action==="issues"){
      const issues=list("issues");
      if(issues.some(x=>!old.promised.includes(x)))throw Error("Check the order items.");
      return {issues};
    }
    if(old.completedAt||old.issues.length)throw Error("Review the current delivery before recording a follow-up.");
    if(action==="complete")return {outcome:"Receipt confirmed",completedAt:now};
    if(action==="wait"){
      const dueAt=localTime(String(form.get("next")));
      if(+dueAt<=+now)throw Error("Choose a future follow-up time.");
      return {outcome:"Awaiting reply",dueAt};
    }
    throw Error("Final release already recorded.");
  }
  const confirm=action==="confirm";
  if(confirm&&old&&missing(old).length)throw Error("Resolve missing items before final release.");
  const promised=confirm?(old?.promised??["Full order"]):list("promised");
  const released=confirm?promised:list("released");
  if(!promised.length||released.some(x=>!promised.includes(x)))throw Error("Select the promised items first.");
  const checklist={promised,released,issues:[] as string[]};
  if(action==="save")return checklist;
  if((!confirm&&action!=="release")||form.get("attest")!=="yes"||promised.length!==released.length)
    throw Error("Verify every promised item was sent and confirm final release.");
  const text=String(form.get("release"));
  const releasedAt=localTime(text);
  if(text.slice(0,10)<shootDay||+releasedAt>+now)throw Error("Use the actual release time between the shoot date and now.");
  return {...checklist,releasedAt,confirmedBy:actor,confirmedAt:now,dueAt:new Date(deadline(+releasedAt,"follow",rules))};
}

// Existing first checks adopt the current SLA. Preserve explicit retries and closed records.
export function followDue(r:Pick<RecordState,"releasedAt"|"dueAt"|"completedAt"|"outcome">,rules=defaults){
 return r.releasedAt&&!r.outcome&&!r.completedAt?new Date(deadline(+r.releasedAt,"follow",rules)):r.dueAt;
}
