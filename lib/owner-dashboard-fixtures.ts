import {commitmentOrders,openServices} from "./owner-commitments.ts";
import type { Attention, OwnerDashboard, ScheduleVisit } from "./owner-dashboard-core.ts";

const now=new Date("2026-12-07T17:15:00.000Z");
const visit=(order:number,minute:number,property:string,staffIds:number[],uncovered=false,cancelled=false,date="2026-12-07"):ScheduleVisit=>({
  id:`${order}:${date}:${minute}`,date,minute,property,staffIds,uncovered,cancelled,href:`/admin/shoots/${order}?date=${date}`,
});
const item=(id:string,area:Attention["area"],priority:Attention["priority"],title:string,detail:string,action:string,href:string):Attention=>({
  id,area,priority,title,detail,action,href,at:now.toISOString(),
});

export function ownerDashboardFixture(scenario:string):OwnerDashboard {
  const blank:OwnerDashboard={
    now,commitments:{state:"ready",value:[]},bookings:{state:"ready",value:[]},staff:{1:"Avery Lane",2:"Morgan Diaz"},schedule:{state:"ready",value:[]},
    production:{state:"ready",value:[]},pay:{state:"ready",value:[]},website:{state:"ready",value:[]},
    leads:{state:"ready",value:[]},content:{state:"ready",value:[]},
  };
  if(scenario==="overnight"){
    const mondayVisit={...visit(106,525,"27 Example Terrace",[1]),openTasks:openServices([
      {type:"package",productName:"Showcase package",taskStatus:"undone"},
      {type:"product",productName:"Showcase Film",taskStatus:"undone",teamMemberId:1},
    ])};
    const rows=commitmentOrders("2026-12-08",[],[mondayVisit]);
    return {...blank,now:new Date("2026-12-08T07:01:00Z"),commitments:{state:"partial",note:"Recent visit coverage only.",value:
      rows.map(row=>({...row,media:["Photos visible on released site"],tasks:row.openTasks||[]}))}};
  }
  if(scenario==="quiet")return blank;
  if(scenario==="unavailable")return {...blank,
    commitments:{state:"unavailable",note:"Commitments unavailable."},
    bookings:{state:"unavailable",note:"Booking history unavailable."},
    schedule:{state:"unavailable",note:"Team Shoots could not be verified. Refresh to check again."},
    production:{state:"not-connected",note:"Uploader reporting is not connected for this workspace."},
    leads:{state:"stale",note:"Inquiry list last checked yesterday.",value:[]},
    website:{state:"stale",note:"The last website check is stale.",value:[]},
  };
  const released={id:"sample-delivery",siteId:102,property:"128 Juniper Grove",href:"/admin/shoots/102?date=2026-12-07",media:["Photos visible on released site","2D tour present","3D tour present"],tasks:[{label:"Showcase Film",staffId:1}]};
  if(scenario==="tomorrow")return {...blank,commitments:{state:"ready",value:[
    {...released,tasks:[{label:"Showcase Film",staffId:1,dueDay:"2026-12-08"}]},
    {...released,id:"second-order",tasks:[{label:"2D tour",staffId:2,dueDay:"2026-12-08"}]},
  ]}};
  if(scenario==="return")return {...blank,schedule:{state:"ready",value:[visit(102,525,released.property,[1])]},
    commitments:{state:"partial",note:"No verified client notices.",value:[released,{id:"sample-return",property:"Example Ridge",href:"/admin/production-status/209",media:[],tasks:[{label:"Return visit awaiting agent confirmation",staffId:0}]}]}};
  return {...blank,bookings:{state:"ready",value:[{id:103,property:"450 Alpine Court",day:"2026-12-07"}]},commitments:{state:"partial",note:"Verified appointment orders only.",value:[{...released,media:["Photos visible on released site"],tasks:[{label:"Showcase Film",staffId:1},{label:"2D tour",staffId:2,dueDay:"2026-12-08"}]}]},schedule:{state:"ready",value:[
    visit(102,525,"128 Juniper Grove",[1]),visit(103,660,"450 Alpine Court",[],true),
    visit(104,750,"82 South Willow Road",[1,2]),visit(104,930,"82 South Willow Road",[2]),
    visit(101,825,"36 Meadow View",[2],false,true),visit(105,570,"210 Birch Terrace",[1],false,false,"2026-12-08"),
  ]},production:{state:"partial",note:"Final QC and client delivery are not verified here.",value:[
    item("production:208","Production",1,"Editor handoff needs attention","57 Silverleaf Lane · Morgan Diaz · Confirm the editor notification.","Review shoot","/admin/production-status/208"),
  ]},pay:{state:"ready",value:[
    item("pay:sample","Team Pay",2,"Avery Lane submitted a week","Week of November 30 · Owner review required","Open pay review","/admin/team-pay?week=2026-11-30&memberId=sample"),
  ]},website:{state:"ready",value:[
    item("booking","Website",0,"Online booking is paused","Public booking is set to paused.","Review booking settings","/admin/settings"),
  ]},leads:{state:"partial",note:"Verified workspace inquiries only.",value:[
    item("inquiry:sample","Leads",1,"Reply to Casey Quinn","64 Summit Way · Unassigned","Open inquiry","/admin/inquiries?inquiry=sample"),
  ]},content:{state:"ready",value:[
    item("newsletter:sample","Content",1,"Newsletter draft couldn’t be generated","December market update","Open edition","/admin/newsletter-studio/editions/sample"),
  ]}};
}
