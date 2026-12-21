"use client";
import {useSection} from "./Portal";
import {move,type Range} from "./period";
import styles from "./calendar.module.css";
export default function PlanningBar({r,home,earliest=r.now,latest=move(r.now,92)}:{r:Range;home:string;earliest?:string;latest?:string}){
  const section=useSection();
  const suffix=section==="schedule"||section==="coverage"?"#"+section:"";
  const link=(mode:string,date:string)=>home+"?period="+mode+"&date="+date+suffix;
  const anchor=r.anchor<earliest?earliest:r.anchor;
  return <nav className={styles.bar} aria-label="Schedule period">
    <div className={styles.period}>
      {["day","week","month"].map(m=><a key={m} href={link(m,anchor)} aria-current={m===r.mode?"page":undefined}>{m[0].toUpperCase()+m.slice(1)}</a>)}
    </div>
    <div className={styles.period}>
      {r.prev&&r.start>earliest?<a aria-label={"Previous "+r.mode} href={link(r.mode,r.prev<earliest?earliest:r.prev)}>←</a>:<span>←</span>}
      <strong>{r.label}</strong>
      {r.next?<a aria-label={"Next "+r.mode} href={link(r.mode,r.next)}>→</a>:<span>→</span>}
    </div>
    <form action={home+suffix} className={styles.period}>
      <a href={home+suffix}>Today</a>
      <input type="date" aria-label="Jump to day" name="date" min={earliest} max={latest} defaultValue={anchor} required/>
      <button>Go</button>
    </form>
  </nav>;
}
