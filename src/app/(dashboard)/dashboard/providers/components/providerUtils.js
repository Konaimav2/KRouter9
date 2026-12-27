import {
  OAUTH_PROVIDERS,
  FREE_PROVIDERS,
  FREE_TIER_PROVIDERS,
  APIKEY_PROVIDERS,
} from "@/shared/constants/providers";

export function getEffectiveStatus(conn) {
  if (!conn) return "";
  const now = Date.now();
  const hasCooldown = Object.entries(conn).some(
    ([key, value]) =>
      key.startsWith("modelLock_") && value && new Date(value).getTime() > now
  );
  return conn.testStatus === "unavailable" && !hasCooldown ? "active" : conn.testStatus;
}

export function isErrorStatus(conn) {
  return ["error", "expired", "unavailable", "refresh-invalid"].includes(getEffectiveStatus(conn));
}

export function getConnectionStatusInfo(conn) {
  if (!conn) return { tone: "neutral", label: "N/A" };
  if (conn.isActive === false) return { tone: "neutral", label: "Paused" };
  const status = getEffectiveStatus(conn);
  if (status === "active" || status === "success") return { tone: "success", label: "Ready" };
  if (isErrorStatus(conn)) return { tone: "danger", label: "Error" };
  if (status === "testing") return { tone: "warning", label: "Testing" };
  return { tone: "neutral", label: "Not tested" };
}

export function providerCounts(providerId, connections) {
  const rows = (connections || []).filter((conn) => conn.provider === providerId);
  const active = rows.filter((conn) => conn.isActive !== false);
  const connected = active.filter((conn) => ["active", "success"].includes(getEffectiveStatus(conn))).length;
  const error = active.filter(isErrorStatus).length;
  const total = rows.length;
  const allDisabled = total > 0 && rows.every((conn) => conn.isActive === false);
  return { rows, total, active: active.length, connected, error, allDisabled };
}

export function formatTimestamp(value) {
  if (!value) return "Not recorded";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not recorded";
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Registered, non-hidden LLM providers: the lanes the Providers page lists. */
export function getRegisteredLlmProviders() {
  const seen = new Map();
  const addList = (source) => {
    for (const [id, info] of Object.entries(source || {})) {
      if (!info || info.hidden) continue;
      const kinds = info.serviceKinds ?? ["llm"];
      if (!kinds.includes("llm")) continue;
      if (!seen.has(id)) seen.set(id, { ...info, id });
    }
  };
  addList(OAUTH_PROVIDERS);
  addList(FREE_PROVIDERS);
  addList(FREE_TIER_PROVIDERS);
  addList(APIKEY_PROVIDERS);
  return [...seen.values()].sort((a, b) => (a.name || a.id).localeCompare(b.name || b.id));
}
