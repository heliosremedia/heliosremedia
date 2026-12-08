import Link from "next/link";
import { notFound } from "next/navigation";
import { ownerDashboardFixture } from "@/lib/owner-dashboard-fixtures";
import { attentionQueue } from "@/lib/owner-dashboard-core";
import OwnerOperatingDashboard from "./OwnerOperatingDashboard";

export default function OwnerDashboardPreview({query,preview}:{query:{scenario?:string;record?:string};preview:string}) {
  const scenario=query.scenario==="return"||query.scenario==="quiet"||query.scenario==="unavailable"?query.scenario:"busy";
  const data=ownerDashboardFixture(scenario);
  if(query.record){
    const row=[...attentionQueue(data),...(data.production.value||[]),...(data.leads.value||[])].find(item=>item.id===query.record);
    const visit=data.schedule.value?.find(item=>item.id===query.record);
    const commitment=data.commitments.value?.find(item=>item.id===query.record);
    if(!row&&!visit&&!commitment)notFound();
    return <section className="space-y-4">
      <p>Synthetic preview record</p><h1 className="text-3xl">{row?.title||visit?.property||commitment?.property}</h1>
      <p>{row?.detail||visit?.date}</p><p>Destination {row?.href||visit?.href||commitment?.href}</p>
      <Link href={`${preview}?scenario=${scenario}`} className="admin-btn-secondary">Back to preview</Link>
    </section>;
  }
  const previewLink=(id:string)=>`${preview}?scenario=${scenario}&record=${encodeURIComponent(id)}`;
  if(data.schedule.value) data.schedule.value.forEach(visit=>{visit.href=previewLink(visit.id);});
  data.commitments.value?.forEach(item=>{item.href=previewLink(item.id);});
  for(const source of [data.production,data.pay,data.website,data.leads,data.content]){
    source?.value?.forEach(item=>{item.href=previewLink(item.id);});
  }
  return <section className="space-y-4">
    <header className="space-y-3">
      <p>Owner dashboard preview with synthetic data</p>
      <nav className="flex flex-wrap gap-2" aria-label="Preview scenarios">
        {[["busy","Busy day"],["return","Return awaiting agent"],["quiet","Quiet day"],["unavailable","Failed and stale sources"]].map(([id,label])=>
          <Link className="admin-btn-secondary" key={id} href={`${preview}?scenario=${id}`} aria-current={id===scenario?"page":undefined}>{label}</Link>)}
      </nav>
    </header>
    <OwnerOperatingDashboard data={data}/>
  </section>;
}
