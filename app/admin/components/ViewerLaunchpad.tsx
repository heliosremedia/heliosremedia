import { current } from "@/lib/standards/server";
import Link from "next/link";
import type { requireAdminSession } from "@/lib/auth/session";
import { managedOperationsConfig, studioOnlyOperationsEnabled } from "@/lib/managed-operations";
import { centralizedPortalAccessEnabled, photographerPortals, portalPermissions } from "@/lib/portal-permissions";
import { prisma } from "@/lib/prisma";
import { staffConsoleAccess } from "@/lib/studio-staff-console";

type PhotographerTile = { key: (typeof photographerPortals)[number]; label: string; standards: boolean };

export default async function ViewerLaunchpad({session}:{session:Awaited<ReturnType<typeof requireAdminSession>>}) {
  const configured = managedOperationsConfig()?.workspace === session.workspaceId &&
    studioOnlyOperationsEnabled() && centralizedPortalAccessEnabled();
  const grants = configured ? await prisma.studioPortalGrant.findMany({
    where:{
      userId:session.userId, memberId:{not:null}, permission:{in:[...photographerPortals]},
      user:{workspaceId:session.workspaceId, sessionVersion:session.sessionVersion, active:true, state:"ACTIVE", role:"VIEWER"},
    },
    select:{permission:true},
  }) : [];
  const standards = await current();
  const consoleAccess = await staffConsoleAccess(session);
  return <main className="mx-auto max-w-4xl px-5 py-10 sm:py-16">
    <h1 className="font-display text-4xl">Your portals</h1>
    <div className="mt-6 grid gap-4 sm:grid-cols-2">
      {photographerPortals.flatMap<PhotographerTile>(key=>key==="TEAM_PORTAL"
        ? [{key,label:"Production Standards",standards:true},{key,label:portalPermissions[key],standards:false}]
        : [{key,label:portalPermissions[key],standards:false}]
      ).filter(({key})=>grants.some(g=>g.permission===key)).map(({key,label,standards})=>
        <form key={label} method="post" action="/api/portal-access/operations">
          {standards && <input type="hidden" name="destination" value="standards"/>}
          <input type="hidden" name="permission" value={key}/>
          <button className="flex w-full items-center justify-between rounded-xl border border-[var(--studio-appearance-border)] bg-[var(--studio-appearance-surface)] px-6 py-7 text-left text-xl" name="action" value="launch">
            {label} <span aria-hidden="true">→</span>
          </button>
        </form>)}
      {standards && <Link href="/admin/sop-library" className="admin-btn-secondary">Production Standards Editor</Link>}
      {consoleAccess && <Link className="admin-btn-secondary" href="/admin/operations-console/today">Operation Console</Link>}
    </div>
    {!grants.length && !standards && !consoleAccess && <p className="text-[var(--studio-appearance-muted)]">No portals are available for this account.</p>}
  </main>;
}
