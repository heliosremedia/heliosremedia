import type {ScheduleVisit} from "@/lib/owner-dashboard-core";
export function appointmentRows(visits:ScheduleVisit[]){
  const active=visits.filter(v=>v.cancelled===false).sort((a,b)=>a.date.localeCompare(b.date)||a.minute-b.minute);
  return active.map(v=>{
    const info=v.appointment;
    const conflict=active.some(other=>other!==v&&other.date===v.date&&other.minute===v.minute&&
      other.staffIds.some(id=>v.staffIds.includes(id)));
    const coverage=v.uncovered?"Unassigned":conflict||info?.unknown||info?.unassigned||!v.staffIds.length?"Check assignment":"Assigned";
    return {date:v.date,minute:v.minute,property:v.property,
      coverage,conflict,team:v.staffIds.length,order:info?.order,
      tasks:info?.tasks,done:info?.done,unassigned:info?.unassigned,services:info?.services??[]};
  });
}
