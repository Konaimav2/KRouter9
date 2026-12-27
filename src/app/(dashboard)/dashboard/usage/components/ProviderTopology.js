"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import PropTypes from "prop-types";
import {
  Panel,
  PanelHeader,
  PanelBody,
  Badge,
  Button,
  Icon,
  LoadFailedState,
  Loading,
} from "@/shared/components";
import { AI_PROVIDERS, getProviderByAlias } from "@/shared/constants/providers";
import { formatNumber, formatClock } from "./format";

function providerLabel(providerId) {
  if (!providerId) return "N/A";
  const byAlias = typeof getProviderByAlias === "function" ? getProviderByAlias(providerId) : null;
  return AI_PROVIDERS?.[providerId]?.name || byAlias?.name || providerId;
}

async function fetchJson(url) {
  const res = await fetch(url, { cache: "no-store" });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
  return data;
}

function connectionHealth(conn) {
  const status = String(conn?.testStatus || "").toLowerCase();
  if (status === "error" || status === "refresh-invalid" || conn?.lastError) return "danger";
  if (status === "active") return "success";
  return "neutral";
}

export default function ProviderTopology({ stats }) {
  const [nodes, setNodes] = useState([]);
  const [connections, setConnections] = useState([]);
  const [loading, setLoading] = useState(true);
  const [providersError, setProvidersError] = useState("");
  const [nodesError, setNodesError] = useState("");
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const [nodesResult, providersResult] = await Promise.allSettled([
      fetchJson("/api/provider-nodes"),
      fetchJson("/api/providers?mode=full"),
    ]);

    if (providersResult.status === "fulfilled") {
      setConnections(Array.isArray(providersResult.value?.connections) ? providersResult.value.connections : []);
      setProvidersError("");
    } else {
      setProvidersError(providersResult.reason?.message || "network error");
    }

    if (nodesResult.status === "fulfilled") {
      setNodes(Array.isArray(nodesResult.value?.nodes) ? nodesResult.value.nodes : []);
      setNodesError("");
    } else {
      setNodesError(nodesResult.reason?.message || "network error");
    }

    setLoaded(true);
    setLoading(false);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  const nodeIds = useMemo(() => new Set(nodes.map((node) => node.id)), [nodes]);

  const nodeRows = useMemo(
    () =>
      nodes.map((node) => ({
        node,
        connections: connections.filter((conn) => conn.provider === node.id),
      })),
    [nodes, connections]
  );

  const directGroups = useMemo(() => {
    const map = new Map();
    for (const conn of connections) {
      if (nodeIds.has(conn.provider)) continue;
      const key = conn.provider || "unknown";
      if (!map.has(key)) {
        map.set(key, { id: key, label: providerLabel(key), count: 0, active: 0, errors: 0 });
      }
      const group = map.get(key);
      group.count += 1;
      if (conn.isActive !== false) group.active += 1;
      if (connectionHealth(conn) === "danger" || conn.isActive === false) group.errors += 1;
    }
    return [...map.values()].sort((a, b) => a.label.localeCompare(b.label));
  }, [connections, nodeIds]);

  const activeRequests = Array.isArray(stats?.activeRequests) ? stats.activeRequests : [];
  const recentRequests = Array.isArray(stats?.recentRequests) ? stats.recentRequests : [];
  const errorProvider = stats?.errorProvider || "";
  const activeTotal = activeRequests.reduce((sum, item) => sum + (Number(item.count) || 0), 0);
  const lastRecent = recentRequests[0] || null;

  const activeCountFor = (providerId, label) => {
    return activeRequests
      .filter((item) => item.provider === providerId || item.provider === label)
      .reduce((sum, item) => sum + (Number(item.count) || 0), 0);
  };

  const hasNothing = loaded && !providersError && !nodesError && nodes.length === 0 && connections.length === 0;

  return (
    <Panel className="min-w-0 overflow-hidden">
      <PanelHeader
        title="Provider topology"
        count={loaded && !providersError ? connections.length : undefined}
        actions={
          errorProvider ? (
            <Badge tone="warning" dot className="max-w-[min(14rem,100%)]">Recent errors: {errorProvider}</Badge>
          ) : (
            <Badge tone="success" dot>No recent provider errors</Badge>
          )
        }
      />
      <PanelBody className="flex flex-col gap-4">
        {loading && !loaded ? <Loading label="Loading provider topology" rows={3} /> : null}

        {!loading && providersError && !loaded ? (
          <LoadFailedState
            title="Provider topology could not be loaded"
            message={`${providersError}. Retry to load connections.`}
            onRetry={load}
            retrying={loading}
          />
        ) : null}

        {providersError && loaded ? (
          <LoadFailedState
            title="Provider connections could not be loaded"
            message={`${providersError}. Node names may still be listed, but connections are unknown.`}
            onRetry={load}
            retrying={loading}
          />
        ) : null}

        {nodesError ? (
          <p className="m-0 rounded-[var(--radius-control)] border border-[var(--warning)] bg-[var(--warning-wash)] px-3 py-2 text-sm leading-5 text-[var(--text)]">
            Provider nodes could not be loaded ({nodesError}). Direct providers are still shown.
          </p>
        ) : null}

        {hasNothing ? (
          <div className="flex flex-col items-center gap-3 py-8 text-center">
            <span className="grid size-11 place-items-center rounded-[var(--radius-control)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
              <Icon name="hub" size={22} />
            </span>
            <p className="m-0 text-sm font-semibold text-[var(--text)]">No provider connections are configured.</p>
            <p className="m-0 max-w-prose text-sm leading-5 text-[var(--text-muted)]">
              Add a provider connection to see routing topology and active requests here.
            </p>
            <Link
              href="/dashboard/providers"
              className="hit-target inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-4 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-hover)]"
            >
              Open providers
            </Link>
          </div>
        ) : null}

        {!hasNothing ? (
          <>
            <dl className="m-0 grid grid-cols-2 gap-px overflow-hidden rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--border-subtle)] sm:grid-cols-4">
              {[
                { label: "Active requests", value: formatNumber(activeTotal) },
                { label: "Provider nodes", value: formatNumber(nodes.length) },
                { label: "Direct providers", value: formatNumber(directGroups.length) },
                { label: "Last completed", value: lastRecent ? lastRecent.provider || "N/A" : "N/A" },
              ].map((cell) => (
                <div key={cell.label} className="flex min-w-0 flex-col gap-1 bg-[var(--surface)] px-3 py-2">
                  <dt className="text-micro uppercase text-[var(--text-muted)]">{cell.label}</dt>
                  <dd className="data-text m-0 truncate text-[15px] font-semibold text-[var(--text)]">{cell.value}</dd>
                </div>
              ))}
            </dl>

            <div className="grid min-w-0 gap-4 lg:grid-cols-2">
              <section aria-labelledby="topology-nodes-heading" className="min-w-0">
                <h3 id="topology-nodes-heading" className="m-0 mb-2 text-sm font-semibold text-[var(--text)]">
                  Provider nodes
                </h3>
                {nodeRows.length === 0 ? (
                  <p className="m-0 text-sm text-[var(--text-muted)]">No provider nodes configured.</p>
                ) : (
                  <ul className="m-0 flex list-none flex-col gap-2 p-0">
                    {nodeRows.map(({ node, connections: nodeConnections }) => (
                      <li key={node.id} className="min-w-0 rounded-[var(--radius-control)] border border-[var(--border-subtle)] p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="min-w-0 truncate text-sm font-medium text-[var(--text)]">{node.name || node.id}</span>
                          <span className="data-text rounded-[var(--radius-compact)] bg-[var(--surface-muted)] px-1.5 py-0.5 text-xs text-[var(--text-muted)]">
                            {node.prefix || node.id}
                          </span>
                        </div>
                        <p className="data-text m-0 mt-1 break-all text-xs text-[var(--text-muted)]">
                          {node.baseUrl || "Base URL not recorded"}
                        </p>
                        <ul className="m-0 mt-2 flex list-none flex-col gap-1 border-t border-[var(--border-subtle)] pt-2 p-0">
                          {nodeConnections.length === 0 ? (
                            <li className="text-xs text-[var(--text-muted)]">No bound connections.</li>
                          ) : (
                            nodeConnections.map((conn) => (
                              <li key={conn.id} className="flex min-w-0 flex-wrap items-center justify-between gap-2 text-xs">
                                <span className="min-w-0 truncate text-[var(--text)]">{conn.name || conn.id}</span>
                                <span className="flex items-center gap-1">
                                  {activeCountFor(node.id, node.name) > 0 ? (
                                    <Badge tone="accent" compact>{activeCountFor(node.id, node.name)} active</Badge>
                                  ) : null}
                                  <Badge tone={connectionHealth(conn)} dot compact>
                                    {conn.isActive === false ? "Disabled" : conn.testStatus || "Active"}
                                  </Badge>
                                </span>
                              </li>
                            ))
                          )}
                        </ul>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section aria-labelledby="topology-direct-heading" className="min-w-0">
                <h3 id="topology-direct-heading" className="m-0 mb-2 text-sm font-semibold text-[var(--text)]">
                  Direct providers
                </h3>
                {directGroups.length === 0 ? (
                  <p className="m-0 text-sm text-[var(--text-muted)]">No direct provider connections.</p>
                ) : (
                  <ul className="m-0 flex list-none flex-col gap-1 p-0">
                    {directGroups.map((group) => {
                      const active = activeCountFor(group.id, group.label);
                      return (
                        <li
                          key={group.id}
                          className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] py-2 last:border-b-0"
                        >
                          <span className="min-w-0">
                            <span className="block truncate text-sm text-[var(--text)]">{group.label}</span>
                            <span className="data-text block truncate text-xs text-[var(--text-muted)]">
                              {group.count} connection{group.count === 1 ? "" : "s"}, {group.active} active
                            </span>
                          </span>
                          <span className="flex flex-wrap items-center gap-1">
                            {active > 0 ? <Badge tone="accent" compact>{active} active</Badge> : null}
                            {group.errors > 0 ? <Badge tone="warning" dot compact>{group.errors} issue{group.errors === 1 ? "" : "s"}</Badge> : null}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            </div>

            <section aria-labelledby="topology-live-heading" className="min-w-0 border-t border-[var(--border-subtle)] pt-4">
              <h3 id="topology-live-heading" className="m-0 mb-2 text-sm font-semibold text-[var(--text)]">
                Live activity
              </h3>
              {activeRequests.length > 0 ? (
                <ul className="m-0 mb-3 flex list-none flex-col gap-1 p-0">
                  {activeRequests.map((item, index) => (
                    <li key={`${item.model}-${item.account}-${index}`} className="flex min-w-0 flex-wrap items-center justify-between gap-2 text-sm">
                      <span className="min-w-0 truncate">
                        <span className="data-text text-[13px] text-[var(--text)]">{item.model || "N/A"}</span>
                        <span className="text-[var(--text-muted)]"> on {item.provider || "N/A"}</span>
                      </span>
                      <span className="flex items-center gap-2">
                        <span className="truncate text-xs text-[var(--text-muted)]">{item.account || "N/A"}</span>
                        <Badge tone="accent" compact>{item.count || 0} active</Badge>
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="m-0 mb-3 text-sm text-[var(--text-muted)]">No active requests right now.</p>
              )}

              <h4 className="m-0 mb-1 text-xs font-medium text-[var(--text-muted)]">Recent requests</h4>
              {recentRequests.length === 0 ? (
                <p className="m-0 text-sm text-[var(--text-muted)]">No recent requests recorded.</p>
              ) : (
                <div className="max-w-full overflow-x-auto">
                  <table className="w-full min-w-[520px] border-collapse text-start text-[13px]">
                    <thead>
                      <tr>
                        {["When", "Model", "Provider", "Tokens", "Status"].map((label, index) => (
                          <th
                            key={label}
                            scope="col"
                            className={`border-b border-[var(--border-subtle)] py-1.5 pe-3 font-medium text-[var(--text-muted)] ${index >= 3 ? "text-end" : "text-start"}`}
                          >
                            {label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {recentRequests.slice(0, 6).map((item, index) => (
                        <tr key={`${item.timestamp}-${index}`} className="border-b border-[var(--border-subtle)] last:border-b-0">
                          <td className="whitespace-nowrap py-1.5 pe-3 data-text text-[var(--text-muted)]">
                            {item.timestamp ? formatClock(item.timestamp) : "Not recorded"}
                          </td>
                          <td className="max-w-[10rem] truncate py-1.5 pe-3" title={item.model || undefined}>{item.model || "N/A"}</td>
                          <td className="py-1.5 pe-3">{item.provider || "N/A"}</td>
                          <td className="data-text py-1.5 pe-3 text-end">
                            {formatNumber((Number(item.promptTokens) || 0) + (Number(item.completionTokens) || 0))}
                          </td>
                          <td className="py-1.5 text-end">
                            <Badge tone={item.status === "ok" || item.status === "success" ? "success" : "warning"} compact>
                              {item.status || "N/A"}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        ) : null}

        {!loading && loaded ? (
          <div className="flex justify-end">
            <Button variant="ghost" size="sm" icon="refresh" onClick={load} disabled={loading}>
              {loading ? "Refreshing..." : "Refresh topology"}
            </Button>
          </div>
        ) : null}
      </PanelBody>
    </Panel>
  );
}

ProviderTopology.propTypes = {
  stats: PropTypes.object,
};
