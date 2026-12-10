import {hdphEligiblePhoto, hdphRecord} from "./project-hdph-import.ts";
import {daysFrom,mountainTime,type WeeklyBooking,type ScheduleVisit} from "./owner-dashboard-core.ts";

export type OrderTask = {label:string; staffId:number; dueDay?:string};
export type Commitment = {id:string;siteId?:number;property:string;href:string;tasks:OrderTask[];media:string[]};

export function openServices(tasks:unknown[]):OrderTask[] {
  return tasks.map(hdphRecord).filter(task=>task.type==="product" && task.taskStatus==="undone" &&
    typeof task.productName==="string" && task.productName.trim()).map(task=>{
      const raw=typeof task.dueDate==="string"?task.dueDate:"";
      // Accept only an explicit calendar day or a timestamp with its own offset.
      const instant=/(Z|[+-]\d{2}:\d{2})$/i.test(raw)?Date.parse(raw):NaN;
      const day=/^\d{4}-\d{2}-\d{2}$/.test(raw) && Number.isFinite(Date.parse(raw)) &&
        new Date(raw).toISOString().slice(0,10)===raw ? raw : Number.isFinite(instant)?mountainTime(new Date(instant)).day:undefined;
      return {label:String(task.productName).trim().slice(0,160),
        staffId:Number.isSafeInteger(Number(task.teamMemberId))?Number(task.teamMemberId):0,
        ...(day && {dueDay:day})};
    });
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

export const recentVisitDays=7;

/** A past appointment identifies the order; its current product lines establish what is still owed. */
export function commitmentOrders(day:string, bookings:WeeklyBooking[], visits:ScheduleVisit[]){
  const earliest=daysFrom(day,-recentVisitDays);
  const orders=new Map<number,{id:string;href:string;property:string;siteId?:number;openTasks?:OrderTask[]}>();
  for(const booking of bookings){
    if(booking.openTasks?.length)orders.set(booking.id,{...booking,id:`booking:${booking.id}`,href:`/admin/bookings/${booking.id}`});
  }
  for(const visit of visits){
    if(visit.cancelled || visit.date<earliest || visit.date>day)continue;
    if(visit.date===day || visit.openTasks?.length)orders.set(Number(visit.id.split(":")[0]),visit);
  }
  return [...orders.values()];
}
