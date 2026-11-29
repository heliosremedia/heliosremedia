import { getAdminSession } from "@/lib/auth/session";
import { readServiceCosts } from "@/lib/studio-service-costs-store";
import { businessDate, canManageCosts, validDate } from "@/lib/studio-service-costs";
import { createServiceCostsPdf } from "@/lib/studio-service-costs-pdf";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = {"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"};
export async function GET(request:Request) {
  const actor=await getAdminSession();
  if(!actor) return new Response(null,{status:401,headers});
  if(!canManageCosts(actor)) return new Response(null,{status:404,headers});
  const selected=new URL(request.url).searchParams.get("asOf");
  const date=selected&&validDate(selected)?selected:businessDate();
  const {data}=await readServiceCosts(actor.workspaceId);
  const result=await createServiceCostsPdf(data,date);
  return new Response(new Uint8Array(result),{headers:{...headers,"Content-Type":"application/pdf","Content-Disposition":`attachment; filename="Helios-Package-Margins-${date}.pdf"`}});
}
