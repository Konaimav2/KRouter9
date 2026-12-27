"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

const FOCUSABLE_SELECTOR = [
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[href]",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

/**
 * Shared focus-trap + Escape + body-scroll-lock behavior for Modal/Drawer/Sheet.
 * See DESIGN.md 5.4 overlay stack rules: only one owning overlay root traps
 * focus at a time; Escape closes only the topmost layer.
 */
export function useOverlayBehavior({ open, onClose, containerRef, returnFocusRef }) {
  useEffect(() => {
    if (!open) return undefined;
    const container = containerRef.current;
    if (!container) return undefined;

    const previouslyFocused = returnFocusRef?.current || document.activeElement;
    document.documentElement.classList.add("overlay-scroll-lock");

    const focusables = () =>
      Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR)).filter(
        (el) => el.getClientRects().length > 0
      );

    const frame = requestAnimationFrame(() => {
      if (!container.contains(document.activeElement)) {
        (container.querySelector("[data-autofocus]") || focusables()[0])?.focus();
      }
    });

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onClose?.();
        return;
      }
      if (event.key !== "Tab") return;
      const elements = focusables();
      if (elements.length === 0) {
        event.preventDefault();
        return;
      }
      const first = elements[0];
      const last = elements[elements.length - 1];
      if (!container.contains(document.activeElement)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown, true);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("keydown", handleKeyDown, true);
      document.documentElement.classList.remove("overlay-scroll-lock");
      requestAnimationFrame(() => previouslyFocused?.focus?.());
    };
  }, [open, onClose, containerRef, returnFocusRef]);
}

export function OverlayPortal({ children }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    // SSR-safe portal mount flag; flips exactly once per mount, not a
    // reactive cascade off other state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMounted(true);
  }, []);
  if (!mounted || typeof document === "undefined") return null;
  return createPortal(children, document.body);
}
