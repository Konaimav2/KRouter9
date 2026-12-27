"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useNotificationStore } from "@/store/notificationStore";
import { cn } from "@/shared/utils/cn";
import Icon from "./Icon";

const TONE = {
  success: { icon: "check_circle", cls: "text-[var(--success)]" },
  error: { icon: "error", cls: "text-[var(--danger)]" },
  warning: { icon: "warning", cls: "text-[var(--warning)]" },
  info: { icon: "info", cls: "text-[var(--info)]" },
};

function Toast({ notification, onDismiss }) {
  const { type, title, message, duration } = notification;
  useEffect(() => {
    if (!duration) return undefined;
    const timer = setTimeout(onDismiss, duration);
    return () => clearTimeout(timer);
  }, [duration, onDismiss]);

  const tone = TONE[type] || TONE.info;

  return (
    <div
      className="toast pointer-events-auto flex w-[min(360px,calc(100vw-2rem))] items-start gap-3 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-raised)] p-3 shadow-[var(--shadow-menu)]"
      role={type === "error" ? "alert" : "status"}
    >
      <Icon name={tone.icon} size={20} className={cn("mt-0.5 shrink-0", tone.cls)} />
      <div className="min-w-0 flex-1">
        {title ? <p className="m-0 text-sm font-semibold text-[var(--text)]">{title}</p> : null}
        <p className="m-0 text-xs leading-5 text-[var(--text-muted)]">{message}</p>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss notification"
        className="hit-target grid size-8 shrink-0 place-items-center rounded-[var(--radius-compact)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
      >
        <Icon name="close" size={16} />
      </button>
    </div>
  );
}

/** Toast stack — DESIGN.md 7.4. Container pointer-events:none, toasts auto. */
export default function ToastStack() {
  const notifications = useNotificationStore((s) => s.notifications);
  const removeNotification = useNotificationStore((s) => s.removeNotification);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    // SSR-safe portal mount flag: the server never renders this tree (no
    // document), so checking typeof document in render would itself cause a
    // server/client branch mismatch. Flip the flag once after mount instead.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMounted(true);
  }, []);

  if (!mounted || typeof document === "undefined") return null;

  return createPortal(
    <div className="toast-stack pointer-events-none fixed inset-x-0 top-[calc(var(--shell-top-offset)+12px)] z-[var(--z-toast)] flex flex-col items-center gap-2 px-4 sm:inset-x-auto sm:end-4 sm:items-end sm:bottom-auto">
      {notifications.slice(-3).map((notification) => (
        <Toast key={notification.id} notification={notification} onDismiss={() => removeNotification(notification.id)} />
      ))}
    </div>,
    document.body
  );
}
