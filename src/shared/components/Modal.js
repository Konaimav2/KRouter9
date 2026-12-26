"use client";

import Icon from "./Icon";
import { useEffect, useId, useRef, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/shared/utils/cn";
import Button from "./Button";

// Overlay stack (DESIGN.md 5.4): one owning overlay root at a time, Escape
// closes only the topmost layer, body scroll lock is reference-counted, and
// closing restores focus to the trigger that opened the layer.
const FOCUSABLE = 'a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex]:not([tabindex="-1"])';

const overlayStack = [];
let scrollLockCount = 0;
let previousBodyOverflow = "";

function lockDocumentScroll() {
  if (typeof document === "undefined") return;
  if (scrollLockCount === 0) {
    previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.classList.add("wr-overlay-open");
  }
  scrollLockCount += 1;
}

function unlockDocumentScroll() {
  if (typeof document === "undefined") return;
  scrollLockCount = Math.max(0, scrollLockCount - 1);
  if (scrollLockCount === 0) {
    document.body.style.overflow = previousBodyOverflow;
    document.documentElement.classList.remove("wr-overlay-open");
  }
}

function trapKey(event, container) {
  if (event.key !== "Tab" || !container) return;
  const nodes = [...container.querySelectorAll(FOCUSABLE)];
  if (!nodes.length) {
    event.preventDefault();
    container.focus?.();
    return;
  }
  const first = nodes[0];
  const last = nodes[nodes.length - 1];
  const active = document.activeElement;
  if (!container.contains(active)) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
    return;
  }
  if (event.shiftKey && active === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && active === last) {
    event.preventDefault();
    first.focus();
  }
}

/**
 * Shared overlay layer behavior for Modal and Drawer: body scroll lock with a
 * reference count, focus trap, Escape only for the topmost layer, and focus
 * restore to the trigger that opened the layer.
 */
const subscribePortalMounted = () => () => {};

/** Hydration-safe portal mount flag without a setState effect. */
export function usePortalMounted() {
  return useSyncExternalStore(subscribePortalMounted, () => true, () => false);
}

export function useOverlayLayer({ isOpen, onClose, panelRef }) {
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const layer = { panel: panelRef.current };
    overlayStack.push(layer);
    const previous = typeof document !== "undefined" ? document.activeElement : null;
    lockDocumentScroll();

    const focusPanel = () => {
      const panel = panelRef.current;
      if (!panel) return;
      const target = panel.querySelector("[data-autofocus]") || panel.querySelector(FOCUSABLE) || panel;
      target.focus?.();
    };
    const focusTimer = typeof requestAnimationFrame === "function"
      ? requestAnimationFrame(focusPanel)
      : setTimeout(focusPanel, 0);

    const onKeyDown = (event) => {
      if (event.defaultPrevented || overlayStack[overlayStack.length - 1] !== layer) return;
      if (event.key === "Escape") {
        event.preventDefault();
        closeRef.current?.();
        return;
      }
      trapKey(event, panelRef.current);
    };

    document.addEventListener("keydown", onKeyDown);
    return () => {
      if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(focusTimer);
      clearTimeout(focusTimer);
      document.removeEventListener("keydown", onKeyDown);
      const index = overlayStack.indexOf(layer);
      if (index !== -1) overlayStack.splice(index, 1);
      unlockDocumentScroll();
      if (previous && typeof previous.focus === "function" && previous.isConnected !== false) {
        previous.focus();
      }
    };
  }, [isOpen, panelRef]);
}

function operationFromTitle(title) {
  if (typeof title !== "string") return "DIALOG";
  if (/^(create|add|new)\b/i.test(title)) return "CREATE";
  if (/^(edit|manage|update)\b/i.test(title)) return "EDIT";
  if (/^(deploy|setup|install)\b/i.test(title)) return "DEPLOY";
  if (/^(confirm|delete|remove|disable|reset|rotate)\b/i.test(title)) return "CONFIRM";
  return "DIALOG";
}

// Centered modal (DESIGN.md section 7): max widths 480/640/800, 16px radius,
// raised surface, modal shadow, scrim overlay, 60px header, scrollable body,
// inline-end footer. Below 640px the panel becomes a bottom sheet.
export default function Modal({ isOpen, onClose, title, operationLabel, children, footer, size = "md", closeOnOverlay = true, className }) {
  const panelRef = useRef(null);
  const titleId = useId();
  const mounted = usePortalMounted();

  useOverlayLayer({ isOpen: isOpen && mounted, onClose, panelRef });

  const sizes = {
    sm: "max-w-[480px]",
    md: "max-w-[640px]",
    lg: "max-w-[800px]",
    xl: "max-w-[800px]",
    full: "max-w-[800px]",
  };

  if (!isOpen || !mounted) return null;
  const operation = operationLabel || operationFromTitle(title);
  const scale = sizes[size] || sizes.md;

  return createPortal(
    <div className="wr-modal-root fixed inset-0 z-[var(--z-modal)] flex items-center justify-center p-4 sm:p-6" data-overlay="modal" role="presentation">
      <button
        type="button"
        tabIndex={-1}
        aria-label="Close dialog"
        className="wr-overlay-scrim absolute inset-0 bg-[var(--overlay)]"
        onClick={closeOnOverlay ? onClose : undefined}
      />
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        className={cn(
          "wr-modal-panel relative flex max-h-[min(92dvh,calc(100dvh-2rem))] w-full flex-col overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border-strong)] bg-[var(--surface-raised)] text-[var(--text)] shadow-[var(--shadow-modal)]",
          scale,
          className
        )}
      >
        <div className="wr-modal-header flex min-h-[60px] shrink-0 items-center justify-between gap-4 border-b border-[var(--border)] px-5 py-3">
          {title ? (
            <div className="flex min-w-0 items-baseline gap-3">
              <span className="ledger-number shrink-0">{operation}</span>
              <h2 id={titleId} className="min-w-0 break-words text-lg font-semibold">{title}</h2>
            </div>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="grid size-11 shrink-0 place-items-center rounded-[var(--radius-control)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
          >
            <Icon name="close" className="text-[20px]" aria-hidden="true" />
          </button>
        </div>
        <div className="wr-modal-body min-h-0 flex-1 overflow-y-auto overscroll-contain p-5">{children}</div>
        {footer ? (
          <div className="wr-modal-footer flex shrink-0 flex-col gap-3 border-t border-[var(--border)] bg-[var(--surface-raised)] p-4 sm:flex-row sm:items-center sm:justify-end">
            {footer}
          </div>
        ) : null}
      </div>
    </div>,
    document.body
  );
}

// Destructive confirmation dialog (DESIGN.md section 7): centered modal up to
// 480px, danger icon, explicit consequence copy, Cancel as default focus and
// safe action, destructive confirm filled with --danger-fill / --on-danger.
export function ConfirmModal({ isOpen, onClose, onConfirm, title = "Confirm", message, confirmText = "Confirm", cancelText = "Cancel", variant = "danger", loading = false }) {
  const destructive = variant === "danger";
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      operationLabel="CONFIRM"
      size="sm"
      closeOnOverlay={!loading}
      footer={
        <>
          <Button data-autofocus type="button" variant="secondary" onClick={onClose} disabled={loading}>{cancelText}</Button>
          <Button
            type="button"
            variant={variant}
            onClick={onConfirm}
            loading={loading}
            className={destructive ? "border-[var(--danger-fill)] bg-[var(--danger-fill)] text-[var(--on-danger)] hover:bg-[var(--danger-fill-hover)] active:bg-[var(--danger-fill-active)]" : undefined}
          >
            {confirmText}
          </Button>
        </>
      }
    >
      <div className="flex items-start gap-3">
        {destructive ? (
          <span className="grid size-11 shrink-0 place-items-center rounded-[var(--radius-pill)] bg-[var(--danger-wash)] text-[var(--danger)]">
            <Icon name="warning" size={20} aria-hidden="true" />
          </span>
        ) : null}
        <p className="min-w-0 text-sm leading-6 text-[var(--text-muted)]">{message}</p>
      </div>
    </Modal>
  );
}
