import {notFound} from "next/navigation";
import {revalidatePath} from "next/cache";
import {requireAdminSession} from "@/lib/auth/session";
import {prisma} from "@/lib/prisma";
import Layout,{AdminPageHeader} from "../../components/AdminPageLayout";
import {policies,policyKey} from "../policy-store";
import {parseRules} from "../rules";
import Settings from "./Settings";

async function owner(){
 const s=await requireAdminSession();
 if(s.role!=="OWNER"||!s.workspaceId||s.workspaceId!==process.env.OPS_SAMPLE_WORKSPACE_ID||
    s.userId!==process.env.OPS_SAMPLE_OWNER_ID||process.env.OPS_SAMPLE_ENABLED!=="1")notFound();
 return {workspaceId:s.workspaceId,id:s.userId,sessionVersion:s.sessionVersion,role:"OWNER" as const,active:true,state:"ACTIVE" as const};
}

async function save(_:string,form:FormData){
 "use server";
 const actor=await owner();
 const where=policyKey(actor.workspaceId,"CO");
 let metadata;
 try{metadata=parseRules(form)}catch(e){return e instanceof Error?e.message:"Check the rule values."}
 try{
  await prisma.$transaction(async db=>{
   if(!await db.adminUser.findFirst({where:actor,select:{id:true}}))throw Error();
   const last=await db.auditEvent.findFirst({where,orderBy:[{createdAt:"desc"},{id:"desc"}],select:{id:true}});
   if((last?.id??"")!==form.get("version"))throw Error();
   await db.auditEvent.create({data:{...where,actorId:actor.id,metadata,action:"update",summary:"Updated Colorado Operations SLA settings"}});
  },{isolationLevel:"Serializable"});
 }catch{return "Couldn’t save. Reload to review the latest settings before trying again."}
 revalidatePath("/admin/operations-console","layout");
 return "Saved. Refresh open consoles to see the new deadlines.";
}
export default async function Page(){
 const actor=await owner();
 const {rules,version}=await policies(actor.workspaceId,"CO");
 return <Layout header={<AdminPageHeader eyebrow="Operations" title="Service Level Agreements" description="Colorado · Mountain time · Owner only"/>}>
  <Settings rules={rules} version={version} save={save}/>
 </Layout>;
}
