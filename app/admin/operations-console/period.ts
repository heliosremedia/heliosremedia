export type Mode="day"|"week"|"month";
export function localDay(time:Date,zone:string){
  return new Intl.DateTimeFormat("sv-SE",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit"}).format(time);
}
export function move(day:string,n:number,months=false){
  const d=new Date(day+"T12:00Z");
  if(months)d.setUTCMonth(d.getUTCMonth()+n,1);
  else d.setUTCDate(d.getUTCDate()+n);
  return d.toISOString().slice(0,10);
}
export function period(mode:string="day",anchor:string,now:string,planning=false){
  const limit=planning?move(now,92):now;
  if((mode!=="day"&&mode!=="week"&&mode!=="month")||typeof anchor!=="string"||
    !/^\d{4}-\d\d-\d\d$/.test(anchor)||!Number.isFinite(Date.parse(anchor))||
    move(anchor,0)!==anchor||anchor>limit||anchor<move(now,-92))return null;
  const width=mode==="week"?7:1;
  const start=mode==="month"?anchor.slice(0,8)+"01":mode==="week"?move(anchor,-((new Date(anchor).getUTCDay()+6)%7)):anchor;
  const next=move(start,width,mode==="month");
  const prev=move(start,-width,mode==="month");
  const end=move(next,-1);
  const fmt=(s:string)=>new Date(s).toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric",timeZone:"UTC"});
  return {mode,start,end,anchor,now,prev:prev>=move(now,-92)?prev:null,next:next<=limit?next:null,
    label:fmt(start)+(end===start?"":" – "+fmt(end))};
}
export type Range=NonNullable<ReturnType<typeof period>>;
