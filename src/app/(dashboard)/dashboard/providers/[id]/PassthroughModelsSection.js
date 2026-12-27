"use client";

import { useState } from "react";
import PropTypes from "prop-types";
import { Button } from "@/shared/components";
import Icon from "@/shared/components/Icon";
import { getProviderCustomModelRows } from "@/shared/utils/providerCustomModels";

function PassthroughModelRow({ modelId, fullModel, copied, onCopy, onDeleteAlias, onTest, testStatus, isTesting }) {
  const iconTone = testStatus === "ok"
    ? "text-[var(--success)]"
    : testStatus === "error"
    ? "text-[var(--danger)]"
    : "text-[var(--text-muted)]";

  return (
    <div data-test={testStatus || undefined} className="provider-model-row flex items-center gap-3 p-3">
      <Icon
        name={testStatus === "ok" ? "check_circle" : testStatus === "error" ? "cancel" : "smart_toy"}
        size={16}
        className={`shrink-0 ${iconTone}`}
      />

      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-[var(--text)]">{modelId}</p>

        <div className="mt-1 flex min-w-0 flex-wrap items-center gap-1">
          <code className="min-w-0 break-all rounded-[var(--radius-compact)] border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-1.5 py-0.5 font-mono text-xs text-[var(--text-muted)]">{fullModel}</code>
          <div className="group/btn relative">
            <button
              type="button"
              onClick={() => onCopy(fullModel, `model-${modelId}`)}
              aria-label={`Copy ${fullModel}`}
              className="-my-2.5 inline-flex size-11 shrink-0 items-center justify-center rounded-[var(--radius-compact)] text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--accent)]"
            >
              <Icon name={copied === `model-${modelId}` ? "check" : "content_copy"} size={14} />
            </button>
            <span className="pointer-events-none absolute left-1/2 top-5 -translate-x-1/2 whitespace-nowrap text-micro text-[var(--text-muted)] opacity-0 transition-opacity group-hover/btn:opacity-100">
              {copied === `model-${modelId}` ? "Copied!" : "Copy"}
            </span>
          </div>
          {onTest && (
            <div className="group/btn relative">
              <button
                type="button"
                onClick={onTest}
                disabled={isTesting}
                aria-label={`Test ${fullModel}`}
                className="-my-2.5 inline-flex size-11 shrink-0 items-center justify-center rounded-[var(--radius-compact)] text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--accent)]"
              >
                <Icon name={isTesting ? "progress_activity" : "science"} size={14} className={isTesting ? "animate-spin" : ""} />
              </button>
              <span className="pointer-events-none absolute left-1/2 top-5 -translate-x-1/2 whitespace-nowrap text-micro text-[var(--text-muted)] opacity-0 transition-opacity group-hover/btn:opacity-100">
                {isTesting ? "Testing..." : "Test"}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Delete button */}
      <button
        type="button"
        onClick={onDeleteAlias}
        aria-label={`Remove ${fullModel}`}
        className="provider-icon-button provider-icon-button--danger size-11 shrink-0"
        title="Remove model"
      >
        <Icon name="delete" size={14} />
      </button>
    </div>
  );
}

PassthroughModelRow.propTypes = {
  modelId: PropTypes.string.isRequired,
  fullModel: PropTypes.string.isRequired,
  copied: PropTypes.string,
  onCopy: PropTypes.func.isRequired,
  onDeleteAlias: PropTypes.func.isRequired,
  onTest: PropTypes.func,
  testStatus: PropTypes.oneOf(["ok", "error"]),
  isTesting: PropTypes.bool,
};

export default function PassthroughModelsSection({ providerAlias, modelAliases, customModels, copied, onCopy, onDeleteAlias, onAddCustomModel, onDeleteCustomModel }) {
  const [newModel, setNewModel] = useState("");
  const [adding, setAdding] = useState(false);

  const allModels = getProviderCustomModelRows({
    customModels,
    modelAliases,
    providerAlias,
    type: "llm",
  });

  const handleAdd = async () => {
    if (!newModel.trim() || adding) return;
    const modelId = newModel.trim();

    if (allModels.some((model) => model.id === modelId)) {
      alert("Model already exists for this provider.");
      return;
    }

    setAdding(true);
    try {
      await onAddCustomModel(modelId);
      setNewModel("");
    } catch (error) {
      console.log("Error adding model:", error);
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-[var(--text-muted)]">
        OpenRouter supports any model. Add models and create aliases for quick access.
      </p>

      {/* Add new model */}
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-[220px] flex-1">
          <label htmlFor="new-model-input" className="mb-1.5 block text-sm font-medium text-[var(--text)]">Model ID (from OpenRouter)</label>
          <input
            id="new-model-input"
            type="text"
            value={newModel}
            onChange={(e) => setNewModel(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleAdd()}
            placeholder="anthropic/claude-3-opus"
            className="provider-field"
          />
        </div>
        <Button size="sm" icon="add" onClick={handleAdd} disabled={!newModel.trim() || adding}>
          {adding ? "Adding..." : "Add"}
        </Button>
      </div>

      {/* Models list */}
      {allModels.length > 0 && (
        <div className="flex flex-col gap-2">
          {allModels.map(({ id, fullModel, alias, source }) => (
            <PassthroughModelRow
              key={`${source}-${fullModel}`}
              modelId={id}
              fullModel={fullModel}
              copied={copied}
              onCopy={onCopy}
              onDeleteAlias={() => source === "custom" ? onDeleteCustomModel(id) : onDeleteAlias(alias)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

PassthroughModelsSection.propTypes = {
  providerAlias: PropTypes.string.isRequired,
  modelAliases: PropTypes.object.isRequired,
  customModels: PropTypes.arrayOf(PropTypes.object),
  copied: PropTypes.string,
  onCopy: PropTypes.func.isRequired,
  onDeleteAlias: PropTypes.func.isRequired,
  onAddCustomModel: PropTypes.func.isRequired,
  onDeleteCustomModel: PropTypes.func.isRequired,
};
