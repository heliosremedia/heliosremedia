import { centralizedPortalAccessEnabled } from "@/lib/portal-permissions";
import { prisma } from "@/lib/prisma";
import { verifyManagedOperationsLookup } from "@/lib/managed-operations";

export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store"};

export async function POST(request:Request) {
  const proof=await verifyManagedOperationsLookup(request);
  if(!proof)return Response.json({active:false},{status:403,headers});
  try {
    const account=await prisma.adminUser.findFirst({
      where:{
        id:proof.studioId,workspaceId:proof.workspace,active:true,state:"ACTIVE",sessionVersion:proof.version,
        ...(proof.grantId ? {studioPortalGrants:{some:{id:proof.grantId}}} : {}),
      },
      select:{displayName:true, ...(proof.grantId ? {studioPortalGrants:{
        where:{id:proof.grantId},select:{permission:true,memberId:true},
      }} : {})},
    });
    if(!proof.grantId)return Response.json({active:Boolean(account)},{headers});
    const grant=account?.studioPortalGrants?.[0];
    if(!account||!grant||(grant.permission!=="OPERATIONS"&&!centralizedPortalAccessEnabled()))
      return Response.json({active:false},{headers});
    return Response.json({active:true,name:account.displayName,permission:grant.permission,memberId:grant.memberId},{headers});
  } catch {
    return Response.json({active:false},{status:503,headers});
  }
}
