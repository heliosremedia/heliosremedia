import {localTime} from "./delivery-policy.ts";
import {defaults,deadline,level} from "./rules.ts";
export const hour=3600000;
export type Stage={
 source?:"Hub";rushPhoto?:boolean;rush?:boolean;wrapped:number;photos:boolean;video:boolean;photosAt?:number;videoAt?:number;
 sent?:number;received?:number;notes?:number;
};
export const editorStatus=(s:Stage)=>s.received?"Receipt confirmed":s.sent?"Sent · confirm receipt":"Verify editor email";
export function updateStage(old:Stage|null,form:FormData,day:string,now:number):Stage{
 const action=form.get("action");
 const text=String(form.get("at")||"");
 const at=+localTime(text);
 if(!Number.isFinite(at)||text.slice(0,10)<day||at>now)throw Error("Use the actual Mountain time between the shoot day and now.");
 if(!old){
  if(action==="wrap"&&form.has("media")){
   const media=form.get("media");
   if(!["photos","video","both"].includes(String(media)))throw Error("Verify purchased media.");
   return {wrapped:at,photos:media!=="video",video:media!=="photos",rush:form.has("rush"),rushPhoto:form.has("rushPhoto")};
  }
  if(action!=="wrap"||(!form.has("photos")&&!form.has("video")))throw Error("Select the media promised for this shoot.");
  return {rush:form.has("rush"),wrapped:at,photos:form.has("photos"),video:form.has("video")};
 }
 if(at<old.wrapped)throw Error("Check the time against shoot completion.");
 if(action==="photosAt"&&old.photos&&!old.photosAt)return {...old,photosAt:at};
 if(action==="videoAt"&&old.video&&!old.videoAt)return {...old,videoAt:at};
 if(action==="sent"&&old.video&&!old.sent)return {...old,sent:at};
 if(action==="received"&&old.sent&&!old.received&&at>=old.sent)return {...old,received:at};
 if(action==="notes"&&!old.notes)return {...old,notes:at};
 throw Error("Check the event and time. Refresh if another person updated this order.");
}
export function targets(s:Stage,final:number|null,rules=defaults){
 return (["photos","video"] as const).filter(k=>s[k]).map(k=>{
  const at=s[k==="photos"?"photosAt":"videoAt"];
  const due=deadline(s.wrapped,(s.rush||k==="photos"&&s.rushPhoto)?(k==="photos"?"rushPhotos":"rushVideo"):k,rules);
  const actual=at??(final&&final>=s.wrapped?final:null);
  return {label:k==="photos"?"Photos":"Video",due,actual,exact:!!at};
 });
}
export function urgency(due:number,now:number,rules=defaults){
 const minutes=Math.ceil(Math.abs(due-now)/60000);
 const span=minutes>=60?Math.floor(minutes/60)+"h "+minutes%60+"m":minutes+"m";
 const status=level(due,now,rules);
 return status==="Due now"?status:(status==="Upcoming"?"Due in ":status+" · ")+span;
}
