import {notFound,redirect} from "next/navigation";
import {requireAdminSession} from "@/lib/auth/session";
import {prisma} from "@/lib/prisma";
import Layout,{AdminPageHeader} from "../../components/AdminPageLayout";
import {AdminButton} from "../../components/AdminButton";
import styles from "../calendar.module.css";

async function owner(){
  const s=await requireAdminSession();
  if(process.env.OPS_STAFF_READ!=="1"||process.env.OPS_SAMPLE_ENABLED!=="1"||
    !s.workspaceId||s.workspaceId!==process.env.OPS_SAMPLE_WORKSPACE_ID||
    s.role!=="OWNER"||s.userId!==process.env.OPS_SAMPLE_OWNER_ID)notFound();
  return {id:s.userId,workspaceId:s.workspaceId,role:"OWNER" as const,active:true,state:"ACTIVE" as const,sessionVersion:s.sessionVersion};
}

async function assign(form:FormData){
  "use server";
  const actor=await owner();
  const {workspaceId}=actor;
  const userId=form.get("userId"),market=form.get("market");
  if(typeof userId!=="string"||!userId||userId===actor.id||!(market==="CO"||market==="off"))notFound();
  await prisma.$transaction(async db=>{
    if(!await db.adminUser.findFirst({where:actor,select:{id:true}}))notFound();
    const key={workspaceId,userId};
    if(market==="off"){
      await db.operationsConsoleGrant.deleteMany({where:key});
      return;
    }
    if(!await db.adminUser.findFirst({where:{workspaceId,id:userId,active:true,state:"ACTIVE",role:{not:"OWNER"}},select:{id:true}}))notFound();
    await db.operationsConsoleGrant.createMany({data:[{...key,market,grantedBy:actor.id}],skipDuplicates:true});
  },{isolationLevel:"Serializable"});
  redirect("/admin/operations-console/access");
}

export default async function Access(){
  const actor=await owner();
  if(!await prisma.adminUser.findFirst({where:actor,select:{id:true}}))notFound();
  const workspaceId=actor.workspaceId;
  const people=await prisma.adminUser.findMany({
    where:{workspaceId,OR:[{active:true,state:"ACTIVE",role:{not:"OWNER"}},{consoleGrants:{some:{workspaceId}}}]},
    select:{id:true,displayName:true,email:true,active:true,state:true,role:true,consoleGrants:{where:{workspaceId},select:{market:true}}},
    orderBy:{displayName:"asc"}});
  return <Layout className={styles.day} header={<AdminPageHeader eyebrow="Operations Console" title="Schedule access"
    description={process.env.OPS_CONTACTS==="staff"?"Read-only Colorado schedule and verified order contacts. Other portal permissions stay unchanged.":"Read-only Colorado schedule. Other portal permissions stay unchanged."}/>}>
    <section className={styles.panel}>{people.map(u=><form key={u.id} action={assign} className={styles.task}>
      <div><strong>{u.displayName}</strong><p>{u.email} · {u.consoleGrants.length?"Colorado granted":"Off"}</p></div>
      <input type="hidden" name="userId" value={u.id}/>
      <select aria-label={u.displayName+" market"} name="market" defaultValue={u.consoleGrants.length?"CO":"off"}>
        <option value="off">Off</option>
        <option value="CO" disabled={!u.active||u.state!=="ACTIVE"||u.role==="OWNER"}>Colorado</option>
      </select>
      <AdminButton type="submit">Save</AdminButton>
    </form>)}</section>
  </Layout>;
}
