// Shared quota helpers for the Quota page and the Usage provider limits
// panel. Pure functions, client safe. Never invents a limit: unknown values
// resolve to null and render as N/A.

import { AI_PROVIDERS, getProviderByAlias } from "@/shared/constants/providers";
import { normalizeErrorClass } from "@/shared/utils/errorClass";

export function providerDisplayName(providerId) {
  if (!providerId) return "N/A";
  const byAlias = typeof getProviderByAlias === "function" ? getProviderByAlias(providerId) : null;
  return AI_PROVIDERS?.[providerId]?.name || byAlias?.name || providerId;
}

export function connectionLabel(conn) {
  if (!conn) return "N/A";
  return (
    (typeof conn.name === "string" && conn.name.trim()) ||
    (typeof conn.displayName === "string" && conn.displayName.trim()) ||
    (typeof conn.email === "string" && conn.email.trim()) ||
    conn.id ||
    "N/A"
  );
}

export function connectionSecondary(conn) {
  if (!conn) return "";
  const name = (conn.name || "").trim();
  const email = (conn.email || "").trim();
  const displayName = (conn.displayName || "").trim();
  if (email && email !== name) return email;
  if (displayName && displayName !== name) return displayName;
  return "";
}

export function normalizeQuotas(data) {
  if (!data || typeof data !== "object") return [];
  const raw = data.quotas;
  if (Array.isArray(raw)) {
    return raw
      .filter((item) => item && typeof item === "object")
      .map((item, index) => ({ name: item.name || item.modelKey || `Limit ${index + 1}`, ...item }));
  }
  if (raw && typeof raw === "object") {
    return Object.entries(raw)
      .filter(([, item]) => item && typeof item === "object")
      .map(([key, item]) => ({ name: item.displayName || item.name || key, ...item }));
  }
  return [];
}

export function calculatePercent(used, total) {
  const u = Number(used);
  const t = Number(total);
  if (!Number.isFinite(u) || !Number.isFinite(t) || t <= 0) return null;
  return Math.max(0, Math.min(100, Math.round((u / t) * 100)));
}

export function remainingPercent(quota) {
  if (!quota || typeof quota !== "object") return null;
  if (quota.unlimited === true) return 100;
  if (typeof quota.remainingPercentage === "number" && Number.isFinite(quota.remainingPercentage)) {
    return Math.max(0, Math.min(100, Math.round(quota.remainingPercentage)));
  }
  if (typeof quota.percentage === "number" && Number.isFinite(quota.percentage)) {
    const value = quota.percentageIsUsed === true ? 100 - quota.percentage : quota.percentage;
    return Math.max(0, Math.min(100, Math.round(value)));
  }
  if (typeof quota.remaining === "number" && Number.isFinite(quota.remaining)) {
    return Math.max(0, Math.min(100, Math.round(quota.remaining)));
  }
  const usedPct = calculatePercent(quota.used, quota.total);
  return usedPct === null ? null : 100 - usedPct;
}

export function quotaTone(remaining) {
  if (remaining === null || remaining === undefined) return "neutral";
  if (remaining > 70) return "success";
  if (remaining >= 30) return "warning";
  return "danger";
}

export function quotaFillVar(tone) {
  if (tone === "success") return "var(--success)";
  if (tone === "warning") return "var(--warning)";
  if (tone === "danger") return "var(--danger)";
  return "var(--border-strong)";
}

export function quotaUsedText(quota) {
  if (!quota || typeof quota !== "object") return "N/A";
  const used = Number(quota.used);
  const total = Number(quota.total);
  const usedText = Number.isFinite(used) ? new Intl.NumberFormat().format(used) : "N/A";

  if (quota.unlimited === true) {
    return Number.isFinite(used) ? `${usedText} used, unlimited` : "Unlimited";
  }
  if (quota.isCreditBalance === true) {
    if (!Number.isFinite(total)) return "N/A";
    const currency = quota.currency ? ` ${quota.currency}` : "";
    return `Credit: ${total.toFixed(2)}${currency}`;
  }
  if (!Number.isFinite(total) || total <= 0) {
    return Number.isFinite(used) ? `${usedText} used, limit N/A` : "N/A";
  }
  const totalText = new Intl.NumberFormat().format(total);
  const unit = quota.unit ? ` ${quota.unit}` : "";
  return `${usedText} / ${totalText}${unit}`;
}

export function formatResetAt(value) {
  if (!value) return "Not recorded";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "Not recorded";
  return date.toLocaleString();
}

export function formatCountdown(ms) {
  if (!Number.isFinite(ms)) return "Not recorded";
  if (ms <= 0) return "due now";
  const totalSeconds = Math.floor(ms / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}

export function resetCountdown(resetAt, nowMs) {
  if (!resetAt) return null;
  const date = new Date(resetAt);
  if (!Number.isFinite(date.getTime())) return null;
  return formatCountdown(date.getTime() - nowMs);
}

const ERROR_STATUSES = new Set(["error", "expired", "unavailable", "refresh-invalid", "429"]);

export function connectionErrorClass(conn) {
  if (!conn || typeof conn !== "object") return null;
  const status = String(conn.testStatus || conn.status || "").toLowerCase();
  const hasError = ERROR_STATUSES.has(status) || Boolean(conn.lastError) || Number.isFinite(Number(conn.errorCode));
  if (!hasError) return null;
  return normalizeErrorClass(conn);
}

// /api/providers/client server-side sort ("expiring" ranks the soonest
// quota reset first; the default is A-Z name order). Pure request builder
// so the sort-toggle contract stays testable without mounting React.
export function fetchConnectionsPage({ page = 1, pageSize = 200, expiringFirst = false } = {}, fetchImpl = fetch) {
  const params = new URLSearchParams({
    page: String(page),
    pageSize: String(pageSize),
    sort: expiringFirst ? "expiring" : "name",
  });
  return fetchImpl(`/api/providers/client?${params.toString()}`, { cache: "no-store" });
}

// Toggling the sort always lands back on page one of the server-paginated
// list; it never leaves the viewer on a stale page from the previous order.
export function toggleExpiringSort(setPage, setExpiringFirst) {
  setPage(1);
  setExpiringFirst((prev) => !prev);
}
