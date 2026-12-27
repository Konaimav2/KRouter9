"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  PageHeader,
  DashboardPage,
  Panel,
  PanelBody,
  Button,
  Select,
  ConfirmModal,
  LoadFailedState,
  Loading,
  Icon,
  cn,
} from "@/shared/components";
import { ERROR_CLASSES, errorClassLabel } from "@/shared/utils/errorClass";
import { useNotificationStore } from "@/store/notificationStore";
import { providerDisplayName, connectionLabel, connectionErrorClass, fetchConnectionsPage, toggleExpiringSort } from "../quotaUtils";
import QuotaCard from "./QuotaCard";
import EditAccountDrawer from "./EditAccountDrawer";

const AUTO_PING_KEYS = { claude: "claudeAutoPing", codex: "codexAutoPing" };

export default function QuotaClient() {
  const [connections, setConnections] = useState(null);
  const [providerOptions, setProviderOptions] = useState([]);
  const [paginationInfo, setPaginationInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [connectionsError, setConnectionsError] = useState("");

  const [quotaMap, setQuotaMap] = useState({});
  const [proxyPools, setProxyPools] = useState([]);
  const [poolsError, setPoolsError] = useState("");
  const [settings, setSettings] = useState(null);
  const [settingsError, setSettingsError] = useState("");
  const [autoPing, setAutoPing] = useState({ claude: {}, codex: {} });
  const [autoPingSaving, setAutoPingSaving] = useState({});

  const [creditsMap, setCreditsMap] = useState({});
  const [editTarget, setEditTarget] = useState(null);
  const [resetTarget, setResetTarget] = useState(null);
  const [resettingCredits, setResettingCredits] = useState(false);

  const [providerFilter, setProviderFilter] = useState("all");
  const [errorFilter, setErrorFilter] = useState("all");
  const [expiringFirst, setExpiringFirst] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const successToast = useNotificationStore((s) => s.success);
  const errorToast = useNotificationStore((s) => s.error);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const fetchQuota = useCallback(async (conn, force = false) => {
    setQuotaMap((prev) => ({
      ...prev,
      [conn.id]: { loading: true, data: prev[conn.id]?.data || null, error: "" },
    }));
    try {
      const res = await fetch(`/api/usage/${conn.id}${force ? "?force=1" : ""}`, { cache: "no-store" });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
      setQuotaMap((prev) => ({
        ...prev,
        [conn.id]: { loading: false, data: data || {}, error: "" },
      }));
    } catch (err) {
      setQuotaMap((prev) => ({
        ...prev,
        [conn.id]: { loading: false, data: null, error: err?.message || "network error" },
      }));
    }
  }, []);

  const loadConnections = useCallback(async () => {
    setLoading(true);
    setConnectionsError("");
    try {
      const res = await fetchConnectionsPage({ page: 1, pageSize: 200, expiringFirst });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
      const list = Array.isArray(data?.connections) ? data.connections : [];
      setConnections(list);
      setProviderOptions(Array.isArray(data?.providerOptions) ? data.providerOptions : []);
      setPaginationInfo(data?.pagination || null);
      list.forEach((conn) => fetchQuota(conn));
    } catch (err) {
      setConnectionsError(err?.message || "network error");
      setConnections(null);
      setQuotaMap({});
    } finally {
      setLoading(false);
    }
  }, [fetchQuota, expiringFirst]);

  const loadAux = useCallback(async () => {
    try {
      const res = await fetch("/api/proxy-pools?isActive=true", { cache: "no-store" });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
      setProxyPools(Array.isArray(data?.proxyPools) ? data.proxyPools : []);
      setPoolsError("");
    } catch (err) {
      setPoolsError(err?.message || "network error");
    }
    try {
      const res = await fetch("/api/settings", { cache: "no-store" });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
      const safe = data || {};
      setSettings(safe);
      setAutoPing({
        claude: safe?.claudeAutoPing?.connections || {},
        codex: safe?.codexAutoPing?.connections || {},
      });
      setSettingsError("");
    } catch (err) {
      setSettingsError(err?.message || "network error");
    }
  }, []);

  useEffect(() => {
    loadConnections();
    loadAux();
  }, [loadConnections, loadAux]);

  const handleToggleExpiringSort = () => {
    // This page always requests one 200-item page, so there is no separate
    // page cursor to reset; toggleExpiringSort's setPage call is a no-op
    // here but keeps the shared helper's contract identical to any future
    // paginated caller.
    toggleExpiringSort(() => {}, setExpiringFirst);
  };

  const handleToggleAutoPing = async (conn, next) => {
    const settingsKey = AUTO_PING_KEYS[conn.provider];
    if (!settingsKey) return;
    setAutoPingSaving((prev) => ({ ...prev, [conn.id]: true }));
    try {
      const existing = settings?.[settingsKey] && typeof settings[settingsKey] === "object" ? settings[settingsKey] : {};
      const nextConnections = { ...(autoPing[conn.provider] || {}), [conn.id]: next };
      const patch = { [settingsKey]: { ...existing, connections: nextConnections } };
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
      setSettings((prev) => ({ ...(prev || {}), ...patch }));
      setAutoPing((prev) => ({ ...prev, [conn.provider]: nextConnections }));
      successToast(
        `${conn.provider === "claude" ? "Claude" : "Codex"} auto ping ${next ? "enabled" : "disabled"} for ${connectionLabel(conn)}.`,
        "Auto ping updated"
      );
    } catch (err) {
      errorToast(`Auto ping not saved: ${err?.message || "network error"}.`, "Settings update failed");
    } finally {
      setAutoPingSaving((prev) => ({ ...prev, [conn.id]: false }));
    }
  };

  const handleLoadCredits = async (conn) => {
    setCreditsMap((prev) => ({ ...prev, [conn.id]: { loading: true, data: prev[conn.id]?.data || null, error: "" } }));
    try {
      const res = await fetch(`/api/usage/${conn.id}/codex-reset-credits`, { cache: "no-store" });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
      setCreditsMap((prev) => ({ ...prev, [conn.id]: { loading: false, data: data || {}, error: "" } }));
    } catch (err) {
      setCreditsMap((prev) => ({ ...prev, [conn.id]: { loading: false, data: null, error: err?.message || "network error" } }));
    }
  };

  const handleResetCreditConfirm = async () => {
    if (!resetTarget) return;
    setResettingCredits(true);
    try {
      const res = await fetch(`/api/usage/${resetTarget.id}/codex-reset-credits`, { method: "POST" });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const message = data?.message || data?.error || `Reset failed (HTTP ${res.status}).`;
        errorToast(message, "Reset credit not used");
        setResetTarget(null);
        return;
      }
      successToast(`Rate limit window reset for ${connectionLabel(resetTarget)}.`, "Reset credit used");
      const target = resetTarget;
      setResetTarget(null);
      fetchQuota(target, true);
      handleLoadCredits(target);
    } catch (err) {
      errorToast(`Reset failed: ${err?.message || "network error"}.`, "Reset credit not used");
    } finally {
      setResettingCredits(false);
    }
  };

  const errorClassCounts = useMemo(() => {
    const counts = {};
    for (const cls of ERROR_CLASSES) counts[cls] = 0;
    for (const conn of connections || []) {
      const cls = connectionErrorClass(conn);
      if (cls) counts[cls] = (counts[cls] || 0) + 1;
    }
    return counts;
  }, [connections]);

  const visibleConnections = useMemo(() => {
    return (connections || []).filter((conn) => {
      if (providerFilter !== "all" && conn.provider !== providerFilter) return false;
      if (errorFilter !== "all") return connectionErrorClass(conn) === errorFilter;
      return true;
    });
  }, [connections, providerFilter, errorFilter]);

  const hasFilters = providerFilter !== "all" || errorFilter !== "all";
  const totalAccounts = Array.isArray(connections) ? connections.length : 0;
  const partialNote =
    paginationInfo && Number(paginationInfo.total) > totalAccounts
      ? `Showing ${totalAccounts} of ${paginationInfo.total} quota capable accounts.`
      : "";

  const clearFilters = () => {
    setProviderFilter("all");
    setErrorFilter("all");
  };

  return (
    <DashboardPage>
      <PageHeader
        eyebrow="Observe"
        title="Quota"
        description="Quota limits and reset windows reported by provider APIs. Unknown limits show N/A."
        actions={
          <Button variant="secondary" icon="refresh" onClick={loadConnections} disabled={loading}>
            {loading ? "Refreshing..." : "Refresh all"}
          </Button>
        }
      />

      <div className="flex min-w-0 flex-col gap-4">
        {loading && connections === null ? <Loading label="Loading quota accounts" rows={4} /> : null}

        {!loading && connectionsError && connections === null ? (
          <LoadFailedState
            title="Quota accounts could not be loaded"
            message={`${connectionsError}. Retry to load provider accounts.`}
            onRetry={loadConnections}
            retrying={loading}
          />
        ) : null}

        {connections !== null ? (
          <>
            {connectionsError ? (
              <LoadFailedState
                title="Account refresh failed"
                message={`${connectionsError}. Showing the last loaded accounts.`}
                onRetry={loadConnections}
                retrying={loading}
              />
            ) : null}
            {poolsError ? (
              <p className="m-0 rounded-[var(--radius-control)] border border-[var(--warning)] bg-[var(--warning-wash)] px-3 py-2 text-sm leading-5 text-[var(--text)]">
                Proxy pools could not be loaded ({poolsError}), so pool binding is limited in the edit sheet.
              </p>
            ) : null}
            {settingsError ? (
              <p className="m-0 rounded-[var(--radius-control)] border border-[var(--warning)] bg-[var(--warning-wash)] px-3 py-2 text-sm leading-5 text-[var(--text)]">
                Settings could not be loaded ({settingsError}), so auto ping state may be stale.
              </p>
            ) : null}

            <Panel>
              <PanelBody className="flex min-w-0 flex-col gap-3">
                <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
                  <Select
                    label="Provider"
                    value={providerFilter}
                    onChange={(event) => setProviderFilter(event.target.value)}
                    wrapperClassName="w-full sm:w-56"
                  >
                    <option value="all">All providers</option>
                    {providerOptions.map((providerId) => (
                      <option key={providerId} value={providerId}>
                        {providerDisplayName(providerId)}
                      </option>
                    ))}
                  </Select>
                  <div className="flex min-w-0 flex-col gap-1.5">
                    <span className="text-xs font-medium text-[var(--text-muted)]">Error class</span>
                    <div role="group" aria-label="Filter by error class" className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        aria-pressed={errorFilter === "all"}
                        onClick={() => setErrorFilter("all")}
                        className={cn(
                          "hit-target inline-flex min-h-9 items-center gap-1.5 rounded-[var(--radius-pill)] border px-3 text-xs font-medium transition-colors",
                          errorFilter === "all"
                            ? "border-[var(--accent)] bg-[var(--accent-pill-bg)] text-[var(--accent)]"
                            : "border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
                        )}
                      >
                        All
                        <span className="data-text rounded-[var(--radius-compact)] bg-[var(--surface-muted)] px-1.5 text-[11px]">
                          {totalAccounts}
                        </span>
                      </button>
                      {ERROR_CLASSES.map((cls) => {
                        const count = errorClassCounts[cls] || 0;
                        const selected = errorFilter === cls;
                        return (
                          <button
                            key={cls}
                            type="button"
                            aria-pressed={selected}
                            disabled={count === 0 && !selected}
                            onClick={() => setErrorFilter(cls)}
                            className={cn(
                              "hit-target inline-flex min-h-9 items-center gap-1.5 rounded-[var(--radius-pill)] border px-3 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                              selected
                                ? "border-[var(--accent)] bg-[var(--accent-pill-bg)] text-[var(--accent)]"
                                : "border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
                            )}
                          >
                            {errorClassLabel(cls)}
                            <span className="data-text rounded-[var(--radius-compact)] bg-[var(--surface-muted)] px-1.5 text-[11px]">
                              {count}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div className="flex min-w-0 flex-col gap-1.5">
                    <span className="text-xs font-medium text-[var(--text-muted)]">Order</span>
                    <button
                      type="button"
                      aria-pressed={expiringFirst}
                      onClick={handleToggleExpiringSort}
                      className={cn(
                        "hit-target inline-flex min-h-9 items-center gap-1.5 rounded-[var(--radius-pill)] border px-3 text-xs font-medium transition-colors",
                        expiringFirst
                          ? "border-[var(--accent)] bg-[var(--accent-pill-bg)] text-[var(--accent)]"
                          : "border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
                      )}
                    >
                      <Icon name="schedule" size={14} />
                      {expiringFirst ? "Expiring soon first" : "A to Z"}
                    </button>
                  </div>
                </div>
                <p className="m-0 text-xs text-[var(--text-muted)]" role="status">
                  Showing {visibleConnections.length} of {totalAccounts} account{totalAccounts === 1 ? "" : "s"}.
                  {partialNote ? ` ${partialNote}` : ""}
                </p>
              </PanelBody>
            </Panel>

            {totalAccounts === 0 ? (
              <Panel>
                <PanelBody className="flex flex-col items-start gap-3 py-8">
                  <span className="grid size-11 place-items-center rounded-[var(--radius-control)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
                    <Icon name="data_usage" size={22} />
                  </span>
                  <p className="m-0 text-sm font-semibold text-[var(--text)]">No quota capable provider accounts.</p>
                  <p className="m-0 max-w-prose text-sm leading-5 text-[var(--text-muted)]">
                    Connect an OAuth provider account or a supported API key provider to track quota here.
                  </p>
                  <Link
                    href="/dashboard/providers"
                    className="hit-target inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] bg-[var(--accent)] px-4 text-sm font-medium text-[var(--on-accent)] hover:bg-[var(--accent-hover)]"
                  >
                    Open providers
                  </Link>
                </PanelBody>
              </Panel>
            ) : visibleConnections.length === 0 ? (
              <Panel>
                <PanelBody className="flex flex-col items-center gap-3 py-10 text-center">
                  <span className="grid size-11 place-items-center rounded-[var(--radius-control)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
                    <Icon name="filter_alt_off" size={22} />
                  </span>
                  <p className="m-0 text-sm font-semibold text-[var(--text)]">No accounts match these filters.</p>
                  <p className="m-0 max-w-prose text-sm text-[var(--text-muted)]">
                    Clear the provider or error class filter to see all quota accounts again.
                  </p>
                  <Button variant="secondary" size="sm" onClick={clearFilters} disabled={!hasFilters}>
                    Clear filters
                  </Button>
                </PanelBody>
              </Panel>
            ) : (
              <div className="grid min-w-0 gap-4 xl:grid-cols-2">
                {visibleConnections.map((conn) => (
                  <QuotaCard
                    key={conn.id}
                    connection={conn}
                    quotaState={quotaMap[conn.id] || { loading: true, data: null, error: "" }}
                    now={now}
                    autoPingSupported={Boolean(AUTO_PING_KEYS[conn.provider]) && !settingsError}
                    autoPing={autoPing[conn.provider]?.[conn.id] === true}
                    autoPingSaving={Boolean(autoPingSaving[conn.id])}
                    onToggleAutoPing={(next) => handleToggleAutoPing(conn, next)}
                    onRefresh={() => fetchQuota(conn, true)}
                    onEdit={() => setEditTarget(conn)}
                    creditsState={creditsMap[conn.id]}
                    onLoadCredits={() => handleLoadCredits(conn)}
                    onUseResetCredit={() => setResetTarget(conn)}
                    usingReset={resettingCredits && resetTarget?.id === conn.id}
                  />
                ))}
              </div>
            )}
          </>
        ) : null}
      </div>

      <EditAccountDrawer
        open={Boolean(editTarget)}
        connection={editTarget}
        proxyPools={proxyPools}
        poolsError={poolsError}
        onClose={() => setEditTarget(null)}
        onSaved={() => {
          setEditTarget(null);
          loadConnections();
        }}
      />

      <ConfirmModal
        open={Boolean(resetTarget)}
        onClose={() => {
          if (!resettingCredits) setResetTarget(null);
        }}
        onConfirm={handleResetCreditConfirm}
        title={resetTarget ? `Use a Codex reset credit for ${connectionLabel(resetTarget)}` : "Use reset credit"}
        message="This consumes one Codex reset credit and resets the active rate limit window immediately. The action cannot be undone."
        confirmLabel="Use reset credit"
        danger
        confirming={resettingCredits}
      />
    </DashboardPage>
  );
}
