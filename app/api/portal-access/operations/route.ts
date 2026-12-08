import { getAdminSession } from "@/lib/auth/session";
import { recordAuditEvent } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { boundedRequestText, identityId, managedOperationsConfig, managedOperationsRequest,
  operationsCode, operationsIntegrationPath, portalMemberId, studioOnlyOperationsEnabled } from "@/lib/managed-operations";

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
  if(action==="link"){
    const proof=form.get("proof");
    if(!proof||!operationsCode.test(proof))return redirect("/portal-access?result=invalid");
    const response=await managedOperationsRequest(actor,action,{proof});
    if(response?.ok!==true)return redirect("/portal-access?result=invalid");
    await recordAuditEvent({actorId:actor.userId,action:"OPERATIONS_LINK_REQUESTED",entityType:"PortalAccess",summary:"Requested a verified Operations account link."});
    return redirect("/portal-access?result=linked");
  }
  if(action==="launch"){
    const grant=studioOnlyOperationsEnabled()?await prisma.studioPortalGrant.findUnique({
      where:{userId_permission:{userId:actor.userId,permission:"OPERATIONS"}},select:{id:true},
    }):null;
    const response=grant?await managedOperationsRequest(actor,"launch-studio",{proof:grant.id})
      :await managedOperationsRequest(actor,action);
    if(!response||typeof response.code!=="string"||!operationsCode.test(response.code))return redirect("/portal-access?result=denied");
    const target=config.uploader+operationsIntegrationPath+"/enter";
    return new Response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Open Operations</title><main><h1>Open Operations</h1><form method="post" action="'+target+'"><input type="hidden" name="code" value="'+response.code+'"><button>Continue to Operations</button></form></main></html>',{
      headers:{...headers,"Content-Type":"text/html; charset=utf-8","Referrer-Policy":"strict-origin",
        "Content-Security-Policy":`default-src 'none'; form-action ${config.uploader}; frame-ancestors 'none'; base-uri 'none'`},
    });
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
    const access={userId:subject.id,permission:"OPERATIONS"} as const;
    const granting=action==="grant-studio";
    const change=granting
      ?await prisma.studioPortalGrant.createMany({data:[access],skipDuplicates:true})
      :await prisma.studioPortalGrant.deleteMany({where:access});
    if(change.count)await recordAuditEvent({
      actorId:actor.userId,action:granting?"STUDIO_PORTAL_OPERATIONS_GRANTED":"STUDIO_PORTAL_OPERATIONS_REVOKED",
      entityType:"PortalAccess",entityId:subject.id,summary:granting?"Studio Operations access granted.":"Studio Operations access revoked.",
    });
    return redirect("/admin/users?studioOperations=updated");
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
