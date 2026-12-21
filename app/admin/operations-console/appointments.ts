import type {ScheduleVisit} from "@/lib/owner-dashboard-core";
import {siteUrl} from "./hub.ts";
// Hub labels are display-only. Service IDs continue to drive SLA and coverage rules.
export function taskDisplay(v:ScheduleVisit){
 const ordered=v.taskLines?.map((line,i)=>{
  const service=line.service.replaceAll("-"," ");
  const label=line.name||(service?service.charAt(0).toUpperCase()+service.slice(1):"Task "+(i+1)+" · Check name in Hub");
  return {...line,label};
 }).sort((a,b)=>Number(a.done)-Number(b.done));
 const names=[...new Set(ordered?.map(l=>l.label)??[])];
 const summary=names.slice(0,2).join(" · ")+(names.length>2?" · +"+(names.length-2)+" more":"");
 return {ordered,summary};
}
export function appointmentRows(visits:ScheduleVisit[],owner=false,names?:ReadonlyMap<number,string>){
  const active=visits.filter(v=>v.cancelled===false).sort((a,b)=>a.date.localeCompare(b.date)||a.minute-b.minute);
  return active.map(v=>{
    const info=v.appointment;
    const {ordered,summary}=taskDisplay(v);
    const conflict=active.some(other=>other!==v&&other.date===v.date&&other.minute===v.minute&&
      other.staffIds.some(id=>v.staffIds.includes(id)));
    const coverage=v.uncovered?"Unassigned":conflict||info?.unknown||info?.unassigned||!v.staffIds.length?"Check assignment":"Assigned";
    const site=siteUrl(v.siteId);
    return {...(site?{siteUrl:site}:{}),date:v.date,minute:v.minute,property:!owner&&/^Appointment #\d+$/.test(v.property)?"Address missing":v.property,
      ...(names?{photographers:v.staffIds.map(id=>names.get(id)??null)}:{}),
      coverage,conflict,team:v.staffIds.length,order:owner?info?.order:undefined,
      summary,lines:ordered?.map(line=>({
        label:line.label,
        assigned:line.staffId?names?.get(line.staffId)||"Assigned":line.unassigned?"Unassigned":"Check assignment",
        done:line.done
      })),
      tasks:info?.tasks,done:info?.done,unassigned:info?.unassigned,services:info?.services??[]};
  });
}
