"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Panel,
  PanelHeader,
  PanelBody,
  Button,
  Input,
  Select,
  Badge,
  Drawer,
  Pagination,
  CopyButton,
  Icon,
  LoadFailedState,
  Loading,
  cn,
} from "@/shared/components";
import { deriveListFields, LOCAL_KEY_LABEL } from "./usageMeta.js";
import {
  formatNumber,
  formatCost,
  formatTimestamp,
  latencyTextOf,
  tokenTotalsOf,
} from "./format";

const EMPTY_FILTERS = { provider: "", status: "", model: "", startDate: "", endDate: "" };
const PAGE_SIZE = 20;

function statusTone(status) {
  const value = String(status || "").toLowerCase();
  if (value === "success" || value === "ok" || value === "completed") return "success";
  if (value === "error" || value === "failed" || value === "failure") return "danger";
  if (value) return "warning";
  return "neutral";
}

export default function RequestDetailsTab() {
  const [providers, setProviders] = useState([]);
  const [providersError, setProvidersError] = useState("");
  const [providersLoading, setProvidersLoading] = useState(true);

  const [draft, setDraft] = useState(EMPTY_FILTERS);
  const [applied, setApplied] = useState(EMPTY_FILTERS);
  const [formError, setFormError] = useState("");
  const [page, setPage] = useState(1);

  const [details, setDetails] = useState([]);
  const [allTime, setAllTime] = useState(null);
  const [pagination, setPagination] = useState({ page: 1, pageSize: PAGE_SIZE, totalItems: 0, totalPages: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedDetail, setSelectedDetail] = useState(null);

  const reqRef = useRef(0);

  const loadProviders = useCallback(async () => {
    setProvidersLoading(true);
    setProvidersError("");
    try {
      const res = await fetch("/api/usage/providers", { cache: "no-store" });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
      setProviders(Array.isArray(data?.providers) ? data.providers : []);
    } catch (err) {
      setProvidersError(err?.message || "network error");
    } finally {
      setProvidersLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadProviders();
  }, [loadProviders]);

  const providerNames = useMemo(() => {
    const map = {};
    for (const provider of providers) {
      if (provider?.id) map[provider.id] = provider.name || provider.id;
    }
    return map;
  }, [providers]);

  const fetchDetails = useCallback(async () => {
    const reqId = ++reqRef.current;
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
      if (applied.provider) params.set("provider", applied.provider);
      if (applied.status) params.set("status", applied.status);
      if (applied.model.trim()) params.set("model", applied.model.trim());
      if (applied.startDate) {
        const start = new Date(applied.startDate);
        if (Number.isFinite(start.getTime())) params.set("startDate", start.toISOString());
      }
      if (applied.endDate) {
        const end = new Date(applied.endDate);
        if (Number.isFinite(end.getTime())) params.set("endDate", end.toISOString());
      }
      const res = await fetch(`/api/usage/request-details?${params.toString()}`, { cache: "no-store" });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error || `HTTP ${res.status}`);
      if (reqId !== reqRef.current) return;
      setDetails(Array.isArray(body?.details) ? body.details : []);
      setAllTime(body?.allTime || null);
      setPagination({ page: page, pageSize: PAGE_SIZE, ...(body?.pagination || {}) });
      setError("");
    } catch (err) {
      if (reqId !== reqRef.current) return;
      setError(err?.message || "network error");
    } finally {
      if (reqId === reqRef.current) setLoading(false);
    }
  }, [applied, page]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchDetails();
  }, [fetchDetails]);

  const hasFilters = Boolean(
    applied.provider || applied.status || applied.model.trim() || applied.startDate || applied.endDate
  );

  const applyFilters = (event) => {
    event?.preventDefault?.();
    if (draft.startDate && draft.endDate) {
      const start = new Date(draft.startDate);
      const end = new Date(draft.endDate);
      if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) {
        setFormError("Choose valid Start and End times.");
        return;
      }
      if (start > end) {
        setFormError("Start must not be after End.");
        return;
      }
    }
    setFormError("");
    setApplied({ ...draft });
    setPage(1);
  };

  const clearFilters = () => {
    setDraft(EMPTY_FILTERS);
    setApplied(EMPTY_FILTERS);
    setFormError("");
    setPage(1);
  };

  const tableRows = useMemo(
    () =>
      details.map((detail, index) => {
        const derived = deriveListFields(detail);
        return {
          key: detail.id || index,
          detail,
          derived,
          tokens: tokenTotalsOf(detail.tokens),
        };
      }),
    [details]
  );

  const totalPages = Math.max(1, Number(pagination.totalPages) || 1);
  const totalItems = Number(pagination.totalItems) || 0;

  const selectedDerived = selectedDetail ? deriveListFields(selectedDetail) : null;
  const selectedTokens = selectedDetail ? tokenTotalsOf(selectedDetail.tokens) : null;

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {allTime ? (
        <Panel className="min-w-0 overflow-hidden">
          <dl className="m-0 grid grid-cols-2 gap-px bg-[var(--border-subtle)] sm:grid-cols-3 lg:grid-cols-5">
            {[
              { label: "Requests", value: formatNumber(allTime.requests) },
              { label: "Input tokens", value: formatNumber(allTime.promptTokens) },
              { label: "Cached tokens", value: formatNumber(allTime.cachedTokens) },
              { label: "Output tokens", value: formatNumber(allTime.completionTokens) },
              { label: "Est. cost", value: formatCost(allTime.cost) },
            ].map((cell) => (
              <div key={cell.label} className="flex min-w-0 flex-col gap-1 bg-[var(--surface)] px-4 py-3">
                <dt className="text-micro uppercase text-[var(--text-muted)]">{cell.label}</dt>
                <dd className="data-text m-0 break-words text-[20px] leading-6 font-semibold text-[var(--text)] sm:text-[22px] sm:leading-7">{cell.value}</dd>
              </div>
            ))}
          </dl>
        </Panel>
      ) : null}

      {providersError ? (
        <LoadFailedState
          title="Provider filter options could not be loaded"
          message={`${providersError}. You can still filter by status and date.`}
          onRetry={loadProviders}
          retrying={providersLoading}
        />
      ) : null}

      <Panel className="min-w-0">
        <PanelHeader title="Filters" />
        <PanelBody>
          <form onSubmit={applyFilters} className="flex min-w-0 flex-col gap-3">
            <div className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <Select
                label="Provider"
                value={draft.provider}
                onChange={(event) => setDraft((prev) => ({ ...prev, provider: event.target.value }))}
                disabled={providersLoading}
              >
                <option value="">All providers</option>
                {providers.map((provider) => (
                  <option key={provider.id} value={provider.id}>
                    {provider.name || provider.id}
                  </option>
                ))}
              </Select>
              <Select
                label="Status"
                value={draft.status}
                onChange={(event) => setDraft((prev) => ({ ...prev, status: event.target.value }))}
              >
                <option value="">All statuses</option>
                <option value="success">Success</option>
                <option value="error">Error</option>
              </Select>
              <Input
                label="Model"
                value={draft.model}
                onChange={(event) => setDraft((prev) => ({ ...prev, model: event.target.value }))}
                placeholder="Exact model id"
              />
              <Input
                label="Start"
                type="datetime-local"
                value={draft.startDate}
                onChange={(event) => setDraft((prev) => ({ ...prev, startDate: event.target.value }))}
                className="[color-scheme:light] dark:[color-scheme:dark]"
              />
              <Input
                label="End"
                type="datetime-local"
                value={draft.endDate}
                onChange={(event) => setDraft((prev) => ({ ...prev, endDate: event.target.value }))}
                className="[color-scheme:light] dark:[color-scheme:dark]"
              />
              <div className="flex flex-wrap items-end gap-2">
                <Button type="submit" icon="filter_alt">
                  Apply filters
                </Button>
                <Button type="button" variant="secondary" onClick={clearFilters} disabled={!hasFilters && !draft.model && !draft.startDate && !draft.endDate}>
                  Clear filters
                </Button>
              </div>
            </div>
            {formError ? (
              <p role="alert" className="m-0 text-sm text-[var(--danger)]">
                {formError}
              </p>
            ) : null}
          </form>
        </PanelBody>
      </Panel>

      <Panel className="min-w-0 overflow-hidden">
        <PanelHeader
          title="Request details"
          count={!loading && !error ? totalItems : undefined}
          actions={<span className="text-xs text-[var(--text-muted)]">Payloads redacted</span>}
        />
        {loading && details.length === 0 ? (
          <PanelBody>
            <Loading label="Loading request details" rows={6} />
          </PanelBody>
        ) : null}
        {!loading && error ? (
          <PanelBody>
            <LoadFailedState
              title="Request details could not be loaded"
              message={`${error}. Retry to load the request list.`}
              onRetry={fetchDetails}
              retrying={loading}
            />
          </PanelBody>
        ) : null}
        {!loading && !error && tableRows.length === 0 ? (
          <PanelBody className="flex flex-col items-center gap-3 py-10 text-center">
            <span className="grid size-11 place-items-center rounded-[var(--radius-control)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
              <Icon name="receipt_long" size={22} />
            </span>
            <p className="m-0 text-sm font-semibold text-[var(--text)]">No request details recorded.</p>
            <p className="m-0 max-w-prose text-sm leading-5 text-[var(--text-muted)]">
              {hasFilters
                ? "No request details match these filters. Clear the filters or widen the dates."
                : "Request details appear here when observability logging is enabled and requests complete."}
            </p>
            <Button variant="secondary" size="sm" onClick={hasFilters ? clearFilters : fetchDetails}>
              {hasFilters ? "Clear filters" : "Refresh"}
            </Button>
          </PanelBody>
        ) : null}
        {tableRows.length > 0 && !error ? (
          <>
            <div
              className="max-w-full overflow-x-auto"
              role="region"
              aria-label="Request details table; scroll horizontally for more columns"
              tabIndex={0}
            >
              <table className={cn("w-full min-w-[1120px] border-collapse text-start text-[13px]", loading && "opacity-60")}>
                <thead>
                  <tr>
                    {[
                      { label: "Timestamp", numeric: false },
                      { label: "Model", numeric: false },
                      { label: "Provider", numeric: false },
                      { label: "Status", numeric: false },
                      { label: "Code", numeric: true },
                      { label: "API key", numeric: false },
                      { label: "Error excerpt", numeric: false },
                      { label: "Input", numeric: true },
                      { label: "Cached", numeric: true },
                      { label: "Output", numeric: true },
                      { label: "Cost", numeric: true },
                      { label: "Latency", numeric: true },
                      { label: "Details", numeric: false },
                    ].map((col, index) => (
                      <th
                        key={col.label}
                        scope="col"
                        className={cn(
                          "sticky top-0 z-10 whitespace-nowrap border-b border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 font-medium text-[var(--text-muted)]",
                          col.numeric ? "text-end" : "text-start",
                          index === 0 && "min-[480px]:sticky min-[480px]:start-0 z-20"
                        )}
                      >
                        {col.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {tableRows.map(({ key, detail, derived, tokens }) => {
                    const providerName = providerNames[detail.provider] || detail.provider || null;
                    return (
                      <tr
                        key={key}
                        className="group border-b border-[var(--border-subtle)] last:border-b-0 hover:bg-[var(--surface-hover)]"
                      >
                        <td className="whitespace-nowrap bg-[var(--surface)] px-3 py-2 align-middle data-text text-[var(--text-muted)] group-hover:bg-[var(--surface-hover)] min-[480px]:sticky min-[480px]:start-0 z-10">
                          {detail.timestamp ? formatTimestamp(detail.timestamp) : "Not recorded"}
                        </td>
                        <td className="max-w-[12rem] truncate px-3 py-2 align-middle" title={detail.model || undefined}>
                          {detail.model || <span className="text-[var(--text-muted)]">N/A</span>}
                        </td>
                        <td className="px-3 py-2 align-middle">
                          {providerName || <span className="text-[var(--text-muted)]">N/A</span>}
                        </td>
                        <td className="px-3 py-2 align-middle">
                          {detail.status ? (
                            <Badge tone={statusTone(detail.status)} dot>{detail.status}</Badge>
                          ) : (
                            <span className="text-[var(--text-muted)]">N/A</span>
                          )}
                        </td>
                        <td className="data-text px-3 py-2 text-end align-middle">
                          {derived.statusCode ?? <span className="text-[var(--text-muted)]">N/A</span>}
                        </td>
                        <td className="max-w-[10rem] truncate px-3 py-2 align-middle" title={derived.apiKeyMasked || undefined}>
                          {derived.keyName || LOCAL_KEY_LABEL}
                        </td>
                        <td className="max-w-[14rem] truncate px-3 py-2 align-middle" title={derived.errorExcerpt || undefined}>
                          {derived.errorExcerpt || <span className="text-[var(--text-muted)]">N/A</span>}
                        </td>
                        <td className="data-text px-3 py-2 text-end align-middle">{formatNumber(tokens.prompt)}</td>
                        <td className="data-text px-3 py-2 text-end align-middle">{formatNumber(tokens.cached)}</td>
                        <td className="data-text px-3 py-2 text-end align-middle">{formatNumber(tokens.completion)}</td>
                        <td className="data-text px-3 py-2 text-end align-middle">{formatCost(detail.cost)}</td>
                        <td className="data-text px-3 py-2 text-end align-middle">{latencyTextOf(detail)}</td>
                        <td className="px-3 py-2 align-middle">
                          <Button
                            variant="ghost"
                            size="sm"
                            icon="visibility"
                            aria-label={`View details for request ${detail.id || "row"}`}
                            onClick={() => setSelectedDetail(detail)}
                          >
                            View
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination page={page} totalPages={totalPages} onChange={setPage} />
          </>
        ) : null}
      </Panel>

      <Drawer
        open={Boolean(selectedDetail)}
        onClose={() => setSelectedDetail(null)}
        title="Request details"
      >
        {selectedDetail ? (
          <div className="flex flex-col gap-4">
            <dl className="m-0 grid gap-3 sm:grid-cols-2">
              {[
                { label: "Timestamp", value: selectedDetail.timestamp ? formatTimestamp(selectedDetail.timestamp) : "Not recorded" },
                { label: "Model", value: selectedDetail.model || "N/A" },
                { label: "Provider", value: providerNames[selectedDetail.provider] || selectedDetail.provider || "N/A" },
                { label: "Connection", value: selectedDetail.connectionId || "N/A" },
                { label: "Status", value: selectedDetail.status || "N/A" },
                { label: "Status code", value: selectedDerived?.statusCode ?? "N/A" },
                { label: "API key", value: selectedDerived?.keyName || LOCAL_KEY_LABEL },
                { label: "Key reference", value: selectedDerived?.apiKeyMasked || "N/A" },
                { label: "Input tokens", value: formatNumber(selectedTokens?.prompt) },
                { label: "Cached tokens", value: formatNumber(selectedTokens?.cached) },
                { label: "Output tokens", value: formatNumber(selectedTokens?.completion) },
                { label: "Cost", value: formatCost(selectedDetail.cost) },
                { label: "Latency", value: latencyTextOf(selectedDetail) },
                { label: "Request id", value: selectedDetail.id || "N/A" },
              ].map((item) => (
                <div key={item.label} className="min-w-0">
                  <dt className="text-xs font-medium text-[var(--text-muted)]">{item.label}</dt>
                  <dd className="data-text m-0 mt-0.5 break-words text-[13px] text-[var(--text)]">{item.value}</dd>
                </div>
              ))}
            </dl>
            {selectedDerived?.errorExcerpt ? (
              <div className="rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-wash)] p-3">
                <p className="m-0 text-xs font-medium text-[var(--text-muted)]">Error excerpt</p>
                <p className="m-0 mt-1 break-words text-sm text-[var(--danger)]">{selectedDerived.errorExcerpt}</p>
              </div>
            ) : null}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[var(--text-muted)]">Payload bodies are redacted by the gateway.</span>
                <CopyButton
                  value={JSON.stringify(selectedDetail, null, 2)}
                  label="Copy JSON"
                  ariaLabel="Copy request detail JSON"
                />
              </div>
              <pre className="code-surface data-text m-0 max-h-[24rem] overflow-auto whitespace-pre-wrap break-all rounded-[var(--radius-control)] border border-[var(--border)] p-3 text-[13px] leading-[18px]">
                {JSON.stringify(selectedDetail, null, 2)}
              </pre>
            </div>
          </div>
        ) : null}
      </Drawer>
    </div>
  );
}
