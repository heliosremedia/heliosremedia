"use client";

import { useCallback, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import styles from "./UserManager.module.css";

export type AccountMenuOption = { id: string; label: string; destructive?: boolean; choose: () => void };

export default function AccountActions({ id, name, open, setOpen, busy, options }: {
  id: string; name: string; open: boolean; setOpen: (open: boolean) => void; busy: boolean; options: AccountMenuOption[];
}) {
  const anchor = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const initialFocus = useRef<"first" | "last">("first");
  const changeOpen = useRef(setOpen);
  const menuId = `workspace-account-actions-${id}`;
  const triggerId = `${menuId}-trigger`;

  useLayoutEffect(() => { changeOpen.current = setOpen; }, [setOpen]);

  const close = useCallback((returnFocus: boolean) => {
    if (returnFocus) anchor.current?.focus({ preventScroll: true });
    changeOpen.current(false);
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    const button = anchor.current;
    const panel = menu.current;
    if (!button || !panel) return;
    const place = () => {
      const a = button.getBoundingClientRect();
      const viewport = window.visualViewport;
      const left = viewport?.offsetLeft ?? 0, top = viewport?.offsetTop ?? 0;
      const right = left + (viewport?.width ?? document.documentElement.clientWidth);
      const bottom = top + (viewport?.height ?? window.innerHeight);
      if (a.bottom < top || a.top > bottom) { close(false); return; }
      const margin = 8;
      panel.style.maxWidth = `${Math.max(0, right - left - 2 * margin)}px`;
      panel.style.maxHeight = `${Math.max(0, bottom - top - 2 * margin)}px`;
      const box = panel.getBoundingClientRect();
      const below = a.bottom + 6;
      const naturalY = below + box.height > bottom - margin && a.top - 6 - box.height >= top + margin
        ? a.top - 6 - box.height : below;
      panel.style.left = `${Math.max(left + margin, Math.min(a.right - box.width, right - box.width - margin))}px`;
      panel.style.top = `${Math.max(top + margin, Math.min(naturalY, bottom - box.height - margin))}px`;
    };
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !panel.contains(event.target) && !button.contains(event.target)) close(false);
    };
    const focusOutside = (event: FocusEvent) => {
      if (event.target instanceof Node && !panel.contains(event.target) && !button.contains(event.target)) close(false);
    };
    place();
    const items = panel.querySelectorAll<HTMLButtonElement>('[role="menuitem"]');
    items[initialFocus.current === "first" ? 0 : items.length - 1]?.focus({ preventScroll: true });
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    window.visualViewport?.addEventListener("resize", place);
    window.visualViewport?.addEventListener("scroll", place);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", focusOutside);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      window.visualViewport?.removeEventListener("resize", place);
      window.visualViewport?.removeEventListener("scroll", place);
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", focusOutside);
    };
  }, [open, close]);

  if (!options.length) return <span className={styles.noActions}>No actions</span>;
  return <>
    <button id={triggerId} ref={anchor} type="button" aria-haspopup="menu" aria-expanded={open}
      aria-controls={open ? menuId : undefined} aria-label={`Actions for ${name}`} disabled={busy}
      className={`admin-btn-secondary ${styles.actionTrigger}`}
      onClick={() => { initialFocus.current = "first"; setOpen(!open); }}
      onKeyDown={event => {
        if (event.key === "Escape" && open) { event.preventDefault(); close(true); }
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault(); initialFocus.current = event.key === "ArrowDown" ? "first" : "last"; setOpen(true);
        }
      }}>
      Actions <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
    </button>
    {open && createPortal(<div role="menu" id={menuId} ref={menu} aria-labelledby={triggerId} className={styles.actionMenu}
      onKeyDown={event => {
        if (event.key === "Escape" || event.key === "Tab") {
          if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); }
          close(true); return;
        }
        const items = Array.from(menu.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []);
        const at = items.indexOf(document.activeElement as HTMLButtonElement);
        const last = items.length - 1;
        const next = ({ ArrowDown: at === last ? 0 : at + 1, ArrowUp: at <= 0 ? last : at - 1, Home: 0, End: last } as Record<string, number>)[event.key];
        if (next !== undefined) { event.preventDefault(); items[next]?.focus({ preventScroll: true }); }
      }}>
      {options.map(option => <button key={option.id} role="menuitem" type="button" tabIndex={-1}
        data-destructive={option.destructive || undefined} className={styles.actionOption}
        onClick={() => { close(true); option.choose(); }}>{option.label}</button>)}
    </div>, document.body)}
  </>;
}
