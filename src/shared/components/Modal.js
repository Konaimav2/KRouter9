"use client";

import PropTypes from "prop-types";
import { useRef } from "react";
import { cn } from "@/shared/utils/cn";
import { OverlayPortal, useOverlayBehavior } from "./overlays/OverlayCore.jsx";
import Icon from "./Icon";

const WIDTHS = { sm: "max-w-[480px]", md: "max-w-[640px]", lg: "max-w-[800px]" };

/** Centered modal — DESIGN.md 7.4 / 8 anatomy. */
export default function Modal({ open, onClose, title, width = "sm", children, footer, returnFocusRef, labelledBy, className }) {
  const containerRef = useRef(null);
  useOverlayBehavior({ open, onClose, containerRef, returnFocusRef });
  if (!open) return null;

  const titleId = labelledBy || "modal-title";

  return (
    <OverlayPortal>
      <div className="fixed inset-0 z-[var(--z-modal)] flex items-center justify-center p-4">
        <button type="button" aria-label="Close dialog" className="absolute inset-0 bg-[var(--overlay)]" onClick={onClose} />
        <div
          ref={containerRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={title ? titleId : undefined}
          className={cn(
            "relative flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border-strong)] bg-[var(--surface-raised)] shadow-[var(--shadow-modal)]",
            WIDTHS[width],
            className
          )}
        >
          {title ? (
            <div className="flex min-h-[60px] shrink-0 items-center justify-between gap-3 border-b border-[var(--border)] px-5">
              <h2 id={titleId} className="m-0 text-lg font-semibold text-[var(--text)]">
                {title}
              </h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="hit-target grid size-9 shrink-0 place-items-center rounded-[var(--radius-control)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
              >
                <Icon name="close" />
              </button>
            </div>
          ) : null}
          <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
          {footer ? (
            <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-[var(--border)] px-5 py-4">
              {footer}
            </div>
          ) : null}
        </div>
      </div>
    </OverlayPortal>
  );
}

Modal.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func,
  title: PropTypes.node,
  width: PropTypes.oneOf(["sm", "md", "lg"]),
  children: PropTypes.node,
  footer: PropTypes.node,
  returnFocusRef: PropTypes.object,
  labelledBy: PropTypes.string,
  className: PropTypes.string,
};

export function ConfirmModal({ open, onClose, onConfirm, title, message, confirmLabel = "Confirm", cancelLabel = "Cancel", danger = false, confirming = false, returnFocusRef }) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      returnFocusRef={returnFocusRef}
      footer={
        <>
          <button
            type="button"
            data-autofocus
            onClick={onClose}
            className="hit-target inline-flex min-h-11 items-center rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-4 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-hover)]"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={confirming}
            className={cn(
              "hit-target inline-flex min-h-11 items-center rounded-[var(--radius-control)] px-4 text-sm font-medium disabled:opacity-50",
              danger
                ? "bg-[var(--danger-fill)] text-[var(--on-danger)] hover:bg-[var(--danger-fill-hover)]"
                : "bg-[var(--accent)] text-[var(--on-accent)] hover:bg-[var(--accent-hover)]"
            )}
          >
            {confirming ? "Working..." : confirmLabel}
          </button>
        </>
      }
    >
      {danger ? (
        <div className="mb-3 flex items-center gap-2 text-[var(--danger)]">
          <Icon name="warning" size={22} />
        </div>
      ) : null}
      <p className="m-0 text-sm leading-6 text-[var(--text-muted)]">{message}</p>
    </Modal>
  );
}

ConfirmModal.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func,
  onConfirm: PropTypes.func,
  title: PropTypes.node,
  message: PropTypes.node,
  confirmLabel: PropTypes.string,
  cancelLabel: PropTypes.string,
  danger: PropTypes.bool,
  confirming: PropTypes.bool,
  returnFocusRef: PropTypes.object,
};
