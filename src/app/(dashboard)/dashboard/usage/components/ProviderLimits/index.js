"use client";

import Icon from "@/shared/components/Icon";
import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import ProviderIcon from "@/shared/components/ProviderIcon";
import QuotaTable from "./QuotaTable";
import Toggle from "@/shared/components/Toggle";
import Tooltip from "@/shared/components/Tooltip";
import {
  parseQuotaData,
  calculatePercentage,
  filterQuotasByVisibility,
  getHiddenQuotaRows,
  getQuotaVisibilityKey,
  getConnectionLabel,
  getConnectionQuotaRemaining,
  sortVisibleConnections,
  buildLoadingState,
  filterQuotaStateByConnections,
  getConnectionsEmptyMessage,
  getPageSizeLabel,
  getConnectionsPaginationSummary,
  getSafePagination,
  getSafeTotals,
  shouldResetPage,
  getPaginationPageValue,
  getProviderOptions,
  reconcileConnectionsPage,
  getQuotaCache,
  setQuotaCache,
  QUOTA_CACHE_KEY,
  REFRESH_INTERVAL_MS,
  CLAUDE_REFRESH_INTERVAL_MS,
  DEPLETED_QUOTA_THRESHOLD,
  AUTO_REFRESH_STORAGE_KEY,
  CONNECTIONS_PAGE_SIZE,
  ACCOUNT_PAGE_SIZE_OPTIONS,
  ACCOUNT_PAGE_SIZE_MAX,
  ACCOUNT_FILTER_OPTIONS,
  QUOTA_SORT_OPTIONS,
  maskEmail,
} from "./utils";
import { ConfirmModal, EditConnectionModal } from "@/shared/components";
import { USAGE_SUPPORTED_PROVIDERS, AI_PROVIDERS } from "@/shared/constants/providers";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";
import { normalizeErrorClass, errorClassLabel } from "@/shared/utils/errorClass";

// Maps the stored providerSpecificData.authMethod to a human label for Kiro.
// Values come from the Kiro connect flows: builder-id/idc (device code),
// google/github (social), imported (refresh-token paste), api_key (headless).
const KIRO_METHOD_LABELS = {
  "builder-id": "AWS Builder ID",
  idc: "IAM Identity Center",
  google: "Google",
  github: "GitHub",
  imported: "Imported Token",
  api_key: "API Key",
};

const AUTO_PING_SETTINGS_KEYS = {
  claude: "claudeAutoPing",
  codex: "codexAutoPing",
};

// Client-side ceiling so a hanging upstream can never spin the card forever;
// the error branch renders instead of the loading spinner.
const QUOTA_FETCH_TIMEOUT_MS = 30000;

const AUTO_PING_TOOLTIPS = {
  claude: "When your 5h quota runs out, auto-sends a request the moment it resets so a new window starts right away.",
  codex: "Auto-starts the next 5h Codex window after reset by sending a tiny request. Consumes a small amount of quota.",
};

export async function fetchConnectionsPage(
  { targetPage, pageSize, accountFilter, providerFilter, expiringFirst },
  fetchImpl = fetch,
) {
  const params = new URLSearchParams({
    page: String(targetPage),
    pageSize: String(pageSize),
    accountStatus: accountFilter,
    sort: expiringFirst ? "expiring" : "name",
  });

  if (providerFilter !== "all") {
    params.set("provider", providerFilter);
  }

  const response = await fetchImpl(`/api/providers/client?${params.toString()}`);
  if (!response.ok) throw new Error("Failed to fetch connections");
  return response.json();
}

export function toggleExpiringSort(setPage, setExpiringFirst) {
  setPage(1);
  setExpiringFirst((previous) => !previous);
}

// Display name for a connection's provider: the registry name, else the raw id.
function providerDisplayName(providerId) {
  return AI_PROVIDERS?.[providerId]?.name || providerId || "";
}

function kiroMethodLabel(conn) {
  const m = conn.providerSpecificData?.authMethod;
  if (m && KIRO_METHOD_LABELS[m]) return KIRO_METHOD_LABELS[m];
  return conn.authType === "api_key" ? "API Key" : "OAuth";
}

function getConnectionSecondaryLabel(connection) {
  if (connection.name?.trim() && connection.email?.trim() && connection.name.trim() !== connection.email.trim()) {
    return connection.email.trim();
  }

  if (connection.name?.trim() && connection.displayName?.trim() && connection.name.trim() !== connection.displayName.trim()) {
    return connection.displayName.trim();
  }

  return null;
}

// Region is stored for builder-id/idc/api_key flows; social and imported flows
// omit it, so fall back to the region segment of the profileArn
// (arn:aws:codewhisperer:<region>:...).
function kiroRegion(conn) {
  const r = conn.providerSpecificData?.region;
  if (r) return r;
  const arn = conn.providerSpecificData?.profileArn;
  const seg = typeof arn === "string" ? arn.split(":")[3] : "";
  return seg || "";
}

function getCodexResetCreditCount(quota) {
  const value = quota?.raw?.resetCredits?.availableCount;
  const count = typeof value === "number" ? value : Number(value);
  return Number.isFinite(count) ? Math.max(0, count) : 0;
}

function formatCreditDate(value) {
  if (!value) return "N/A";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "N/A";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatTimeRemaining(value) {
  if (!value) return "N/A";
  const diffMs = new Date(value).getTime() - Date.now();
  if (!Number.isFinite(diffMs)) return "N/A";
  if (diffMs <= 0) return "Expired";
  const totalHours = Math.ceil(diffMs / (60 * 60 * 1000));
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  return days > 0 ? `${days}d ${hours}h` : `${hours}h`;
}

export default function ProviderLimits() {
  const { copied, copy } = useCopyToClipboard();
  const [connections, setConnections] = useState([]);
  const [quotaData, setQuotaData] = useState({});
  const [loading, setLoading] = useState({});
  const [errors, setErrors] = useState({});
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [autoPingMaps, setAutoPingMaps] = useState({ claude: {}, codex: {} });
  const [lastUpdated, setLastUpdated] = useState(null);
  const [hasHydratedAutoRefresh, setHasHydratedAutoRefresh] = useState(false);
  const [refreshingAll, setRefreshingAll] = useState(false);
  const [countdown, setCountdown] = useState(60);
  const [connectionsLoading, setConnectionsLoading] = useState(true);
  const [connectionsError, setConnectionsError] = useState("");
  // Account emails censored by default (W12); eye toggle reveals them.
  const [showEmails, setShowEmails] = useState(false);
  const displayAccountText = (text) => (showEmails ? text : maskEmail(text));
  const [deletingId, setDeletingId] = useState(null);
  const [togglingId, setTogglingId] = useState(null);
  const [resettingLimitId, setResettingLimitId] = useState(null);
  const [resetConfirmState, setResetConfirmState] = useState(null);
  const [resetCreditsState, setResetCreditsState] = useState(null);
  const [showEditModal, setShowEditModal] = useState(false);
  const [selectedConnection, setSelectedConnection] = useState(null);
  const [proxyPools, setProxyPools] = useState([]);
  const [providerFilter, setProviderFilter] = useState("all");
  const [providerOptions, setProviderOptions] = useState([]);
  const [accountFilter, setAccountFilter] = useState("all");
  const [quotaSortMode, setQuotaSortMode] = useState("default");
  const [quotaVisibility, setQuotaVisibility] = useState({});
  const [expiringFirst, setExpiringFirst] = useState(false);
  const [collapsedAccounts, setCollapsedAccounts] = useState({});
  const [providerMenuOpen, setProviderMenuOpen] = useState(false);
  const [bulkToggling, setBulkToggling] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(CONNECTIONS_PAGE_SIZE);
  const [customPageSizeInput, setCustomPageSizeInput] = useState(
    String(CONNECTIONS_PAGE_SIZE),
  );
  const [pagination, setPagination] = useState({
    page: 1,
    pageSize: CONNECTIONS_PAGE_SIZE,
    total: 0,
    totalPages: 1,
  });
  const [totals, setTotals] = useState({
    eligibleConnections: 0,
    providerFilteredConnections: 0,
  });

  const intervalRef = useRef(null);
  const countdownRef = useRef(null);
  const tickCountRef = useRef(0);

  const fetchConnections = useCallback(
    async (targetPage = page) => {
      try {
        const data = await fetchConnectionsPage({
          targetPage,
          pageSize,
          accountFilter,
          providerFilter,
          expiringFirst,
        });
        const connectionList = data.connections || [];
        const nextPagination = getSafePagination(data.pagination, pageSize);
        const nextTotals = getSafeTotals(data.totals, connectionList.length);

        setConnections(connectionList);
        setProviderOptions(getProviderOptions(data.providerOptions));
        setPagination(nextPagination);
        setTotals(nextTotals);
        setPage(getPaginationPageValue(data.pagination, targetPage));
        setConnectionsError("");
        return connectionList;
      } catch (error) {
        console.error("Error fetching connections:", error);
        setConnectionsError(`Could not load connected providers: ${error.message}.`);
        setConnections([]);
        setProviderOptions([]);
        setPagination({ page: 1, pageSize, total: 0, totalPages: 1 });
        setTotals({ eligibleConnections: 0, providerFilteredConnections: 0 });
        return [];
      }
    },
    [accountFilter, expiringFirst, page, pageSize, providerFilter],
  );

  // Fetch quota for a specific connection
  const fetchQuota = useCallback(async (connectionId, provider, { force = false } = {}) => {
    setLoading((prev) => ({ ...prev, [connectionId]: true }));
    setErrors((prev) => ({ ...prev, [connectionId]: null }));
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), QUOTA_FETCH_TIMEOUT_MS);

    try {
      console.log(
        `[ProviderLimits] Fetching quota for ${provider} (${connectionId})`,
      );
      const url = `/api/usage/${connectionId}${force ? "?force=1" : ""}`;
      const response = await fetch(url, { signal: controller.signal });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        const errorMsg = errorData.error || response.statusText;

        // Handle different error types gracefully
        if (response.status === 404) {
          // Connection not found - skip silently
          console.warn(
            `[ProviderLimits] Connection not found for ${provider}, skipping`,
          );
          return;
        }

        if (response.status === 401) {
          // Auth error - show message instead of throwing
          console.warn(
            `[ProviderLimits] Auth error for ${provider}:`,
            errorMsg,
          );
          const quotaEntry = {
            quotas: [],
            message: errorMsg,
          };
          setQuotaData((prev) => ({
            ...prev,
            [connectionId]: quotaEntry,
          }));
          setQuotaCache(connectionId, quotaEntry);
          return;
        }

        throw new Error(`HTTP ${response.status}: ${errorMsg}`);
      }

      const data = await response.json();
      console.log(`[ProviderLimits] Got quota for ${provider}:`, data);

      // Parse quota data using provider-specific parser
      const parsedQuotas = parseQuotaData(provider, data);

      const quotaEntry = {
        quotas: parsedQuotas,
        plan: data.plan || null,
        message: data.message || null,
        raw: data,
      };

      setQuotaData((prev) => ({
        ...prev,
        [connectionId]: quotaEntry,
      }));
      setQuotaCache(connectionId, quotaEntry);
    } catch (error) {
      console.error(
        `[ProviderLimits] Error fetching quota for ${provider} (${connectionId}):`,
        error,
      );
      const isTimeout = error?.name === "AbortError";
      setErrors((prev) => ({
        ...prev,
        [connectionId]: isTimeout
          ? `Quota request timed out after ${QUOTA_FETCH_TIMEOUT_MS / 1000}s`
          : error.message || "Failed to fetch quota",
      }));
    } finally {
      clearTimeout(timeoutId);
      setLoading((prev) => ({ ...prev, [connectionId]: false }));
    }
  }, []);

  // Refresh quota for a specific provider
  const refreshProvider = useCallback(
    async (connectionId, provider) => {
      await fetchQuota(connectionId, provider, { force: true });
      setLastUpdated(new Date());
    },
    [fetchQuota],
  );

  const handleResetCodexLimit = useCallback(
    async (connectionId, provider) => {
      if (provider !== "codex" || resettingLimitId) return;

      setResettingLimitId(connectionId);
      setErrors((prev) => ({ ...prev, [connectionId]: null }));

      try {
        const response = await fetch(`/api/usage/${connectionId}/codex-reset-credits`, { method: "POST" });
        const result = await response.json().catch(() => ({}));

        if (!response.ok) {
          throw new Error(result.message || result.error || result.code || "Failed to reset Codex limit");
        }

        await fetchQuota(connectionId, provider);
        setLastUpdated(new Date());
      } catch (error) {
        setErrors((prev) => ({ ...prev, [connectionId]: error.message || "Failed to reset Codex limit" }));
      } finally {
        setResettingLimitId(null);
      }
    },
    [fetchQuota, resettingLimitId],
  );

  const handleViewCodexResetCredits = useCallback(async (connection) => {
    setResetCreditsState({ connection, loading: true, error: null, data: null });
    try {
      const response = await fetch(`/api/usage/${connection.id}/codex-reset-credits`, { cache: "no-store" });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(result.error || result.message || "Failed to load Codex reset credits");
      }
      const credits = Array.isArray(result.credits) ? [...result.credits] : [];
      credits.sort((a, b) => {
        const aTime = a.expiresAt ? new Date(a.expiresAt).getTime() : Number.POSITIVE_INFINITY;
        const bTime = b.expiresAt ? new Date(b.expiresAt).getTime() : Number.POSITIVE_INFINITY;
        return aTime - bTime;
      });
      setResetCreditsState({ connection, loading: false, error: null, data: { ...result, credits } });
    } catch (error) {
      setResetCreditsState({ connection, loading: false, error: error.message || "Failed to load Codex reset credits", data: null });
    }
  }, []);

  const handleDeleteConnection = useCallback(
    async (id) => {
      if (!confirm("Delete this connection?")) return;
      setDeletingId(id);
      try {
        const res = await fetch(`/api/providers/${id}`, { method: "DELETE" });
        if (res.ok) {
          setQuotaData((prev) => {
            const next = { ...prev };
            delete next[id];
            return next;
          });
          setLoading((prev) => {
            const next = { ...prev };
            delete next[id];
            return next;
          });
          setErrors((prev) => {
            const next = { ...prev };
            delete next[id];
            return next;
          });

          if (typeof window !== "undefined") {
            try {
              const cache = getQuotaCache();
              if (cache[id]) {
                delete cache[id];
                window.localStorage.setItem(
                  QUOTA_CACHE_KEY,
                  JSON.stringify(cache),
                );
              }
            } catch (e) {
              console.error("Error deleting cache entry:", e);
            }
          }

          await reconcileConnectionsPage(fetchConnections, page);
        }
      } catch (error) {
        console.error("Error deleting connection:", error);
      } finally {
        setDeletingId(null);
      }
    },
    [fetchConnections, page],
  );

  const handleToggleConnectionActive = useCallback(
    async (id, isActive) => {
      setTogglingId(id);
      try {
        const res = await fetch(`/api/providers/${id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isActive }),
        });
        if (res.ok) {
          setQuotaData((prev) => {
            const next = { ...prev };
            return next;
          });
          await reconcileConnectionsPage(fetchConnections, page);
        }
      } catch (error) {
        console.error("Error updating connection status:", error);
      } finally {
        setTogglingId(null);
      }
    },
    [fetchConnections, page],
  );

  const handleUpdateConnection = useCallback(
    async (formData) => {
      if (!selectedConnection?.id) return;
      const connectionId = selectedConnection.id;
      const provider = selectedConnection.provider;
      try {
        const res = await fetch(`/api/providers/${connectionId}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(formData),
        });
        if (res.ok) {
          await fetchConnections();
          setShowEditModal(false);
          setSelectedConnection(null);
          if (USAGE_SUPPORTED_PROVIDERS.includes(provider)) {
            await fetchQuota(connectionId, provider);
          }
        }
      } catch (error) {
        console.error("Error saving connection:", error);
      }
    },
    [selectedConnection, fetchConnections, fetchQuota],
  );

  useEffect(() => {
    let cancelled = false;
    fetch("/api/proxy-pools?isActive=true", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (!cancelled && data?.proxyPools) {
          setProxyPools(data.proxyPools);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const refreshAll = useCallback(async (force = false) => {
    if (refreshingAll) return;

    setRefreshingAll(true);
    setCountdown(60);

    // Throttle Claude: poll its quota every Nth auto-tick (manual force bypasses)
    const tick = (tickCountRef.current += 1);
    const claudeEvery = Math.round(CLAUDE_REFRESH_INTERVAL_MS / REFRESH_INTERVAL_MS);
    const shouldFetch = (conn) =>
      force || conn.provider !== "claude" || tick % claudeEvery === 0;

    try {
      const visibleConnections = await fetchConnections(page);

      setLoading(buildLoadingState(visibleConnections));
      setErrors((prev) =>
        filterQuotaStateByConnections(prev, visibleConnections),
      );
      setQuotaData((prev) =>
        filterQuotaStateByConnections(prev, visibleConnections),
      );

      await Promise.all(
        visibleConnections
          .filter(shouldFetch)
          .map((conn) => fetchQuota(conn.id, conn.provider)),
      );

      setLastUpdated(new Date());
    } catch (error) {
      console.error("Error refreshing all providers:", error);
    } finally {
      setRefreshingAll(false);
    }
  }, [refreshingAll, fetchConnections, fetchQuota, page]);

  useEffect(() => {
    const initializeData = async () => {
      setConnectionsLoading(true);
      const visibleConnections = await fetchConnections(page);
      setConnectionsLoading(false);

      // Always fetch fresh quota on mount, no cache display
      setLoading(buildLoadingState(visibleConnections));
      setErrors((prev) =>
        filterQuotaStateByConnections(prev, visibleConnections),
      );
      setQuotaData((prev) =>
        filterQuotaStateByConnections(prev, visibleConnections),
      );

      await Promise.all(
        visibleConnections.map((conn) => fetchQuota(conn.id, conn.provider)),
      );
      setLastUpdated(new Date());
    };

    initializeData();
  }, [fetchConnections, fetchQuota, page]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const stored = window.localStorage.getItem(AUTO_REFRESH_STORAGE_KEY);
    setAutoRefresh(stored === null ? true : stored === "true");
    setHasHydratedAutoRefresh(true);
  }, []);

  // Persist auto-refresh preference
  useEffect(() => {
    if (typeof window === "undefined" || !hasHydratedAutoRefresh) return;
    window.localStorage.setItem(AUTO_REFRESH_STORAGE_KEY, String(autoRefresh));
  }, [autoRefresh, hasHydratedAutoRefresh]);

  // Load auto-ping per-connection maps
  useEffect(() => {
    fetch("/api/settings", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : {}))
      .then((s) => {
        setAutoPingMaps({
          claude: s?.claudeAutoPing?.connections || {},
          codex: s?.codexAutoPing?.connections || {},
        });
        setQuotaVisibility(s?.quotaVisibility || {});
      })
      .catch(() => {});
  }, []);

  const toggleAutoPing = useCallback(async (connectionId, provider, on) => {
    const settingsKey = AUTO_PING_SETTINGS_KEYS[provider];
    if (!settingsKey) return;

    const previous = autoPingMaps;
    const nextProviderMap = { ...(autoPingMaps[provider] || {}), [connectionId]: on };
    const nextMaps = { ...autoPingMaps, [provider]: nextProviderMap };
    setAutoPingMaps(nextMaps);
    try {
      const r = await fetch("/api/settings", { cache: "no-store" });
      const s = r.ok ? await r.json() : {};
      const cfg = { ...(s[settingsKey] || {}), connections: nextProviderMap };
      await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [settingsKey]: cfg }),
      });
    } catch {
      setAutoPingMaps(previous);
    }
  }, [autoPingMaps]);

  const updateQuotaVisibility = useCallback(async (nextVisibility, previousVisibility) => {
    setQuotaVisibility(nextVisibility);
    try {
      const response = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ quotaVisibility: nextVisibility }),
      });
      if (!response.ok) throw new Error("Failed to update quota visibility");
    } catch (error) {
      console.error("Error updating quota visibility:", error);
      setQuotaVisibility(previousVisibility);
    }
  }, []);

  const handleHideQuota = useCallback((provider, quota) => {
    const key = getQuotaVisibilityKey(quota);
    if (!provider || !key) return;

    const previous = quotaVisibility;
    const providerVisibility = previous[provider] || {};
    const hidden = new Set(providerVisibility.hidden || []);
    hidden.add(key);
    if (provider === "antigravity") {
      if (key === "gemini") {
        for (const k of hidden) {
          if (k.startsWith("gemini-") && !k.includes("image")) hidden.delete(k);
        }
      } else if (key === "claude") {
        for (const k of hidden) {
          if (k.startsWith("claude-")) hidden.delete(k);
        }
      }
    }
    const next = {
      ...previous,
      [provider]: {
        ...providerVisibility,
        hidden: [...hidden],
      },
    };
    updateQuotaVisibility(next, previous);
  }, [quotaVisibility, updateQuotaVisibility]);

  const handleShowQuota = useCallback((provider, quota) => {
    const key = getQuotaVisibilityKey(quota);
    if (!provider || !key) return;

    const previous = quotaVisibility;
    const providerVisibility = previous[provider] || {};
    const hidden = new Set(providerVisibility.hidden || []);
    hidden.delete(key);
    if (provider === "antigravity") {
      if (key === "gemini") {
        for (const k of hidden) {
          if (k.startsWith("gemini-") && !k.includes("image")) hidden.delete(k);
        }
      } else if (key === "claude") {
        for (const k of hidden) {
          if (k.startsWith("claude-")) hidden.delete(k);
        }
      }
    }
    const next = {
      ...previous,
      [provider]: {
        ...providerVisibility,
        hidden: [...hidden],
      },
    };
    updateQuotaVisibility(next, previous);
  }, [quotaVisibility, updateQuotaVisibility]);

  // Auto-refresh interval
  useEffect(() => {
    if (!hasHydratedAutoRefresh || !autoRefresh) {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      if (countdownRef.current) {
        clearInterval(countdownRef.current);
        countdownRef.current = null;
      }
      return;
    }

    // Main refresh interval
    intervalRef.current = setInterval(() => {
      refreshAll();
    }, REFRESH_INTERVAL_MS);

    // Countdown interval
    countdownRef.current = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) return 60;
        return prev - 1;
      });
    }, 1000);

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
      if (countdownRef.current) clearInterval(countdownRef.current);
    };
  }, [autoRefresh, refreshAll, hasHydratedAutoRefresh]);

  // Pause auto-refresh when tab is hidden (Page Visibility API)
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.hidden) {
        if (intervalRef.current) {
          clearInterval(intervalRef.current);
          intervalRef.current = null;
        }
        if (countdownRef.current) {
          clearInterval(countdownRef.current);
          countdownRef.current = null;
        }
      } else if (autoRefresh && hasHydratedAutoRefresh) {
        // Resume auto-refresh when tab becomes visible
        intervalRef.current = setInterval(() => refreshAll(), REFRESH_INTERVAL_MS);
        countdownRef.current = setInterval(() => {
          setCountdown((prev) => (prev <= 1 ? 60 : prev - 1));
        }, 1000);
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [autoRefresh, refreshAll, hasHydratedAutoRefresh]);

  const sortedConnections = useMemo(
    () =>
      sortVisibleConnections(
        connections,
        quotaData,
        expiringFirst,
        providerFilter,
        quotaSortMode,
      ),
    [connections, quotaData, expiringFirst, providerFilter, quotaSortMode],
  );

  // Connection is depleted when any quota entry hit the threshold
  const isConnectionDepleted = (conn) => {
    const quotas = quotaData[conn.id]?.quotas;
    if (!quotas?.length) return false;
    return quotas.some((q) => {
      if (!q.total || q.total <= 0) return false;
      return calculatePercentage(q.used, q.total) <= DEPLETED_QUOTA_THRESHOLD;
    });
  };

  const bulkSetActive = useCallback(
    async (targetIds, isActive) => {
      if (!targetIds.length || bulkToggling) return;
      setBulkToggling(true);
      try {
        await Promise.all(
          targetIds.map((id) =>
            fetch(`/api/providers/${id}`, {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ isActive }),
            }),
          ),
        );
        await reconcileConnectionsPage(fetchConnections, page);
      } catch (error) {
        console.error("Error bulk toggling connections:", error);
      } finally {
        setBulkToggling(false);
      }
    },
    [bulkToggling, fetchConnections, page],
  );

  const handleDisableDepleted = () => {
    const ids = sortedConnections
      .filter((c) => (c.isActive ?? true) && isConnectionDepleted(c))
      .map((c) => c.id);
    bulkSetActive(ids, false);
  };

  const handleEnableAvailable = () => {
    const ids = sortedConnections
      .filter((c) => !(c.isActive ?? true) && !isConnectionDepleted(c))
      .map((c) => c.id);
    bulkSetActive(ids, true);
  };

  const selectedProviderLabel =
    providerFilter === "all" ? "All providers" : providerDisplayName(providerFilter);
  const hasEligibleConnections = totals.eligibleConnections > 0;
  const hasVisibleConnections = sortedConnections.length > 0;
  const emptyState = getConnectionsEmptyMessage(
    totals,
    providerFilter,
    accountFilter,
  );
  const connectionsPageSummary = getConnectionsPaginationSummary(pagination);
  const isCustomPageSize = !ACCOUNT_PAGE_SIZE_OPTIONS.includes(pageSize);
  const pageSizeLabel = getPageSizeLabel(pageSize, isCustomPageSize);

  if (!connectionsLoading && connectionsError) {
    return (
      <section className="usage-panel p-6">
        <div className="flex flex-col items-start gap-3 py-6" role="alert">
          <p className="text-sm text-[var(--danger)]">{connectionsError}</p>
          <button type="button" onClick={() => fetchConnections()} className="inline-flex min-h-[var(--touch-min)] items-center rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface-raised)] px-4 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-hover)]">
            Retry
          </button>
        </div>
      </section>
    );
  }

  if (!connectionsLoading && !hasEligibleConnections) {
    return (
      <section className="usage-panel">
        <div className="usage-empty py-12">
          <span className="usage-empty__icon" aria-hidden="true"><Icon name="cloud_off" size={22} /></span>
          <h3 className="text-lg font-semibold text-[var(--text)]">
            No Providers Connected
          </h3>
          <p className="max-w-md text-sm text-[var(--text-muted)]">
            Connect to providers with OAuth to track your API quota limits and
            usage.
          </p>
        </div>
      </section>
    );
  }

  if (!connectionsLoading && !hasVisibleConnections) {
    return (
      <section className="usage-panel">
        <div className="usage-empty py-12">
          <span className="usage-empty__icon" aria-hidden="true"><Icon name={emptyState.icon} size={22} /></span>
          <h3 className="text-lg font-semibold text-[var(--text)]">
            {emptyState.title}
          </h3>
          <p className="max-w-md text-sm text-[var(--text-muted)]">
            {emptyState.description}
          </p>
        </div>
      </section>
    );
  }

  return (
    <div className="wr-usage space-y-4">
      {/* Header Controls */}
      <div className="usage-filter-band">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <div className="relative min-w-0">
            <button
              type="button"
              onClick={() => setProviderMenuOpen((prev) => !prev)}
              className="flex h-11 items-center justify-between gap-1 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-xs text-[var(--text)] transition-colors hover:bg-[var(--surface-hover)]"
              aria-haspopup="menu"
              aria-expanded={providerMenuOpen}
              title="Filter quota providers"
            >
              <span className="flex min-w-0 items-center gap-1.5">
                {providerFilter === "all" ? (
                  <Icon name="apps" size={14} className="text-[var(--text-muted)]" />
                ) : (
                  <ProviderIcon
                    src={`/providers/${providerFilter}.png`}
                    alt={providerFilter}
                    size={18}
                    className="size-[18px] rounded-[var(--radius-compact)] object-contain"
                    fallbackText={providerFilter.slice(0, 2).toUpperCase()}
                  />
                )}
                <span className="hidden truncate lg:inline">
                  {selectedProviderLabel}
                </span>
              </span>
              <Icon name="expand_more" size={14} className="text-[var(--text-muted)]" />
            </button>

            {providerMenuOpen && (
              <>
                <button
                  type="button"
                  className="fixed inset-0 z-30 bg-transparent"
                  aria-label="Close provider filter"
                  onClick={() => setProviderMenuOpen(false)}
                />
                <div className="absolute start-0 z-[var(--z-popover)] mt-2 w-64 overflow-hidden rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface-raised)] p-1.5 shadow-[var(--shadow-menu)] sm:w-72">
                  <button
                    type="button"
                    onClick={() => {
                      if (shouldResetPage(providerFilter, "all")) {
                        setPage(1);
                      }
                      setProviderFilter("all");
                      setProviderMenuOpen(false);
                    }}
                    className={`flex min-h-[var(--touch-min)] w-full items-center gap-3 rounded-[var(--radius-control)] px-3 py-2 text-start text-sm transition-colors ${providerFilter === "all" ? "bg-[var(--accent-pill-bg)] text-[var(--accent)]" : "text-[var(--text)] hover:bg-[var(--surface-hover)]"}`}
                  >
                    <Icon name="apps" size={22} />
                    <span className="font-medium">All providers</span>
                    {providerFilter === "all" && (
                      <Icon name="check" size={20} className="ms-auto" />
                    )}
                  </button>
                  <div className="my-1 h-px bg-[var(--border-subtle)]" />
                  <div className="max-h-72 overflow-y-auto pe-1">
                    {providerOptions.map((provider) => (
                      <button
                        key={provider}
                        type="button"
                        onClick={() => {
                          if (shouldResetPage(providerFilter, provider)) {
                            setPage(1);
                          }
                          setProviderFilter(provider);
                          setProviderMenuOpen(false);
                        }}
                        className={`flex min-h-[var(--touch-min)] w-full items-center gap-3 rounded-[var(--radius-control)] px-3 py-2 text-start text-sm transition-colors ${providerFilter === provider ? "bg-[var(--accent-pill-bg)] text-[var(--accent)]" : "text-[var(--text)] hover:bg-[var(--surface-hover)]"}`}
                      >
                        <ProviderIcon
                          src={`/providers/${provider}.png`}
                          alt={provider}
                          size={24}
                          className="size-6 rounded-[var(--radius-compact)] object-contain"
                          fallbackText={provider.slice(0, 2).toUpperCase()}
                        />
                        <span className="font-medium">
                          {providerDisplayName(provider)}
                        </span>
                        {providerFilter === provider && (
                          <Icon name="check" size={20} className="ms-auto" />
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
          <select
            value={accountFilter}
            onChange={(event) => {
              const nextValue = event.target.value;
              if (shouldResetPage(accountFilter, nextValue)) {
                setPage(1);
              }
              setAccountFilter(nextValue);
            }}
            className="h-11 min-w-11 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-xs text-[var(--text)] outline-none transition-colors hover:bg-[var(--surface-hover)]"
            aria-label="Filter accounts by status"
          >
            {ACCOUNT_FILTER_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setShowEmails((v) => !v)}
            title={showEmails ? "Hide account emails" : "Show account emails"}
            aria-label={showEmails ? "Hide account emails" : "Show account emails"}
            aria-pressed={showEmails}
            className="h-11 min-w-11 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-xs text-[var(--text)] outline-none transition-colors hover:bg-[var(--surface-hover)]"
          >
            <Icon name={showEmails ? "visibility" : "visibility_off"} size={18} className="align-middle" />
          </button>

          {providerFilter === "codex" && (
            <select
              value={quotaSortMode}
              onChange={(event) => setQuotaSortMode(event.target.value)}
              className="h-11 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-xs text-[var(--text)] outline-none transition-colors hover:bg-[var(--surface-hover)]"
              aria-label="Sort Codex quotas by remaining"
            >
              {QUOTA_SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => toggleExpiringSort(setPage, setExpiringFirst)}
            aria-pressed={expiringFirst}
            className={`flex min-h-11 shrink-0 items-center gap-1 rounded-[var(--radius-control)] border px-2 text-xs transition-colors ${expiringFirst ? "border-[var(--warning)] bg-[var(--warning-pill-bg)] text-[var(--warning)]" : "border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-hover)]"}`}
            aria-label={expiringFirst ? "Expiring first: switch to A-Z account order" : "A-Z: switch to expiring account order"}
            title={expiringFirst ? "Switch to A-Z account order" : "Switch to expiring account order"}
          >
            <Icon name="hourglass_top" size={14} />
            <span>{expiringFirst ? "Expiring first" : "A-Z"}</span>
          </button>

          {/* Bulk: disable depleted */}
          <button
            type="button"
            onClick={handleDisableDepleted}
            disabled={bulkToggling}
            className="flex h-11 min-w-11 shrink-0 items-center justify-center gap-1 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--danger-pill-bg)] px-2 text-xs text-[var(--danger)] transition-colors hover:bg-[var(--danger-wash)] disabled:opacity-50"
            title="Disable connections with depleted quota on the current page"
          >
            <Icon name="block" size={14} />
            <span className="hidden sm:inline">Turn off Empty</span>
          </button>

          {/* Bulk: enable available */}
          <button
            type="button"
            onClick={handleEnableAvailable}
            disabled={bulkToggling}
            className="flex h-11 min-w-11 shrink-0 items-center justify-center gap-1 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--success-pill-bg)] px-2 text-xs text-[var(--success)] transition-colors hover:bg-[var(--success-wash)] disabled:opacity-50"
            title="Enable connections that still have quota on the current page"
          >
            <Icon name="check_circle" size={14} />
            <span className="hidden sm:inline">Turn on Available</span>
          </button>

          {/* Auto-refresh toggle */}
          <button
            onClick={() => setAutoRefresh((prev) => !prev)}
            className="flex h-11 min-w-11 shrink-0 items-center justify-center gap-1 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-xs text-[var(--text)] transition-colors hover:bg-[var(--surface-hover)]"
            title={autoRefresh ? "Disable auto-refresh" : "Enable auto-refresh"}
          >
            <Icon name={autoRefresh ? "toggle_on" : "toggle_off"} size={14} className={autoRefresh ? "text-[var(--accent)]" : "text-[var(--text-muted)]"} />
            <span className="hidden text-[var(--text)] sm:inline">
              Auto-refresh
            </span>
            {autoRefresh && (
              <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
                ({countdown}s)
              </span>
            )}
          </button>

          {/* Refresh all button */}
          <button
            type="button"
            onClick={() => refreshAll(true)}
            disabled={refreshingAll}
            className="flex h-11 min-w-11 shrink-0 items-center justify-center gap-1 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-xs text-[var(--text)] transition-colors hover:bg-[var(--surface-hover)] disabled:opacity-50"
            title="Refresh all"
          >
            <Icon name="refresh" size={14} className={refreshingAll ? "animate-spin" : ""} />
          </button>
        </div>
      </div>

      <div className="flex items-center gap-3 border-b border-[var(--border-subtle)] pb-3 text-xs text-[var(--text-muted)]"><span>Earlier reset</span><span className="ms-auto">Later or unknown reset</span></div>

      {/* Global reset runway */}
      {expiringFirst && (
        <div className="rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--accent-wash)] px-3 py-2 text-xs text-[var(--accent)]">
          Expiring-first is active. Ordering is requested from the server before this page is rendered.
        </div>
      )}

      <div className="relative space-y-3">
        {sortedConnections.map((conn) => {
          const quota = quotaData[conn.id];
          const isLoading = loading[conn.id];
          const error = errors[conn.id];

          // Use table layout for all providers
          const isInactive = conn.isActive === false;
          const isCodex = conn.provider === "codex";
          const resetCreditCount = getCodexResetCreditCount(quota);
          const isResettingLimit = resettingLimitId === conn.id;
          const rowBusy = deletingId === conn.id || togglingId === conn.id || isResettingLimit;
          const rawQuotas = quota?.quotas || [];
          const visibleQuotas = filterQuotasByVisibility(conn.provider, rawQuotas, quotaVisibility);
          const hiddenQuotaRows = getHiddenQuotaRows(conn.provider, rawQuotas, quotaVisibility);
          const noQuotaRows = visibleQuotas.filter((row) => row.total === 0 && row.unlimited !== true);
          const reportedQuotas = visibleQuotas.filter((row) => row.total !== 0 || row.unlimited === true);
          const hasNoQuotas = reportedQuotas.length === 0;
          const isCollapsed = collapsedAccounts[conn.id] === true;
          const isDepleted = rawQuotas.length > 0 && rawQuotas.every((q) => {
            if (!q.total || q.total <= 0) return false;
            return calculatePercentage(q.used, q.total) <= DEPLETED_QUOTA_THRESHOLD;
          });

          return (
            <div
              key={conn.id}
              className={`min-w-0 overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border)] shadow-[var(--shadow-panel)] ${isInactive ? "bg-[var(--surface-muted)]" : "bg-[var(--surface)]"}`}
            >
              <div className="border-b border-[var(--border-subtle)] px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-1 basis-[14rem] items-center gap-2">
                    <div className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-[var(--radius-compact)] bg-[var(--surface-muted)]">
                      <ProviderIcon
                        src={`/providers/${conn.provider}.png`}
                        alt={conn.provider}
                        size={32}
                        className="object-contain"
                        fallbackText={
                          conn.provider?.slice(0, 2).toUpperCase() || "PR"
                        }
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="break-words text-sm font-semibold text-[var(--text)] [overflow-wrap:anywhere]" title={providerDisplayName(conn.provider)}>
                        {providerDisplayName(conn.provider)}
                      </h3>
                      {getConnectionLabel(conn) ? (
                        <p className="break-words text-xs text-[var(--text-muted)] [overflow-wrap:anywhere]" title={displayAccountText(getConnectionLabel(conn))}>
                          {displayAccountText(getConnectionLabel(conn))}
                        </p>
                      ) : null}
                      {getConnectionSecondaryLabel(conn) ? (
                        <p className="break-words text-xs text-[var(--text-muted)] [overflow-wrap:anywhere]" title={displayAccountText(getConnectionSecondaryLabel(conn))}>
                          {displayAccountText(getConnectionSecondaryLabel(conn))}
                        </p>
                      ) : null}
                      {conn.provider === "kiro" && (
                        <div className="mt-1 flex flex-wrap items-center gap-1">
                          <span className="usage-pill usage-pill--accent">
                            {kiroMethodLabel(conn)}
                          </span>
                          {kiroRegion(conn) && (
                            <span className="usage-pill usage-pill--info">
                              {kiroRegion(conn)}
                            </span>
                          )}
                          <span
                            className={`usage-pill ${
                              isInactive
                                ? "usage-pill--neutral"
                                : conn.testStatus === "active" || conn.testStatus === "success"
                                  ? "usage-pill--success"
                                  : conn.testStatus === "refresh-invalid"
                                    ? "usage-pill--warning"
                                    : conn.testStatus === "error" || conn.testStatus === "expired" || conn.testStatus === "unavailable"
                                      ? "usage-pill--danger"
                                      : "usage-pill--neutral"
                            }`}
                            title={conn.lastError ? `${errorClassLabel(normalizeErrorClass(conn))}: ${conn.lastError}` : undefined}
                          >
                            {isInactive ? "disabled" : conn.testStatus === "refresh-invalid" ? "Refresh invalid" : conn.testStatus || "unknown"}
                          </span>
                          {conn.providerSpecificData?.profileArn && (
                            <button
                              type="button"
                              onClick={() => copy(conn.providerSpecificData.profileArn, conn.id)}
                              title={conn.providerSpecificData.profileArn}
                              className="hit-target inline-flex max-w-full items-center gap-1 rounded-[var(--radius-pill)] border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-0.5 text-xs text-[var(--text-muted)] transition-colors hover:text-[var(--accent)]"
                            >
                              <Icon name={copied === conn.id ? "check" : "content_copy"} size={12} />
                              <code className="truncate font-mono">
                                {conn.providerSpecificData.profileArn}
                              </code>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1">
                    <button
                      type="button"
                      aria-label={isCollapsed ? "Expand quota details" : "Collapse quota details"}
                      aria-expanded={!isCollapsed}
                      aria-controls={`quota-body-${conn.id}`}
                      onClick={() => setCollapsedAccounts((current) => ({ ...current, [conn.id]: !isCollapsed }))}
                      className="flex size-11 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
                    >
                      <Icon name={isCollapsed ? "expand_more" : "expand_less"} size={18} />
                    </button>
                    {isCodex && (
                      <>
                        <Tooltip
                          text={
                            resetCreditCount > 0
                              ? `Use one Codex reset credit. Available: ${resetCreditCount}`
                              : "No Codex reset credits available"
                          }
                        >
                          <button
                            type="button"
                            onClick={() => setResetConfirmState({ connection: conn, resetCreditCount })}
                            disabled={resetCreditCount <= 0 || isLoading || rowBusy}
                            aria-label={
                              resetCreditCount > 0
                                ? `Use one Codex reset credit. ${resetCreditCount} available.`
                                : "No Codex reset credits available"
                            }
                            className={`flex h-11 min-w-11 items-center justify-center gap-1 rounded-[var(--radius-control)] border px-2 text-[11px] font-medium tabular-nums transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                              resetCreditCount > 0
                                ? "border-[var(--border-strong)] bg-[var(--accent-pill-bg)] text-[var(--accent)] hover:bg-[var(--accent-wash)]"
                                : "border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]"
                            }`}
                          >
                            <Icon name={isResettingLimit ? "progress_activity" : "restart_alt"} size={15} className={isResettingLimit ? "animate-spin" : ""} />
                            <span>{resetCreditCount}</span>
                          </button>
                        </Tooltip>
                        <Tooltip text="View Codex reset credit expiry">
                          <button
                            type="button"
                            onClick={() => handleViewCodexResetCredits(conn)}
                            disabled={isLoading || rowBusy}
                            aria-label="View Codex reset credit expiry"
                            className="flex size-11 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <Icon name="schedule" size={17} />
                          </button>
                        </Tooltip>
                      </>
                    )}
                    {AUTO_PING_SETTINGS_KEYS[conn.provider] && conn.authType === "oauth" && (
                      <Tooltip text={AUTO_PING_TOOLTIPS[conn.provider]}>
                        <button
                          type="button"
                          onClick={() => toggleAutoPing(conn.id, conn.provider, !(autoPingMaps[conn.provider]?.[conn.id] === true))}
                          aria-label="Toggle auto-ping"
                          className={`flex size-11 items-center justify-center rounded-[var(--radius-control)] transition-colors hover:bg-[var(--surface-hover)] ${autoPingMaps[conn.provider]?.[conn.id] === true ? "text-[var(--accent)]" : "text-[var(--text-muted)]"}`}
                        >
                          <Icon name="bolt" size={18} />
                        </button>
                      </Tooltip>
                    )}
                    <Tooltip text="Refresh quota">
                      <button
                        type="button"
                        onClick={() => refreshProvider(conn.id, conn.provider)}
                        disabled={isLoading || rowBusy}
                        aria-label="Refresh quota"
                        className="flex size-11 items-center justify-center rounded-[var(--radius-control)] transition-colors hover:bg-[var(--surface-hover)] disabled:opacity-50"
                      >
                        <Icon name="refresh" size={18} className={`text-[var(--text-muted)] ${isLoading ? "animate-spin" : ""}`} />
                      </button>
                    </Tooltip>
                    <Tooltip text="Edit connection">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedConnection(conn);
                          setShowEditModal(true);
                        }}
                        disabled={rowBusy}
                        aria-label="Edit connection"
                        className="flex size-11 items-center justify-center rounded-[var(--radius-control)] text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--accent)] disabled:opacity-50"
                      >
                        <Icon name="edit" size={18} />
                      </button>
                    </Tooltip>
                    <Tooltip text="Delete connection">
                      <button
                        type="button"
                        onClick={() => handleDeleteConnection(conn.id)}
                        disabled={rowBusy}
                        aria-label="Delete connection"
                        className="flex size-11 items-center justify-center rounded-[var(--radius-control)] text-[var(--danger)] transition-colors hover:bg-[var(--danger-wash)] disabled:opacity-50"
                      >
                        <Icon name="delete" size={18} />
                      </button>
                    </Tooltip>
                    <div
                      className="inline-flex items-center ps-0.5"
                      title={
                        (conn.isActive ?? true)
                          ? "Disable connection"
                          : "Enable connection"
                      }
                    >
                      <Toggle
                        size="sm"
                        ariaLabel={`${(conn.isActive ?? true) ? "Disable" : "Enable"} ${conn.name || conn.email || "connection"}`}
                        checked={conn.isActive ?? true}
                        disabled={rowBusy}
                        onChange={(nextActive) =>
                          handleToggleConnectionActive(conn.id, nextActive)
                        }
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div id={`quota-body-${conn.id}`} hidden={isCollapsed} className="px-4 py-3">
                {!isCollapsed && <>
                {isLoading ? (
                  <div role="status" className="py-5 text-center text-[var(--text-muted)]">
                    <Icon name="progress_activity" size={28} className="animate-spin" />
                    <span className="sr-only">Loading quota</span>
                  </div>
                ) : error ? (
                  <div className="py-5 text-center">
                    <Icon name="error" size={28} className="text-[var(--danger)]" />
                    <p className="mt-1.5 line-clamp-3 break-words text-xs text-[var(--text-muted)]" title={error}>{error}</p>
                  </div>
                ) : quota?.message && hasNoQuotas ? (
                  <div className="py-5 text-center">
                    <p className="line-clamp-3 break-words text-xs text-[var(--text-muted)]" title={quota.message}>{quota.message}</p>
                  </div>
                ) : hasNoQuotas ? (
                  <div className="py-5 text-center">
                    <Icon name="data_usage" size={28} className="text-[var(--text-muted)]" />
                    <p className="mt-1.5 text-xs text-[var(--text-muted)]">No quota reported by this provider</p>
                  </div>
                ) : (
                  <>
                    {isDepleted && (
                      <div className="mb-2 rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-pill-bg)] px-2 py-1 text-center text-xs font-medium text-[var(--danger)]">
                        Quota depleted. Resets at the time shown below
                      </div>
                    )}
                    {noQuotaRows.map((row) => <p key={getQuotaVisibilityKey(row) || row.name} className="break-words px-1 py-2 text-xs text-[var(--text-muted)]">{row.name}: No quota reported by this provider</p>)}
                    <QuotaTable
                      quotas={reportedQuotas}
                      compact
                      sortMode="default"
                      showSortLabel={
                        conn.provider === "codex" && quotaSortMode !== "default"
                      }
                      onHideQuota={(quotaRow) => handleHideQuota(conn.provider, quotaRow)}
                    />
                  </>
                )}
                {quota?.message && !hasNoQuotas && !error && !isLoading && (
                  <p className="mt-2 px-1 text-xs leading-relaxed text-[var(--text-muted)]">
                    {quota.message}
                  </p>
                )}
                {hiddenQuotaRows.length > 0 && (
                  <div className="mt-2 flex min-w-0 items-center gap-1 border-t border-[var(--border-subtle)] pt-2 text-xs text-[var(--text-muted)]">
                    <Icon name="visibility_off" size={14} className="shrink-0" />
                    <span className="shrink-0">Hidden:</span>
                    <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto whitespace-nowrap pb-2">
                      {hiddenQuotaRows.map((quotaRow) => (
                        <button
                          key={getQuotaVisibilityKey(quotaRow)}
                          type="button"
                          onClick={() => handleShowQuota(conn.provider, quotaRow)}
                          className="hit-target shrink-0 rounded-[var(--radius-pill)] border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
                          title="Show this quota row"
                        >
                          {quotaRow.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                </>}
              </div>
            </div>
          );
        })}
      </div>

      <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2 shadow-[var(--shadow-panel)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-[var(--text-muted)]">{connectionsPageSummary}</span>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={isCustomPageSize ? "custom" : String(pageSize)}
                onChange={(event) => {
                  const nextValue = event.target.value;
                  if (nextValue === "custom") return;
                  const nextPageSize = Number.parseInt(nextValue, 10);
                  if (Number.isFinite(nextPageSize)) {
                    setPage(1);
                    setPageSize(nextPageSize);
                    setCustomPageSizeInput(String(nextPageSize));
                  }
                }}
                className="h-11 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-xs text-[var(--text)] outline-none transition-colors hover:bg-[var(--surface-hover)]"
                aria-label="Accounts per page"
              >
                {ACCOUNT_PAGE_SIZE_OPTIONS.map((option) => (
                  <option key={option} value={String(option)}>
                    {option} / page
                  </option>
                ))}
                <option value="custom">Custom</option>
              </select>
              <input
                type="number"
                min="1"
                max={String(ACCOUNT_PAGE_SIZE_MAX)}
                inputMode="numeric"
                value={customPageSizeInput}
                onChange={(event) => setCustomPageSizeInput(event.target.value)}
                onBlur={() => {
                  const parsedValue = Number.parseInt(customPageSizeInput, 10);
                  if (!Number.isFinite(parsedValue)) {
                    setCustomPageSizeInput(String(pageSize));
                    return;
                  }
                  const nextPageSize = Math.min(ACCOUNT_PAGE_SIZE_MAX, Math.max(1, parsedValue));
                  setPage(1);
                  setPageSize(nextPageSize);
                  setCustomPageSizeInput(String(nextPageSize));
                }}
                onKeyDown={(event) => {
                  if (event.key !== "Enter") return;
                  const parsedValue = Number.parseInt(customPageSizeInput, 10);
                  if (!Number.isFinite(parsedValue)) {
                    setCustomPageSizeInput(String(pageSize));
                    return;
                  }
                  const nextPageSize = Math.min(ACCOUNT_PAGE_SIZE_MAX, Math.max(1, parsedValue));
                  setPage(1);
                  setPageSize(nextPageSize);
                  setCustomPageSizeInput(String(nextPageSize));
                }}
                className="h-11 w-20 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-xs text-[var(--text)] outline-none transition-colors hover:bg-[var(--surface-hover)]"
                aria-label="Custom accounts per page"
                placeholder="Custom"
              />
              <span className="text-xs text-[var(--text-muted)]">Page {pagination.page} / {pagination.totalPages}</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPage(1)}
                disabled={
                  pagination.page <= 1 || connectionsLoading || refreshingAll
                }
                className="flex h-11 shrink-0 items-center rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-xs text-[var(--text)] transition-colors hover:bg-[var(--surface-hover)] disabled:cursor-not-allowed disabled:opacity-40"
              >
                First Page
              </button>
              <button
                type="button"
                onClick={() =>
                  setPage((currentPage) => Math.max(1, currentPage - 1))
                }
                disabled={
                  pagination.page <= 1 || connectionsLoading || refreshingAll
                }
                className="flex size-11 shrink-0 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text)] transition-colors hover:bg-[var(--surface-hover)] disabled:cursor-not-allowed disabled:opacity-40"
                aria-label="Previous accounts page"
              >
                <Icon name="chevron_left" size={16} />
              </button>
              <button
                type="button"
                onClick={() =>
                  setPage((currentPage) =>
                    Math.min(pagination.totalPages, currentPage + 1),
                  )
                }
                disabled={
                  pagination.page >= pagination.totalPages ||
                  connectionsLoading ||
                  refreshingAll
                }
                className="flex size-11 shrink-0 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text)] transition-colors hover:bg-[var(--surface-hover)] disabled:cursor-not-allowed disabled:opacity-40"
                aria-label="Next accounts page"
              >
                <Icon name="chevron_right" size={16} />
              </button>
              <button
                type="button"
                onClick={() => setPage(pagination.totalPages)}
                disabled={
                  pagination.page >= pagination.totalPages ||
                  connectionsLoading ||
                  refreshingAll
                }
                className="flex h-11 shrink-0 items-center rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-xs text-[var(--text)] transition-colors hover:bg-[var(--surface-hover)] disabled:cursor-not-allowed disabled:opacity-40"
              >
                Last Page
              </button>
            </div>
          </div>
        </div>

      <ConfirmModal
        isOpen={Boolean(resetConfirmState)}
        onClose={() => {
          if (!resettingLimitId) setResetConfirmState(null);
        }}
        onConfirm={async () => {
          const connection = resetConfirmState?.connection;
          if (!connection) return;
          await handleResetCodexLimit(connection.id, connection.provider);
          setResetConfirmState(null);
        }}
        title="Reset Codex limit?"
        message={`Use 1 Codex reset credit for ${getConnectionLabel(resetConfirmState?.connection || {}) || "this account"}. This cannot be undone. Remaining credits: ${resetConfirmState?.resetCreditCount ?? 0}.`}
        confirmText="Reset limit"
        cancelText="Cancel"
        variant="danger"
        loading={Boolean(resettingLimitId)}
      />

      {resetCreditsState && (
        <div className="fixed inset-0 z-[var(--z-modal)] flex items-center justify-center bg-[var(--overlay)] p-4">
          <div className="w-full max-w-2xl overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border-strong)] bg-[var(--surface-raised)] shadow-[var(--shadow-modal)]">
            <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--surface-muted)] px-4 py-3">
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-[var(--text)]">Codex Reset Credit Expiry</h3>
                <p className="mt-0.5 truncate text-xs text-[var(--text-muted)]">
                  {getConnectionLabel(resetCreditsState.connection) || "Codex account"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setResetCreditsState(null)}
                className="flex size-11 items-center justify-center rounded-[var(--radius-control)] text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
                aria-label="Close reset credit expiry modal"
              >
                <Icon name="close" size={18} />
              </button>
            </div>

            <div className="max-h-[70vh] overflow-auto bg-[var(--surface-raised)] p-4">
              {resetCreditsState.loading ? (
                <div role="status" className="flex items-center justify-center gap-2 py-10 text-sm text-[var(--text-muted)]">
                  <Icon name="progress_activity" size={20} className="animate-spin" />
                  Loading reset credits...
                </div>
              ) : resetCreditsState.error ? (
                <div role="alert" className="rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-pill-bg)] px-3 py-2 text-sm text-[var(--danger)]">
                  {resetCreditsState.error}
                </div>
              ) : resetCreditsState.data?.credits?.length ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-xs text-[var(--text-muted)]">
                    <span>{resetCreditsState.data.credits.length} reset credit{resetCreditsState.data.credits.length === 1 ? "" : "s"}</span>
                    <span>{resetCreditsState.data.availableCount ?? 0} available</span>
                  </div>
                  <div className="usage-table-scroll rounded-[var(--radius-control)] border border-[var(--border)]">
                    <table className="usage-data-table usage-table w-full min-w-[560px] text-start">
                      <thead className="text-[var(--text-muted)]">
                        <tr>
                          <th scope="col" className="px-3 py-2 text-start">Status</th>
                          <th scope="col" className="px-3 py-2 text-start">Granted At</th>
                          <th scope="col" className="px-3 py-2 text-start">Expires At</th>
                          <th scope="col" className="px-3 py-2 text-start">Remaining</th>
                        </tr>
                      </thead>
                      <tbody>
                        {resetCreditsState.data.credits.map((credit, index) => (
                          <tr key={`${credit.status}-${credit.expiresAt || index}`} className="border-t border-[var(--border-subtle)]">
                            <td className="px-3 py-2">
                              <span className="usage-pill usage-pill--accent">
                                {credit.status || "unknown"}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-[var(--text-muted)]">{formatCreditDate(credit.grantedAt)}</td>
                            <td className="px-3 py-2 text-[var(--text)]">{formatCreditDate(credit.expiresAt)}</td>
                            <td className="px-3 py-2 font-medium text-[var(--text)]">{formatTimeRemaining(credit.expiresAt)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-8 text-center text-sm text-[var(--text-muted)]">
                  No reset credit details returned for this account.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <EditConnectionModal
        isOpen={showEditModal}
        connection={selectedConnection}
        proxyPools={proxyPools}
        onSave={handleUpdateConnection}
        onClose={() => {
          setShowEditModal(false);
          setSelectedConnection(null);
        }}
      />
    </div>
  );
}
