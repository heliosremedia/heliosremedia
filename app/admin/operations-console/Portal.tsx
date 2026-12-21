"use client";
import {useSyncExternalStore,type ReactNode} from "react";
import StudioAppearanceControl from "../components/StudioAppearance";
import LogoutButton from "../components/LogoutButton";
import styles from "./calendar.module.css";

const sections={dashboard:"Dashboard",schedule:"Team schedule",coverage:"Needs attention",delivery:"Deliveries",follow:"Follow-ups",contacts:"Client Contacts"};
const paths={
 dashboard:"M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
 schedule:"M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z M7 3v4 M17 3v4 M3 10h18 M8 15h3",
 coverage:"M10.3 4a2 2 0 0 1 3.4 0l8 14a2 2 0 0 1-1.7 3H4a2 2 0 0 1-1.7-3Z M12 9v5 M12 17v.1",
 delivery:"M3 7l9-5 9 5v10l-9 5-9-5Z M3 7l9 5 9-5 M12 12v10 M7.5 4.5l9 5",
 follow:"M3 11a9 9 0 1 1 2 7 M3 5v6h6 M12 7v5l3 2",
 contacts:"M3 3h16v18H3z M19 8h2 M19 16h2 M14 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0 M6 18a5 5 0 0 1 10 0",
 sla:"M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M12 7v5l3 2",
 studio:"M20 12H4 M10 6l-6 6 6 6"
};
function Icon({name}:{name:keyof typeof paths}){
 return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]}/></svg>;
}
function subscribe(notify:()=>void){
  window.addEventListener("hashchange",notify);
  return ()=>window.removeEventListener("hashchange",notify);
}
export function useSection(){
  const hash=useSyncExternalStore(subscribe,()=>window.location.hash.slice(1),()=>"dashboard");
  return Object.hasOwn(sections,hash)?hash:"dashboard";
}
export function ScheduleTitle({title}:{title:string}){
 return useSection()==="coverage"?"Needs attention":title;
}
export default function Portal({name,children,showSla}:{showSla:boolean;name:string;children:ReactNode}){
  const section=useSection();
  return <div className={styles.portal} data-section={section}>
    <header className={styles.mast}>
      <div><span className="font-helios text-lg tracking-[0.12em]">HELIOS</span>
        <div className="eyebrow text-[var(--helios-orange)]">Operations Console</div>
      </div>
      <div className={styles.tools}><span className="hidden sm:inline">{name}</span><StudioAppearanceControl/><LogoutButton/></div>
    </header>
    <div className={styles.frame}>
      <nav className={styles.rail} aria-label="Operations Console">
        {Object.entries(sections).map(([key,label])=><a key={key} href={"#"+key} aria-current={section===key?"page":undefined}><Icon name={key as keyof typeof sections}/>{label}</a>)}
        {showSla&&<a href="/admin/operations-console/sla"><Icon name="sla"/>SLA</a>}
        <a href="/admin"><Icon name="studio"/>Studio</a>
      </nav>
      <main className="min-w-0 px-4 py-5 sm:px-8 lg:p-9">{children}</main>
    </div>
  </div>;
}
