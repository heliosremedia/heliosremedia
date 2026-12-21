import {CAPTURE_PACKAGES} from "./team-pay-assignment-catalog.ts";
import {classifyProductionTask} from "./team-production-services.ts";
import {zonedLocalToUtc} from "./client-communications/scheduling.ts";

const photoIds=new Set(Object.values(CAPTURE_PACKAGES).map(p=>p?.photo));
const ancillary=new Set([261098,261095,262048,271786,262158,271810,279459,401887]);
// Marketing kit, same-day processing and Zillow Showcase are not on-site visits.
const offSite=new Set([262048,273904,401887]);
export type HubWindow={photos:boolean;video:boolean;rushPhoto:boolean;end:number|null;reason:string;timed:number;active:number;minutes:number};
export function orderWindow(tasks:unknown[]):HubWindow{
 const result:HubWindow={photos:false,video:false,rushPhoto:false,end:null,reason:"",timed:0,active:0,minutes:0};
 const ids=new Set<number>();
 let start="",staff=0,minutes=0,expectedPhoto=false,expectedFilm=false;
 for(const raw of tasks){
  const t=raw as Record<string,unknown>;
  if(t?.taskStatus==="cancelled"||t?.taskStatus==="system")continue;
  if(!t||!["done","undone"].includes(String(t.taskStatus))||!Number.isSafeInteger(t.taskId)||Number(t.taskId)<=0||ids.has(Number(t.taskId))){
   result.reason="Check duplicate or incomplete tasks";continue;
  }
  ids.add(Number(t.taskId));
  const id=typeof t.productId==="number"?t.productId:0;
  if(t.type==="package"){
   const pack=CAPTURE_PACKAGES[id];
   if(!pack&&id!==273894)result.reason="Check package contents";
   expectedPhoto=true;expectedFilm||=!!pack?.film;
   if(t.time)result.reason="Check package timing";
   continue;
  }
  const service=classifyProductionTask(t,id);
  if(t.type!=="product")result.reason="Check custom order lines";
  else if(photoIds.has(id)||service==="drone-photo"||service==="twilight"||id===287230)result.photos=true;
  else if(id===273904)result.rushPhoto=true;
  else if(id===310282||service&&service!=="drone-tour")result.video=true;
  else if(!ancillary.has(id))result.reason="Check unrecognized services";
  if(t.shoot!=null){
   result.active++;
   if(Number.isSafeInteger(t.time)&&Number(t.time)>=0)result.timed++;
  }
  // Keep purchase flags above, but never add unscheduled processing to camera time.
  if(t.shoot==null&&t.type==="product"&&offSite.has(id))continue;
  if(t.shoot==null&&t.time===0)continue;
  if(typeof t.shoot!=="string"||!/^\d{4}-\d\d-\d\dT\d\d:\d\d(:00(\.0+)?)?$/.test(t.shoot)||
    typeof t.time!=="number"||!Number.isSafeInteger(t.time)||t.time<0){
   result.reason=t.shoot==null?"Missing appointment for a timed service":typeof t.time!=="number"||!Number.isSafeInteger(t.time)||t.time<0?"Missing or invalid on-site minutes":"Invalid Hub start time";continue;
  }
  if(!t.time)continue;
  if(!Number.isSafeInteger(t.teamMemberId)||Number(t.teamMemberId)<=0||staff&&staff!==t.teamMemberId||
     start&&start!==t.shoot.slice(0,16))result.reason="Check split visits or assignments";
  staff=Number(t.teamMemberId);start=t.shoot.slice(0,16);minutes+=t.time;
 }
 if((expectedPhoto||result.rushPhoto)&&!result.photos||expectedFilm&&!result.video||!result.photos&&!result.video)
  result.reason="Verify purchased media";
 if(!result.reason&&start&&minutes>0&&minutes<=1440){
  try{
   const zone="America/Denver";
   const at=+zonedLocalToUtc(start,zone);
   const local=new Intl.DateTimeFormat("en-US",{timeZone:zone,dateStyle:"short",timeStyle:"short"});
   const end=at+minutes*60000;
   if(local.format(at)!==local.format(at+3600000)&&local.format(at)!==local.format(at-3600000)&&
     local.format(end)!==local.format(end+3600000)&&local.format(end)!==local.format(end-3600000)){result.end=end;result.minutes=minutes;}
  }catch{result.reason="Check Mountain time"}
 }
 if(!result.end&&!result.reason)result.reason=!minutes?"No booked minutes":minutes>1440?"Check total booked minutes":"Ambiguous Mountain time";
 return result;
}
