import {move,type Range} from "./period";
import styles from "./calendar.module.css";
export default function PlanningBar({r,home}:{r:Range;home:string}){
  const link=(mode:string,date:string)=>home+"?period="+mode+"&date="+date;
  const anchor=r.anchor<r.now?r.now:r.anchor;
  return <nav className={styles.bar} aria-label="Schedule period">
    <div className={styles.period}>
      {["day","week","month"].map(m=><a key={m} href={link(m,anchor)} aria-current={m===r.mode?"page":undefined}>{m[0].toUpperCase()+m.slice(1)}</a>)}
    </div>
    <div className={styles.period}>
      {r.prev&&r.start>r.now?<a aria-label={"Previous "+r.mode} href={link(r.mode,r.prev<r.now?r.now:r.prev)}>←</a>:<span>←</span>}
      <strong>{r.label}</strong>
      {r.next?<a aria-label={"Next "+r.mode} href={link(r.mode,r.next)}>→</a>:<span>→</span>}
    </div>
    <form action={home} className={styles.period}>
      <a href={home}>Today</a>
      <input type="date" aria-label="Jump to day" name="date" min={r.now} max={move(r.now,92)} defaultValue={anchor} required/>
      <button>Go</button>
    </form>
  </nav>;
}
