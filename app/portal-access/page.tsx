import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getAdminSession } from "@/lib/auth/session";
import { managedOperationsConfig, managedOperationsRequest, operationsIntegrationPath, studioOnlyOperationsEnabled } from "@/lib/managed-operations";

import { centralizedPortalAccessEnabled, portalPermissions } from "@/lib/portal-permissions";
import { prisma } from "@/lib/prisma";

export const dynamic="force-dynamic";
const submit="/api/portal-access/operations";
const messages={
  linked:"Your verified link is pending owner approval. Keep using your current Operations sign-in until it is approved.",
  invalid:"The code could not be accepted. Generate a fresh code from your Operations account.",
  denied:"Your Studio account could not open Operations. Verify the grant with the owner.",
} as const;

export default async function PortalAccess({searchParams}:{searchParams:Promise<{result?:string}>}) {
  const config=managedOperationsConfig();
  if(!config)notFound();
  const actor=await getAdminSession();
  if(!actor)redirect("/login?next=/portal-access");
  if(actor.role==="VIEWER")redirect("/admin");
  if(actor.workspaceId!==config.workspace)notFound();
  const direct=studioOnlyOperationsEnabled();
  const [{result}, grants]=await Promise.all([searchParams,direct?prisma.studioPortalGrant.findMany({
    where:{userId:actor.userId,...(centralizedPortalAccessEnabled()?{}:{permission:"OPERATIONS"})},select:{permission:true},
    orderBy:{permission:"asc"},
  }):[]]);
  const mine=grants.some(grant=>grant.permission==="OPERATIONS")?{state:"active"}:await managedOperationsRequest(actor,"self");
  const message=result==="linked"||result==="invalid"||result==="denied"?messages[result]:null;
  return <main className="admin-form-scope mx-auto max-w-xl space-y-5 px-5 py-12 text-white">
    <Link href="/admin">Back to Studio</Link>
    <h1 className="text-4xl">Portal Access</h1>
    <section className="space-y-4 rounded-lg border border-white/15 p-5">
      <h2 className="text-xl">Operations</h2>
      {message&&<p role="status">{message}</p>}
      {!mine?<p>Operations access could not be checked. Try again shortly.</p>
        :mine.state==="active"?<form action={submit} method="post">
          <button className="admin-btn-primary" name="action" value="launch">Open Operations</button>
        </form>
        :mine.state==="pending"?<p>Verified account link pending Studio owner approval.</p>
        :mine.state==="revoked"?<p>Studio Operations access has been revoked.</p>
        :direct?<p>Ask the Studio owner to grant Operations access in Accounts &amp; Users.</p>
        :<>
          <p>Use your existing Operations account to generate a one-time code. Enter it here while signed in to your own Studio account.</p>
          <a className="admin-btn-secondary" href={config.uploader+operationsIntegrationPath+"/pair"}>Get pairing code</a>
          <form action={submit} method="post" className="space-y-3">
            <label className="grid gap-2">Pairing code <input className="input" name="proof" required minLength={43} maxLength={43} autoComplete="off"/></label>
            <button className="admin-btn-primary" name="action" value="link">Request account link</button>
          </form>
        </>}
    </section>
    {grants.filter(grant=>grant.permission!=="OPERATIONS").map(grant=>
      <section key={grant.permission} className="space-y-4 rounded-lg border border-white/15 p-5">
        <h2 className="text-xl">{portalPermissions[grant.permission]}</h2>
        <form action={submit} method="post">
          <input type="hidden" name="permission" value={grant.permission}/>
          <button className="admin-btn-primary" name="action" value="launch">Open {portalPermissions[grant.permission]}</button>
        </form>
      </section>)}
  </main>;
}
