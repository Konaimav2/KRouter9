"use client";

import PropTypes from "prop-types";
import { useRef } from "react";
import { cn } from "@/shared/utils/cn";
import { OverlayPortal, useOverlayBehavior } from "./overlays/OverlayCore.jsx";
import Icon from "./Icon";

/**
 * Side sheet (desktop) / bottom sheet (mobile). DESIGN.md 7.4: anchored
 * inline-end, clamp(360px, 32vw, 480px) desktop; full-width bottom sheet,
 * max-height 92dvh, below 768px.
 */
export default function Drawer({ open, onClose, title, children, footer, returnFocusRef, className }) {
  const containerRef = useRef(null);
  useOverlayBehavior({ open, onClose, containerRef, returnFocusRef });
  if (!open) return null;

  return (
    <OverlayPortal>
      <div className="fixed inset-0 z-[var(--z-drawer)]">
        <button type="button" aria-label="Close panel" className="absolute inset-0 bg-[var(--overlay)]" onClick={onClose} />
        <div
          ref={containerRef}
          role="dialog"
          aria-modal="true"
          aria-label={typeof title === "string" ? title : "Panel"}
          className={cn(
            "absolute inset-x-0 bottom-0 flex max-h-[92dvh] flex-col rounded-t-[16px] border-t border-[var(--border-strong)] bg-[var(--surface-raised)] shadow-[var(--shadow-modal)]",
            "sm:inset-y-0 sm:inset-x-auto sm:end-0 sm:bottom-auto sm:h-[100dvh] sm:max-h-none sm:w-[clamp(360px,32vw,480px)] sm:rounded-t-none sm:border-t-0 sm:border-s sm:border-[var(--border-strong)]",
            className
          )}
        >
          {title ? (
            <div className="flex min-h-16 shrink-0 items-center justify-between gap-3 border-b border-[var(--border)] px-4">
              <h2 className="m-0 truncate text-lg font-semibold text-[var(--text)]">{title}</h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="hit-target grid size-11 shrink-0 place-items-center rounded-[var(--radius-control)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
              >
                <Icon name="close" />
              </button>
            </div>
          ) : null}
          <div className="min-h-0 flex-1 overflow-y-auto p-4">{children}</div>
          {footer ? (
            <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-[var(--border)] px-4 py-3">
              {footer}
            </div>
          ) : null}
        </div>
      </div>
    </OverlayPortal>
  );
}

Drawer.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func,
  title: PropTypes.node,
  children: PropTypes.node,
  footer: PropTypes.node,
  returnFocusRef: PropTypes.object,
  className: PropTypes.string,
};
