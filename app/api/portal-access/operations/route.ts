import { getAdminSession } from "@/lib/auth/session";
import { recordAuditEvent } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { boundedRequestText, managedOperationsAccounts, managedOperationsConfig, managedOperationsRequest,
  operationsCode, operationsIntegrationPath, portalMemberId } from "@/lib/managed-operations";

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
    const response=await managedOperationsRequest(actor,action);
    if(!response||typeof response.code!=="string"||!operationsCode.test(response.code))return redirect("/portal-access?result=denied");
    const target=config.uploader+operationsIntegrationPath+"/enter";
    return new Response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Open Operations</title><main><h1>Open Operations</h1><form method="post" action="'+target+'"><input type="hidden" name="code" value="'+response.code+'"><button>Continue to Operations</button></form></main></html>',{
      headers:{...headers,"Content-Type":"text/html; charset=utf-8","Referrer-Policy":"strict-origin",
        "Content-Security-Policy":`default-src 'none'; form-action ${config.uploader}; frame-ancestors 'none'; base-uri 'none'`},
    });
  }
  if(actor.role!=="OWNER"||!(action==="grant"||action==="revoke"||action==="cancel"))return reply("Owner access is required.",403);
  const member=form.get("member");
  if(!member||!portalMemberId.test(member))return reply("Choose a verified Operations account.",400);
  if(action==="grant") {
    const accounts=await managedOperationsAccounts(actor);
    const link=accounts?.find(item=>item.member_id===member&&(item.state==="pending"||item.state==="revoked"));
    const studio=link?.studio_id&&await prisma.adminUser.findFirst({
      where:{id:link.studio_id,workspaceId:actor.workspaceId,active:true,state:"ACTIVE"},select:{id:true},
    });
    if(!studio)return redirect("/admin/users?operations=error");
  }
  const response=await managedOperationsRequest(actor,action,{member});
  if(response?.ok!==true)return redirect("/admin/users?operations=error");
  await recordAuditEvent({
    actorId:actor.userId,action:`OPERATIONS_${action.toUpperCase()}`,entityType:"PortalAccess",
    entityId:member,summary:`Operations grant ${action==="grant"?"approved":action==="revoke"?"revoked":"cancelled"}`,
  });
  return redirect("/admin/users?operations=updated");
}
