import type {ScheduleVisit} from "@/lib/owner-dashboard-core";
import {siteUrl} from "./hub.ts";
export function appointmentRows(visits:ScheduleVisit[],owner=false,names?:ReadonlyMap<number,string>){
  const active=visits.filter(v=>v.cancelled===false).sort((a,b)=>a.date.localeCompare(b.date)||a.minute-b.minute);
  return active.map(v=>{
    const info=v.appointment;
    const conflict=active.some(other=>other!==v&&other.date===v.date&&other.minute===v.minute&&
      other.staffIds.some(id=>v.staffIds.includes(id)));
    const coverage=v.uncovered?"Unassigned":conflict||info?.unknown||info?.unassigned||!v.staffIds.length?"Check assignment":"Assigned";
    const site=siteUrl(v.siteId);
    return {...(site?{siteUrl:site}:{}),date:v.date,minute:v.minute,property:!owner&&/^Appointment #\d+$/.test(v.property)?"Address missing":v.property,
      ...(names?{photographers:v.staffIds.map(id=>names.get(id)??null)}:{}),
      coverage,conflict,team:v.staffIds.length,order:owner?info?.order:undefined,
      lines:v.taskLines?.map((line,i)=>({
        label:line.service?line.service.replaceAll("-"," "):"Task "+(i+1)+" · Check name in Hub",
        assigned:line.staffId?names?.get(line.staffId)||"Assigned":line.unassigned?"Unassigned":"Check assignment",
        done:line.done
      })),
      tasks:info?.tasks,done:info?.done,unassigned:info?.unassigned,services:info?.services??[]};
  });
}
