"use client";
import { usePathname } from "next/navigation";
import LogoutButton from "./LogoutButton";
import StudioAppearanceControl, { StudioAppearanceContext, useStudioAppearance } from "./StudioAppearance";
import Portal from "../operations-console/Portal";
import "../studio-appearance.css";

export default function ViewerShell({name,children}:{name:string;children:React.ReactNode}) {
  const appearance = useStudioAppearance();
  const consolePage = usePathname() === "/admin/operations-console/today";
  return <StudioAppearanceContext.Provider value={appearance}>
    <div className="admin-form-scope min-h-screen bg-[#09090a] text-[var(--studio-appearance-ink)]" data-studio-appearance={appearance}>
      {consolePage ? <Portal showSla={false} name={name}>{children}</Portal> : <>
        <header className="relative z-10 transform-gpu flex items-center justify-between gap-3 border-b border-[var(--studio-appearance-border)] px-5 py-4 sm:px-10">
          <span className="text-sm font-semibold uppercase tracking-widest">Helios Studio</span>
          <div className="flex items-center gap-3"><span className="hidden sm:inline">{name}</span><StudioAppearanceControl/><LogoutButton/></div>
        </header>{children}
      </>}
    </div>
  </StudioAppearanceContext.Provider>;
}
