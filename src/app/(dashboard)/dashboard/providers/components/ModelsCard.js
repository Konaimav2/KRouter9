"use client";

import { applyQoderModelNames } from "@/shared/utils/providerCustomModels";

import { useState, useCallback, useEffect } from "react";
import PropTypes from "prop-types";
import { Card, Button, Input, Modal } from "@/shared/components";
import Icon from "@/shared/components/Icon";
import { getModelsByProviderId, getModelKind } from "@/shared/constants/models";
import { getProviderAlias } from "@/shared/constants/providers";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";

// ── ModelRow ───────────────────────────────────────────────────
export function ModelRow({ model, fullModel, copied, onCopy, testStatus, isCustom, isFree, onDeleteAlias, onTest, isTesting }) {
  const borderColor = testStatus === "ok" ? "border-[var(--success)]" : testStatus === "error" ? "border-[var(--danger)]" : "border-[var(--border)]";
  const iconClass = testStatus === "ok" ? "text-[var(--success)]" : testStatus === "error" ? "text-[var(--danger)]" : undefined;

  return (
    <div className={`group grid min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 border-b border-[var(--border-subtle)] px-3 py-2 last:border-b-0 hover:bg-[var(--surface-hover)] ${borderColor}`}>
      <span className="flex size-11 items-center justify-center rounded-[var(--radius-compact)]">
        <Icon name={testStatus === "ok" ? "check_circle" : testStatus === "error" ? "cancel" : "smart_toy"} size={16} className={iconClass} />
      </span>
      <div className="flex min-w-0 flex-col gap-1">
        <code className="w-fit max-w-full break-all rounded-[var(--radius-compact)] bg-[var(--surface-muted)] px-1.5 py-0.5 font-mono text-xs text-[var(--text-muted)]">{fullModel}</code>
        {model.name && <span className="ps-1 text-micro italic text-[var(--text-muted)]">{model.name}</span>}
      </div>
      <div className="flex shrink-0 items-center justify-end gap-1">
        {onTest && (
          <div className="relative group/btn">
            <button type="button" onClick={onTest} disabled={isTesting} aria-label={`Test ${fullModel}`} className={`inline-flex size-11 shrink-0 items-center justify-center rounded-[var(--radius-compact)] text-[var(--text-muted)] transition-opacity hover:bg-[var(--surface-muted)] hover:text-[var(--accent)] ${isTesting ? "opacity-100" : "opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100"}`}>
              <Icon name={isTesting ? "progress_activity" : "science"} size={14} className={isTesting ? "motion-safe:animate-spin" : ""} />
            </button>
            <span className="pointer-events-none absolute left-1/2 top-5 mt-1 -translate-x-1/2 whitespace-nowrap text-micro text-[var(--text-muted)] opacity-0 transition-opacity group-hover/btn:opacity-100">
              {isTesting ? "Testing..." : "Test"}
            </span>
          </div>
        )}
        <div className="relative group/btn">
          <button type="button" onClick={() => onCopy(fullModel, `model-${model.id}`)} aria-label={`Copy ${fullModel}`} className="inline-flex size-11 shrink-0 items-center justify-center rounded-[var(--radius-compact)] text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--accent)]">
            <Icon name={copied === `model-${model.id}` ? "check" : "content_copy"} size={14} />
          </button>
          <span className="pointer-events-none absolute left-1/2 top-5 mt-1 -translate-x-1/2 whitespace-nowrap text-micro text-[var(--text-muted)] opacity-0 transition-opacity group-hover/btn:opacity-100">
            {copied === `model-${model.id}` ? "Copied!" : "Copy"}
          </span>
        </div>
        {isFree && <span className="rounded-[var(--radius-compact)] bg-[var(--success-pill-bg)] px-1.5 py-0.5 text-micro font-semibold text-[var(--success)]">FREE</span>}
        {isCustom && (
          <button type="button" onClick={onDeleteAlias} aria-label={`Remove ${fullModel}`} className="inline-flex size-11 shrink-0 items-center justify-center rounded-[var(--radius-compact)] text-[var(--text-muted)] opacity-100 transition-opacity hover:bg-[var(--danger-pill-bg)] hover:text-[var(--danger)] sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100" title="Remove custom model">
            <Icon name="close" size={14} />
          </button>
        )}
      </div>
    </div>
  );
}


ModelRow.propTypes = {
  model: PropTypes.shape({ id: PropTypes.string.isRequired }).isRequired,
  fullModel: PropTypes.string.isRequired,
  copied: PropTypes.string,
  onCopy: PropTypes.func.isRequired,
  testStatus: PropTypes.oneOf(["ok", "error"]),
  isCustom: PropTypes.bool,
  isFree: PropTypes.bool,
  onDeleteAlias: PropTypes.func,
  onTest: PropTypes.func,
  isTesting: PropTypes.bool,
};

// ── AddCustomModelModal ────────────────────────────────────────
function AddCustomModelModal({ isOpen, onSave, onClose }) {
  const [modelId, setModelId] = useState("");

  const handleSave = () => {
    if (!modelId.trim()) return;
    onSave(modelId.trim());
    setModelId("");
  };

  return (
    <Modal isOpen={isOpen} title="Add Custom Model" onClose={onClose}>
      <div className="flex flex-col gap-4">
        <Input
          label="Model ID"
          value={modelId}
          onChange={(e) => setModelId(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleSave()}
          placeholder="e.g. tts-1-hd"
          autoFocus
        />
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button onClick={handleSave} fullWidth disabled={!modelId.trim()}>Add</Button>
          <Button onClick={onClose} variant="ghost" fullWidth>Cancel</Button>
        </div>
      </div>
    </Modal>
  );
}

AddCustomModelModal.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  onSave: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired,
};

// ── ModelsCard ─────────────────────────────────────────────────
// Self-contained card: shows models for a provider, filtered by optional `kindFilter`.
// kindFilter: if provided, only shows models with matching type/kinds field.
export default function ModelsCard({ providerId, kindFilter, providerAliasOverride }) {
  const { copied, copy } = useCopyToClipboard();
  const [modelAliases, setModelAliases] = useState({});
  const [customModels, setCustomModels] = useState([]);
  const [modelTestResults, setModelTestResults] = useState({});
  const [testingModelId, setTestingModelId] = useState(null);
  const [testError, setTestError] = useState("");
  const [showAddCustomModel, setShowAddCustomModel] = useState(false);

  const providerAlias = providerAliasOverride || getProviderAlias(providerId);
  const effectiveType = kindFilter || "llm";

  const fetchData = useCallback(async () => {
    try {
      const [aliasRes, customRes] = await Promise.all([
        fetch("/api/models/alias"),
        fetch("/api/models/custom", { cache: "no-store" }),
      ]);
      const aliasData = await aliasRes.json();
      const customData = await customRes.json();
      if (aliasRes.ok) setModelAliases(aliasData.aliases || {});
      if (customRes.ok) setCustomModels(customData.models || []);
    } catch (e) { console.log("ModelsCard fetch error:", e); }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleSetAlias = async (modelId, alias) => {
    const fullModel = `${providerAlias}/${modelId}`;
    try {
      const res = await fetch("/api/models/alias", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: fullModel, alias }),
      });
      if (res.ok) await fetchData();
    } catch (e) { console.log("set alias error:", e); }
  };

  const handleDeleteAlias = async (alias) => {
    try {
      const res = await fetch(`/api/models/alias?alias=${encodeURIComponent(alias)}`, { method: "DELETE" });
      if (res.ok) await fetchData();
    } catch (e) { console.log("delete alias error:", e); }
  };

  const handleAddCustomModel = async (modelId) => {
    try {
      const res = await fetch("/api/models/custom", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ providerAlias, id: modelId, type: effectiveType }),
      });
      if (res.ok) {
        await fetchData();
        window.dispatchEvent(new CustomEvent("customModelChanged"));
      }
    } catch (e) { console.log("add custom model error:", e); }
  };

  const handleDeleteCustomModel = async (modelId) => {
    try {
      const params = new URLSearchParams({ providerAlias, id: modelId, type: effectiveType });
      const res = await fetch(`/api/models/custom?${params}`, { method: "DELETE" });
      if (res.ok) {
        await fetchData();
        window.dispatchEvent(new CustomEvent("customModelChanged"));
      }
    } catch (e) { console.log("delete custom model error:", e); }
  };

  const handleTestModel = async (modelId) => {
    if (testingModelId) return;
    setTestingModelId(modelId);
    try {
      const res = await fetch("/api/models/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: `${providerAlias}/${modelId}`, kind: kindFilter }),
      });
      const data = await res.json();
      setModelTestResults((prev) => ({ ...prev, [modelId]: data.ok ? "ok" : "error" }));
      setTestError(data.ok ? "" : (data.error || "Model not reachable"));
    } catch {
      setModelTestResults((prev) => ({ ...prev, [modelId]: "error" }));
      setTestError("Network error");
    } finally { setTestingModelId(null); }
  };

  // Built-in models — filter by kindFilter if provided
  const allBuiltIn = getModelsByProviderId(providerId);
  const builtInModels = kindFilter
    ? allBuiltIn.filter((m) => {
        if (m.kinds) return m.kinds.includes(kindFilter);
        return getModelKind(m, "llm") === kindFilter;
      })
    : allBuiltIn;

  // Custom models for this provider + kind, dedupe vs built-in
  const myCustomModels = customModels.filter(
    (m) => m.providerAlias === providerAlias
      && getModelKind(m, "llm") === effectiveType
      && !builtInModels.some((b) => b.id === m.id)
  );

  const displayModels = applyQoderModelNames(builtInModels, customModels, providerAlias);

  return (
    <>
      <Card className="overflow-hidden p-0">
        <div className="flex min-h-14 flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-4 py-3">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-[var(--text)]">Models{kindFilter ? `: ${kindFilter.toUpperCase()}` : ""}</h2>
            <p className="text-xs text-[var(--text-muted)]">{displayModels.length + myCustomModels.length} model{displayModels.length + myCustomModels.length === 1 ? "" : "s"} available</p>
          </div>
          <button
            onClick={() => setShowAddCustomModel(true)}
            className="flex min-h-11 items-center gap-1.5 rounded-[var(--radius-control)] border border-dashed border-[var(--border-strong)] px-3 py-2 text-xs text-[var(--text-muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
          >
            <Icon name="add" size={14} />
            Add Model
          </button>
        </div>
        {testError && <p role="alert" className="break-words border-b border-[var(--border-subtle)] px-4 py-2 text-xs text-[var(--danger)]">{testError}</p>}
        <div className="flex min-w-0 flex-col">
          {displayModels.map((model) => {
            const fullModel = `${providerAlias}/${model.id}`;
            const existingAlias = Object.entries(modelAliases).find(([, m]) => m === fullModel)?.[0];
            return (
              <ModelRow
                key={model.id}
                model={model}
                fullModel={`${providerAlias}/${model.id}`}
                alias={existingAlias}
                copied={copied}
                onCopy={copy}
                onSetAlias={(alias) => handleSetAlias(model.id, alias)}
                onDeleteAlias={() => handleDeleteAlias(existingAlias)}
                testStatus={modelTestResults[model.id]}
                onTest={() => handleTestModel(model.id)}
                isTesting={testingModelId === model.id}
                isFree={model.isFree}
              />
            );
          })}

          {myCustomModels.map((model) => (
            <ModelRow
              key={`${model.id}-${model.type}`}
              model={{ id: model.id, name: model.name }}
              fullModel={`${providerAlias}/${model.id}`}
              copied={copied}
              onCopy={copy}
              onSetAlias={() => {}}
              onDeleteAlias={() => handleDeleteCustomModel(model.id)}
              testStatus={modelTestResults[model.id]}
              onTest={() => handleTestModel(model.id)}
              isTesting={testingModelId === model.id}
              isCustom
            />
          ))}
          {displayModels.length + myCustomModels.length === 0 && (
            <p className="px-4 py-6 text-center text-sm text-[var(--text-muted)]">No models listed for this kind. Add a custom model ID to test it.</p>
          )}
        </div>
      </Card>

      <AddCustomModelModal
        isOpen={showAddCustomModel}
        onSave={async (modelId) => {
          await handleAddCustomModel(modelId);
          setShowAddCustomModel(false);
        }}
        onClose={() => setShowAddCustomModel(false)}
      />
    </>
  );
}

ModelsCard.propTypes = {
  providerId: PropTypes.string.isRequired,
  kindFilter: PropTypes.string, // e.g. "tts", "embedding" — filters models shown
  providerAliasOverride: PropTypes.string, // override alias (e.g. for custom-embedding nodes using prefix)
};
