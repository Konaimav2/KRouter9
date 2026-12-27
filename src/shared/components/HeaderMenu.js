"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Icon from "./Icon";
import { cn } from "@/shared/utils/cn";

/** Account menu: logout only (no user profile data model in this app). DESIGN.md 6.1. */
export default function HeaderMenu({ className }) {
  const [open, setOpen] = useState(false);
  const [menuPosition, setMenuPosition] = useState({ top: 56, right: 16 });
  const router = useRouter();
  const triggerRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    setMenuPosition({ top: rect.bottom + 8, left: Math.max(8, rect.right - 176) });
  }, [open]);

  const handleLogout = async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      router.push("/login");
    }
  };

  return (
    <div className={cn("relative", className)}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Account menu"
        title="Account"
        className="hit-target grid size-10 shrink-0 place-items-center rounded-[var(--radius-control)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
      >
        <Icon name="account_circle" size={22} />
      </button>
      {open && typeof document !== "undefined"
        ? createPortal(
            <>
              <button type="button" aria-hidden="true" tabIndex={-1} className="fixed inset-0 z-[var(--z-popover)]" onClick={() => setOpen(false)} />
              <div
                role="menu"
                className="fixed z-[var(--z-popover)] w-44 overflow-hidden rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface-raised)] shadow-[var(--shadow-menu)]"
                style={menuPosition}
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleLogout}
                  className="flex min-h-11 w-full items-center gap-2 px-3 text-start text-sm text-[var(--danger)] hover:bg-[var(--danger-wash)]"
                >
                  <Icon name="logout" size={18} />
                  Log out
                </button>
              </div>
            </>,
            document.body
          )
        : null}
    </div>
  );
}
