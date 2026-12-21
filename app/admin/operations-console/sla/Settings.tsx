"use client";
import {useActionState,useState} from "react";
import {AdminButton} from "../../components/AdminButton";
import {defaults,services,type Rules} from "../rules";
import s from "./settings.module.css";

const titles={booking:"Booking call",photos:"Photos",video:"Video",follow:"Client follow-up",rushPhotos:"Rush photos",rushVideo:"Rush video"};
export default function Settings({rules,version,save}:{rules:Rules;version:string;save:(state:string,form:FormData)=>Promise<string>}){
 const [message,submit,pending]=useActionState(save,"");
 const [reset,setReset]=useState(false);
 const r=reset?defaults:rules;
 return <form action={submit} className={s.settings}>
  <a href="/admin/operations-console">← Operations Console</a>
  <input type="hidden" name="version" value={version}/>
  <div key={String(reset)}>
   <section>
    <h2>Service deadlines · hours</h2>
    <p>Calls start at booking. Media clocks start at the scheduled end of Time on Shoot. Client follow-up starts at final release.</p>
    <div>{services.map(k=><label key={k}>{titles[k]} (hours)<input name={k} type="number" min=".25" max="168" step=".25" defaultValue={r[k]} required/></label>)}</div>
    <p>Same-day photo orders use Rush photos. Set shorter hours here for expedited delivery.</p>
   </section>
   <section>
    <h2>Working time</h2>
    <label><input type="checkbox" name="business" defaultChecked={r.business}/> Count only working hours</label>
    <p>Leave unchecked to count every hour, including weekends and holidays. Workdays and closures apply only when checked.</p>
    <div>{["start","end"].map((k,i)=><label key={k}>{i?"Close":"Open"}<input name={k} type="time" required defaultValue={i?r.end:r.start}/></label>)}</div>
    <div>{["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].map((day,i)=><label key={day}><input type="checkbox" name="day" value={i} defaultChecked={r.days.includes(i)}/> {day}</label>)}</div>
    <label>Closed dates · YYYY-MM-DD, one per line<textarea name="holidays" rows={3} defaultValue={r.holidays.join("\n")}/></label>
   </section>
   <section>
    <h2>Priority alerts · minutes</h2>
    <div>{(["warning","grace","escalate"] as const).map((k,i)=><label key={k}>{["Warn before due","Grace after due","Escalate after overdue"][i]}<input name={k} type="number" min="0" max="10080" required defaultValue={r[k]}/></label>)}</div>
    <p>Alerts use elapsed minutes. Zero disables warnings or escalation, or marks work overdue immediately. Escalated work is highlighted in the queue. No notifications are sent.</p>
   </section>
  </div>
  <p>Saving recalculates open deadlines. Completed work and scheduled callbacks stay unchanged.</p>
  <footer><AdminButton type="submit" disabled={pending}>Save settings</AdminButton>
   <button type="button" onClick={()=>setReset(!reset)}>{reset?"Undo reset":"Load defaults"}</button>
   <span role="status">{message}</span></footer>
 </form>;
}
