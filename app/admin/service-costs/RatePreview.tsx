"use client";

import { useState, type ReactNode } from "react";
import { assess, cents, money, pct, validDate, type Revision, type Cost, type Register } from "@/lib/studio-service-costs";
import { saveServiceCosts } from "./actions";
import styles from "./service-costs.module.css";

export default function RatePreview({children,data,cost,today}:{children:ReactNode;data:Register;cost:Cost;today:string}) {
  const [proposal,setProposal]=useState<{date:string;value:number|null}|null>(null);
  const linked=data.scenarios.filter(s=>s.quantities[cost.id]);
  const proposed: Register | null = proposal && {...data,costs:data.costs.map(c=>c.id===cost.id ? {...c,revisions:[...c.revisions,
    {date:proposal.date,cents:proposal.value,savedAt:"",actor:""} satisfies Revision]} : c)};
  return <form action={saveServiceCosts} className={styles.form} onInput={event=>{
    const form=new FormData(event.currentTarget), date=String(form.get("effective")), value=cents(String(form.get("amount")));
    setProposal(validDate(date)&&date>=today&&value!==undefined?{date,value}:null);
  }}>
    {children}
    {proposal && proposed && linked.length>0 && <div className={styles.preview} aria-live="polite">
      <p><strong>Before saving · impact on {proposal.date}</strong></p>
      <ul>{linked.map(s=>{
        const before=assess(data,s,proposal.date), after=assess(proposed,s,proposal.date);
        const delta=after.known-before.known;
        const was=before.items.find(row=>row.id===cost.id)?.total??null;
        const will=after.items.find(row=>row.id===cost.id)?.total??null;
        const msg=will===null?"cost would be missing":was===null?money(will)+" added to known costs":delta===0?"no cost change":money(Math.abs(delta))+(delta>0?" more":" less")+" per shoot";
        return <li key={s.id}>{s.channel} / {s.name}: {msg}{after.margin===null?"; margin still incomplete":"; projected margin "+pct(after.margin)}.</li>;
      })}</ul>
    </div>}
    <button className="admin-btn-primary">Save new rate</button>
  </form>;
}
