"use client";

import Icon from "./Icon";
import { useId, useRef } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/shared/utils/cn";
import { useOverlayLayer, usePortalMounted } from "./Modal";

// Warm Relay side sheet (DESIGN.md section 7): anchored to the logical
// inline-end, width clamp(360px, 32vw, 480px), full height, raised surface,
// border on the logical inline-start, modal shadow, scrim overlay, 240ms slide
// from inline-end (mirrored in RTL). Focus trap, Escape close, restore focus.
export default function Drawer({ isOpen, onClose, title, children, width = "md", className }) {
  const panelRef = useRef(null);
  const titleId = useId();
  const mounted = usePortalMounted();

  useOverlayLayer({ isOpen: isOpen && mounted, onClose, panelRef });

  const widths = {
    sm: "wr-drawer-panel--sm",
    md: "",
    lg: "",
    xl: "",
    full: "wr-drawer-panel--full",
  };

  if (!isOpen || !mounted) return null;

  return createPortal(
    <div className="wr-drawer-root fixed inset-0 z-[var(--z-drawer)]" data-overlay="drawer" role="presentation">
      <button
        type="button"
        tabIndex={-1}
        aria-label="Close sheet"
        className="wr-overlay-scrim absolute inset-0 bg-[var(--overlay)]"
        onClick={onClose}
      />
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        className={cn(
          "wr-drawer-panel absolute top-0 flex h-dvh flex-col overflow-hidden bg-[var(--surface-raised)] text-[var(--text)] shadow-[var(--shadow-modal)] [inset-inline-end:0] [border-inline-start:1px_solid_var(--border-strong)]",
          widths[width] || "",
          className
        )}
      >
        <div className="wr-drawer-header flex min-h-[60px] shrink-0 items-center justify-between gap-4 border-b border-[var(--border)] px-5 py-3">
          {title ? <h2 id={titleId} className="min-w-0 truncate text-lg font-semibold">{title}</h2> : <span />}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sheet"
            className="grid size-11 shrink-0 place-items-center rounded-[var(--radius-control)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
          >
            <Icon name="close" className="text-[20px]" aria-hidden="true" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-5">{children}</div>
      </div>
    </div>,
    document.body
  );
}
