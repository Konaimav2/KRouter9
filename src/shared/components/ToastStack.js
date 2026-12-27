"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import Icon from "./Icon";

const MAX_TOASTS = 3;

const TOAST_TYPES = {
  success: { icon: "check_circle", duration: 4000 },
  info: { icon: "info", duration: 4000 },
  warning: { icon: "warning", duration: 8000 },
  error: { icon: "error", duration: 0 },
};

function ToastItem({ notification, onDismiss }) {
  const type = TOAST_TYPES[notification.type] ? notification.type : "info";
  const { icon, duration: fallbackDuration } = TOAST_TYPES[type];
  const duration = notification.duration == null ? fallbackDuration : notification.duration;
  const { id, title, message, dismissible = true } = notification;

  useEffect(() => {
    if (!duration || duration <= 0) return undefined;
    const timer = setTimeout(() => onDismiss?.(id), duration);
    return () => clearTimeout(timer);
  }, [duration, id, onDismiss]);

  return (
    <div className={`toast toast--${type}`} data-type={type} role="group" aria-label={title || message || "Notification"}>
      <Icon name={icon} size={18} className="toast__icon" aria-hidden="true" />
      <div className="toast__body">
        {title ? <p className="toast__title">{title}</p> : null}
        {message ? <p className="toast__message">{message}</p> : null}
      </div>
      {dismissible ? (
        <button
          type="button"
          className="toast__dismiss"
          onClick={() => onDismiss?.(id)}
          aria-label="Dismiss notification"
        >
          <Icon name="close" size={18} aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}


export default function ToastStack({ notifications = [], onDismiss }) {
  if (typeof document === "undefined") return null;
  const visible = notifications.slice(-MAX_TOASTS);
  if (!visible.length) return null;

  return createPortal(
    <div className="toast-stack" role="region" aria-label="Notifications" aria-live="polite">
      {visible.map((notification) => (
        <ToastItem key={notification.id} notification={notification} onDismiss={onDismiss} />
      ))}
    </div>,
    document.body
  );
}

