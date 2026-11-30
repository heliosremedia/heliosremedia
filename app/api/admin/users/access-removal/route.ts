import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { getAdminSession } from "@/lib/auth/session";
import { mutateWorkspaceAccount, WorkspaceAccountError } from "@/lib/workspace-account-removal";

export async function POST(request: Request) {
  const session = await getAdminSession();
  if (session?.role !== "OWNER") return NextResponse.json({ success: false, error: "Only a workspace owner can do this." }, { status: 403 });
  // Existing page sends a same-origin JSON fetch. A cross-origin form cannot authorize this action.
  if (["cross-site", "same-site"].includes(request.headers.get("sec-fetch-site") ?? "") ||
      request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return NextResponse.json({ success: false, error: "Submit this action from Accounts & users." }, { status: 403 });
  }
  try {
    const body: unknown = await request.json();
    if (!body || typeof body !== "object" || !("userId" in body) || !("action" in body) ||
        typeof body.userId !== "string" || !/^[a-zA-Z0-9-]{1,80}$/.test(body.userId) ||
        (body.action !== "remove" && body.action !== "restore") ||
        !("confirmation" in body) || typeof body.confirmation !== "string" || body.confirmation.length > 254) {
      throw new WorkspaceAccountError(400, "Choose an account and confirm the action.");
    }
    const result = await mutateWorkspaceAccount(session, { userId: body.userId, action: body.action, confirmation: body.confirmation });
    revalidatePath("/admin/users");
    return NextResponse.json({ success: true, ...result }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof WorkspaceAccountError) return NextResponse.json({ success: false, error: error.message }, { status: error.status });
    if (error instanceof SyntaxError) return NextResponse.json({ success: false, error: "Invalid request." }, { status: 400 });
    console.error("Workspace account access change failed", error);
    return NextResponse.json({ success: false, error: "Could not confirm the account change. Refresh the list before retrying." }, { status: 503 });
  }
}
