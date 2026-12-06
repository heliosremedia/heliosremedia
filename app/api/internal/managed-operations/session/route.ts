import { prisma } from "@/lib/prisma";
import { verifyManagedOperationsLookup } from "@/lib/managed-operations";

export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store"};

export async function POST(request:Request) {
  const proof=await verifyManagedOperationsLookup(request);
  if(!proof)return Response.json({active:false},{status:403,headers});
  try {
    const account=await prisma.adminUser.findFirst({
      where:{id:proof.studioId,workspaceId:proof.workspace,active:true,state:"ACTIVE",sessionVersion:proof.version},
      select:{id:true},
    });
    return Response.json({active:Boolean(account)},{headers});
  } catch {
    return Response.json({active:false},{status:503,headers});
  }
}
