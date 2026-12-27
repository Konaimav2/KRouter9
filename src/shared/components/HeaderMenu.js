"use client";

import Icon from "@/shared/components/Icon";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import PropTypes from "prop-types";

const MENU_WIDTH = 192;
const VIEWPORT_GAP = 8;

function computePosition(trigger) {
  const rect = trigger.getBoundingClientRect();
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const rtl =
    typeof document !== "undefined" &&
    getComputedStyle(document.documentElement).direction === "rtl";
  const top = Math.min(rect.bottom + VIEWPORT_GAP, Math.max(VIEWPORT_GAP, viewportHeight - 56));
  const maxInline = Math.max(VIEWPORT_GAP, viewportWidth - MENU_WIDTH - VIEWPORT_GAP);
  if (rtl) {
    return { top, left: Math.min(Math.max(VIEWPORT_GAP, rect.left), maxInline) };
  }
  return {
    top,
    right: Math.min(Math.max(VIEWPORT_GAP, viewportWidth - rect.right), maxInline),
  };
}

export default function HeaderMenu({ onLogout }) {
  const [isOpen, setIsOpen] = useState(false);
  const [position, setPosition] = useState(null);
  const menuRef = useRef(null);
  const triggerRef = useRef(null);
  const menuId = useId();

  const close = useCallback((restoreFocus = false) => {
    setIsOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  }, []);

  const toggle = () => {
    if (isOpen) {
      close();
      return;
    }
    if (triggerRef.current) setPosition(computePosition(triggerRef.current));
    setIsOpen(true);
  };

  useEffect(() => {
    if (!isOpen) return undefined;
    const onPointerDown = (event) => {
      if (menuRef.current?.contains(event.target)) return;
      if (triggerRef.current?.contains(event.target)) return;
      setIsOpen(false);
    };
    const onKeyDown = (event) => {
      if (event.key !== "Escape") return;
      setIsOpen(false);
      triggerRef.current?.focus();
    };
    const updatePosition = () => {
      if (triggerRef.current) setPosition(computePosition(triggerRef.current));
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [isOpen]);

  const menu =
    isOpen && position && typeof document !== "undefined"
      ? createPortal(
          <div
            ref={menuRef}
            id={menuId}
            role="menu"
            aria-label="Account menu"
            style={{
              position: "fixed",
              top: position.top,
              ...(position.left !== undefined ? { left: position.left } : { right: position.right }),
            }}
            className="wr-menu z-[var(--z-popover)] w-48 overflow-hidden rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface-raised)] py-1 shadow-[var(--shadow-menu)]"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setIsOpen(false);
                onLogout();
              }}
              className="flex min-h-11 w-full items-center gap-2 px-3 text-start text-sm text-[var(--danger)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--danger-wash)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--focus-ring-color)]"
            >
              <Icon name="logout" className="text-[18px]" />
              <span>Log out</span>
            </button>
          </div>,
          document.body
        )
      : null;

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={toggle}
        className="ribbon-icon-action wr-icon-btn"
        aria-label="Account menu"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-controls={isOpen ? menuId : undefined}
      >
        <Icon name="account_circle" size={20} />
      </button>
      {menu}
    </div>
  );
}

HeaderMenu.propTypes = { onLogout: PropTypes.func.isRequired };
