import {appointmentRows} from "../app/admin/operations-console/appointments.ts";
export {appointmentRows};
import type {ScheduleVisit} from "./owner-dashboard-core.ts";
import {localDay,move} from "../app/admin/operations-console/period.ts";

// Inputs must be fresh server lookups, never request parameters.
type Identity={userId:string;workspaceId:string;sessionVersion:number};
type Snapshot={user:Identity & {active:boolean;state:string};grant:{
  workspaceId:string;userId:string;market:string;permission:"CONSOLE_READ";
}|null};
type Binding={workspaceId:string;brandId:number;regionField:"location.region";verified:boolean};
type Slice={workspaceId:string;brandId:number;day:string;market:"CO";visits:ScheduleVisit[]};
type Server={
  planning?:{from:string;end:string};
  enabled:boolean; workspaceId:string;binding:Binding|null;
  lookup:(session:Identity)=>Promise<Snapshot|null>;
  // Only the trusted upstream service can invoke #539's coloradoOnly reader.
  coloradoToday:(day:string)=>Promise<Slice|null>;
};
const unavailable={state:"unavailable"} as const;

export async function staffToday(session:Identity|null,server:Server,now=new Date()){
  if(server.enabled!==true||!session?.userId||!server.workspaceId||session.workspaceId!==server.workspaceId||
    !Number.isSafeInteger(session.sessionVersion))return null;
  const allowed=async()=>{
    const record=await server.lookup(session);
    const grant=record?.grant,user=record?.user;
    return user?.active===true&&user.state==="ACTIVE"&&user.userId===session.userId&&
      user.workspaceId===session.workspaceId&&user.sessionVersion===session.sessionVersion&&
      grant?.permission==="CONSOLE_READ"&&grant.workspaceId===session.workspaceId&&
      grant.userId===session.userId&&grant.market==="CO";
  };
  if(!await allowed())return null;
  const b=server.binding;
  if(b?.verified!==true||b.workspaceId!==session.workspaceId||b.regionField!=="location.region"||
    !Number.isSafeInteger(b.brandId)||b.brandId<1)return unavailable;
  const day=localDay(now,"America/Denver");
  const {from,end}=server.planning??{from:day,end:day};
  if(![from,end].every(d=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&move(d,0)===d)||
    from<day||end<from||end>move(day,92)||end>move(from,30))return unavailable;
  const slice=await server.coloradoToday(day).catch(()=>null);
  if(!await allowed())return null;
  if(!slice||slice.market!=="CO"||slice.workspaceId!==session.workspaceId||slice.brandId!==b.brandId||
    slice.day!==day||!Array.isArray(slice.visits)||slice.visits.some(v=>!/^\d{4}-\d{2}-\d{2}$/.test(v.date)||v.date<from||v.date>end))return unavailable;
  const rows=appointmentRows(slice.visits);
  return rows.length?{state:"partial" as const,day,rows}:unavailable;
}
