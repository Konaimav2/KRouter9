"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Button,
  ConfirmModal,
  DashboardPage,
  Icon,
  Input,
  LoadFailedState,
  Loading,
  Modal,
  PageHeader,
  Panel,
  PanelBody,
  PanelHeader,
  cn,
} from "@/shared/components";
import { useNotificationStore } from "@/store/notificationStore";

const RATE_FIELDS = [
  { key: "input", label: "Input", required: true, placeholder: "0.00" },
  { key: "output", label: "Output", required: true, placeholder: "0.00" },
  { key: "cached", label: "Cached", required: false, placeholder: "Optional" },
  { key: "reasoning", label: "Reasoning", required: false, placeholder: "Optional" },
  { key: "cache_creation", label: "Cache creation", required: false, placeholder: "Optional" },
];

const EMPTY_RATES = {
  input: "",
  output: "",
  cached: "",
  reasoning: "",
  cache_creation: "",
};

const TOKEN_TYPE_ROWS = [
  { name: "Input", detail: "Standard prompt tokens." },
  { name: "Output", detail: "Completion and response tokens." },
  { name: "Cached", detail: "Cached input tokens, typically 50% of the input rate." },
  { name: "Reasoning", detail: "Reasoning and thinking tokens, falling back to the output rate." },
  { name: "Cache creation", detail: "Tokens used to create cache entries, falling back to the input rate." },
];

function parseRate(value) {
  const text = String(value ?? "").trim();
  if (text === "") return null;
  const parsed = Number(text);
  if (!Number.isFinite(parsed) || parsed < 0) return Number.NaN;
  return parsed;
}

function hasRate(value) {
  return typeof value === "number" && Number.isFinite(value);
}

export default function PricingSettingsPage() {
  const [pricing, setPricing] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [retrying, setRetrying] = useState(false);
  const [search, setSearch] = useState("");
  const [editor, setEditor] = useState(null);
  const [saving, setSaving] = useState(false);
  const [confirmReset, setConfirmReset] = useState(null);
  const [resetting, setResetting] = useState(false);
  const [actionStatus, setActionStatus] = useState(null);
  const successToast = useNotificationStore((s) => s.success);

  const loadPricing = useCallback(async () => {
    setLoadError("");
    try {
      const res = await fetch("/api/pricing", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      if (!data || typeof data !== "object" || Array.isArray(data)) {
        throw new Error("Unexpected pricing response");
      }
      setPricing(data);
    } catch (error) {
      setLoadError(error?.message || "network error");
    } finally {
      setLoading(false);
      setRetrying(false);
    }
  }, []);

  useEffect(() => {
     
    loadPricing();
  }, [loadPricing]);

  const retryLoad = () => {
    setRetrying(true);
    loadPricing();
  };

  const { totalModels, providerCount, rows } = useMemo(() => {
    if (!pricing) return { totalModels: 0, providerCount: 0, rows: [] };
    const query = search.trim().toLowerCase();
    let total = 0;
    const result = [];
    const providers = Object.keys(pricing).sort();
    for (const provider of providers) {
      const models = pricing[provider] || {};
      for (const model of Object.keys(models).sort()) {
        total += 1;
        if (
          !query ||
          provider.toLowerCase().includes(query) ||
          model.toLowerCase().includes(query)
        ) {
          result.push({ provider, model, rates: models[model] || {} });
        }
      }
    }
    return { totalModels: total, providerCount: providers.length, rows: result };
  }, [pricing, search]);

  const loaded = Boolean(pricing);
  const initialFailed = !loading && !pricing && Boolean(loadError);
  const actionsDisabled = !pricing || saving || resetting;

  const startAdd = () => {
    if (saving) return;
    setActionStatus(null);
    setEditor({ mode: "add", provider: "", model: "", ...EMPTY_RATES, error: "" });
  };

  const startEdit = (provider, model) => {
    if (saving) return;
    const rates = pricing?.[provider]?.[model] || {};
    const draft = { mode: "edit", provider, model, error: "" };
    for (const field of RATE_FIELDS) {
      draft[field.key] = hasRate(rates[field.key]) ? String(rates[field.key]) : "";
    }
    setActionStatus(null);
    setEditor(draft);
  };

  const closeEditor = () => {
    if (saving) return;
    setEditor(null);
  };

  const updateEditorField = (key, value) => {
    setEditor((prev) => (prev ? { ...prev, [key]: value } : prev));
  };

  const handleSaveEditor = async () => {
    if (!editor || saving) return;
    const provider = editor.mode === "edit" ? editor.provider : editor.provider.trim();
    const model = editor.mode === "edit" ? editor.model : editor.model.trim();
    if (!provider || !model) {
      setEditor((prev) => (prev ? { ...prev, error: "Provider and model are required." } : prev));
      return;
    }
    if (editor.mode === "add" && pricing?.[provider]?.[model]) {
      setEditor((prev) =>
        prev
          ? {
              ...prev,
              error: "This model already exists in the pricing table. Edit the existing row instead.",
            }
          : prev
      );
      return;
    }
    const rates = {};
    for (const field of RATE_FIELDS) {
      const parsed = parseRate(editor[field.key]);
      if (Number.isNaN(parsed)) {
        setEditor((prev) =>
          prev ? { ...prev, error: `${field.label} rate must be zero or greater.` } : prev
        );
        return;
      }
      if (field.required && parsed === null) {
        setEditor((prev) =>
          prev ? { ...prev, error: `${field.label} rate is required.` } : prev
        );
        return;
      }
      if (parsed !== null) rates[field.key] = parsed;
    }

    setSaving(true);
    setActionStatus(null);
    setEditor((prev) => (prev ? { ...prev, error: "" } : prev));
    try {
      const res = await fetch("/api/pricing", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [provider]: { [model]: rates } }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Save failed (HTTP ${res.status}).`);
      }
      if (data && typeof data === "object" && !Array.isArray(data)) {
        setPricing(data);
      } else {
        await loadPricing();
      }
      setEditor(null);
      const message = `Saved pricing override for ${provider}/${model}.`;
      setActionStatus({ type: "success", message });
      successToast(message, "Pricing");
    } catch (error) {
      setEditor((prev) =>
        prev
          ? {
              ...prev,
              error:
                error?.message ||
                "Failed to save pricing. Check the gateway and try again.",
            }
          : prev
      );
    } finally {
      setSaving(false);
    }
  };

  const handleResetConfirmed = async () => {
    if (!confirmReset || resetting) return;
    const target = confirmReset;
    setResetting(true);
    setActionStatus(null);
    try {
      const params = new URLSearchParams();
      if (target.kind === "row") {
        params.set("provider", target.provider);
        params.set("model", target.model);
      }
      const query = params.toString();
      const res = await fetch(`/api/pricing${query ? `?${query}` : ""}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Reset failed (HTTP ${res.status}).`);
      if (data && typeof data === "object" && !Array.isArray(data)) {
        setPricing(data);
      } else {
        await loadPricing();
      }
      setConfirmReset(null);
      if (target.kind === "all") setEditor(null);
      else {
        setEditor((prev) =>
          prev && prev.provider === target.provider && prev.model === target.model ? null : prev
        );
      }
      const message =
        target.kind === "row"
          ? `Pricing for ${target.provider}/${target.model} reset to defaults.`
          : "All pricing reset to defaults.";
      setActionStatus({ type: "success", message });
      successToast(message, "Pricing");
    } catch (error) {
      setConfirmReset(null);
      setActionStatus({
        type: "error",
        message:
          error?.message || "Failed to reset pricing. Check the gateway and try again.",
      });
    } finally {
      setResetting(false);
    }
  };

  const rateError = editor?.error || "";

  return (
    <DashboardPage>
      <PageHeader
        eyebrow="System"
        title="Pricing Settings"
        description="Configure pricing rates for cost tracking and calculations."
        actions={
          <>
            <div className="relative w-full min-w-0 sm:w-64">
              <label htmlFor="pricing-filter" className="sr-only">
                Filter pricing by provider or model
              </label>
              <Icon
                name="search"
                size={18}
                className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
              />
              <input
                id="pricing-filter"
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Filter by provider or model"
                className="h-11 min-h-11 w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] ps-9 pe-3 text-sm text-[var(--text)] outline-none transition-colors duration-[var(--duration-fast)] placeholder:text-[var(--input-placeholder)] focus:border-[var(--accent)]"
              />
            </div>
            {search ? (
              <Button
                variant="ghost"
                icon="close"
                aria-label="Clear pricing filter"
                onClick={() => setSearch("")}
                className="w-11 px-0"
              />
            ) : null}
            <Button
              variant="secondary"
              icon="restart_alt"
              onClick={() => {
                setActionStatus(null);
                setConfirmReset({ kind: "all" });
              }}
              disabled={actionsDisabled}
            >
              Reset to defaults
            </Button>
            <Button icon="add" onClick={startAdd} disabled={actionsDisabled}>
              Add override
            </Button>
          </>
        }
      />

      <div className="flex min-w-0 flex-col gap-5">
        {loading && !pricing && !loadError ? (
          <Loading label="Loading pricing data" rows={5} />
        ) : null}

        {initialFailed ? (
          <LoadFailedState
            title="Couldn't load pricing"
            message={`${loadError} The pricing request failed, so rates are not shown. Retry to load them again.`}
            onRetry={retryLoad}
            retrying={retrying}
          />
        ) : null}

        {pricing && loadError ? (
          <LoadFailedState
            title="Pricing refresh failed"
            message={`${loadError} Showing the last pricing loaded in this tab. Retry to confirm current rates.`}
            onRetry={retryLoad}
            retrying={retrying}
          />
        ) : null}

        {actionStatus ? (
          <div
            role={actionStatus.type === "error" ? "alert" : "status"}
            className={cn(
              "flex items-start gap-2 rounded-[var(--radius-control)] border px-4 py-3 text-sm",
              actionStatus.type === "error"
                ? "border-[var(--danger)] bg-[var(--danger-wash)] text-[var(--text)]"
                : "border-[var(--success)] bg-[var(--success-wash)] text-[var(--text)]"
            )}
          >
            <Icon
              name={actionStatus.type === "error" ? "error" : "check_circle"}
              size={18}
              className={cn(
                "mt-0.5 shrink-0",
                actionStatus.type === "error" ? "text-[var(--danger)]" : "text-[var(--success)]"
              )}
            />
            <span className="min-w-0 break-words">{actionStatus.message}</span>
          </div>
        ) : null}

        {loaded ? (
          <>
            <dl className="panel m-0 grid min-w-0 grid-cols-1 divide-y divide-[var(--border-subtle)] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
              <div className="flex min-w-0 flex-col gap-1 p-4">
                <dt className="m-0 text-micro font-medium uppercase tracking-[0.04em] text-[var(--text-muted)]">
                  Total models
                </dt>
                <dd className="data-text m-0 text-xl font-semibold text-[var(--text)]">
                  {totalModels}
                </dd>
              </div>
              <div className="flex min-w-0 flex-col gap-1 p-4">
                <dt className="m-0 text-micro font-medium uppercase tracking-[0.04em] text-[var(--text-muted)]">
                  Providers
                </dt>
                <dd className="data-text m-0 text-xl font-semibold text-[var(--text)]">
                  {providerCount}
                </dd>
              </div>
              <div className="flex min-w-0 flex-col gap-1 p-4">
                <dt className="m-0 text-micro font-medium uppercase tracking-[0.04em] text-[var(--text-muted)]">
                  Rates unit
                </dt>
                <dd className="data-text m-0 text-xl font-semibold text-[var(--text)]">
                  $/1M tokens
                </dd>
              </div>
            </dl>

            <Panel className="min-w-0">
              <PanelHeader
                title="Pricing overrides"
                count={rows.length === totalModels ? totalModels : `${rows.length} of ${totalModels}`}
              />
              {rows.length === 0 ? (
                <PanelBody className="flex flex-col items-start gap-3 py-8">
                  <span className="grid size-11 place-items-center rounded-[var(--radius-control)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
                    <Icon name={search.trim() ? "search_off" : "info"} size={22} />
                  </span>
                  <p className="m-0 text-sm font-semibold text-[var(--text)]">
                    {search.trim() ? "No models match this filter." : "No pricing data available."}
                  </p>
                  {search.trim() ? (
                    <Button variant="secondary" icon="close" onClick={() => setSearch("")}>
                      Clear filter
                    </Button>
                  ) : null}
                </PanelBody>
              ) : (
                <>
                  <div className="hidden min-w-0 overflow-x-auto md:block">
                    <table className="w-full border-separate border-spacing-0 text-[13px]">
                      <caption className="sr-only">
                        Pricing overrides with rates in dollars per million tokens
                      </caption>
                      <thead>
                        <tr>
                          <th
                            scope="col"
                            className="border-b border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-start font-semibold text-[var(--text-muted)]"
                          >
                            Provider
                          </th>
                          <th
                            scope="col"
                            className="border-b border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-start font-semibold text-[var(--text-muted)]"
                          >
                            Model
                          </th>
                          {RATE_FIELDS.map((field) => (
                            <th
                              key={field.key}
                              scope="col"
                              className="border-b border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-end font-semibold text-[var(--text-muted)]"
                            >
                              {field.label}
                            </th>
                          ))}
                          <th
                            scope="col"
                            className="border-b border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-end font-semibold text-[var(--text-muted)]"
                          >
                            Actions
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map(({ provider, model, rates }) => (
                          <tr
                            key={`${provider}::${model}`}
                            className="hover:bg-[var(--surface-hover)]"
                          >
                            <td className="border-b border-[var(--border-subtle)] px-3 py-2.5 align-middle">
                              <span className="data-text break-words text-[13px] text-[var(--text)]">
                                {provider}
                              </span>
                            </td>
                            <td className="border-b border-[var(--border-subtle)] px-3 py-2.5 align-middle">
                              <span className="data-text break-words text-[13px] text-[var(--text)]">
                                {model}
                              </span>
                            </td>
                            {RATE_FIELDS.map((field) => {
                              const value = rates[field.key];
                              return (
                                <td
                                  key={field.key}
                                  className="border-b border-[var(--border-subtle)] px-3 py-2.5 text-end align-middle"
                                >
                                  {hasRate(value) ? (
                                    <span className="data-text text-[13px] text-[var(--text)]">
                                      {String(value)}
                                    </span>
                                  ) : (
                                    <span className="data-text text-[13px] text-[var(--text-muted)]">
                                      N/A
                                    </span>
                                  )}
                                </td>
                              );
                            })}
                            <td className="border-b border-[var(--border-subtle)] px-3 py-2.5 align-middle">
                              <div className="flex flex-wrap items-center justify-end gap-2">
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  icon="edit"
                                  onClick={() => startEdit(provider, model)}
                                  disabled={saving || resetting}
                                >
                                  Edit
                                </Button>
                                <Button
                                  size="sm"
                                  variant="danger-ghost"
                                  icon="restart_alt"
                                  onClick={() => {
                                    setActionStatus(null);
                                    setConfirmReset({ kind: "row", provider, model });
                                  }}
                                  disabled={saving || resetting}
                                >
                                  Reset
                                </Button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <ul className="m-0 list-none p-0 md:hidden">
                    {rows.map(({ provider, model, rates }) => (
                      <li
                        key={`${provider}::${model}`}
                        className="border-b border-[var(--border-subtle)] p-4 last:border-b-0"
                      >
                        <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="data-text m-0 break-words text-sm font-semibold text-[var(--text)]">
                              {provider}
                            </p>
                            <p className="data-text m-0 break-words text-xs text-[var(--text-muted)]">
                              {model}
                            </p>
                          </div>
                          <div className="flex shrink-0 flex-wrap items-center gap-2">
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => startEdit(provider, model)}
                              disabled={saving || resetting}
                              aria-label={`Edit pricing for ${provider}/${model}`}
                            >
                              Edit
                            </Button>
                            <Button
                              size="sm"
                              variant="danger-ghost"
                              onClick={() => {
                                setActionStatus(null);
                                setConfirmReset({ kind: "row", provider, model });
                              }}
                              disabled={saving || resetting}
                              aria-label={`Reset pricing for ${provider}/${model}`}
                            >
                              Reset
                            </Button>
                          </div>
                        </div>
                        <dl className="m-0 mt-3 grid grid-cols-2 gap-x-4 gap-y-2">
                          {RATE_FIELDS.map((field) => {
                            const value = rates[field.key];
                            return (
                              <div key={field.key} className="flex min-w-0 flex-col gap-0.5">
                                <dt className="m-0 text-xs font-medium text-[var(--text-muted)]">
                                  {field.label}
                                </dt>
                                <dd className="data-text m-0 text-[13px] text-[var(--text)]">
                                  {hasRate(value) ? String(value) : "N/A"}
                                </dd>
                              </div>
                            );
                          })}
                        </dl>
                      </li>
                    ))}
                  </ul>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] px-4 py-3 text-xs text-[var(--text-muted)]">
                    <span role="status" aria-live="polite" className="data-text">
                      Showing {rows.length} of {totalModels} models
                    </span>
                    {search.trim() ? (
                      <Button variant="secondary" size="sm" icon="close" onClick={() => setSearch("")}>
                        Clear filter
                      </Button>
                    ) : null}
                  </div>
                </>
              )}
            </Panel>
          </>
        ) : null}

        <Panel className="min-w-0">
          <PanelHeader title="Cost guide" />
          <PanelBody className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
            <div className="flex min-w-0 flex-col gap-4">
              <div>
                <h3 className="m-0 text-sm font-semibold text-[var(--text)]">Cost formula</h3>
                <code className="code-surface data-text mt-2 block overflow-x-auto rounded-[var(--radius-control)] border border-[var(--border-strong)] px-3 py-2.5 text-[13px]">
                  (input_tokens x input_rate) + (output_tokens x output_rate) + (cached_tokens x cached_rate)
                </code>
                <p className="mt-2 text-sm leading-6 text-[var(--text-muted)]">
                  Costs come from token usage and the pricing rates. Each request uses its input and
                  output tokens plus cached tokens at the configured cached rate.
                </p>
              </div>
              <div>
                <h3 className="m-0 text-sm font-semibold text-[var(--text)]">Pricing format</h3>
                <p className="mt-1 text-sm leading-6 text-[var(--text-muted)]">
                  All rates are in dollars per million tokens ($/1M tokens). An input rate of 2.50
                  means $2.50 per 1,000,000 input tokens.
                </p>
              </div>
              <div>
                <h3 className="m-0 text-sm font-semibold text-[var(--text)]">Custom pricing</h3>
                <p className="mt-1 text-sm leading-6 text-[var(--text-muted)]">
                  Override default pricing for specific models. Reset to defaults at any time to
                  restore standard catalog rates.
                </p>
              </div>
            </div>
            <div className="min-w-0">
              <h3 className="m-0 text-sm font-semibold text-[var(--text)]">Token types</h3>
              <dl className="m-0 mt-2 divide-y divide-[var(--border-subtle)] border-y border-[var(--border-subtle)]">
                {TOKEN_TYPE_ROWS.map((row) => (
                  <div
                    key={row.name}
                    className="grid gap-1 py-3 sm:grid-cols-[8rem_minmax(0,1fr)] sm:gap-4"
                  >
                    <dt className="m-0 text-xs font-medium text-[var(--text-muted)]">{row.name}</dt>
                    <dd className="m-0 text-sm leading-5 text-[var(--text)]">{row.detail}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </PanelBody>
        </Panel>
      </div>

      <Modal
        open={Boolean(editor)}
        onClose={closeEditor}
        title={editor?.mode === "add" ? "Add pricing override" : "Edit pricing override"}
        width="md"
        footer={
          <>
            <Button variant="secondary" onClick={closeEditor} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={handleSaveEditor} disabled={saving}>
              {saving ? "Saving..." : "Save override"}
            </Button>
          </>
        }
      >
        {editor ? (
          <div className="flex flex-col gap-4">
            {editor.mode === "edit" ? (
              <dl className="m-0 grid gap-2 sm:grid-cols-[8rem_minmax(0,1fr)] sm:gap-4">
                <dt className="m-0 text-xs font-medium text-[var(--text-muted)]">Provider</dt>
                <dd className="data-text m-0 break-words text-sm text-[var(--text)]">
                  {editor.provider}
                </dd>
                <dt className="m-0 text-xs font-medium text-[var(--text-muted)]">Model</dt>
                <dd className="data-text m-0 break-words text-sm text-[var(--text)]">
                  {editor.model}
                </dd>
              </dl>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  label="Provider"
                  value={editor.provider}
                  onChange={(event) => updateEditorField("provider", event.target.value)}
                  placeholder="openai"
                  autoComplete="off"
                  spellCheck={false}
                  disabled={saving}
                />
                <Input
                  label="Model"
                  value={editor.model}
                  onChange={(event) => updateEditorField("model", event.target.value)}
                  placeholder="gpt-5"
                  autoComplete="off"
                  spellCheck={false}
                  disabled={saving}
                />
              </div>
            )}

            <p className="m-0 text-xs leading-5 text-[var(--text-muted)]">
              Rates are in dollars per million tokens. Input and output are required; leave optional
              rates blank when the model does not price them.
            </p>

            <div className="grid gap-3 sm:grid-cols-2">
              {RATE_FIELDS.map((field) => (
                <Input
                  key={field.key}
                  label={`${field.label} rate`}
                  type="number"
                  step="any"
                  min="0"
                  inputMode="decimal"
                  value={editor[field.key]}
                  onChange={(event) => updateEditorField(field.key, event.target.value)}
                  placeholder={field.placeholder}
                  autoComplete="off"
                  disabled={saving}
                />
              ))}
            </div>

            {rateError ? (
              <p role="alert" className="m-0 flex items-start gap-2 text-sm text-[var(--danger)]">
                <Icon name="error" size={18} className="mt-0.5 shrink-0" />
                <span className="min-w-0 break-words">{rateError}</span>
              </p>
            ) : null}
          </div>
        ) : null}
      </Modal>

      <ConfirmModal
        open={Boolean(confirmReset)}
        onClose={() => {
          if (!resetting) setConfirmReset(null);
        }}
        onConfirm={handleResetConfirmed}
        title={confirmReset?.kind === "row" ? "Reset model override?" : "Reset all pricing to defaults?"}
        message={
          confirmReset?.kind === "row"
            ? `${confirmReset.provider}/${confirmReset.model} will return to the catalog pricing. This cannot be undone.`
            : "Every model will return to the catalog pricing. Custom overrides cannot be recovered."
        }
        confirmLabel={confirmReset?.kind === "row" ? "Reset model" : "Reset to defaults"}
        cancelLabel="Cancel"
        danger
        confirming={resetting}
      />
    </DashboardPage>
  );
}
