import { getAdminSession } from "@/lib/auth/session";
import { recordAuditEvent } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { boundedRequestText, identityId, managedOperationsConfig, managedOperationsRequest,
  operationsCode, operationsIntegrationPath, portalMemberId, studioOnlyOperationsEnabled } from "@/lib/managed-operations";

import { centralizedPortalAccessEnabled, photographerPortals, portalPermission, portalPermissions } from "@/lib/portal-permissions";

const headers={"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer","X-Robots-Tag":"noindex"};
const reply=(message:string,status:number)=>new Response(message,{status,headers});
const redirect=(path:string)=>new Response(null,{status:303,headers:{...headers,Location:path}});

export async function POST(request:Request) {
  const config=managedOperationsConfig();
  if(!config)return reply("Not found.",404);
  if(request.headers.get("origin")!==config.studio||request.headers.get("host")!==new URL(config.studio).host
      ||request.headers.get("content-type")?.split(";")[0]!=="application/x-www-form-urlencoded")return reply("Reopen Portal Access in Studio.",403);
  const actor=await getAdminSession();
  if(!actor||actor.workspaceId!==config.workspace)return reply("Studio account access is required.",403);
  const raw=await boundedRequestText(request,1000);
  if(raw===null)return reply("Invalid request.",400);
  const form=new URLSearchParams(raw);
  const action=form.get("action");
  if(actor.role==="VIEWER" && (action!=="launch" || !photographerPortals.some(key=>key===form.get("permission"))))
    return reply("Portal access is required.",403);
  if(action==="link"){
    const proof=form.get("proof");
    if(!proof||!operationsCode.test(proof))return redirect("/portal-access?result=invalid");
    const response=await managedOperationsRequest(actor,action,{proof});
    if(response?.ok!==true)return redirect("/portal-access?result=invalid");
    await recordAuditEvent({actorId:actor.userId,action:"OPERATIONS_LINK_REQUESTED",entityType:"PortalAccess",summary:"Requested a verified Operations account link."});
    return redirect("/portal-access?result=linked");
  }
  if(action==="launch"){
    const permission=form.has("permission")?portalPermission(form.get("permission")):"OPERATIONS";
    if(!permission||(permission!=="OPERATIONS"&&!centralizedPortalAccessEnabled()))return reply("Unknown portal permission.",400);
    const grant=studioOnlyOperationsEnabled()?await prisma.studioPortalGrant.findUnique({
      where:{userId_permission:{userId:actor.userId,permission},
        ...(actor.role==="VIEWER" && {memberId:{not:null},user:{workspaceId:actor.workspaceId,
          sessionVersion:actor.sessionVersion,active:true,state:"ACTIVE",role:"VIEWER"}})},select:{id:true},
    }):null;
    const response=grant?await managedOperationsRequest(actor,"launch-studio",{proof:grant.id})
      :permission==="OPERATIONS"?await managedOperationsRequest(actor,action):null;
    if(!response||typeof response.code!=="string"||!operationsCode.test(response.code))return redirect("/portal-access?result=denied");
    const standards=permission==="TEAM_PORTAL" && form.get("destination")==="standards";
    const target=config.uploader+operationsIntegrationPath+"/enter"+(standards?"?destination=standards":"");
    const label=standards?"Production Standards":permission==="OPERATIONS"?"Operations":portalPermissions[permission];
    return new Response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Open '+label+'</title><main><h1>Open '+label+'</h1><form method="post" action="'+target+'"><input type="hidden" name="code" value="'+response.code+'"><button>Continue to '+label+'</button></form></main></html>',{
      headers:{...headers,"Content-Type":"text/html; charset=utf-8","Referrer-Policy":"strict-origin",
        "Content-Security-Policy":`default-src 'none'; form-action ${config.uploader}; frame-ancestors 'none'; base-uri 'none'`},
    });
  }
  if (action === "create-photographer") {
    if (!studioOnlyOperationsEnabled() || !centralizedPortalAccessEnabled()) return reply("Not found.",404);
    if (actor.role !== "OWNER") return reply("Owner access is required.",403);
    const id = form.get("studioId");
    if (!id || !identityId.test(id) || form.get("verified") !== "yes") return reply("Confirm the Studio account.",400);
    const subject = await prisma.adminUser.findFirst({
      where: {id, workspaceId: actor.workspaceId, active: true, state: "ACTIVE"},
      select: {id: true, displayName: true, email: true,
        studioPortalGrants: {where: {memberId: {not: null}}, take: 1, select: {id: true}}},

    });
    if (!subject) return redirect("/admin/users?studioOperations=error");
    if (subject.studioPortalGrants.length) return redirect(`/admin/users/${subject.id}?photographer=assigned`);
    const outcome = await managedOperationsRequest(actor, action, {
      studioId: subject.id,
      photographer: {name: subject.displayName, email: subject.email},
    });
    const result = outcome?.ok === true && ["created", "existing", "conflict"].includes(outcome.result) ? outcome.result : "error";
    if (result === "created") await recordAuditEvent({
      actorId: actor.userId, action: "UPLOADER_PHOTOGRAPHER_CREATED",
      entityType: "PortalAccess", entityId: subject.id, summary: "Created an Uploader photographer record from Studio.",
    });
    return redirect(`/admin/users/${subject.id}?photographer=${result}`);
  }
  if(action==="grant-studio"||action==="revoke-studio"){
    if(!studioOnlyOperationsEnabled())return reply("Not found.",404);
    if(actor.role!=="OWNER")return reply("Owner access is required.",403);
    const studioId=form.get("studioId");
    if(!studioId||!identityId.test(studioId))return reply("Choose a Studio account.",400);
    const subject=await prisma.adminUser.findFirst({
      where:{id:studioId,workspaceId:actor.workspaceId,...(action==="grant-studio"?{active:true,state:"ACTIVE"}:{})},
      select:{id:true},
    });
    if(!subject)return redirect("/admin/users?studioOperations=error");
    const returnPath = form.get("returnToAccount") === "yes" ? `/admin/users/${subject.id}` : "/admin/users";
    const finish = (result: "error" | "updated") => redirect(`${returnPath}?studioOperations=${result}`);
    const permission=form.has("permission")?portalPermission(form.get("permission")):"OPERATIONS";
    if(!permission||(permission!=="OPERATIONS"&&!centralizedPortalAccessEnabled()))return reply("Unknown portal permission.",400);
    const access={userId:subject.id,permission};
    const granting=action==="grant-studio";
    let memberId:string|null=null;
    if(granting&&permission!=="OPERATIONS"){
      memberId=form.get("member");
      if(!memberId||!portalMemberId.test(memberId)||form.get("verified")!=="yes")return finish("error");
      const eligible=await managedOperationsRequest(actor,"portal-member",{member:memberId,proof:permission,studioId:subject.id});
      if(eligible?.ok!==true)return finish("error");
    }
    const change=granting
      ?await prisma.studioPortalGrant.createMany({data:[{...access,memberId}],skipDuplicates:true})
      :await prisma.studioPortalGrant.deleteMany({where:access});
    if(granting&&!change.count){
      const existing=await prisma.studioPortalGrant.findUnique({where:{userId_permission:access},select:{memberId:true}});
      if(!existing||existing.memberId!==memberId)return finish("error");
    }
    if(change.count)await recordAuditEvent({
      actorId:actor.userId,action:granting?"STUDIO_PORTAL_GRANTED":"STUDIO_PORTAL_REVOKED",
      entityType:"PortalAccess",entityId:subject.id,summary:portalPermissions[permission]+(granting?" access granted.":" access revoked."),
    });
    return finish("updated");
  }
  if(actor.role!=="OWNER"||!(action==="grant"||action==="revoke"||action==="cancel"))return reply("Owner access is required.",403);
  const member=form.get("member");
  const studioId=form.get("studioId");
  if(!member||!portalMemberId.test(member)||!studioId||!identityId.test(studioId))
    return reply("Choose a verified Operations account.",400);
  if(action==="grant") {
    const studio=await prisma.adminUser.findFirst({
      where:{id:studioId,workspaceId:actor.workspaceId,active:true,state:"ACTIVE"},select:{id:true},
    });
    if(!studio)return redirect("/admin/users?operations=error");
  }
  const response=await managedOperationsRequest(actor,action,{member,studioId});
  if(response?.ok!==true)return redirect("/admin/users?operations=error");
  await recordAuditEvent({
    actorId:actor.userId,action:`OPERATIONS_${action.toUpperCase()}`,entityType:"PortalAccess",
    entityId:member,summary:`Operations grant ${action==="grant"?"approved":action==="revoke"?"revoked":"cancelled"}`,
  });
  return redirect("/admin/users?operations=updated");
}
