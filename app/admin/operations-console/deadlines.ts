import {localTime} from "./delivery-policy.ts";
export const hour=3600000;
export type Stage={
 wrapped:number;photos:boolean;video:boolean;photosAt?:number;videoAt?:number;
 sent?:number;received?:number;notes?:number;
};
export const editorStatus=(s:Stage)=>s.received?"Receipt confirmed":s.sent?"Sent · confirm receipt":"Verify editor email";
export function updateStage(old:Stage|null,form:FormData,day:string,now:number):Stage{
 const action=form.get("action");
 const text=String(form.get("at")||"");
 const at=+localTime(text);
 if(!Number.isFinite(at)||text.slice(0,10)<day||at>now)throw Error("Use the actual Mountain time between the shoot day and now.");
 if(!old){
  if(action!=="wrap"||(!form.has("photos")&&!form.has("video")))throw Error("Select the media promised for this shoot.");
  return {wrapped:at,photos:form.has("photos"),video:form.has("video")};
 }
 if(at<old.wrapped)throw Error("Check the time against shoot completion.");
 if(action==="photosAt"&&old.photos&&!old.photosAt)return {...old,photosAt:at};
 if(action==="videoAt"&&old.video&&!old.videoAt)return {...old,videoAt:at};
 if(action==="sent"&&old.video&&!old.sent)return {...old,sent:at};
 if(action==="received"&&old.sent&&!old.received&&at>=old.sent)return {...old,received:at};
 if(action==="notes"&&!old.notes)return {...old,notes:at};
 throw Error("Check the event and time. Refresh if another person updated this order.");
}
export function targets(s:Stage,final:number|null){
 return (["photos","video"] as const).filter(k=>s[k]).map(k=>{
  const at=s[k==="photos"?"photosAt":"videoAt"];
  const due=s.wrapped+(k==="photos"?12:48)*hour;
  const actual=at??(final&&final>=s.wrapped?final:null);
  return {label:k==="photos"?"Photos":"Video",due,actual,exact:!!at};
 });
}
export function urgency(due:number,now:number){
 const minutes=Math.ceil(Math.abs(due-now)/60000);
 const span=minutes>=60?Math.floor(minutes/60)+"h "+minutes%60+"m":minutes+"m";
 return due<now?"Overdue · "+span:due===now?"Due now":(minutes<=60?"Due soon · ":"Due in ")+span;
}
