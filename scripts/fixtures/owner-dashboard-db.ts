// Installed only in the disposable checkout used by verify-studio-owner-route.sh.
const emptyReads = new Proxy({}, {
  get: (_, method) => async () => method === "findMany" ? [] : method === "count" ? 0 : null,
});

const users = {
  findFirst: async ({where}: {where: {id?:string; consoleGrants?:unknown}}) => {
    if(where.id==="fixture-manager")return {id:where.id,active:true,state:"ACTIVE",sessionVersion:1,consoleGrants:[{userId:where.id,workspaceId:"fixture",market:"CO"}]};
    return where.consoleGrants ? null : {dashboardPreferences:null};
  },
  findUnique: async ({where}: {where: {id: string}}) => {
    if (!["fixture-owner", "fixture-viewer","fixture-one","fixture-pay","fixture-ops","fixture-both","fixture-manager","fixture-admin","fixture-editor"].includes(where.id)) return null;
    return {active: true, state: "ACTIVE", sessionVersion: 1,
      role: ({"fixture-owner":"OWNER","fixture-admin":"ADMIN","fixture-editor":"EDITOR"} as Record<string,string>)[where.id] ?? "VIEWER",
      email: "fixture@example.invalid", displayName: "Fixture User",
      workspaceId: "fixture", navigationFavorites: ["/admin/clients","/admin/email-studio"]};
  },
};

const grants = {findUnique:async()=>null,findMany:async ({where}:{where:{userId:string;permission:{in:string[]}}})=>{
  const keys = where.userId==="fixture-pay" ? ["MY_PAY"] : where.userId==="fixture-ops" ? ["OPERATIONS"] : where.userId === "fixture-one" ? ["UPLOADER"] : where.userId==="fixture-both" ? ["TEAM_PORTAL","UPLOADER","MY_PAY","OPERATIONS"] : [];
  return keys.filter(k=>where.permission.in.includes(k)).map(permission=>({permission}));
}};
const blog = {findUnique:async ({where}:{where:{slug:string;OR?:unknown}})=>where.OR && where.slug!=="published" ? null : ({
  slug:where.slug,title:"Article "+where.slug,createdAt:new Date(0),publishedAt:new Date(0),
  status:where.slug==="published"?"PUBLISHED":"DRAFT",content:"Example article.",
})};
export const prisma = new Proxy({}, {get: (_, name) => name === "adminUser" ? users : name==="studioPortalGrant"?grants:name==="blogPost"?blog:emptyReads});
