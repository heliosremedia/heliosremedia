"use client";

import {useEffect, useRef, useState, type ReactNode} from "react";
import {costSortOptions, sortCostRegister, type CostSort, type CostSortRow} from "@/lib/studio-cost-register-order";
import styles from "./service-costs.module.css";

export default function CostRegister({rows,add,starter}:{
  rows:(CostSortRow & {details:ReactNode})[]; add:ReactNode; starter?:ReactNode;
}) {
  const [sort,setSort]=useState<CostSort>("name");
  const [announcement,setAnnouncement]=useState("");
  const list=useRef<HTMLDivElement>(null);
  const [showAdd,setShowAdd]=useState(false);
  const addPanel=useRef<HTMLDivElement>(null);
  useEffect(()=>{if(showAdd)addPanel.current?.querySelector<HTMLInputElement>("input:not([type=hidden])")?.focus();},[showAdd]);
  function setAll(open:boolean) {
    const panels=list.current?.querySelectorAll<HTMLDetailsElement>("[data-cost-row]")??[];
    panels.forEach(row=>{row.open=open;});
    setAnnouncement(open?"All cost rows expanded.":"All cost rows collapsed.");
  }
  return <section className={styles.panel} aria-label="Active service costs">
    <div className={styles.line}>
      <div><h2>Cost register</h2><p>{rows.length} active</p></div>
      {starter}
    </div>
    <div className={styles.toolbar}>
      <div className={styles.tools}>
        {rows.length>0 && <>
          <label>Sort by<select value={sort} onChange={event=>{
            const selected=costSortOptions.find(([key])=>key===event.target.value);
            if(selected){setSort(selected[0]);setAnnouncement("Sorted by "+selected[1]+".");}
          }}>
            {costSortOptions.map(([value,label])=><option value={value} key={value}>{label}</option>)}
          </select></label>
          <button type="button" className="admin-btn-secondary" aria-controls="active-service-cost-rows" onClick={()=>setAll(true)}>Expand all</button>
          <button type="button" className="admin-btn-secondary" aria-controls="active-service-cost-rows" onClick={()=>setAll(false)}>Collapse all</button>
        </>}
      </div>
      <button type="button" className="admin-btn-primary" aria-controls="new-service-cost" aria-expanded={showAdd} onClick={()=>setShowAdd(open=>!open)}>Add cost</button>
    </div>
    <div className={styles.addPanel} ref={addPanel} id="new-service-cost" hidden={!showAdd}>{add}</div>
    <p className="sr-only" aria-live="polite">{announcement}</p>
    {rows.length===0 && <p>No costs yet. Start with a custom cost or add the Helios starter list.</p>}
    <div ref={list} id="active-service-cost-rows">
      {sortCostRegister(rows,sort).map(row=><div key={row.id}>{row.details}</div>)}
    </div>
  </section>;
}
