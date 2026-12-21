"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { appearanceBootstrap, StudioAppearanceContext, useStudioAppearance } from "./StudioAppearance";
import "../studio-appearance.css";

import {usePathname} from "next/navigation";
import Portal from "../operations-console/Portal";
import AdminSidebar from "./AdminSidebar";
import AdminTopbar from "./AdminTopbar";
import type { AdminSession } from "@/lib/auth/session";

export default function AdminShell({
  children,
  session,
  initialNavigationFavorites,
  businessName,
  canOpenProductionStandards = false,
  canOpenEditorialLab = false,
  canOpenOperationConsole = false,
  canOpenListingReconciliation = false,
}: Readonly<{
  children: React.ReactNode;
  session: AdminSession;
  initialNavigationFavorites: string[];
  businessName: string;
  canOpenProductionStandards?: boolean;
  canOpenEditorialLab?: boolean;
  canOpenOperationConsole?: boolean;
  canOpenListingReconciliation?: boolean;
}>) {
  const path = usePathname();
  const portal = path === "/admin/operations-console" || path === "/admin/operations-console/today";
  const appearance = useStudioAppearance();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const mobileMenuRef = useRef<HTMLButtonElement>(null);
  const [desktopHidden, setDesktopHidden] = useState(false);

  const closeSidebar = useCallback(() => {
    setSidebarOpen(false);
    window.requestAnimationFrame(() => mobileMenuRef.current?.focus({ preventScroll: true }));
  }, []);

  useEffect(() => {
    if (!sidebarOpen) return;
    const desktop = window.matchMedia("(min-width: 64rem)");
    if (desktop.matches) {
      setSidebarOpen(false);
      return;
    }
    const resetDrawerOnDesktop = (event: MediaQueryListEvent) => {
      if (event.matches) setSidebarOpen(false);
    };
    desktop.addEventListener("change", resetDrawerOnDesktop);

    const priorOverflow = document.body.style.overflow;
    const priorOverscroll = document.body.style.overscrollBehavior;
    document.body.style.overflow = "hidden";
    document.body.style.overscrollBehavior = "none";
    return () => {
      desktop.removeEventListener("change", resetDrawerOnDesktop);
      document.body.style.overflow = priorOverflow;
      document.body.style.overscrollBehavior = priorOverscroll;
    };
  }, [sidebarOpen]);

  return (
    <StudioAppearanceContext.Provider value={appearance}>
    <div data-studio-appearance={appearance} suppressHydrationWarning className="admin-form-scope min-h-screen bg-[#09090a] text-[var(--foreground)]">
      <script dangerouslySetInnerHTML={{ __html: appearanceBootstrap }} />
      {portal ? <Portal showSla={canOpenOperationConsole && session.role === "OWNER"} name={session.displayName}>{children}</Portal> : <>
      <AdminSidebar
        isOpen={sidebarOpen}
        desktopHidden={desktopHidden}
        onClose={() => setSidebarOpen(false)}
        onDismiss={closeSidebar}
        role={session.role}
        initialFavorites={initialNavigationFavorites}
        canOpenProductionStandards={canOpenProductionStandards}
        canOpenEditorialLab={canOpenEditorialLab}
        canOpenOperationConsole={canOpenOperationConsole}
        canOpenListingReconciliation={canOpenListingReconciliation}
      />

      <div inert={sidebarOpen} className={desktopHidden ? "min-w-0" : "min-w-0 lg:pl-60"}>
        <AdminTopbar desktopHidden={desktopHidden} onDesktopToggle={() => setDesktopHidden((hidden) => !hidden)} onMenuOpen={() => setSidebarOpen(true)} mobileMenuRef={mobileMenuRef} mobileMenuOpen={sidebarOpen} session={session} businessName={businessName} />

        <main className="min-h-[calc(100dvh-4rem)] min-w-0 px-4 py-5 sm:min-h-[calc(100dvh-5rem)] sm:px-8 sm:py-7 lg:px-10 lg:py-8">
          <div className="mx-auto min-w-0 max-w-[96rem]">{children}</div>
        </main>
      </div>
      </>}
    </div>
    </StudioAppearanceContext.Provider>
  );
}
