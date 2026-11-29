"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getAdminSession } from "@/lib/auth/session";
import { readServiceCosts, writeServiceCosts } from "@/lib/studio-service-costs-store";
import { businessDate, canManageCosts, cents, fields, isDelivery, starter, validDate, type Scenario } from "@/lib/studio-service-costs";

const route = "/admin/service-costs";
const finish = (status:string, view:string) => redirect(route+"?status="+status+(view==="packages"?"&view=packages":""));

export async function saveServiceCosts(form: FormData) {
  const user = await getAdminSession();
  if (!user) redirect("/login?next=%2Fadmin%2Fservice-costs");
  if (!canManageCosts(user)) redirect("/admin");
  const get = (key: string) => {const value=form.get(key); return typeof value==="string" ? value.trim() : "";};
  const action=get("intent");
  const view=action==="scenario" || action==="removeScenario" ? "packages":"costs";
  if(!/^\d{1,9}$/.test(get("version"))) return finish("invalid",view);
  const expected=Number(get("version"));
  const now=new Date(), stamp=now.toISOString(), today=businessDate(now);
  let result = "saved";
  try {
    const {data,version}=await readServiceCosts(user.workspaceId);
    const cost = data.costs.find(c=>c.id===get("id"));
    const name=get("name"), unit=get("unit"), date=get("effective");
    const amount=cents(get("amount"));
    const rev={date,cents:amount??null,savedAt:stamp,actor:user.userId};
    if(expected !== version) result="conflict";
    else if(action==="starter") {
      const missing=starter.filter(([name,,,key])=>!data.costs.some(c=>c.id===key || c.name.toLowerCase()===name.toLowerCase()));
      if(data.costs.length + missing.length>200) result="limit";
      else for (const [name,unit,cents,id] of missing)
        data.costs.push({id,name,unit,revisions:[{...rev,date:today,cents}]});
    } else if(action==="add" || action==="rate") {
      if(!validDate(date) || date<today || amount===undefined) result="invalid";
      else if(action==="add") {
        if(!name || name.length>80 || !unit || unit.length>24) result="invalid";
        else if(data.costs.some(c=>c.name.toLowerCase()===name.toLowerCase())) result="duplicate";
        else if(data.costs.length>=200) result="limit";
        else data.costs.push({id:randomUUID(),name,unit,revisions:[rev]});
      } else if(!cost || cost.archivedAt) result="invalid";
      else if(cost.revisions.length>=300) result="limit";
      else cost.revisions.push(rev);
    } else if(action==="rename") {
      if(!cost || cost.archivedAt || !name || name.length>80) result="invalid";
      else if(data.costs.some(c=>c.id!==cost.id && c.name.toLowerCase()===name.toLowerCase())) result="duplicate";
      else if(cost.name!==name) { cost.name=name;cost.renamedAt=stamp; }
    } else if(action==="archive") {
      if(!cost || cost.archivedAt || get("confirm")!=="yes") result="invalid";
      else cost.archivedAt=stamp;
    } else if(action==="scenario") {
      const price=cents(get("price")), target=get("target"), channel=get("channel");
      const existing=data.scenarios.find(s=>s.id===get("id"));
      const extras={} as Scenario["extras"], quantities: Scenario["quantities"]={};
      if(!name || name.length>80 || !channel || channel.length>50 || !price ||
        !/^\d{1,2}$/.test(target) || Number(target)>90 || (get("id") && !existing)) result="invalid";
      else if(!existing && data.scenarios.length>=40) result="limit";
      else {
        for(const [key] of fields) {
          const value=cents(get(key)); if(value===undefined) result="invalid";
          extras[key]=value??null;
        }
        for(const line of data.costs) {
          const value=isDelivery(line.id) ? (get("delivery")===line.id ? "1":"") : get("quantity_"+line.id);
          if(!value || value==="0") continue;
          if(!/^\d{1,4}$/.test(value) || Number(value)<1 || Number(value)>1000 ||
            (line.archivedAt && Number(value)!==existing?.quantities[line.id])) result="invalid";
          else quantities[line.id]=Number(value);
        }
        if(get("delivery") && (!isDelivery(get("delivery")) || !quantities[get("delivery")])) result="invalid";
        if(result==="saved" && !Object.keys(quantities).length) result="noItems";
        if(result==="saved") {
          const value={id:existing?.id??randomUUID(),name,channel,price,target:Number(target),extras,quantities,savedAt:stamp};
          data.scenarios=existing ? data.scenarios.map(s=>s.id===existing.id?value:s) : [...data.scenarios,value];
        }
      }
    } else if(action==="removeScenario") {
      if (get("confirm")!=="yes" || !data.scenarios.some(s=>s.id===get("id"))) result="invalid";
      else data.scenarios=data.scenarios.filter(s=>s.id!==get("id"));
    } else result="invalid";
    if(result==="saved" && !await writeServiceCosts(user.workspaceId,user.userId,expected,data)) result="conflict";
  } catch { result="unavailable"; }
  revalidatePath(route);
  return finish(result,view);
}
