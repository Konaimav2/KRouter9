/**
 * Notification Store — Zustand-based global toast notification system.
 * Centralized feedback for dashboard actions.
 */

import { create } from "zustand";

let idCounter = 0;

const DEFAULT_DURATIONS = {
  success: 4000,
  info: 4000,
  warning: 8000,
  error: 0,
};

export const useNotificationStore = create((set, get) => ({
  notifications: [],

  addNotification: (notification) => {
    const id = ++idCounter;
    const type = notification.type || "info";
    const defaultDuration = Object.prototype.hasOwnProperty.call(DEFAULT_DURATIONS, type)
      ? DEFAULT_DURATIONS[type]
      : DEFAULT_DURATIONS.info;
    const entry = {
      id,
      type,
      message: notification.message,
      title: notification.title || null,
      // ToastStack owns dismissal timers; duration 0 means persistent.
      duration: notification.duration ?? defaultDuration,
      dismissible: notification.dismissible ?? true,
      createdAt: Date.now(),
    };

    set((s) => ({ notifications: [...s.notifications, entry] }));

    return id;
  },

  removeNotification: (id) => {
    set((s) => ({ notifications: s.notifications.filter((n) => n.id !== id) }));
  },

  clearAll: () => set({ notifications: [] }),

  success: (message, title) => get().addNotification({ type: "success", message, title }),
  error: (message, title) => get().addNotification({ type: "error", message, title }),
  warning: (message, title) => get().addNotification({ type: "warning", message, title }),
  info: (message, title) => get().addNotification({ type: "info", message, title }),
}));
