import "server-only";
import type { Prisma } from "@/app/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { empty, type Register } from "./studio-service-costs";

export async function readServiceCosts(workspaceId: string) {
  const row = await prisma.studioServiceCosts.findUnique({where:{workspaceId},select:{document:true,version:true}});
  return row ? {data: row.document as unknown as Register, version:row.version} : {data:empty(),version:0};
}

export async function writeServiceCosts(workspaceId: string, actor: string, version: number, data: Register) {
  const document = data as unknown as Prisma.InputJsonValue;
  if (version === 0) {
    try { await prisma.studioServiceCosts.create({data:{workspaceId,document,updatedById:actor}}); return true; }
    catch (error) {
      if (typeof error === "object" && error && "code" in error && error.code === "P2002") return false;
      throw error;
    }
  }
  const write = await prisma.studioServiceCosts.updateMany({where:{workspaceId,version},
    data:{version:{increment:1},document,updatedById:actor}});
  return write.count===1;
}
