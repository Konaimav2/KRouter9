"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Badge,
  Button,
  DashboardPage,
  Disclosure,
  Icon,
  Input,
  LoadFailedState,
  Loading,
  PageHeader,
  Panel,
  PanelBody,
  cn,
} from "@/shared/components";
import { useNotificationStore } from "@/store/notificationStore";
import AddEndpointModal from "./components/AddEndpointModal";
import ProviderLane from "./components/ProviderLane";
import { getEffectiveStatus, getRegisteredLlmProviders, isErrorStatus, providerCounts } from "./components/providerUtils";
import { buildCustomProviderDisplaySlugs, buildCustomProviderRouteSlugs } from "./utils";

const FILTERS = [
  { id: "all", label: "All" },
  { id: "connected", label: "Connected" },
  { id: "errors", label: "Errors" },
  { id: "disabled", label: "Disabled" },
  { id: "none", label: "No connection" },
];

function laneMatchesFilter(stats, provider, filter) {
  if (filter === "all") return true;
  if (filter === "connected") return stats.connected > 0 || Boolean(provider?.noAuth);
  if (filter === "errors") return stats.error > 0;
  if (filter === "disabled") return stats.allDisabled;
  if (filter === "none") return stats.total === 0 && !provider?.noAuth;
  return true;
}

function laneMatchesQuery(lane, query) {
  if (!query) return true;
  const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
  const haystack = [
    lane.providerId,
    lane.provider?.name,
    lane.provider?.alias,
    lane.provider?.prefix,
    lane.provider?.baseUrl,
    ...lane.stats.rows.map((conn) => `${conn.name || ""} ${conn.email || ""}`),
  ]
    .join(" ")
    .toLowerCase();
  return tokens.every((token) => haystack.includes(token));
}

export default function ProvidersPage() {
  const notify = useNotificationStore.getState();

  const [connections, setConnections] = useState([]);
  const [nodes, setNodes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retrying, setRetrying] = useState(false);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [showAllAvailable, setShowAllAvailable] = useState(false);

  const [addOpen, setAddOpen] = useState(false);
  const [actionError, setActionError] = useState("");
  const [testSummary, setTestSummary] = useState(null);

  const [busyLaneToggle, setBusyLaneToggle] = useState("");
  const [busyConnection, setBusyConnection] = useState("");
  const [testingProvider, setTestingProvider] = useState("");

  const loadData = useCallback(async () => {
    const [connectionsRes, nodesRes] = await Promise.all([
      fetch("/api/providers?mode=full", { cache: "no-store" }),
      fetch("/api/provider-nodes", { cache: "no-store" }),
    ]);
    const [connectionsData, nodesData] = await Promise.all([
      connectionsRes.json().catch(() => ({})),
      nodesRes.json().catch(() => ({})),
    ]);
    if (!connectionsRes.ok) throw new Error(connectionsData.error || "Failed to load provider connections");
    if (!nodesRes.ok) throw new Error(nodesData.error || "Failed to load provider nodes");
    return {
      connections: Array.isArray(connectionsData.connections) ? connectionsData.connections : [],
      nodes: Array.isArray(nodesData.nodes) ? nodesData.nodes : [],
    };
  }, []);

  useEffect(() => {
    let alive = true;
    loadData()
      .then((data) => {
        if (!alive) return;
        setConnections(data.connections);
        setNodes(data.nodes);
        setError("");
      })
      .catch((err) => {
        if (!alive) return;
        setError(err.message || "Failed to load providers");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [loadData]);

  const retryLoad = async () => {
    setRetrying(true);
    setLoading(true);
    setError("");
    try {
      const data = await loadData();
      setConnections(data.connections);
      setNodes(data.nodes);
    } catch (err) {
      setError(err.message || "Failed to load providers");
    } finally {
      setLoading(false);
      setRetrying(false);
    }
  };

  const registryProviders = useMemo(() => getRegisteredLlmProviders(), []);
  const customNodes = useMemo(
    () => nodes.filter((node) => node.type === "openai-compatible" || node.type === "anthropic-compatible"),
    [nodes]
  );

  const registryLanes = useMemo(() => {
    const registeredIds = new Set(registryProviders.map((provider) => provider.id));
    const nodeIds = new Set(customNodes.map((node) => node.id));
    const lanes = registryProviders.map((provider) => ({
      providerId: provider.id,
      provider,
      stats: providerCounts(provider.id, connections),
      href: `/dashboard/providers/${encodeURIComponent(provider.id)}`,
    }));
    const extraIds = new Set();
    for (const conn of connections) {
      if (!conn?.provider) continue;
      if (registeredIds.has(conn.provider) || nodeIds.has(conn.provider)) continue;
      extraIds.add(conn.provider);
    }
    for (const id of extraIds) {
      lanes.push({
        providerId: id,
        provider: { id, name: id, alias: id },
        stats: providerCounts(id, connections),
        href: `/dashboard/providers/${encodeURIComponent(id)}`,
      });
    }
    return lanes;
  }, [registryProviders, customNodes, connections]);

  const sortedRegistryLanes = useMemo(
    () =>
      [...registryLanes].sort((a, b) => {
        const aHas = a.stats.total > 0 ? 0 : 1;
        const bHas = b.stats.total > 0 ? 0 : 1;
        if (aHas !== bHas) return aHas - bHas;
        if (aHas === 0 && a.stats.connected !== b.stats.connected) {
          return b.stats.connected - a.stats.connected;
        }
        return (a.provider.name || a.providerId).localeCompare(b.provider.name || b.providerId);
      }),
    [registryLanes]
  );

  // F16-routes: readable `custom-<slug>` URLs (from the routing prefix, or the
  // name when no prefix is set) so a bookmark survives a rename and stays
  // easier to read than a raw node id; `displaySlug` is the `provider/<name>`
  // line shown under the lane title.
  const customDisplaySlugs = useMemo(() => buildCustomProviderDisplaySlugs(customNodes), [customNodes]);
  const customRouteSlugs = useMemo(() => buildCustomProviderRouteSlugs(customNodes), [customNodes]);

  const pinnedLanesAll = useMemo(
    () =>
      customNodes.map((node) => ({
        providerId: node.id,
        provider: {
          id: node.id,
          name: node.name || node.id,
          prefix: node.prefix,
          baseUrl: node.baseUrl,
          displaySlug: customDisplaySlugs.get(node.id),
        },
        stats: providerCounts(node.id, connections),
        href: `/dashboard/providers/${encodeURIComponent(customRouteSlugs.get(node.id) || node.id)}`,
        node,
      })),
    [customNodes, connections, customDisplaySlugs, customRouteSlugs]
  );

  const pinnedSummary = useMemo(
    () =>
      pinnedLanesAll.reduce(
        (acc, lane) => {
          if (lane.stats.error > 0) acc.errors += 1;
          if (lane.stats.allDisabled) acc.disabled += 1;
          return acc;
        },
        { errors: 0, disabled: 0 }
      ),
    [pinnedLanesAll]
  );

  const filterCounts = useMemo(() => {
    const allLanes = [...registryLanes, ...pinnedLanesAll];
    return {
      all: allLanes.length,
      connected: allLanes.filter((lane) => lane.stats.connected > 0 || Boolean(lane.provider?.noAuth)).length,
      errors: allLanes.filter((lane) => lane.stats.error > 0).length,
      disabled: allLanes.filter((lane) => lane.stats.allDisabled).length,
      none: allLanes.filter((lane) => lane.stats.total === 0 && !lane.provider?.noAuth).length,
    };
  }, [registryLanes, pinnedLanesAll]);

  const healthCounts = useMemo(() => {
    let ready = 0;
    let errors = 0;
    let disabled = 0;
    for (const conn of connections) {
      if (conn.isActive === false) {
        disabled += 1;
        continue;
      }
      const status = getEffectiveStatus(conn);
      if (status === "active" || status === "success") ready += 1;
      if (isErrorStatus(conn)) errors += 1;
    }
    return { ready, errors, disabled };
  }, [connections]);

  const query = search.trim();
  const filteredRegistry = sortedRegistryLanes.filter(
    (lane) => laneMatchesQuery(lane, query) && laneMatchesFilter(lane.stats, lane.provider, statusFilter)
  );
  const connectedLanes = filteredRegistry.filter((lane) => lane.stats.total > 0);
  const availableLanes = filteredRegistry.filter((lane) => lane.stats.total === 0);
  const bypassLimit = showAllAvailable || Boolean(query) || statusFilter !== "all";
  const visibleAvailable = bypassLimit ? availableLanes : availableLanes.slice(0, 8);
  const hiddenAvailableCount = availableLanes.length - visibleAvailable.length;

  const pinnedLanes = pinnedLanesAll.filter(
    (lane) => laneMatchesQuery(lane, query) && laneMatchesFilter(lane.stats, lane.provider, statusFilter)
  );

  const totalVisible = connectedLanes.length + visibleAvailable.length + pinnedLanes.length;

  const handleToggleProvider = async (providerId, nextActive) => {
    setBusyLaneToggle(providerId);
    setActionError("");
    try {
      const res = await fetch("/api/providers/toggle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: providerId, isActive: nextActive }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not update provider connections.");
      setConnections((prev) =>
        prev.map((conn) => (conn.provider === providerId ? { ...conn, isActive: nextActive } : conn))
      );
      notify.success(`${providerId} connections ${nextActive ? "enabled" : "disabled"}.`);
    } catch (err) {
      setActionError(err.message || "Could not update provider connections.");
      notify.error(err.message || "Could not update provider connections.");
    } finally {
      setBusyLaneToggle("");
    }
  };

  const handleToggleConnection = async (conn) => {
    const nextActive = conn.isActive === false;
    const label = conn.name || conn.email || conn.id;
    setBusyConnection(conn.id);
    setActionError("");
    try {
      const res = await fetch(`/api/providers/${encodeURIComponent(conn.id)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: nextActive }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not update the connection.");
      setConnections((prev) =>
        prev.map((item) => (item.id === conn.id ? { ...item, isActive: nextActive } : item))
      );
      notify.success(`Connection "${label}" ${nextActive ? "enabled" : "disabled"}.`);
    } catch (err) {
      setActionError(err.message || "Could not update the connection.");
      notify.error(err.message || "Could not update the connection.");
    } finally {
      setBusyConnection("");
    }
  };

  const handleTestProvider = async (providerId) => {
    const lane = [...registryLanes, ...pinnedLanesAll].find((item) => item.providerId === providerId);
    const name = lane?.provider?.name || providerId;
    setTestingProvider(providerId);
    setActionError("");
    setTestSummary(null);
    try {
      const res = await fetch("/api/providers/test-batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "provider", providerId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Connection test failed.");
      const summary = data.summary || { total: 0, passed: 0, failed: 0 };
      const failedNames = (data.results || [])
        .filter((result) => !result.valid)
        .map((result) => `${result.connectionName || result.connectionId || "connection"}${result.error ? `: ${result.error}` : ""}`);
      setTestSummary({
        providerName: name,
        total: summary.total,
        passed: summary.passed,
        failed: summary.failed,
        failedNames,
      });
      if (summary.failed > 0) {
        notify.warning(`${name}: ${summary.passed} passed, ${summary.failed} failed.`);
      } else {
        notify.success(`${name}: ${summary.passed} of ${summary.total} passed.`);
      }
      try {
        const refreshed = await loadData();
        setConnections(refreshed.connections);
        setNodes(refreshed.nodes);
      } catch {
        // Test results stay visible; the list keeps its last good read.
      }
    } catch (err) {
      setActionError(err.message || "Connection test failed.");
      notify.error(err.message || "Connection test failed.");
    } finally {
      setTestingProvider("");
    }
  };

  const handleCustomCreated = async (node) => {
    setAddOpen(false);
    notify.success(`Custom endpoint "${node?.name || "endpoint"}" added.`);
    try {
      const data = await loadData();
      setConnections(data.connections);
      setNodes(data.nodes);
      setError("");
    } catch (err) {
      setActionError(err.message || "Could not refresh providers.");
    }
  };

  const clearFilters = () => {
    setSearch("");
    setStatusFilter("all");
  };

  const showEmpty = connectedLanes.length === 0 && visibleAvailable.length === 0 && pinnedLanesAll.length === 0;

  return (
    <DashboardPage>
      <PageHeader
        eyebrow="Operate"
        title="Providers"
        description="Every provider lane with its connections, health, and controls."
        actions={
          <>
            <Input
              label="Search providers"
              placeholder="Name, prefix, or connection"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              wrapperClassName="w-full sm:w-64"
            />
            <Button icon="add" onClick={() => setAddOpen(true)}>
              Add endpoint
            </Button>
          </>
        }
      />

      {loading ? (
        <Panel className="min-w-0 overflow-hidden">
          <PanelBody>
            <Loading label="Loading providers" rows={6} />
          </PanelBody>
        </Panel>
      ) : error ? (
        <LoadFailedState
          title="Could not load providers"
          message={`${error} Summary counts and lanes stay hidden until this read succeeds.`}
          onRetry={retryLoad}
          retrying={retrying}
        />
      ) : (
        <div className="flex min-w-0 flex-col gap-5">
          <section aria-label="Provider summary" className="min-w-0">
            <div className="grid min-w-0 grid-cols-2 gap-px overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--border-subtle)] sm:grid-cols-4">
              <div className="min-w-0 bg-[var(--surface)] px-4 py-3">
                <p className="m-0 text-xs font-medium text-[var(--text-muted)]">Providers</p>
                <p className="data-text m-0 mt-1 text-2xl font-semibold text-[var(--text)]">
                  {registryLanes.length + pinnedLanesAll.length}
                </p>
                <p className="m-0 mt-0.5 text-xs text-[var(--text-muted)]">Registered lanes and custom endpoints</p>
              </div>
              <div className="min-w-0 bg-[var(--surface)] px-4 py-3">
                <p className="m-0 text-xs font-medium text-[var(--text-muted)]">Connections</p>
                <p className="data-text m-0 mt-1 text-2xl font-semibold text-[var(--text)]">
                  {connections.length}
                </p>
                <p className="m-0 mt-0.5 text-xs text-[var(--text-muted)]">Saved accounts and keys</p>
              </div>
              <div className="min-w-0 bg-[var(--surface)] px-4 py-3">
                <p className="m-0 text-xs font-medium text-[var(--text-muted)]">Ready</p>
                <p className="data-text m-0 mt-1 text-2xl font-semibold text-[var(--text)]">
                  {healthCounts.ready}
                </p>
                <p className="m-0 mt-0.5 text-xs text-[var(--text-muted)]">Active and passing the last test</p>
              </div>
              <div className="min-w-0 bg-[var(--surface)] px-4 py-3">
                <p className="m-0 text-xs font-medium text-[var(--text-muted)]">Errors</p>
                <p
                  className={cn(
                    "data-text m-0 mt-1 text-2xl font-semibold",
                    healthCounts.errors > 0 ? "text-[var(--danger)]" : "text-[var(--text)]"
                  )}
                >
                  {healthCounts.errors}
                </p>
                <p className="m-0 mt-0.5 text-xs text-[var(--text-muted)]">Active connections reporting errors</p>
              </div>
            </div>
            {healthCounts.disabled > 0 ? (
              <p className="m-0 mt-2 text-xs text-[var(--text-muted)]">
                {healthCounts.disabled} disabled connection{healthCounts.disabled === 1 ? "" : "s"} included in the connection count.
              </p>
            ) : null}
          </section>

          {actionError ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-wash)] px-3 py-2 text-sm text-[var(--text)]"
            >
              <Icon name="error" size={18} className="mt-0.5 shrink-0 text-[var(--danger)]" />
              <span className="min-w-0 flex-1 break-words">{actionError}</span>
              <button
                type="button"
                onClick={() => setActionError("")}
                aria-label="Dismiss error"
                className="hit-target -me-1 grid size-8 shrink-0 place-items-center rounded-[var(--radius-compact)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)]"
              >
                <Icon name="close" size={16} />
              </button>
            </div>
          ) : null}

          {testSummary ? (
            <div
              role={testSummary.failed > 0 ? "alert" : "status"}
              className={cn(
                "flex items-start gap-2 rounded-[var(--radius-control)] border px-3 py-2 text-sm text-[var(--text)]",
                testSummary.failed > 0
                  ? "border-[var(--warning)] bg-[var(--warning-wash)]"
                  : "border-[var(--success)] bg-[var(--success-wash)]"
              )}
            >
              <Icon
                name={testSummary.failed > 0 ? "warning" : "check_circle"}
                size={18}
                className={cn(
                  "mt-0.5 shrink-0",
                  testSummary.failed > 0 ? "text-[var(--warning)]" : "text-[var(--success)]"
                )}
              />
              <div className="min-w-0 flex-1">
                <p className="m-0">
                  {testSummary.providerName}: {testSummary.passed} passed, {testSummary.failed} failed of{" "}
                  {testSummary.total} tested.
                </p>
                {testSummary.failedNames.length > 0 ? (
                  <p className="m-0 mt-1 break-words text-xs text-[var(--text-muted)]">
                    Failed: {testSummary.failedNames.join("; ")}
                  </p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => setTestSummary(null)}
                aria-label="Dismiss test results"
                className="hit-target -me-1 grid size-8 shrink-0 place-items-center rounded-[var(--radius-compact)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)]"
              >
                <Icon name="close" size={16} />
              </button>
            </div>
          ) : null}

          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <div role="group" aria-label="Filter providers by status" className="flex flex-wrap items-center gap-2">
              {FILTERS.map((filter) => {
                const selected = statusFilter === filter.id;
                return (
                  <button
                    key={filter.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setStatusFilter(filter.id)}
                    className={cn(
                      "hit-target inline-flex min-h-11 items-center gap-1.5 rounded-[var(--radius-pill)] border px-3 text-sm font-medium transition-colors duration-[var(--duration-fast)]",
                      selected
                        ? "border-[var(--accent)] bg-[var(--accent-pill-bg)] text-[var(--accent)]"
                        : "border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
                    )}
                  >
                    {filter.label}
                    <span className="data-text rounded-[var(--radius-compact)] bg-[var(--surface-muted)] px-1.5 py-0.5 text-micro text-[var(--text-muted)]">
                      {filterCounts[filter.id]}
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="m-0 ms-auto text-xs text-[var(--text-muted)]">
              {totalVisible} of {registryLanes.length + pinnedLanesAll.length} lanes shown
            </p>
          </div>

          {showEmpty ? (
            <Panel className="min-w-0 overflow-hidden">
              <PanelBody className="flex flex-col items-center gap-3 py-10 text-center">
                <span className="grid size-12 place-items-center rounded-full border border-[var(--border)] bg-[var(--surface-muted)] text-[var(--accent)]">
                  <Icon name="search_off" size={24} />
                </span>
                <p className="m-0 text-sm font-semibold text-[var(--text)]">No providers match the current view</p>
                <p className="m-0 max-w-md text-sm leading-5 text-[var(--text-muted)]">
                  Clear the search or switch the status filter to see provider lanes again.
                </p>
                <Button variant="secondary" icon="filter_alt_off" onClick={clearFilters}>
                  Clear filters
                </Button>
              </PanelBody>
            </Panel>
          ) : (
            <div className="flex min-w-0 flex-col gap-3">
              {connectedLanes.map((lane) => (
                <ProviderLane
                  key={lane.providerId}
                  providerId={lane.providerId}
                  provider={lane.provider}
                  connections={connections}
                  href={lane.href}
                  onToggleProvider={handleToggleProvider}
                  onToggleConnection={handleToggleConnection}
                  onTest={handleTestProvider}
                  toggling={busyLaneToggle === lane.providerId}
                  testing={testingProvider === lane.providerId}
                  busyConnectionId={busyConnection}
                />
              ))}
              {visibleAvailable.map((lane) => (
                <ProviderLane
                  key={lane.providerId}
                  providerId={lane.providerId}
                  provider={lane.provider}
                  connections={connections}
                  href={lane.href}
                  onToggleProvider={handleToggleProvider}
                  onToggleConnection={handleToggleConnection}
                  onTest={handleTestProvider}
                  toggling={busyLaneToggle === lane.providerId}
                  testing={testingProvider === lane.providerId}
                  busyConnectionId={busyConnection}
                />
              ))}
              {hiddenAvailableCount > 0 ? (
                <div>
                  <Button variant="secondary" icon="expand_more" onClick={() => setShowAllAvailable(true)}>
                    Show all {availableLanes.length} available providers
                  </Button>
                </div>
              ) : null}
            </div>
          )}

          <section aria-labelledby="custom-endpoints-title" className="flex min-w-0 flex-col gap-3">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <h2 id="custom-endpoints-title" className="m-0 text-lg font-semibold text-[var(--text)]">
                Custom endpoints
              </h2>
              <span className="data-text rounded-[var(--radius-compact)] bg-[var(--surface-muted)] px-2 py-0.5 text-micro text-[var(--text-muted)]">
                {pinnedLanesAll.length}
              </span>
              <Badge tone={pinnedSummary.errors > 0 ? "danger" : "neutral"} dot>
                {pinnedSummary.errors} {pinnedSummary.errors === 1 ? "error" : "errors"}
              </Badge>
              <Badge tone={pinnedSummary.disabled > 0 ? "warning" : "neutral"} dot>
                {pinnedSummary.disabled} disabled
              </Badge>
            </div>

            {pinnedLanesAll.length === 0 ? (
              <Panel className="min-w-0 overflow-hidden">
                <PanelBody>
                  <p className="m-0 text-sm leading-5 text-[var(--text-muted)]">
                    No custom endpoints yet. Use Add endpoint to connect an OpenAI or Anthropic compatible
                    base URL under its own model prefix.
                  </p>
                </PanelBody>
              </Panel>
            ) : pinnedLanesAll.length > 3 ? (
              <div className="min-w-0">
                <Disclosure
                  summary={`Custom endpoint lanes (${pinnedLanesAll.length})`}
                  defaultOpen={false}
                >
                  {pinnedLanes.length === 0 ? (
                    <p className="m-0 px-2 py-2 text-sm text-[var(--text-muted)]">
                      No custom endpoints match the current search or filter.
                    </p>
                  ) : (
                    <div className="flex flex-col gap-3 pb-1">
                      {pinnedLanes.map((lane) => (
                        <ProviderLane
                          key={lane.providerId}
                          providerId={lane.providerId}
                          provider={lane.provider}
                          connections={connections}
                          isCustom
                          href={lane.href}
                          onToggleProvider={handleToggleProvider}
                          onToggleConnection={handleToggleConnection}
                          onTest={handleTestProvider}
                          toggling={busyLaneToggle === lane.providerId}
                          testing={testingProvider === lane.providerId}
                          busyConnectionId={busyConnection}
                        />
                      ))}
                    </div>
                  )}
                </Disclosure>
              </div>
            ) : pinnedLanes.length === 0 ? (
              <p className="m-0 text-sm text-[var(--text-muted)]">
                No custom endpoints match the current search or filter.
              </p>
            ) : (
              <div className="flex min-w-0 flex-col gap-3">
                {pinnedLanes.map((lane) => (
                  <ProviderLane
                    key={lane.providerId}
                    providerId={lane.providerId}
                    provider={lane.provider}
                    connections={connections}
                    isCustom
                    href={lane.href}
                    onToggleProvider={handleToggleProvider}
                    onToggleConnection={handleToggleConnection}
                    onTest={handleTestProvider}
                    toggling={busyLaneToggle === lane.providerId}
                    testing={testingProvider === lane.providerId}
                    busyConnectionId={busyConnection}
                  />
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {addOpen ? (
        <AddEndpointModal onClose={() => setAddOpen(false)} onCreated={handleCustomCreated} />
      ) : null}
    </DashboardPage>
  );
}
