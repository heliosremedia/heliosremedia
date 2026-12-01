import Link from "next/link";
import type { RefObject } from "react";
import type { AdminSession } from "@/lib/auth/session";
import LogoutButton from "./LogoutButton";
import StudioAppearanceControl from "./StudioAppearance";

type AdminTopbarProps = {
  onMenuOpen: () => void;
  mobileMenuRef: RefObject<HTMLButtonElement | null>;
  mobileMenuOpen: boolean;
  desktopHidden: boolean;
  onDesktopToggle: () => void;
  session: AdminSession;
  businessName: string;
};

export default function AdminTopbar({
  onMenuOpen,
  mobileMenuRef,
  mobileMenuOpen,
  desktopHidden,
  onDesktopToggle,
  session,
  businessName,
}: AdminTopbarProps) {
  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-2 border-b border-white/[0.08] bg-[#09090a]/90 px-4 backdrop-blur-xl sm:h-20 sm:px-8 lg:px-10">
      <div className="flex min-w-0 items-center gap-2 sm:gap-4">
        <button
          type="button"
          aria-label={desktopHidden ? "Show sidebar" : "Hide sidebar"}
          aria-expanded={!desktopHidden}
          aria-controls="studio-navigation"
          onClick={onDesktopToggle}
          className="hidden h-10 w-10 items-center justify-center rounded-full border border-white/10 text-white/70 transition hover:border-white/20 hover:text-white lg:flex"
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-5 w-5">
            <rect x="3" y="4" width="18" height="16" rx="2" stroke="currentColor" strokeWidth="1.5" />
            <path d="M9 4v16" stroke="currentColor" strokeWidth="1.5" />
          </svg>
        </button>
        <button
          type="button"
          ref={mobileMenuRef}
          aria-label="Open navigation"
          aria-controls="studio-navigation"
          aria-expanded={mobileMenuOpen}
          onClick={onMenuOpen}
          className="flex size-11 shrink-0 items-center justify-center rounded-full border border-white/10 text-white/70 transition hover:border-white/20 hover:text-white lg:hidden"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            className="h-5 w-5"
          >
            <path
              d="M5 8h14M5 16h14"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </svg>
        </button>

        <p className="truncate text-xs font-semibold text-white/80 sm:hidden">Studio</p>

        <div className="hidden min-w-0 sm:block">
          <p className="text-[0.62rem] font-semibold uppercase tracking-[0.24em] text-white/30">
            {businessName || "Your business"}
          </p>

          <p className="mt-1 text-sm text-white/65">
            Studio workspace
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2 sm:gap-3">
        <div className="hidden text-right md:block"><p className="text-xs text-white/60">{session.displayName}</p><p className="mt-0.5 text-[0.48rem] uppercase tracking-[0.14em] text-white/25">{session.role}</p></div>
        <StudioAppearanceControl />
        <LogoutButton />
        <Link
          href="/admin/projects/new"
          className="group admin-btn-primary max-sm:h-11! max-sm:min-h-11! max-sm:px-3!"
          aria-label="New Project"
        >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          className="h-4 w-4"
        >
          <path
            d="M12 5v14M5 12h14"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>

        <span className="hidden sm:inline">New Project</span>
        <span className="sm:hidden">New</span>
        </Link>
      </div>
    </header>
  );
}
