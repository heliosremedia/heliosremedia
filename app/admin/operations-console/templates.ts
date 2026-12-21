import "server-only";
import {prisma} from "@/lib/prisma";
import {allowed,actorFilter} from "./tracking";
import {validateTemplates,type Channel,type Template} from "./template-policy";

export function templatesFor(scope:Parameters<typeof allowed>[0]){
 async function templates(channel:Channel,update?:{revision:number;items:Template[]}){
  "use server";
  if((channel!=="Email"&&channel!=="Text")||!await allowed(scope))return null;
  const {workspaceId,userId}=scope;
  const key={workspaceId,userId,channel};
  const items=update?validateTemplates(update.items,channel):null;
  if(update&&(!items||!Number.isSafeInteger(update.revision)||update.revision<0))return null;
  return prisma.$transaction(async db=>{
    if(!await db.adminUser.findFirst({where:actorFilter(scope),select:{id:true}}))return null;
    const current=await db.operationsTemplates.findUnique({where:{workspaceId_userId_channel:key}});
    const revision=current?.revision??0;
    if(!update||!items){
      const saved=validateTemplates(current?.templates??[],channel);
      return saved?{items:saved,revision}:null;
    }
    if(revision!==update.revision)return null;
    if(current){
      const result=await db.operationsTemplates.updateMany({where:{...key,revision},data:{templates:items,revision:{increment:1}}});
      if(result.count!==1)return null;
    }else await db.operationsTemplates.create({data:{...key,templates:items}});
    return {items,revision:revision+1};
  },{isolationLevel:"Serializable"}).catch(()=>null);
 }
 return templates;
}
