import Link from "next/link";
import type { OperationsAccount } from "@/lib/managed-operations";

const status = {legacy:"Legacy sign-in",pending:"Pending approval",active:"Active through Studio",revoked:"Revoked"} as const;

export default function OperationsAccess({accounts, studioNames, result}:{
  accounts:OperationsAccount[]|null;studioNames:Record<string,string>;result?:string;
}) {
  return <section className="space-y-4 rounded-xl border border-white/10 p-5" aria-labelledby="managed-operations">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 id="managed-operations" className="text-xl font-semibold">Existing Operations links</h2>
        <p className="mt-1 text-sm text-white/65">Review verified links to existing Operations accounts.</p></div>
      <Link href="/portal-access" className="admin-btn-secondary">Portal Access</Link>
    </div>
    {result==="updated"&&<p role="status">Operations access updated.</p>}
    {result==="error"&&<p role="alert">The change could not be confirmed. Review the current account status.</p>}
    {accounts===null?<p>Operations accounts could not be checked.</p>
      :!accounts.length?<p>No Operations accounts were found.</p>
      :<ul className="divide-y divide-white/10">
        {accounts.slice(0,200).map(account=>{
          const linked=account.studio_id?studioNames[account.studio_id]:null;
          return <li key={account.member_id} className="flex flex-wrap items-center justify-between gap-3 py-4">
            <div><p className="font-medium">{account.name}</p><p className="text-sm text-white/65">{linked?linked+" · ":""}{status[account.state]}</p>
              {account.studio_id&&!linked&&<p className="text-sm">Linked Studio account is unavailable.</p>}</div>
            {account.studio_id&&<form method="post" action="/api/portal-access/operations" className="flex flex-wrap gap-2">
              <input type="hidden" name="member" value={account.member_id}/>
              <input type="hidden" name="studioId" value={account.studio_id}/>
              {(account.state==="pending"||account.state==="revoked")&&linked&&<button name="action" value="grant" className="admin-btn-primary">{account.state==="revoked"?"Restore Operations":"Grant Operations"}</button>}
              {account.state==="pending"&&<button name="action" value="cancel" className="admin-btn-secondary">Decline link</button>}
              {account.state==="active"&&<button name="action" value="revoke" className="admin-btn-secondary">Revoke Operations</button>}
            </form>}
          </li>;
        })}
      </ul>}
    {accounts&&accounts.length>200&&<p>Showing the first 200 accounts.</p>}
  </section>;
}

export function StudioOperationsAccess({users,grants,result}:{
  users:{id:string;displayName:string;email:string}[];
  grants:{userId:string;user:{displayName:string;email:string}}[];
  result?:string;
}) {
  const granted=new Set(grants.map(grant=>grant.userId));
  const available=users.filter(user=>!granted.has(user.id));
  const path="/api/portal-access/operations";
  return <section className="admin-form-scope space-y-4 rounded-xl border border-white/10 p-5" aria-labelledby="studio-portal-permissions">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 id="studio-portal-permissions" className="text-xl font-semibold">Portal permissions</h2>
        <p className="mt-1 text-sm text-white/65">Grant Operations in Production Standards to a Studio account.</p>
      </div>
      <Link href="/portal-access" className="admin-btn-secondary">Portal Access</Link>
    </div>
    {result==="updated"&&<p role="status">Studio Operations permission updated.</p>}
    {result==="error"&&<p role="alert">Choose an active Studio account in this workspace.</p>}
    {available.length>0&&<form method="post" action={path} className="flex flex-wrap items-end gap-3">
      <label className="grid min-w-0 flex-1 gap-2">
        Studio teammate
        <select className="input w-full" name="studioId" required defaultValue="">
          <option value="" disabled>Choose a Studio account</option>
          {available.map(user=><option key={user.id} value={user.id}>{user.displayName} · {user.email}</option>)}
        </select>
      </label>
      <button name="action" value="grant-studio" className="admin-btn-primary">Grant Studio Operations</button>
    </form>}
    {grants.length>0&&<ul className="divide-y divide-white/10">
      {grants.map(grant=><li key={grant.userId} className="flex flex-wrap items-center justify-between gap-3 py-4">
        <div><p className="font-medium">{grant.user.displayName}</p><p className="text-sm text-white/65">{grant.user.email} · Operations</p></div>
        <form method="post" action={path}>
          <input type="hidden" name="studioId" value={grant.userId}/>
          <button name="action" value="revoke-studio" className="admin-btn-secondary">Revoke Studio Operations</button>
        </form>
      </li>)}
    </ul>}
  </section>;
}
