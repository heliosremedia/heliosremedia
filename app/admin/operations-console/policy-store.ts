import {cache} from "react";
import {prisma} from "@/lib/prisma";
import {defaults,type Rules} from "./rules";
export const policyKey=(workspaceId:string,market:"CO")=>({entityType:"OperationsSLA-"+market,entityId:workspaceId});
export const policies=cache(async(workspaceId:string,market:"CO")=>{
 const events=await prisma.auditEvent.findMany({where:policyKey(workspaceId,market),
  orderBy:[{createdAt:"desc"},{id:"desc"}],select:{id:true,createdAt:true,metadata:true}});
 const at=(time?:number)=>(events.find(e=>time===undefined||+e.createdAt<=time)?.metadata as Rules|undefined)??defaults;
 return {rules:at(),at,version:events[0]?.id??"",updated:events[0]?.createdAt};
});
