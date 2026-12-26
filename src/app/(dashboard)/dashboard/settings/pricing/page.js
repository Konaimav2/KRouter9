"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import Icon from "@/shared/components/Icon";
import LoadFailedState from "@/shared/components/LoadFailedState";
import { ConfirmModal } from "@/shared/components/Modal";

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
  { name: "Input", detail: "Standard prompt tokens" },
  { name: "Output", detail: "Completion and response tokens" },
  { name: "Cached", detail: "Cached input tokens (typically 50% of the input rate)" },
  { name: "Reasoning", detail: "Reasoning and thinking tokens (fall back to the output rate)" },
  { name: "Cache creation", detail: "Tokens used to create cache entries (fall back to the input rate)" },
];

const BTN_BASE =
  "inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-[var(--radius-control)] px-4 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50";
const BTN_PRIMARY = `${BTN_BASE} pricing-btn--primary border border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)] hover:border-[var(--accent-hover)] hover:bg-[var(--accent-hover)] active:border-[var(--accent-active)] active:bg-[var(--accent-active)]`;
const BTN_SECONDARY = `${BTN_BASE} pricing-btn--secondary border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-hover)] active:bg-[var(--surface-muted)]`;
const BTN_DANGER_QUIET = `${BTN_BASE} pricing-btn--danger border border-transparent px-3 text-[var(--danger)] hover:bg-[var(--danger-wash)] active:bg-[var(--danger-wash)]`;

const INPUT_CLASS =
  "pricing-input min-h-11 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2 text-[16px] text-[var(--text)] placeholder:text-[var(--input-placeholder)] transition-colors focus:border-[var(--accent)] sm:text-sm";

const CELL =
  "px-3 py-2.5 align-middle max-lg:flex max-lg:flex-wrap max-lg:items-center max-lg:justify-between max-lg:gap-2 max-lg:px-1 max-lg:py-1.5 lg:border-b lg:border-[var(--border-subtle)]";
const CELL_LABEL = "text-xs font-medium text-[var(--text-muted)] lg:hidden";
const TH =
  "bg-[var(--surface-muted)] px-3 py-2.5 text-[13px] font-semibold text-[var(--text-muted)] lg:border-b lg:border-[var(--border)]";
const ROW =
  "max-lg:mb-3 max-lg:block max-lg:rounded-[var(--radius-control)] max-lg:border max-lg:border-[var(--border)] max-lg:bg-[var(--surface)] max-lg:p-3";

function parseRate(value) {
  const text = String(value ?? "").trim();
  if (text === "") return null;
  const parsed = Number(text);
  if (!Number.isFinite(parsed) || parsed < 0) return Number.NaN;
  return parsed;
}

export default function PricingSettingsPage() {
  const [currentPricing, setCurrentPricing] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [search, setSearch] = useState("");
  const [editor, setEditor] = useState(null);
  const [saving, setSaving] = useState(false);
  const [confirmReset, setConfirmReset] = useState(null);
  const [resetting, setResetting] = useState(false);
  const [actionStatus, setActionStatus] = useState(null);

  const loadPricing = async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const response = await fetch("/api/pricing");
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      setCurrentPricing(data);
      return true;
    } catch (error) {
      console.error("Failed to load pricing:", error);
      setLoadError(true);
      return false;
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // Initial fetch on mount; loadPricing owns its loading/error state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadPricing();
  }, []);

  const handlePricingUpdated = () => loadPricing();

  // Count total models with pricing
  const getModelCount = () => {
    if (!currentPricing) return 0;
    let count = 0;
    for (const provider in currentPricing) {
      count += Object.keys(currentPricing[provider]).length;
    }
    return count;
  };

  // Get providers list
  const getProviders = () => {
    if (!currentPricing) return [];
    return Object.keys(currentPricing).sort();
  };

  const rows = useMemo(() => {
    if (!currentPricing) return [];
    const query = search.trim().toLowerCase();
    const result = [];
    for (const provider of Object.keys(currentPricing).sort()) {
      const models = currentPricing[provider] || {};
      for (const model of Object.keys(models).sort()) {
        if (
          !query ||
          provider.toLowerCase().includes(query) ||
          model.toLowerCase().includes(query)
        ) {
          result.push({ provider, model, rates: models[model] || {} });
        }
      }
    }
    return result;
  }, [currentPricing, search]);

  const totalModels = getModelCount();
  const providerCount = getProviders().length;
  const actionsDisabled = loading || loadError || !currentPricing || saving || resetting;

  const startAdd = () => {
    if (saving) return;
    setActionStatus(null);
    setEditor({ mode: "add", provider: "", model: "", ...EMPTY_RATES, error: "" });
  };

  const startEdit = (provider, model) => {
    if (saving) return;
    const rates = currentPricing?.[provider]?.[model] || {};
    const draft = { mode: "edit", provider, model, error: "" };
    for (const field of RATE_FIELDS) {
      const value = rates[field.key];
      draft[field.key] = typeof value === "number" && Number.isFinite(value) ? String(value) : "";
    }
    setActionStatus(null);
    setEditor(draft);
  };

  const cancelEditor = () => {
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
    if (editor.mode === "add" && currentPricing?.[provider]?.[model]) {
      setEditor((prev) =>
        prev
          ? { ...prev, error: "This model already exists in the pricing table. Use Edit to change its rates." }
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
        setEditor((prev) => (prev ? { ...prev, error: `${field.label} rate is required.` } : prev));
        return;
      }
      if (parsed !== null) rates[field.key] = parsed;
    }

    setSaving(true);
    setActionStatus(null);
    setEditor((prev) => (prev ? { ...prev, error: "" } : prev));
    try {
      const response = await fetch("/api/pricing", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [provider]: { [model]: rates } }),
      });
      if (!response.ok) {
        let message = "Failed to save pricing.";
        try {
          const data = await response.json();
          if (data?.error) message = data.error;
        } catch {
          // Non-JSON error body; keep the generic message.
        }
        setEditor((prev) => (prev ? { ...prev, error: message } : prev));
        return;
      }
      const refreshed = await handlePricingUpdated();
      setEditor(null);
      setActionStatus(
        refreshed
          ? { type: "success", message: `Saved pricing override for ${provider}/${model}.` }
          : {
              type: "error",
              message: "Pricing was saved, but the refreshed rates could not be loaded. Retry the pricing request.",
            }
      );
    } catch (error) {
      console.error("Failed to save pricing:", error);
      setEditor((prev) =>
        prev ? { ...prev, error: "Failed to save pricing. Check the gateway and try again." } : prev
      );
    } finally {
      setSaving(false);
    }
  };

  const handleEditorKeyDown = (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      handleSaveEditor();
    } else if (event.key === "Escape") {
      event.preventDefault();
      cancelEditor();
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
      const response = await fetch(`/api/pricing${query ? `?${query}` : ""}`, { method: "DELETE" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const refreshed = await handlePricingUpdated();
      setConfirmReset(null);
      if (target.kind === "all") {
        setEditor(null);
        setActionStatus(
          refreshed
            ? { type: "success", message: "All pricing reset to defaults." }
            : {
                type: "error",
                message: "Pricing was reset, but the refreshed rates could not be loaded. Retry the pricing request.",
              }
        );
      } else {
        setEditor((prev) =>
          prev && prev.provider === target.provider && prev.model === target.model ? null : prev
        );
        setActionStatus(
          refreshed
            ? {
                type: "success",
                message: `Pricing for ${target.provider}/${target.model} reset to defaults.`,
              }
            : {
                type: "error",
                message: "Pricing was reset, but the refreshed rates could not be loaded. Retry the pricing request.",
              }
        );
      }
    } catch (error) {
      console.error("Failed to reset pricing:", error);
      setConfirmReset(null);
      setActionStatus({
        type: "error",
        message: "Failed to reset pricing. Check the gateway and try again.",
      });
    } finally {
      setResetting(false);
    }
  };

  const renderEditorErrorRow = () => {
    if (!editor?.error) return null;
    return (
      <tr key="pricing-editor-error" className="pricing-error-row max-lg:mb-3 max-lg:block">
        <td colSpan={8} className="px-4 py-2.5 max-lg:block lg:border-b lg:border-[var(--border-subtle)]">
          <span role="alert" className="flex items-start gap-2 text-sm text-[var(--danger)]">
            <Icon name="error" size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
            <span>{editor.error}</span>
          </span>
        </td>
      </tr>
    );
  };

  const renderEditorRow = () => {
    if (!editor) return null;
    const isEdit = editor.mode === "edit";
    return (
      <tr
        key="pricing-editor"
        className="pricing-edit-row max-lg:mb-3 max-lg:block max-lg:rounded-[var(--radius-control)] max-lg:border max-lg:border-[var(--border)] max-lg:bg-[var(--surface-muted)] max-lg:p-3"
      >
        <td className={`${CELL} text-start`}>
          <span className={CELL_LABEL}>Provider</span>
          {isEdit ? (
            <span className="min-w-0 break-words data-text text-[13px] text-[var(--text)]">
              {editor.provider}
            </span>
          ) : (
            <input
              type="text"
              className={`${INPUT_CLASS} w-44 max-w-[60%] lg:w-32 lg:max-w-none`}
              aria-label="Provider"
              value={editor.provider}
              onChange={(event) => updateEditorField("provider", event.target.value)}
              onKeyDown={handleEditorKeyDown}
              placeholder="e.g. openai"
              autoFocus
              autoComplete="off"
              spellCheck="false"
            />
          )}
        </td>
        <td className={`${CELL} text-start`}>
          <span className={CELL_LABEL}>Model</span>
          {isEdit ? (
            <span className="min-w-0 break-words data-text text-[13px] text-[var(--text)]">
              {editor.model}
            </span>
          ) : (
            <input
              type="text"
              className={`${INPUT_CLASS} w-52 max-w-[65%] lg:w-40 lg:max-w-none`}
              aria-label="Model"
              value={editor.model}
              onChange={(event) => updateEditorField("model", event.target.value)}
              onKeyDown={handleEditorKeyDown}
              placeholder="e.g. gpt-5"
              autoComplete="off"
              spellCheck="false"
            />
          )}
        </td>
        {RATE_FIELDS.map((field, index) => (
          <td key={field.key} className={`${CELL} text-end`}>
            <span className={CELL_LABEL}>{field.label}</span>
            <input
              type="number"
              step="any"
              min="0"
              inputMode="decimal"
              className={`${INPUT_CLASS} w-32 max-w-[60%] text-end lg:w-20 lg:max-w-none`}
              aria-label={`${field.label} rate in dollars per million tokens`}
              value={editor[field.key]}
              onChange={(event) => updateEditorField(field.key, event.target.value)}
              onKeyDown={handleEditorKeyDown}
              placeholder={field.placeholder}
              autoFocus={isEdit && index === 0}
              autoComplete="off"
            />
          </td>
        ))}
        <td className={`${CELL} max-lg:justify-start`}>
          <span className={CELL_LABEL}>Actions</span>
          <div className="flex flex-wrap items-center justify-end gap-2 max-lg:justify-start">
            <button
              type="button"
              className={`${BTN_PRIMARY} px-3`}
              onClick={handleSaveEditor}
              disabled={saving}
            >
              {saving ? "Saving..." : "Save"}
            </button>
            <button
              type="button"
              className={`${BTN_SECONDARY} px-3`}
              onClick={cancelEditor}
              disabled={saving}
            >
              Cancel
            </button>
          </div>
        </td>
      </tr>
    );
  };

  const hasEditor = Boolean(editor);
  const isEditingRowVisible =
    editor?.mode === "edit" &&
    rows.some((row) => row.provider === editor.provider && row.model === editor.model);
  const showTopEditorRow =
    editor?.mode === "add" || (editor?.mode === "edit" && !isEditingRowVisible);
  const showTable =
    !loading && !loadError && Boolean(currentPricing) && (rows.length > 0 || hasEditor);
  const showEmpty = !loading && !loadError && Boolean(currentPricing) && rows.length === 0 && !hasEditor;
  const showUnavailable = !loading && !loadError && !currentPricing;

  return (
    <div className="pricing-page mx-auto flex w-full max-w-[var(--layout-content-max)] flex-col gap-5">
      <header className="pricing-hero flex flex-col gap-4 border-b border-[var(--border)] pb-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <p className="text-micro font-semibold uppercase tracking-[0.04em] text-[var(--accent)]">Pricing</p>
          <h1 className="page-title text-title font-semibold tracking-[-0.02em]">Pricing Settings</h1>
          <p className="mt-1 max-w-[60ch] text-sm text-[var(--text-muted)]">
            Configure pricing rates for cost tracking and calculations.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className={BTN_SECONDARY}
            onClick={() => {
              setActionStatus(null);
              setConfirmReset({ kind: "all" });
            }}
            disabled={actionsDisabled}
          >
            Reset to defaults
          </button>
          <button
            type="button"
            className={BTN_PRIMARY}
            onClick={startAdd}
            disabled={actionsDisabled}
          >
            Add override
          </button>
        </div>
      </header>

      {actionStatus ? (
        <div
          role={actionStatus.type === "error" ? "alert" : "status"}
          className={`flex items-start gap-2 rounded-[var(--radius-control)] border px-4 py-3 text-sm ${
            actionStatus.type === "error"
              ? "border-[var(--danger)] bg-[var(--danger-wash)] text-[var(--text)]"
              : "border-[var(--success)] bg-[var(--success-wash)] text-[var(--text)]"
          }`}
        >
          <Icon
            name={actionStatus.type === "error" ? "error" : "check_circle"}
            size={18}
            className={`mt-0.5 shrink-0 ${
              actionStatus.type === "error" ? "text-[var(--danger)]" : "text-[var(--success)]"
            }`}
            aria-hidden="true"
          />
          <span className="min-w-0 break-words">{actionStatus.message}</span>
        </div>
      ) : null}

      <section className="pricing-metrics" aria-label="Pricing summary">
        <div className="pricing-metric">
          <span className="pricing-metric__label">Total models</span>
          {loading ? (
            <span className="pricing-metric__value" aria-hidden="true">
              <span className="pricing-skeleton" />
            </span>
          ) : (
            <span className="pricing-metric__value">{loadError || !currentPricing ? "N/A" : totalModels}</span>
          )}
        </div>
        <div className="pricing-metric">
          <span className="pricing-metric__label">Providers</span>
          {loading ? (
            <span className="pricing-metric__value" aria-hidden="true">
              <span className="pricing-skeleton" />
            </span>
          ) : (
            <span className="pricing-metric__value">{loadError || !currentPricing ? "N/A" : providerCount}</span>
          )}
        </div>
        <div className="pricing-metric">
          <span className="pricing-metric__label">Status</span>
          {loading ? (
            <span className="pricing-metric__value" aria-hidden="true">
              <span className="pricing-skeleton" />
            </span>
          ) : loadError || !currentPricing ? (
            <span className="pricing-metric__value">
              <span className="pricing-status inline-flex items-center gap-2 rounded-[var(--radius-pill)] border border-[var(--danger)] bg-[var(--danger-pill-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--danger)]">
                <span className="inline-block size-2 rounded-full bg-current" aria-hidden="true" />
                Unavailable
              </span>
            </span>
          ) : (
            <span className="pricing-metric__value">
              <span className="pricing-status inline-flex items-center gap-2 rounded-[var(--radius-pill)] border border-[var(--success)] bg-[var(--success-pill-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--success)]">
                <span className="inline-block size-2 rounded-full bg-current" aria-hidden="true" />
                Active
              </span>
            </span>
          )}
        </div>
        <div className="pricing-metric">
          <span className="pricing-metric__label">Rates unit</span>
          <span className="pricing-metric__value pricing-metric__value--unit">$/1M tokens</span>
        </div>
      </section>

      <section
        className="pricing-panel flex min-w-0 flex-col overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-panel)]"
        aria-labelledby="pricing-overrides-heading"
      >
        <div className="flex flex-col gap-3 border-b border-[var(--border-subtle)] bg-[var(--surface-raised)] px-5 py-4">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h2 id="pricing-overrides-heading" className="m-0 text-lg font-semibold text-[var(--text)]">
              Pricing overrides
            </h2>
            {!loading && !loadError && currentPricing ? (
              <span className="inline-flex items-center rounded-[var(--radius-compact)] border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-0.5 data-text text-xs text-[var(--text-muted)]">
                {totalModels}
              </span>
            ) : null}
            <span className="ms-auto text-xs text-[var(--text-muted)]">Dollars per million tokens</span>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <p className="m-0 max-w-[70ch] text-sm text-[var(--text-muted)]">
              Current rates in dollars per million tokens. Edit a row or add a custom model to save an override.
            </p>
            <div className="flex w-full flex-col gap-1 sm:w-64">
              <label
                htmlFor="pricing-filter"
                className="text-xs font-medium text-[var(--text-muted)]"
              >
                Filter pricing
              </label>
              <input
                id="pricing-filter"
                type="search"
                className={`${INPUT_CLASS} w-full`}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Provider or model"
                autoComplete="off"
                spellCheck="false"
              />
            </div>
          </div>
        </div>

        {loading ? (
          <div className="pricing-skeleton-lines" role="status" aria-busy="true">
            <span className="sr-only">Loading pricing data...</span>
            <span className="pricing-skeleton" aria-hidden="true" />
            <span className="pricing-skeleton" aria-hidden="true" />
            <span className="pricing-skeleton" aria-hidden="true" />
          </div>
        ) : loadError ? (
          <div className="p-5">
            <LoadFailedState
              title="Couldn't load pricing"
              message="The pricing request failed. Check the gateway and try again."
              onRetry={loadPricing}
              retrying={loading}
            />
          </div>
        ) : showEmpty ? (
          <div className="flex flex-col items-start gap-3 p-6">
            <Icon
              name={search.trim() ? "search_off" : "info"}
              size={22}
              className="text-[var(--text-muted)]"
            />
            <p className="text-sm text-[var(--text-muted)]">
              {search.trim() ? "No models match this filter." : "No pricing data available."}
            </p>
            {search.trim() ? (
              <button type="button" className={BTN_SECONDARY} onClick={() => setSearch("")}>
                Clear filter
              </button>
            ) : (
              <button
                type="button"
                className={BTN_PRIMARY}
                onClick={startAdd}
                disabled={actionsDisabled}
              >
                Add override
              </button>
            )}
          </div>
        ) : showUnavailable ? (
          <div className="p-6">
            <p className="text-sm text-[var(--text-muted)]">No pricing data available.</p>
          </div>
        ) : showTable ? (
          <div className="pricing-table-wrap overflow-x-auto p-1">
            <table className="pricing-table w-full border-separate border-spacing-0 text-[13px] max-lg:block">
              <caption className="sr-only">
                Pricing overrides with rates in dollars per million tokens
              </caption>
              <thead className="max-lg:hidden">
                <tr>
                  <th scope="col" className={`${TH} text-start`}>
                    Provider
                  </th>
                  <th scope="col" className={`${TH} text-start`}>
                    Model
                  </th>
                  {RATE_FIELDS.map((field) => (
                    <th key={field.key} scope="col" className={`${TH} text-end`}>
                      {field.label}
                    </th>
                  ))}
                  <th scope="col" className={`${TH} text-end`}>
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="max-lg:block">
                {showTopEditorRow ? (
                  <Fragment key={editor?.mode === "add" ? "pricing-editor-add" : "pricing-editor-edit"}>
                    {renderEditorRow()}
                    {renderEditorErrorRow()}
                  </Fragment>
                ) : null}
                {rows.map(({ provider, model, rates }) => {
                  const isEditingThisRow =
                    editor?.mode === "edit" &&
                    editor.provider === provider &&
                    editor.model === model;
                  if (isEditingThisRow) {
                    return (
                      <Fragment key={`${provider}::${model}`}>
                        {renderEditorRow()}
                        {renderEditorErrorRow()}
                      </Fragment>
                    );
                  }
                  return (
                    <tr
                      key={`${provider}::${model}`}
                      className={`${ROW} hover:bg-[var(--surface-hover)]`}
                    >
                      <td className={`${CELL} text-start`}>
                        <span className={CELL_LABEL}>Provider</span>
                        <span className="min-w-0 break-words data-text text-[13px] text-[var(--text)]">
                          {provider}
                        </span>
                      </td>
                      <td className={`${CELL} text-start`}>
                        <span className={CELL_LABEL}>Model</span>
                        <span className="min-w-0 break-words data-text text-[13px] text-[var(--text)]">
                          {model}
                        </span>
                      </td>
                      {RATE_FIELDS.map((field) => {
                        const value = rates[field.key];
                        const hasValue = typeof value === "number" && Number.isFinite(value);
                        return (
                          <td key={field.key} className={`${CELL} text-end`}>
                            <span className={CELL_LABEL}>{field.label}</span>
                            {hasValue ? (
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
                      <td className={`${CELL} max-lg:justify-start`}>
                        <span className={CELL_LABEL}>Actions</span>
                        <div className="flex flex-wrap items-center justify-end gap-2 max-lg:justify-start">
                          <button
                            type="button"
                            className={`${BTN_SECONDARY} px-3`}
                            onClick={() => startEdit(provider, model)}
                            disabled={saving || resetting}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className={BTN_DANGER_QUIET}
                            onClick={() => {
                              setActionStatus(null);
                              setConfirmReset({ kind: "row", provider, model });
                            }}
                            disabled={saving || resetting}
                          >
                            Reset
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : null}

        {showTable ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] px-5 py-3 text-xs text-[var(--text-muted)]">
            <span className="data-text">
              Showing {rows.length} of {totalModels} model rows
            </span>
            {search.trim() ? (
              <button type="button" className={`${BTN_SECONDARY} px-3 py-1.5`} onClick={() => setSearch("")}>
                Clear filter
              </button>
            ) : null}
          </div>
        ) : null}
      </section>

      <section
        className="pricing-panel min-w-0 overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-panel)]"
        aria-labelledby="cost-guide-heading"
      >
        <div className="flex min-h-14 flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--surface-raised)] px-5 py-3">
          <div className="min-w-0">
            <p className="text-micro font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">Reference</p>
            <h2 id="cost-guide-heading" className="m-0 text-lg font-semibold text-[var(--text)]">
              Cost guide
            </h2>
            <p className="mt-0.5 text-sm text-[var(--text-muted)]">
              How token usage becomes a request cost.
            </p>
          </div>
        </div>
        <div className="grid min-w-0 gap-6 p-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
          <div className="min-w-0 space-y-5">
            <div className="space-y-2">
              <h3 className="m-0 text-sm font-semibold text-[var(--text)]">Cost formula</h3>
              <code className="code-surface block overflow-x-auto rounded-[var(--radius-control)] border border-[var(--border)] px-3 py-2.5 font-mono text-[13px] text-[var(--code-fg)]">
                (input_tokens × input_rate) + (output_tokens × output_rate) + (cached_tokens × cached_rate)
              </code>
              <p className="m-0 text-sm leading-6 text-[var(--text-muted)]">
                Costs are calculated from token usage and the pricing rates. Each request uses its
                input and output tokens plus cached tokens at the configured cached rate.
              </p>
            </div>
            <div className="space-y-2">
              <h3 className="m-0 text-sm font-semibold text-[var(--text)]">Pricing format</h3>
              <p className="m-0 text-sm leading-6 text-[var(--text-muted)]">
                All rates are in{" "}
                <strong className="font-semibold text-[var(--text)]">
                  dollars per million tokens
                </strong>{" "}
                ($/1M tokens). An input rate of 2.50 means $2.50 per 1,000,000 input tokens.
              </p>
            </div>
            <div className="space-y-2">
              <h3 className="m-0 text-sm font-semibold text-[var(--text)]">Custom pricing</h3>
              <p className="m-0 text-sm leading-6 text-[var(--text-muted)]">
                Override default pricing for specific models. Reset to defaults at any time to restore
                standard catalog rates.
              </p>
            </div>
          </div>
          <div className="min-w-0">
            <h3 className="m-0 text-sm font-semibold text-[var(--text)]">Token types</h3>
            <dl className="mt-2 divide-y divide-[var(--border-subtle)] border-y border-[var(--border-subtle)]">
              {TOKEN_TYPE_ROWS.map((row) => (
                <div
                  key={row.name}
                  className="grid gap-1 py-3 sm:grid-cols-[8rem_minmax(0,1fr)] sm:gap-4"
                >
                  <dt className="text-xs font-medium text-[var(--text-muted)]">{row.name}</dt>
                  <dd className="m-0 text-sm leading-5 text-[var(--text)]">{row.detail}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </section>

      <ConfirmModal
        isOpen={Boolean(confirmReset)}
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
        confirmText={confirmReset?.kind === "row" ? "Reset model" : "Reset to defaults"}
        cancelText="Cancel"
        variant="danger"
        loading={resetting}
      />
    </div>
  );
}
