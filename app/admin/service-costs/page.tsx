import Link from "next/link";
import { AdminPageHeader } from "@/app/admin/components/AdminPageLayout";
import { notFound, redirect } from "next/navigation";
import { getAdminSession } from "@/lib/auth/session";
import { readServiceCosts } from "@/lib/studio-service-costs-store";
import { assess, businessDate, canManageCosts, effective, fields, isDelivery, money, pct, starter, validDate } from "@/lib/studio-service-costs";
import { saveServiceCosts } from "./actions";
import RatePreview from "./RatePreview";
import CostRegister from "./CostRegister";
import styles from "./service-costs.module.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Service Costs | Helios Studio" };

const path = "/admin/service-costs";
const statuses: Record<string,string> = {
  saved:"Changes saved.", invalid:"Check the fields and try again.",
  duplicate:"A cost with that name already exists, including archived costs.",
  conflict:"Another change was saved first. Review the current values, then try again.",
  limit:"This register has reached its size limit. No change was saved.",
  noItems:"Enter a quantity for at least one service cost.", unavailable:"Studio couldn’t save this change. Please try again.",
};
const decimal = (cents: number|null|undefined) => cents == null ? "" : (cents/100).toFixed(2);
const niceDate = (date:string) => new Intl.DateTimeFormat("en-US",{dateStyle:"medium",timeZone:"UTC"}).format(new Date(date+"T00:00:00Z"));
const stamp = (date:string) => new Intl.DateTimeFormat("en-US",{dateStyle:"medium",timeStyle:"short",timeZone:"America/Denver"}).format(new Date(date));
function FormMeta({version,intent,id}:{version:number;intent:string;id?:string}) {
  return <><input type="hidden" name="version" value={version}/><input type="hidden" name="intent" value={intent}/>{id && <input type="hidden" name="id" value={id}/>}</>;
}
function Amount({name,label,value,required}:{name:string;label:string;value?:number|null;required?:boolean}) {
  return <label>{label}<input name={name} inputMode="decimal" pattern="[0-9]{1,6}([.][0-9]{1,2})?" placeholder={required?"0.00":"Unknown"} defaultValue={decimal(value)} required={required} maxLength={9}/></label>;
}
export default async function ServiceCostsPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}) {
  const actor=await getAdminSession();
  if(!actor) redirect("/login?next=%2Fadmin%2Fservice-costs");
  if(!canManageCosts(actor)) notFound();
  const {view,status,asOf,edit}=await searchParams;
  const today=businessDate(), date=typeof asOf==="string" && validDate(asOf)?asOf:today;
  const packages=view==="packages";
  const {data,version}=await readServiceCosts(actor.workspaceId);
  const active=data.costs.filter(c=>!c.archivedAt), archived=data.costs.filter(c=>c.archivedAt);
  const computed=data.scenarios.map(s=>({s,m:assess(data,s,date)}));
  const underneath=computed.filter(({s,m})=>m.room<0||(m.margin!==null&&m.margin<s.target/100)).length;
  const needsCosts=computed.filter(({m})=>m.incomplete.length>0).length;
  const editing=typeof edit==="string"?data.scenarios.find(s=>s.id===edit):undefined;
  const download=path+"/report?asOf="+date;
  const message=typeof status==="string" && Object.hasOwn(statuses,status)?statuses[status]:null;
  const showStarter=starter.some(([name,,,id])=>!data.costs.some(cost=>cost.id===id||cost.name.toLowerCase()===name.toLowerCase()));
  const tabClass="admin-workspace-tab rounded-xl border border-transparent px-4 py-2.5 text-sm text-white/60 transition hover:bg-white/5 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--helios-orange)]";
  return <section className={styles.root} aria-label="Service Costs">
    <AdminPageHeader eyebrow="Operations" title="Service Costs"
      description="Track production costs and compare package margins across brands."
      actions={computed.length>0 ? <a href={download} className="admin-btn-secondary">Download report PDF</a> : undefined}/>
    <nav aria-label="Service costs sections" className={`flex flex-wrap gap-2 rounded-2xl border border-white/[0.08] bg-[#111] p-2 ${styles.tabs}`}>
      <Link className={tabClass} href={path} aria-current={!packages?"page":undefined}>Cost register</Link>
      <Link className={tabClass} href={path+"?view=packages"} aria-current={packages?"page":undefined}>Package margins</Link>
    </nav>
    {message && <p className={styles.notice} role={status==="saved"?"status":"alert"}>{message}</p>}
    {!packages ? <>
      <CostRegister starter={showStarter ? <form action={saveServiceCosts}><FormMeta version={version} intent="starter"/><button className="admin-btn-secondary">Add starter costs</button></form> : undefined}
        add={<>
          <h3>New cost</h3><p>Choose a unit or enter your own. Leave the amount blank if it’s unknown.</p>
          <form action={saveServiceCosts} className={styles.form}>
            <FormMeta version={version} intent="add"/>
            <label>Cost name<input name="name" required maxLength={80} placeholder="e.g. Rush video editing"/></label>
            <div className={styles.fields}>
              <label>Unit<input name="unit" list="service-cost-units" required maxLength={24} placeholder="e.g. edit"/></label>
              <Amount name="amount" label="Cost per unit ($)"/>
              <label>Effective date<input name="effective" type="date" required min={today} max="2100-12-31" defaultValue={today}/></label>
            </div>
            <datalist id="service-cost-units">{["photo","image","job","edit","pack","hour","mile","visit","credit"].map(x=><option key={x} value={x}/>)}</datalist>
            <button className="admin-btn-primary">Save cost</button>
          </form>
        </>} rows={active.map(cost=>{
          const current=effective(cost,today);
          const pending=[...new Set(cost.revisions.filter(rev=>rev.date>today).map(r=>r.date))].sort();
          return {id:cost.id,name:cost.name,cents:current?.cents??null,changed:[cost.renamedAt??"",cost.revisions.at(-1)?.savedAt??""].sort().at(-1)??"",details:
          <details data-cost-row className={styles.row}>
            <summary className="admin-disclosure-summary">
              <span className="admin-disclosure-indicator" aria-hidden="true"><span className="admin-disclosure-plus">+</span><span className="admin-disclosure-minus">−</span></span>
              <strong className="admin-disclosure-label">{cost.name}</strong>
              <span className={styles.costValue}>{current?.cents!=null?money(current.cents)+" / "+cost.unit:!current&&pending.length?"Scheduled":"Cost missing"}</span>
            </summary>
            <div className={styles.expanded}>
              <RatePreview data={data} cost={cost} today={today}>
                <FormMeta version={version} intent="rate" id={cost.id}/>
                <div className={styles.fields}>
                  <Amount name="amount" label={"New cost per "+cost.unit+" ($)"} value={current?.cents}/>
                  <label>Effective date<input name="effective" type="date" required min={today} max="2100-12-31" defaultValue={today}/></label>
                </div>
              </RatePreview>
              {pending.length>0 && <p>Upcoming: {pending.map(d=>{const r=effective(cost,d);return niceDate(d)+" · "+(r?.cents==null?"Unknown":money(r.cents));}).join("; ")}. Save on the same date to replace a scheduled value.</p>}
              <details><summary>Rename cost</summary>
                <form action={saveServiceCosts} className={styles.form}>
                  <FormMeta version={version} intent="rename" id={cost.id}/>
                  <label>Cost name<input name="name" required maxLength={80} defaultValue={cost.name}/></label>
                  <p>This updates the label wherever the cost is used. The rate and its history stay the same.</p>
                  <button className="admin-btn-secondary">Save name</button>
                </form>
              </details>
              <details><summary>Rate history</summary><ul>{[...cost.revisions].reverse().map((r,i)=><li key={r.savedAt+":"+i}>{niceDate(r.date)} · {r.cents==null?"Unknown":money(r.cents)} · saved {stamp(r.savedAt)} MT</li>)}</ul></details>
              <details><summary>Archive cost</summary><form action={saveServiceCosts} className={styles.form}>
                <FormMeta version={version} intent="archive" id={cost.id}/><p>History is kept. Forecasts using this cost will flag it for review.</p>
                <label className={styles.check}><input type="checkbox" name="confirm" value="yes" required/>Archive this cost</label>
                <button className="admin-btn-secondary">Confirm archive</button>
              </form></details>
            </div>
          </details>};
        })}/> 
      {archived.length>0 && <details className={styles.panel}><summary>Archived costs ({archived.length})</summary>
        {archived.map(c=><details key={c.id} className={styles.row}><summary><strong>{c.name}</strong><span>Archived {stamp(c.archivedAt!)} MT</span></summary>
          <ul>{[...c.revisions].reverse().map((r,i)=><li key={r.savedAt+":"+i}>{niceDate(r.date)} · {r.cents==null?"Unknown":money(r.cents)}</li>)}</ul></details>)}
      </details>}
    </> : <>
      <div className={styles.metrics}>
        <div className={styles.panel}><p>Saved scenarios</p><strong>{computed.length}</strong></div>
        <div className={styles.panel}><p>Below target on known costs</p><strong>{underneath}</strong></div>
        <div className={styles.panel}><p>Missing costs</p><strong>{needsCosts}</strong></div>
      </div>
      <section className={styles.panel} aria-label="Package comparisons">
        <div className={styles.line}><div><h2>Package comparison</h2><p>Planning estimates only. Contribution is before general overhead and taxes.</p></div><Link className="admin-btn-primary" href={path+"?view=packages&edit=new&asOf="+date+"#scenario-editor"}>New scenario</Link></div>
        <form className={styles.dateForm} action={path} method="get"><input type="hidden" name="view" value="packages"/><label>Cost rates as of<input name="asOf" type="date" min="2000-01-01" max="2100-12-31" defaultValue={date} required/></label><button className="admin-btn-secondary">View rates</button></form>
        {computed.length===0 && <p>No scenarios yet. Add one per package or partner price. For Base, enter 40 photos, 2 twilights, and 1 of each included tour and reel pack, and Full Delivery if it includes the marketing kit.</p>}
        {computed.map(({s,m})=><article className={styles.scenario} key={s.id}>
          <div className={styles.line}><div><p className={styles.eyebrow}>{s.channel}</p><h3>{s.name}</h3></div><Link className="admin-btn-secondary" href={path+"?view=packages&edit="+s.id+"&asOf="+date+"#scenario-editor"}>Edit scenario</Link></div>
          <dl className={styles.figures}>
            <div><dt>Client price</dt><dd>{money(s.price)}</dd></div>
            <div><dt>Known cost</dt><dd>{money(m.known)}</dd></div>
            <div><dt>{m.margin===null?"After known costs only":"Projected contribution"}</dt><dd>{money(m.remaining)}</dd></div>
            <div><dt>Projected margin</dt><dd>{m.margin===null?"Incomplete":pct(m.margin)}</dd></div>
          </dl>
          <p>{m.room<0 ? <>{money(-m.room)} over the cost budget for a {s.target}% margin.</> : <>{money(m.room)} of room at a {s.target}% target{m.margin===null?" before missing costs":""}.</>}
          {m.targetPrice!==null && <> Target price at these assumed costs: {money(m.targetPrice)}.</>}</p>
          {m.incomplete.length>0 && <p className={styles.missing}>Missing: {m.incomplete.join(", ")}.</p>}
          <details><summary>Cost breakdown</summary><ul>{m.items.map((l,i)=><li key={i}>{l.label} · {l.quantity} × {l.unit} · {l.total===null?(l.retired?"Archived":"Unknown"):money(l.total)}</li>)}{fields.map(([k,l])=><li key={k}>{l} · {s.extras[k]===null?"Unknown":money(s.extras[k])}</li>)}</ul></details>
        </article>)}
      </section>
      {(editing||edit==="new") && <section className={styles.panel} id="scenario-editor" aria-labelledby="scenario-heading">
        <div className={styles.line}><h2 id="scenario-heading">{editing?"Edit scenario":"New scenario"}</h2><Link className="admin-btn-secondary" href={path+"?view=packages&asOf="+date}>Close</Link></div>
        {active.length===0 && <p>Add at least one active <Link href={path}>service cost</Link> to create a scenario.</p>}
        {(active.length>0 || editing) && <form key={editing?.id??"new"} className={styles.form} action={saveServiceCosts}>
          <FormMeta version={version} intent="scenario" id={editing?.id}/>
          <div className={styles.fields}>
            <label>Package / scenario name<input name="name" maxLength={80} required placeholder="e.g. Base · up to 1,999 sq ft" defaultValue={editing?.name}/></label>
            <label>Brand / channel<input name="channel" list="scenario-channels" maxLength={50} required placeholder="e.g. Helios" defaultValue={editing?.channel}/></label>
            <Amount name="price" label="Client price after discount, before tax ($)" value={editing?.price} required/>
            <label>Target margin (%)<input name="target" type="number" min="0" max="90" step="1" defaultValue={editing?.target??40} required/></label>
          </div>
          <datalist id="scenario-channels">{["Helios","RE/MAX","Kentwood"].map(n=><option key={n} value={n}/>)}</datalist>
          {data.costs.some(c=>isDelivery(c.id) && (!c.archivedAt||editing?.quantities[c.id])) && <fieldset><legend>Media delivery</legend>
            <p>Choose one option. Full Delivery includes the marketing kit. Add the separate AI reel pack below only if you pay for it on this job.</p>
            <label>Delivery option<select name="delivery" defaultValue={Object.keys(editing?.quantities??{}).find(isDelivery)??""}>
              <option value="">Not included</option>
              {data.costs.filter(c=>isDelivery(c.id)&&(!c.archivedAt||editing?.quantities[c.id])).map(c=><option key={c.id} value={c.id}>{c.name}{c.archivedAt?" (archived)":""}</option>)}
            </select></label>
          </fieldset>}
          <fieldset><legend>Services and quantities</legend><p>Leave quantity blank for anything not included. Don’t add a bundled cost twice.</p>
            <div className={styles.fields}>{data.costs.filter(c=>!isDelivery(c.id)&&(!c.archivedAt||editing?.quantities[c.id])).map(c=><label key={c.id}>{c.name} ({c.unit}{c.archivedAt?", archived":""})
              <input name={"quantity_"+c.id} type="number" min="0" max={c.archivedAt?editing?.quantities[c.id]:1000} step="1" defaultValue={editing?.quantities[c.id]} placeholder="Not included"/></label>)}</div>
          </fieldset>
          <fieldset><legend>Other direct costs</legend><p>Use $0 only if a cost really doesn’t apply. Leave unknown costs blank. Don’t enter amounts already covered by a service line.</p>
            <div className={styles.fields}>{fields.map(([k,l])=><Amount key={k} name={k} label={l+" ($)"} value={editing?.extras[k]}/>)}</div>
          </fieldset>
          <button className="admin-btn-primary">Save scenario</button>
        </form>}
        {editing && <details><summary>Remove scenario</summary><form className={styles.form} action={saveServiceCosts}><FormMeta version={version} intent="removeScenario" id={editing.id}/>
          <label className={styles.check}><input type="checkbox" name="confirm" value="yes" required/>Remove only this planning scenario</label><button className="admin-btn-secondary">Confirm removal</button></form></details>}
      </section>}
    </>}
    <p className={styles.foot}>Internal planning only. This does not change booked jobs, client prices, photographer pay, or invoices.</p>
  </section>;
}
