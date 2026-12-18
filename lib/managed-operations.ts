import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

const studioProduction="https://www.heliosrealestatemedia.com";
const uploaderProduction="https://helios-upload-portal.vercel.app";
const studioQualification="https://heliosremedia-ops-qualification.vercel.app";
const uploaderQualification="https://helios-upload-portal-ops-qualification.vercel.app";
export const operationsIntegrationPath="/team-portal/managed-operations";
export const operationsCode=/^[A-Za-z0-9_-]{43}$/;
export const identityId=/^[A-Za-z0-9_-]{1,100}$/;
export const portalMemberId=/^[a-f0-9-]{36}$/;
export type OperationsAction="self"|"catalog"|"link"|"launch"|"launch-studio"|"portal-members"|"portal-member"|"studio-photographer"|"create-photographer"|"grant"|"revoke"|"cancel";
export const studioOnlyOperationsEnabled = () => process.env.STUDIO_MANAGED_OPERATIONS_STUDIO_ONLY === "true";
export type OperationsAccount={member_id:string;name:string;studio_id:string|null;state:"legacy"|"pending"|"active"|"revoked"};
type StudioActor={userId:string;workspaceId:string;role:string;sessionVersion:number};

export function managedOperationsConfig(env=process.env) {
  const secret=env.STUDIO_MANAGED_OPERATIONS_SECRET,workspace=env.STUDIO_MANAGED_OPERATIONS_WORKSPACE_ID;
  if(env.STUDIO_MANAGED_OPERATIONS_ENABLED!=="true"||!secret||!/^[A-Za-z0-9_-]{43,256}$/.test(secret)
      ||!workspace||!identityId.test(workspace))return null;
  if(env.VERCEL_ENV==="production")return {secret,workspace,studio:studioProduction,uploader:uploaderProduction};
  if(env.VERCEL_ENV!=="preview"||env.STUDIO_MANAGED_OPERATIONS_ISOLATED_PREVIEW!=="true")return null;
  const studio=env.STUDIO_MANAGED_OPERATIONS_STUDIO_ORIGIN,uploader=env.STUDIO_MANAGED_OPERATIONS_UPLOADER_ORIGIN;
  if(!studio||!uploader)return null;
  if((studio===studioQualification&&uploader===uploaderQualification
    || studio==="https://heliosremedia-studio-only-ops.vercel.app"&&uploader==="https://helios-upload-portal-studio-only-ops.vercel.app")
    && /^heliosremedia-ops-qualification-[a-z0-9]+(?:-helios-real-estate-media)?\.vercel\.app$/.test(env.VERCEL_URL??""))
    return {secret,workspace,studio,uploader,protectedPeer:env.STUDIO_MANAGED_OPERATIONS_FIXTURE_PEER_TOKEN};
  if(!/^https:\/\/heliosremedia-[a-z0-9-]+-helios-real-estate-media\.vercel\.app$/.test(studio)
    ||!/^https:\/\/helios-upload-portal-[a-z0-9-]+-helios-real-estate-media\.vercel\.app$/.test(uploader)
    ||![env.VERCEL_URL,env.VERCEL_BRANCH_URL].includes(new URL(studio).host))return null;
  return {secret,workspace,studio,uploader};
}

function signature(secret:string,direction:string,timestamp:string,body:string) {
  return createHmac("sha256",secret).update(`helios-managed-operations/v1\n${direction}\n${timestamp}\n${body}`).digest("hex");
}

export async function verifyManagedOperationsLookup(request:Request) {
  const config=managedOperationsConfig();
  const timestamp=request.headers.get("x-helios-ops-time"), supplied=request.headers.get("x-helios-ops-signature");
  if(!config||!timestamp||!/^\d{10}$/.test(timestamp)||Math.abs(Math.floor(Date.now()/1000)-Number(timestamp))>30
    ||!supplied||!/^[0-9a-f]{64}$/.test(supplied)
    ||request.headers.get("content-type")!=="application/json")return null;
  const raw=await boundedRequestText(request,512);
  if(raw===null||!timingSafeEqual(Buffer.from(signature(config.secret,"uploader-to-studio",timestamp,raw),"hex"),Buffer.from(supplied,"hex")))return null;
  try{
    const data=JSON.parse(raw);
    const fields = data && Object.keys(data).sort().join(",");
    if(!data || !["studioId,version,workspace","grantId,studioId,version,workspace"].includes(fields)
      || (fields.startsWith("grantId") && (!studioOnlyOperationsEnabled()
        || typeof data.grantId!=="string" || !identityId.test(data.grantId)))
      ||data.workspace!==config.workspace
      ||typeof data.studioId!=="string"||!identityId.test(data.studioId)
      ||!Number.isSafeInteger(data.version)||data.version<0||data.version>2147483647)return null;
    return {studioId:data.studioId as string,version:data.version as number,workspace:config.workspace,grantId:data.grantId as string|undefined};
  }catch{return null;}
}

export async function boundedRequestText(request:Request,limit:number) {
  if(!request.body||Number(request.headers.get("content-length"))>limit)return null;
  const reader=request.body.getReader();
  const decoder=new TextDecoder("utf-8",{fatal:true});
  let raw="", bytes=0;
  try{
    for(;;){
      const {value,done}=await reader.read();
      if(done)return raw+decoder.decode();
      bytes+=value.byteLength;
      if(bytes>limit){await reader.cancel();return null;}
      raw+=decoder.decode(value,{stream:true});
    }
  }catch{return null;}
  finally{reader.releaseLock();}
}

export async function managedOperationsRequest(actor:StudioActor,action:OperationsAction, options:{member?:string;proof?:string;studioId?:string;photographer?:{name:string;email:string}}={}) {
  const config=managedOperationsConfig();
  if(!config||actor.workspaceId!==config.workspace)return null;
  const body=JSON.stringify({action,actor:{id:actor.userId,role:actor.role,version:actor.sessionVersion},
    member:options.member??null,proof:options.proof??null,studioId:options.studioId??null,workspace:config.workspace,
    ...(options.photographer && {photographer:options.photographer})});
  const timestamp=String(Math.floor(Date.now()/1000));
  try {
    const response=await fetch(config.uploader+operationsIntegrationPath+"/service",{
      method:"POST",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(5000),
      headers:{"content-type":"application/json","x-helios-ops-time":timestamp,
        "x-helios-ops-signature":signature(config.secret,"studio-to-uploader",timestamp,body),
        ...(config.protectedPeer?{"x-vercel-protection-bypass":config.protectedPeer}:{})},body,
    });
    if(!response.ok)return null;
    return await response.json();
  }catch{return null;}
}

export async function managedOperationsAccounts(actor:StudioActor):Promise<OperationsAccount[]|null> {
  const result=await managedOperationsRequest(actor,"catalog");
  if(!result||!Array.isArray(result.accounts)||result.accounts.length>201)return null;
  const states=new Set(["legacy","pending","active","revoked"]);
  const items=result.accounts;
  if(!items.every((row:OperationsAccount)=>row&&typeof row.member_id==="string"&&portalMemberId.test(row.member_id)
    && typeof row.name==="string"&&row.name.length<=180&&states.has(row.state)
    && (row.studio_id===null||typeof row.studio_id==="string"&&identityId.test(row.studio_id))))return null;
  return items;
}

export type PortalMember = { id: string; name: string; email: string; canUseTeamPortal: boolean };

export async function studioPortalMembers(actor: StudioActor, studioId: string): Promise<PortalMember[] | null> {
  const result = await managedOperationsRequest(actor, "portal-members", {studioId});
  if (!result || !Array.isArray(result.members) || result.members.length > 500) return null;
  return result.members.every((member: PortalMember) => member && portalMemberId.test(member.id) &&
    typeof member.name === "string" && typeof member.email === "string" &&
    typeof member.canUseTeamPortal === "boolean") ? result.members : null;
}


type StudioPhotographer = { id: string; name: string; email: string; eligible: boolean };

export async function studioPhotographer(actor: StudioActor, studioId: string): Promise<{record: StudioPhotographer | null} | null> {
  const result = await managedOperationsRequest(actor, "studio-photographer", {studioId});
  if (result?.ok !== true) return null;
  const record = result.record;
  if (record === null || (record && portalMemberId.test(record.id) &&
      typeof record.name === "string" && typeof record.email === "string" && typeof record.eligible === "boolean")) {
    return {record};
  }
  return null;
}
