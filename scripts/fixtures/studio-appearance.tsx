import UserManager from "../../app/admin/users/UserManager";
import AdminWorkspaceTabs from "../../app/admin/components/AdminWorkspaceTabs";
import FeaturedProjectsManager from "../../app/admin/projects/FeaturedProjectsManager";
import PortfolioDiscoverySettingsManager from "../../app/admin/projects/PortfolioDiscoverySettingsManager";
import ProjectListManager from "../../app/admin/projects/ProjectListManager";
import { AdminPageHeader } from "../../app/admin/components/AdminPageLayout";
import CostRegister from "../../app/admin/service-costs/CostRegister";
import serviceCosts from "../../app/admin/service-costs/service-costs.module.css";
import AdminShell from "../../app/admin/components/AdminShell";
export default function Preview({showCostRegister = false}: {showCostRegister?: boolean}) {
 return <AdminShell session={{role:'OWNER',email:'qa@example.com',displayName:'Preview',userId:'preview',sessionVersion:0,workspaceId:'preview',exp:0} as never} initialNavigationFavorites={[]} canOpenProductionStandards businessName="Helios Real Estate Media">
 {showCostRegister ? <section className={serviceCosts.root} aria-label="Service Costs">
  <AdminPageHeader eyebrow="Operations" title="Service Costs" description="Track production costs and compare package margins across brands." />
  <CostRegister add={<label>Cost name<input name="name" /></label>} rows={[
   {id:"qa-cost",name:"Fixture editing",cents:500,changed:"2026-11-01",details:
     <details className={serviceCosts.row} data-cost-row>
      <summary className="admin-disclosure-summary"><span className="admin-disclosure-indicator" aria-hidden="true" /><strong>Fixture editing</strong><span className={serviceCosts.costValue}>$5.00</span></summary>
      <div className={serviceCosts.expanded}><label>Cost per unit<input name="amount" defaultValue="5.00" /></label></div>
     </details>},
  ]} />
 </section> : <>
 <h1 className="text-3xl text-white">Studio appearance preview</h1>
 <p className="mt-3 text-sm text-white/40">Shared workflow controls · local QA only</p>
 <section className="mt-8 rounded-2xl border border-white/10 bg-[#111] p-6">
 <h2 className="text-xl text-white">Project workflow</h2><p className="mt-2 text-sm text-white/50">Consistent surfaces, status, and readable forms in both modes.</p>
 <div className="mt-5 grid gap-4 sm:grid-cols-2"><button className="admin-project-step is-complete"><span className="admin-project-step-content"><span className="admin-project-step-label">Connection</span><span className="admin-project-step-value">Dropbox verified</span><span className="admin-project-step-detail">Ready for uploads</span></span><span className="admin-project-step-check">✓</span></button><button className="admin-project-step"><span><span className="admin-project-step-label">Delivery</span><span className="admin-project-step-value">Review required</span><span className="admin-project-step-detail">Complete the remaining details</span></span></button></div>
 <label className="mt-6 block text-sm text-white/60">Project name<input className="input" placeholder="Enter a project name" /></label><div className="mt-5 flex gap-3"><button className="admin-btn-primary">Save project</button><button className="admin-btn-secondary">Cancel</button><button className="admin-btn-destructive">Delete</button></div>
 <label className="referral-campaign-builder mt-4 flex gap-2"><input type="checkbox" defaultChecked className="referral-form-checkbox" />Include recipients</label>
 <input aria-label="Legacy solid black field" className="bg-black p-2 text-white" placeholder="Legacy field" />
 <div className="mt-6 text-sm text-emerald-200">Verified successfully</div><div className="mt-2 text-sm text-red-300">Action required</div>
 </section>
 <AdminWorkspaceTabs id="projects-workspace" label="Projects workspace sections" tabs={[
   {id:"projects",label:"Projects",hashAliases:["project-results"],content:<section id="project-results">
     <label>Search fixture projects<input aria-label="Search fixture projects" /></label>
     <ProjectListManager initialProjects={[
      {id:"fixture-current-project",title:"A long fixture listing title for mobile wrapping",slug:"fixture-current",shortDescription:"A published portfolio preview",location:"Northern Colorado Foothills",status:"PUBLISHED",featured:true,updatedAt:"Nov 29, 2026",mediaCount:24,thumbnailUrl:null,thumbnailAlt:""},
      {id:"fixture-draft-project",title:"Fixture Secluded Orchard Draft",slug:"fixture-draft",shortDescription:null,location:"Fort Collins, Colorado",status:"DRAFT",featured:false,updatedAt:"Nov 21, 2026",mediaCount:0,thumbnailUrl:null,thumbnailAlt:""},
     ]} allProjectIds={["offscreen-a","fixture-current-project","fixture-draft-project","offscreen-b"]} hasFilters={false} pageStart={0} returnTo="/admin/projects" rangeLabel="2 projects" />
   </section>},
   {id:"organization",label:"Portfolio Organization",content:<>
     <FeaturedProjectsManager initialFeatured={[{id:"qa-project",title:"QA Villa",slug:"qa-villa"}]} candidates={[{id:"qa-project",title:"QA Villa",slug:"qa-villa"}]} overLimitCount={1} />
     <PortfolioDiscoverySettingsManager initialSettings={{photoEnabled:true,filmEnabled:true,photoButtonLabel:"Browse All Photography",filmButtonLabel:"Watch All Films",photoOrderingMode:"ROTATING_MIX",filmOrderingMode:"ROTATING_MIX",initialItemCount:24,excludedProjectIds:[],excludedMediaIds:[]}} projects={[]} media={[]} />
   </>},
 ]} />
 <section id="qa-workspace-accounts" className="mt-8">
  <UserManager currentUserId="preview" currentRole="OWNER" initialUsers={[
   {id:"preview",email:"qa-owner@example.test",displayName:"Fixture Owner",role:"OWNER",active:true,title:"Creative director",createdAt:"2026-11-01T00:00:00Z",lastLoginAt:null},
   {id:"fixture-staff",email:"qa-field-team@example.test",displayName:"Fixture Photographer",role:"ADMIN",active:true,title:"Photographer and videographer",createdAt:"2026-11-01T00:00:00Z",lastLoginAt:null}
  ]} invitations={[{id:"fixture-invite",email:"qa-pending@example.test",displayName:"Fixture Pending Teammate",role:"EDITOR",title:null,expiresAt:"2099-01-01T00:00:00Z",createdAt:"2026-11-01T00:00:00Z"}]} />
 </section>
 </>}
 </AdminShell>
}
