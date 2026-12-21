"use client";
import Directory from "./Directory";
import {useSyncExternalStore,type ReactNode} from "react";
import StudioAppearanceControl from "../components/StudioAppearance";
import LogoutButton from "../components/LogoutButton";
import styles from "./calendar.module.css";

const sections={dashboard:"Dashboard",schedule:"Team schedule",coverage:"Needs attention",delivery:"Deliveries",follow:"Follow-ups",contacts:"Client Contacts"};
function subscribe(notify:()=>void){
  window.addEventListener("hashchange",notify);
  return ()=>window.removeEventListener("hashchange",notify);
}
export function useSection(){
  const hash=useSyncExternalStore(subscribe,()=>window.location.hash.slice(1),()=>"dashboard");
  return Object.hasOwn(sections,hash)?hash:"dashboard";
}
export default function Portal({name,children}:{name:string;children:ReactNode}){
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
        {Object.entries(sections).map(([key,label])=><a key={key} href={"#"+key} aria-current={section===key?"page":undefined}>{label}</a>)}
        <a href="/admin">← Studio</a>
      </nav>
      <main className="min-w-0 px-4 py-5 sm:px-8 lg:p-9">{section==="contacts"?<Directory/>:children}</main>
    </div>
  </div>;
}
