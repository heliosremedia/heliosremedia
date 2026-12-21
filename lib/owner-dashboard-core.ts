import type {Commitment,OrderTask} from "./owner-commitments.ts";
import type { DashboardAttention } from "./dashboard-core.ts";

export const OWNER_DASHBOARD_TIME_ZONE = "America/Denver";

export type Source<T> =
  | { state: "ready" | "partial" | "stale"; value: T; note?: string }
  | { state: "unavailable" | "not-connected"; note: string; value?: never };

export type ScheduleVisit = {
  id: string;
  date: string;
  minute: number;
  property: string;
  staffIds: number[];
  contactKey?:{order:number;client:number;site:number};
  hubWindow?:import("./operations-window.ts").HubWindow;
  taskLines?: {service:string;staffId:number;done:boolean;unassigned:boolean}[];
  appointment?: {order:number;tasks:number;done:number;unassigned:number;unknown:number;services:string[]};
  siteId?:number;
  openTasks?:OrderTask[];
  uncovered: boolean;
  cancelled: boolean;
  href: string;
};

export type Attention = {
  id: string;
  area: "Shoots" | "Production" | "Team Pay" | "Website" | "Leads" | "Content";
  priority: 0 | 1 | 2 | 3;
  title: string;
  detail: string;
  action: string;
  href: string;
  at: string;
};

export type WeeklyBooking = {id:number;property:string;day:string;href?:string;siteId?:number;openTasks?:OrderTask[]};

export type OwnerDashboard = {
  now: Date;
  schedule: Source<ScheduleVisit[]>;
  staff: Record<number, string>;
  commitments: Source<Commitment[]>;
  bookings: Source<WeeklyBooking[]>;
  production: Source<Attention[]>;
  pay: Source<Attention[]>;
  website?: Source<Attention[]>;
  leads: Source<Attention[]>;
  content?: Source<Attention[]>;
  studioAlerts?: Source<Attention[]>;
};

export function ownerStudioAlerts(available: boolean, attention: DashboardAttention[]): Source<Attention[]> {
  if (!available) return { state: "unavailable", note: "Studio could not check email, social, and featured portfolio alerts." };

  const alerts = attention.filter(item =>
    ["Email", "Social", "Social analytics", "Portfolio"].includes(item.type)
  );
  return {
    state: "ready",
    value: alerts.map(item => ({
      id: item.id,
      area: "Content",
      priority: item.severity === "critical" ? 1 : item.severity === "attention" ? 2 : 3,
      title: item.type,
      detail: item.message,
      action: item.action,
      href: item.href,
      at: item.date.toISOString(),
    })),
  };
}

const localDateTime = new Intl.DateTimeFormat("en-US", {
  timeZone: OWNER_DASHBOARD_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
  hour: "numeric", minute: "numeric", hourCycle: "h23",
});

export function mountainTime(now: Date) {
  const parts = Object.fromEntries(localDateTime.formatToParts(now).map(({ type, value }) => [type, value]));
  return { day: `${parts.year}-${parts.month}-${parts.day}`, minute: Number(parts.hour) * 60 + Number(parts.minute) };
}

export function daysFrom(day: string, offset: number) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

export function localClock(minute: number) {
  const hour = Math.floor(minute / 60);
  return `${hour % 12 || 12}:${String(minute % 60).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
}

export function scheduleForDay(source: Source<ScheduleVisit[]>, now: Date) {
  const { day, minute } = mountainTime(now);
  const visits = (source.value || []).toSorted((a, b) => a.date.localeCompare(b.date) || a.minute - b.minute || a.id.localeCompare(b.id));
  const today = visits.filter(visit => visit.date === day && !visit.cancelled);
  const upcoming = visits.filter(visit => visit.date > day && !visit.cancelled);
  const changes = visits.filter(visit => visit.date >= day && visit.cancelled);
  const next = today.find(visit => visit.minute >= minute) || upcoming[0];
  return { day, today, upcoming, changes, next };
}

export function attentionQueue(data: OwnerDashboard) {
  const { day, minute } = mountainTime(data.now);
  const coverage: Attention[] = data.schedule.state === "ready" || data.schedule.state === "partial"
    ? (data.schedule.value || []).filter(visit => (visit.date > day || (visit.date === day && visit.minute >= minute)) && !visit.cancelled && visit.uncovered)
      .map(visit => ({
        id: `coverage:${visit.id}`, area: "Shoots",
        priority: visit.date === day && visit.minute <= minute + 180 ? 0 : 1,
        title: "Shoot needs coverage", detail: `${visit.property} · ${visit.date} at ${localClock(visit.minute)} MT`,
        action: "Open appointment", href: visit.href,
        at: `${visit.date}T${String(Math.floor(visit.minute / 60)).padStart(2, "0")}:${String(visit.minute % 60).padStart(2, "0")}`,
      })) : [];
  const items = [data.pay]
    .flatMap(source => source?.state === "ready" || source?.state === "partial" ? source.value : []);
  return [...new Map([...coverage, ...items].toSorted((a, b) => a.priority - b.priority || a.at.localeCompare(b.at))
    .map(item => [item.id, item] as const).reverse()).values()].reverse();
}

/** Count affected sites once even when several services or a handoff flag need action. */
export function productionWorkload(data:OwnerDashboard, day:string){
  const sites=new Set<string>();
  if(data.commitments.state==="ready" || data.commitments.state==="partial"){
    for(const row of data.commitments.value){
      if(row.tasks.some(task=>task.dueDay && task.dueDay<=day)){
        sites.add(row.siteId ? `production:${row.siteId}` : `order:${row.id}`);
      }
    }
  }
  if(data.production.state==="ready" || data.production.state==="partial"){
    for(const row of data.production.value)sites.add(row.id);
  }
  return sites.size;
}

export function sitesDueTomorrow(commitments:OwnerDashboard["commitments"], day:string):string {
  if(commitments.state==="stale")return "Stale";
  if(!commitments.value)return "Unavailable";
  const tomorrow=daysFrom(day,1);
  const sites=new Set<number>();
  let partial=commitments.state==="partial";
  for(const row of commitments.value){
    if(!row.tasks.some(task=>task.dueDay===tomorrow))continue;
    if(row.siteId)sites.add(row.siteId);
    else partial=true;
  }
  if(!partial)return String(sites.size);
  return sites.size ? `${sites.size}+ · partial` : "Unverified · partial";
}
