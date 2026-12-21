import {zonedLocalToUtc} from "../../../lib/client-communications/scheduling.ts";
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
export function change(old:RecordState|null,form:FormData,shootDay:string,now:Date,actor:string){
  const action=form.get("action");
  const list=(name:string)=>options.filter(item=>form.getAll(name).includes(item));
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
  const promised=list("promised"),released=list("released");
  if(!promised.length||released.some(x=>!promised.includes(x)))throw Error("Select the promised items first.");
  const checklist={promised,released,issues:[] as string[]};
  if(action==="save")return checklist;
  if(action!=="release"||form.get("attest")!=="yes"||promised.length!==released.length)
    throw Error("Verify every promised item was sent and confirm final release.");
  const text=String(form.get("release"));
  const releasedAt=localTime(text);
  if(text.slice(0,10)<shootDay||+releasedAt>+now)throw Error("Use the actual release time between the shoot date and now.");
  return {...checklist,releasedAt,confirmedBy:actor,confirmedAt:now,dueAt:new Date(+releasedAt+86400000)};
}
