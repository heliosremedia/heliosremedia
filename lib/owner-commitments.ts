import {hdphEligiblePhoto, hdphRecord} from "./project-hdph-import.ts";
import {daysFrom} from "./owner-dashboard-core.ts";

export type OrderTask = {label:string; staffId:number; dueDay?:string};
export type Commitment = {id:string;property:string;href:string;tasks:OrderTask[];media:string[]};

export function openServices(tasks:unknown[]):OrderTask[] {
  return tasks.map(hdphRecord).filter(task=>task.type==="product" && task.taskStatus==="undone" &&
    typeof task.productName==="string" && task.productName.trim()).map(task=>({
      label:String(task.productName).trim().slice(0,160),
      staffId:Number.isSafeInteger(Number(task.teamMemberId))?Number(task.teamMemberId):0,
    }));
}

export function mediaEvidence(raw:unknown,id:number,brandId:number):string[] {
  const site=hdphRecord(raw);
  if(Number(site.siteId)!==id || Number(site.brandId)!==brandId || !Array.isArray(site.media))throw Error("Site evidence unavailable");
  const media=site.media.map(hdphRecord);
  const released=Boolean(site.bought)&&["active","inactive","complete"].includes(String(site.status));
  const labels:string[]=[];
  if(media.some(hdphEligiblePhoto))labels.push(released?"Photos visible on released site":"Photos present");
  for(const name of ["2D tour","3D tour"]){
    if(media.some(row=>row.status==="visible"&&!row.archived&&typeof row.name==="string" && row.name.toLowerCase()===name.toLowerCase()))labels.push(name+" present");
  }
  return labels;
}

export function dueLabel(day:string|undefined,today:string){
  if(!day)return "No verified due date";
  if(day===today)return "Due today";
  if(day===daysFrom(today,1))return "Due tomorrow";
  return day<today?"Late · "+day:"Due "+day;
}
