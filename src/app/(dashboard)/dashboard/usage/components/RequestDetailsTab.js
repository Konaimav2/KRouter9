"use client";

import { useState, useEffect, useCallback } from "react";
import { BrainCircuit, ChevronRight, ImageIcon, Languages, LogIn, LogOut } from "lucide-react";
import Button from "@/shared/components/Button";
import Drawer from "@/shared/components/Drawer";
import Pagination from "@/shared/components/Pagination";
import { cn } from "@/shared/utils/cn";
import LoadFailedState from "@/shared/components/LoadFailedState";
import { AI_PROVIDERS, getProviderByAlias } from "@/shared/constants/providers";
import { deriveListFields } from "./usageMeta.js";
import { getInputTokens, getOutputTokens, getCachedTokens, getCacheCreationTokens } from "./tokenDisplay";

let providerNameCache = null;
let providerNodesCache = null;

async function fetchProviderNames() {
  if (providerNameCache && providerNodesCache) {
    return { providerNameCache, providerNodesCache };
  }

  const nodesRes = await fetch("/api/provider-nodes");
  const nodesData = await nodesRes.json();
  const nodes = nodesData.nodes || [];
  providerNodesCache = {};

  for (const node of nodes) {
    providerNodesCache[node.id] = node.name;
  }

  providerNameCache = {
    ...AI_PROVIDERS,
    ...providerNodesCache
  };

  return { providerNameCache, providerNodesCache };
}

function getProviderName(providerId, cache) {
  if (!providerId) return providerId;
  if (!cache) return providerId;

  const cached = cache[providerId];

  if (typeof cached === 'string') {
    return cached;
  }

  if (cached?.name) {
    return cached.name;
  }

  const providerConfig = getProviderByAlias(providerId) || AI_PROVIDERS[providerId];
  return providerConfig?.name || providerId;
}

const SECTION_ICONS = { input: LogIn, translate: Languages, data_object: Languages, output: LogOut };

function CollapsibleSection({ title, children, defaultOpen = false, icon = null }) {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const SectionIcon = icon ? SECTION_ICONS[icon] : null;

  return (
    <div className="overflow-hidden rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)]">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        aria-expanded={isOpen}
        className="flex min-h-[var(--touch-min)] w-full items-center justify-between gap-3 bg-[var(--surface-muted)] p-3 text-start hover:bg-[var(--surface-hover)]"
      >
        <div className="flex min-w-0 items-center gap-2">
          {SectionIcon && <SectionIcon aria-hidden="true" size={18} className="shrink-0 text-[var(--text-muted)]" />}
          <span className="min-w-0 break-words text-sm font-semibold text-[var(--text)]">{title}</span>
        </div>
        <ChevronRight aria-hidden="true" size={20} className={cn("shrink-0 text-[var(--text-muted)] transition-transform duration-200", isOpen ? "rotate-90" : "")} />
      </button>

      {isOpen && (
        <div className="border-t border-[var(--border-subtle)] p-4">
          {children}
        </div>
      )}
    </div>
  );
}

function statusPillClass(ok) {
  return ok ? "usage-pill usage-pill--success" : "usage-pill usage-pill--danger";
}

function DetailCode({ children }) {
  return <pre className="code-surface max-h-[300px] max-w-full overflow-auto rounded-[var(--radius-control)] border border-[var(--border)] p-3 font-mono text-[13px] leading-[18px] sm:p-4">
    {children}
  </pre>;
}

export default function RequestDetailsTab() {
  const [details, setDetails] = useState([]);
  const [allTime, setAllTime] = useState(null);
  const [pagination, setPagination] = useState({
    page: 1,
    pageSize: 20,
    totalItems: 0,
    totalPages: 0
  });
  const [loading, setLoading] = useState(false);
  // A failed load is distinct from "No request details found".
  const [detailsError, setDetailsError] = useState(false);
  const [selectedDetail, setSelectedDetail] = useState(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [providers, setProviders] = useState([]);
  const [providerNameCache, setProviderNameCache] = useState(null);
  const [filters, setFilters] = useState({
    provider: "",
    startDate: "",
    endDate: ""
  });

  const fetchProviders = useCallback(async () => {
    try {
      const res = await fetch("/api/usage/providers");
      const data = await res.json();
      setProviders(data.providers || []);

      const cache = await fetchProviderNames();
      setProviderNameCache(cache.providerNameCache);
    } catch (error) {
      console.error("Failed to fetch providers:", error);
    }
  }, []);

  const fetchDetails = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: pagination.page.toString(),
        pageSize: pagination.pageSize.toString()
      });
      if (filters.provider) params.append("provider", filters.provider);
      if (filters.startDate) params.append("startDate", filters.startDate);
      if (filters.endDate) params.append("endDate", filters.endDate);

      const res = await fetch(`/api/usage/request-details?${params}`);
      if (!res.ok) throw new Error(`Request details failed (HTTP ${res.status})`);
      const data = await res.json();

      setDetails(data.details || []);
      setAllTime(data.allTime || null);
      setPagination(prev => ({ ...prev, ...data.pagination }));
      setDetailsError(false);
    } catch (error) {
      console.error("Failed to fetch request details:", error);
      setDetailsError(true);
    } finally {
      setLoading(false);
    }
  }, [pagination.page, pagination.pageSize, filters]);

  useEffect(() => {
    // Provider options are loaded when the details tab mounts.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchProviders();
  }, [fetchProviders]);

  useEffect(() => {
    // Detail rows are loaded whenever pagination or filters change.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchDetails();
  }, [fetchDetails]);

  const handleViewDetail = (detail) => {
    setSelectedDetail(detail);
    setIsDrawerOpen(true);
  };

  const handlePageChange = (newPage) => {
    setPagination(prev => ({ ...prev, page: newPage }));
  };

  const handlePageSizeChange = (newPageSize) => {
    setPagination(prev => ({ ...prev, pageSize: newPageSize, page: 1 }));
  };

  const handleClearFilters = () => {
    setFilters({ provider: "", startDate: "", endDate: "" });
  };

  const hasFilters = Boolean(filters.provider || filters.startDate || filters.endDate);
  const inputClass = "h-11 w-full min-w-0 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-base text-[var(--text)] sm:text-sm";

  return (
    <div className="wr-usage flex min-w-0 flex-col gap-6">
      {/* NewAPI-style all-time totals strip */}
      {allTime && (
        <dl className="usage-metrics min-w-0">
          <div className="flex min-w-0 flex-col gap-1 px-4 py-3">
            <dt className="text-xs font-semibold uppercase tracking-[var(--tracking-label)] text-[var(--text-muted)]">Requests</dt>
            <dd className="break-all font-mono text-xl font-bold tabular-nums text-[var(--text)] sm:text-2xl">{new Intl.NumberFormat().format(allTime.requests || 0)}</dd>
          </div>
          <div className="flex min-w-0 flex-col gap-1 px-4 py-3">
            <dt className="text-xs font-semibold uppercase tracking-[var(--tracking-label)] text-[var(--text-muted)]">Input Tokens</dt>
            <dd className="break-all font-mono text-xl font-bold tabular-nums text-[var(--accent)] sm:text-2xl">{new Intl.NumberFormat().format(allTime.promptTokens || 0)}</dd>
          </div>
          <div className="flex min-w-0 flex-col gap-1 px-4 py-3">
            <dt className="text-xs font-semibold uppercase tracking-[var(--tracking-label)] text-[var(--text-muted)]">Cached</dt>
            <dd className="break-all font-mono text-xl font-bold tabular-nums text-[var(--info)] sm:text-2xl">{new Intl.NumberFormat().format(allTime.cachedTokens || 0)}</dd>
          </div>
          <div className="flex min-w-0 flex-col gap-1 px-4 py-3">
            <dt className="text-xs font-semibold uppercase tracking-[var(--tracking-label)] text-[var(--text-muted)]">Output Tokens</dt>
            <dd className="break-all font-mono text-xl font-bold tabular-nums text-[var(--success)] sm:text-2xl">{new Intl.NumberFormat().format(allTime.completionTokens || 0)}</dd>
          </div>
          <div className="flex min-w-0 flex-col gap-1 px-4 py-3">
            <dt className="text-xs font-semibold uppercase tracking-[var(--tracking-label)] text-[var(--text-muted)]">Est. Cost</dt>
            <dd className="break-all font-mono text-xl font-bold tabular-nums text-[var(--warning)] sm:text-2xl">~${(allTime.cost || 0).toFixed(2)}</dd>
          </div>
        </dl>
      )}

      <section className="usage-panel p-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex min-w-0 flex-col gap-2">
            <label htmlFor="provider-filter" className="text-sm font-medium text-[var(--text)]">Provider</label>
            <select
              id="provider-filter"
              value={filters.provider}
              onChange={(e) => setFilters({ ...filters, provider: e.target.value })}
              className={cn(inputClass, "cursor-pointer")}
              style={{ colorScheme: 'auto' }}
            >
              <option value="">All Providers</option>
              {providers.map((provider) => (
                <option key={provider.id} value={provider.id}>
                  {provider.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex min-w-0 flex-col gap-2">
            <label htmlFor="start-date-filter" className="text-sm font-medium text-[var(--text)]">Start Date</label>
            <input
              id="start-date-filter"
              type="datetime-local"
              value={filters.startDate}
              onChange={(e) => setFilters({ ...filters, startDate: e.target.value })}
              className={inputClass}
            />
          </div>

          <div className="flex min-w-0 flex-col gap-2">
            <label htmlFor="end-date-filter" className="text-sm font-medium text-[var(--text)]">End Date</label>
            <input
              id="end-date-filter"
              type="datetime-local"
              value={filters.endDate}
              onChange={(e) => setFilters({ ...filters, endDate: e.target.value })}
              className={inputClass}
            />
          </div>

          <div className="flex min-w-0 flex-col gap-2 sm:col-span-2 lg:col-span-1">
            <span className="hidden text-sm font-medium text-[var(--text)] opacity-0 lg:block" aria-hidden="true">Clear</span>
            <Button
              variant="secondary"
              onClick={handleClearFilters}
              disabled={!hasFilters}
              className="w-full min-h-[var(--touch-min)]"
            >
              Clear Filters
            </Button>
          </div>
        </div>
      </section>

      <section className="usage-panel min-w-0 max-w-full overflow-hidden">
        <div className="usage-table-scroll max-w-full" role="region" aria-label="Request details table; scroll horizontally for additional columns" tabIndex={0}>
          <table className="usage-data-table usage-table w-full min-w-[1380px]">
            <thead className="text-[var(--text-muted)]">
              <tr>
                <th scope="col" className="px-3 py-2 text-start">Timestamp</th>
                <th scope="col" className="px-3 py-2 text-start">Model</th>
                <th scope="col" className="px-3 py-2 text-start">Provider</th>
                <th scope="col" className="px-3 py-2 text-start">IP</th>
                <th scope="col" className="px-3 py-2 text-start">Status</th>
                <th scope="col" className="px-3 py-2 text-start">Status code</th>
                <th scope="col" className="px-3 py-2 text-start">API key</th>
                <th scope="col" className="px-3 py-2 text-start">Error excerpt</th>
                <th scope="col" className="px-3 py-2 text-end">Input Tokens</th>
                <th scope="col" className="px-3 py-2 text-end">Cached</th>
                <th scope="col" className="px-3 py-2 text-end">Cache Creation</th>
                <th scope="col" className="px-3 py-2 text-end">Output Tokens</th>
                <th scope="col" className="px-3 py-2 text-end">Cost</th>
                <th scope="col" className="px-3 py-2 text-start">Latency</th>
                <th scope="col" className="px-3 py-2 text-center">Action</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 6 }, (_, index) => (
                  <tr key={index} aria-hidden="true">
                    <td colSpan="15" className="h-11 bg-[var(--surface-muted)]" />
                  </tr>
                ))
              ) : detailsError ? (
                <tr>
                  <td colSpan="15" className="p-4">
                    <LoadFailedState
                      title="Request details unavailable"
                      message="Request details could not be loaded. Retry to load them again."
                      onRetry={fetchDetails}
                    />
                  </td>
                </tr>
              ) : details.length === 0 ? (
                <tr>
                  <td colSpan="15" className="px-3 py-8 text-center text-[var(--text-muted)]">
                    <p>No request details found</p>
                    {hasFilters && <button type="button" onClick={handleClearFilters} className="mt-2 inline-flex min-h-[var(--touch-min)] items-center px-2 text-sm font-medium text-[var(--accent)] underline">Clear filters</button>}
                  </td>
                </tr>
              ) : (
                details.map((detail, index) => {
                  const listFields = deriveListFields(detail);
                  const ok = detail.status === "success";
                  const code = detail.statusCode ?? detail.httpStatus ?? detail.errorCode;
                  const statusText = `${detail.status || "N/A"}${!ok && code ? ` · ${code}` : ""}`;
                  const inputTokens = getInputTokens(detail.tokens);
                  const cachedTokens = getCachedTokens(detail.tokens);
                  const cacheCreationTokens = getCacheCreationTokens(detail.tokens);
                  const outputTokens = getOutputTokens(detail.tokens);
                  return (
                  <tr
                    key={`${detail.id}-${index}`}
                    className="border-t border-[var(--border-subtle)] hover:bg-[var(--surface-hover)]"
                  >
                    <td className="whitespace-nowrap px-3 py-2 text-[var(--text)]" title={detail.timestamp ? new Date(detail.timestamp).toLocaleString() : "Not recorded"}>
                      {detail.timestamp ? new Date(detail.timestamp).toLocaleString() : "Not recorded"}
                    </td>
                    <td className="max-w-[260px] truncate px-3 py-2 font-mono text-[var(--text)]" title={detail.model || ""}>
                      {detail.model || "N/A"}
                    </td>
                    <td className="max-w-[180px] truncate px-3 py-2 text-[var(--text)]" title={getProviderName(detail.provider, providerNameCache) || ""}>
                       <span className="font-medium">
                         {getProviderName(detail.provider, providerNameCache) || "N/A"}
                       </span>
                     </td>
                    <td className="max-w-[140px] truncate px-3 py-2 font-mono text-[var(--text-muted)]" title={detail.clientIp || ""}>
                      {detail.clientIp || "N/A"}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2">
                      <span className={statusPillClass(ok)}>
                        {statusText}
                      </span>
                    </td>
                    <td className="px-3 py-2 font-mono tabular-nums text-[var(--text)]">{listFields.statusCode ?? "N/A"}</td>
                    <td className="max-w-[180px] px-3 py-2 text-[var(--text)]"><span>{listFields.keyName || "N/A"}</span>{listFields.apiKeyMasked && <span className="mt-1 block font-mono text-xs text-[var(--text-muted)]">{listFields.apiKeyMasked}</span>}</td>
                    <td className="max-w-[260px] px-3 py-2 text-[var(--danger)]"><span className="line-clamp-2">{listFields.errorExcerpt || "N/A"}</span></td>
                    <td className="whitespace-nowrap px-3 py-2 text-end font-mono tabular-nums text-[var(--text)]">{inputTokens.toLocaleString()}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-end font-mono tabular-nums text-[var(--text)]">{cachedTokens > 0 ? cachedTokens.toLocaleString() : "N/A"}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-end font-mono tabular-nums text-[var(--text)]">{cacheCreationTokens > 0 ? cacheCreationTokens.toLocaleString() : "N/A"}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-end font-mono tabular-nums text-[var(--text)]">{outputTokens.toLocaleString()}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-end font-mono tabular-nums text-[var(--text)]">{typeof detail.cost === "number" ? `$${detail.cost.toFixed(4)}` : "N/A"}</td>
                    <td className="px-3 py-2 text-[var(--text-muted)]">
                      <div className="flex flex-col gap-0.5">
                        <div>TTFT: <span className="font-mono tabular-nums">{detail.latency?.ttft || 0}ms</span></div>
                        <div>Total: <span className="font-mono tabular-nums">{detail.latency?.total || 0}ms</span></div>
                      </div>
                    </td>
                    <td className="px-3 py-2 text-center">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => handleViewDetail(detail)}
                        className="min-h-[var(--touch-min)]"
                      >
                        Detail
                      </Button>
                    </td>
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {!loading && details.length > 0 && (
          <div className="border-t border-[var(--border-subtle)]">
            <Pagination
              currentPage={pagination.page}
              pageSize={pagination.pageSize}
              totalItems={pagination.totalItems}
              onPageChange={handlePageChange}
              onPageSizeChange={handlePageSizeChange}
            />
          </div>
        )}
      </section>

      <Drawer
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        title="Request Details"
        width="lg"
      >
        {selectedDetail && (
          <div className="space-y-6">
            <div className="grid min-w-0 grid-cols-1 gap-4 text-sm sm:grid-cols-2">
              <div>
                <span className="text-[var(--text-muted)]">ID:</span>{" "}
                <span className="break-all font-mono text-[var(--text)]">{selectedDetail.id}</span>
              </div>
              <div>
                <span className="text-[var(--text-muted)]">Timestamp:</span>{" "}
                <span className="text-[var(--text)]">{selectedDetail.timestamp ? new Date(selectedDetail.timestamp).toLocaleString() : "Not recorded"}</span>
              </div>
              <div>
                 <span className="text-[var(--text-muted)]">Provider:</span>{" "}
                 <span className="font-medium text-[var(--text)]">{getProviderName(selectedDetail.provider, providerNameCache) || "N/A"}</span>
               </div>
              <div>
                <span className="text-[var(--text-muted)]">Model:</span>{" "}
                <span className="break-all font-mono text-[var(--text)]">{selectedDetail.model || "N/A"}</span>
              </div>
              <div>
                <span className="text-[var(--text-muted)]">Status:</span>{" "}
                <span className={statusPillClass(selectedDetail.status === "success")}>
                  {selectedDetail.status || "N/A"}{selectedDetail.status !== "success" && (selectedDetail.statusCode ?? selectedDetail.httpStatus ?? selectedDetail.errorCode) ? ` · ${selectedDetail.statusCode ?? selectedDetail.httpStatus ?? selectedDetail.errorCode}` : ""}
                </span>
              </div>
              <div>
                <span className="text-[var(--text-muted)]">Status code:</span>{" "}
                <span className="font-mono tabular-nums text-[var(--text)]">{deriveListFields(selectedDetail).statusCode ?? "N/A"}</span>
              </div>
              <div>
                <span className="text-[var(--text-muted)]">API key:</span>{" "}
                <span className="text-[var(--text)]">{deriveListFields(selectedDetail).keyName || "N/A"}</span>
                {deriveListFields(selectedDetail).apiKeyMasked && <span className="ms-2 font-mono text-xs text-[var(--text-muted)]">{deriveListFields(selectedDetail).apiKeyMasked}</span>}
              </div>
              {deriveListFields(selectedDetail).errorExcerpt && (
                <div className="sm:col-span-2">
                  <span className="text-[var(--text-muted)]">Error excerpt:</span>{" "}
                  <span className="break-words text-[var(--text)]">{deriveListFields(selectedDetail).errorExcerpt}</span>
                </div>
              )}
              <div>
                <span className="text-[var(--text-muted)]">Latency:</span>{" "}
                <span className="font-mono tabular-nums text-[var(--text)]">
                  TTFT {selectedDetail.latency?.ttft || 0}ms / Total {selectedDetail.latency?.total || 0}ms
                </span>
              </div>
              <div>
                <span className="text-[var(--text-muted)]">Input Tokens:</span>{" "}
                <span className="font-mono tabular-nums text-[var(--text)]">
                  {getInputTokens(selectedDetail.tokens).toLocaleString()}
                </span>
              </div>
              {getCachedTokens(selectedDetail.tokens) > 0 && (
                <div>
                  <span className="text-[var(--text-muted)]">Cached Tokens:</span>{" "}
                  <span className="font-mono tabular-nums text-[var(--text)]">
                    {getCachedTokens(selectedDetail.tokens).toLocaleString()}
                  </span>
                </div>
              )}
              {getCacheCreationTokens(selectedDetail.tokens) > 0 && (
                <div>
                  <span className="text-[var(--text-muted)]">Cache Creation:</span>{" "}
                  <span className="font-mono tabular-nums text-[var(--text)]">
                    {getCacheCreationTokens(selectedDetail.tokens).toLocaleString()}
                  </span>
                </div>
              )}
              <div>
                <span className="text-[var(--text-muted)]">Output Tokens:</span>{" "}
                <span className="font-mono tabular-nums text-[var(--text)]">
                  {getOutputTokens(selectedDetail.tokens).toLocaleString()}
                </span>
              </div>
              {typeof selectedDetail.cost === "number" && (
                <div>
                  <span className="text-[var(--text-muted)]">Est. Cost:</span>{" "}
                  <span className="font-mono tabular-nums text-[var(--text)]">
                    ${selectedDetail.cost.toFixed(4)}
                  </span>
                </div>
              )}
              {selectedDetail.clientIp && (
                <div>
                  <span className="text-[var(--text-muted)]">Client IP:</span>{" "}
                  <span className="font-mono text-[var(--text)]">{selectedDetail.clientIp}</span>
                </div>
              )}
            </div>

            {selectedDetail.pxpipe && (
              <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] p-4">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <ImageIcon aria-hidden="true" size={18} className="text-[var(--text-muted)]" />
                  <span className="text-sm font-semibold text-[var(--text)]">PXPIPE</span>
                  <span className={`usage-pill ${selectedDetail.pxpipe.applied ? "usage-pill--success" : "usage-pill--warning"}`}>
                    {selectedDetail.pxpipe.applied ? "Activated" : "Skipped"}
                  </span>
                </div>
                {selectedDetail.pxpipe.applied ? (
                  <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                    <div>
                      <span className="block text-xs text-[var(--text-muted)]">Original (est.)</span>
                      <span className="font-mono tabular-nums text-[var(--text)]">{(selectedDetail.pxpipe.tokensBeforeEst || 0).toLocaleString()} tokens</span>
                    </div>
                    <div>
                      <span className="block text-xs text-[var(--text-muted)]">Compressed (est.)</span>
                      <span className="font-mono tabular-nums text-[var(--text)]">{(selectedDetail.pxpipe.tokensAfterEst || 0).toLocaleString()} tokens</span>
                    </div>
                    <div>
                      <span className="block text-xs text-[var(--text-muted)]">Saved</span>
                      <span className="font-mono tabular-nums text-[var(--success)]">{selectedDetail.pxpipe.savedPct || 0}%</span>
                    </div>
                    <div>
                      <span className="block text-xs text-[var(--text-muted)]">Images</span>
                      <span className="font-mono tabular-nums text-[var(--text)]">{selectedDetail.pxpipe.imageCount || 0} ({selectedDetail.pxpipe.durationMs || 0}ms)</span>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-[var(--text-muted)]">
                    Reason: <span className="font-mono">{selectedDetail.pxpipe.reason}</span>
                    {selectedDetail.pxpipe.detail ? `: ${selectedDetail.pxpipe.detail}` : ""}
                  </p>
                )}
              </div>
            )}

            <div className="space-y-4">
              <CollapsibleSection title="1. Client Request (Input)" defaultOpen={true} icon="input">
                <DetailCode>{JSON.stringify(selectedDetail.request, null, 2)}</DetailCode>
              </CollapsibleSection>

              {selectedDetail.providerRequest && (
                <CollapsibleSection title="2. Provider Request (Translated)" icon="translate">
                  <DetailCode>{JSON.stringify(selectedDetail.providerRequest, null, 2)}</DetailCode>
                </CollapsibleSection>
              )}

              {selectedDetail.providerResponse && (
                <CollapsibleSection title="3. Provider Response (Raw)" icon="data_object">
                  <DetailCode>
                    {typeof selectedDetail.providerResponse === 'object'
                      ? JSON.stringify(selectedDetail.providerResponse, null, 2)
                      : selectedDetail.providerResponse
                    }
                  </DetailCode>
                </CollapsibleSection>
              )}

              <CollapsibleSection title="4. Client Response (Final)" defaultOpen={true} icon="output">
                {selectedDetail.response?.thinking && (
                  <div className="mb-4">
                    <h4 className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[var(--tracking-label)] text-[var(--text-muted)]">
                      <BrainCircuit aria-hidden="true" size={16} />
                      Thinking Process
                    </h4>
                    <DetailCode>{selectedDetail.response.thinking}</DetailCode>
                  </div>
                )}

                <h4 className="mb-2 text-xs font-semibold uppercase tracking-[var(--tracking-label)] text-[var(--text-muted)]">
                  Content
                </h4>
                <DetailCode>{selectedDetail.response?.content || "[No content]"}</DetailCode>
              </CollapsibleSection>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}
