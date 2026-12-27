"use client";

import { useState } from "react";
import { Button, Icon, Select, Toggle, cn } from "@/shared/components";

// Capacity adapter: global fallback pools of models per input-modality
// capability. A request needing a capability the target model/combo lacks
// switches straight to the first enabled model here instead of erroring or
// dropping the data. Independent from named combos (open-sse/services/
// capacityAdapter.js); persisted at settings.capacityAdapter.
export const CAPACITY_ADAPTER_CAPS = [
  { key: "vision", label: "Vision", icon: "visibility", desc: "Images" },
  { key: "audioInput", label: "Audio", icon: "graphic_eq", desc: "Audio input" },
];

// Retired id must never become the default: oc/mimo-v2.5-free stopped being
// served upstream, so the successor keeps an emptied pool routable.
const DEFAULT_FALLBACK_MODEL = "oc/mimo-v2.6-flash-free";
export const EMPTY_CAP_ENTRY = { enabled: true, roundRobin: false, models: [] };
export const EMPTY_CAPACITY_ADAPTER = {
  vision: { ...EMPTY_CAP_ENTRY },
  audioInput: { ...EMPTY_CAP_ENTRY },
};

// Backward-compat: legacy stored form was an array of {model, enabled}.
export function normalizeCapEntry(entry) {
  if (Array.isArray(entry)) {
    return { enabled: true, roundRobin: false, models: entry.map((e) => e?.model || e).filter(Boolean) };
  }
  if (entry && typeof entry === "object") {
    return {
      enabled: entry.enabled !== false,
      roundRobin: !!entry.roundRobin,
      models: Array.isArray(entry.models) ? entry.models.filter(Boolean) : [],
    };
  }
  return { ...EMPTY_CAP_ENTRY };
}

function CapacityAdapterCap({ cap, entry, onChange, modelGroups }) {
  const [expanded, setExpanded] = useState(false);
  const [addValue, setAddValue] = useState("");
  const { enabled, roundRobin, models } = entry;
  const patch = (value) => onChange({ ...entry, ...value });

  const handleAdd = () => {
    if (!addValue || models.includes(addValue)) return;
    patch({ models: [...models, addValue] });
    setAddValue("");
  };
  const handleRemove = (index) => {
    const next = models.filter((_, itemIndex) => itemIndex !== index);
    patch({ models: next.length === 0 ? [DEFAULT_FALLBACK_MODEL] : next });
  };
  const handleMove = (index, delta) => {
    const target = index + delta;
    if (target < 0 || target >= models.length) return;
    const next = [...models];
    [next[index], next[target]] = [next[target], next[index]];
    patch({ models: next });
  };

  const allModelValues = modelGroups.flatMap((group) => group.models.map((model) => model.value));

  return (
    <article className={cn("min-w-0", enabled ? "" : "bg-[var(--surface-muted)]")}>
      <div className="grid min-w-0 gap-3 px-4 py-4 md:grid-cols-[minmax(220px,1fr)_auto] md:items-center">
        <button
          type="button"
          onClick={() => setExpanded((value) => !value)}
          aria-expanded={expanded}
          className="flex min-w-0 items-center gap-3 text-start"
        >
          <Icon name={expanded ? "expand_more" : "chevron_right"} size={18} className="shrink-0 text-[var(--text-muted)]" />
          <span className="flex size-11 shrink-0 items-center justify-center rounded-[var(--radius-compact)] border border-[var(--border-strong)] bg-[var(--surface)]">
            <Icon name={cap.icon} size={18} className="text-[var(--accent)]" />
          </span>
          <span className="min-w-0">
            <span className="block font-semibold text-[var(--text)]">{cap.label} pool</span>
            <span className="block text-xs text-[var(--text-muted)]">
              {models.length} model{models.length === 1 ? "" : "s"} · {cap.desc}. Switches when the
              requested route lacks this capability.
            </span>
          </span>
        </button>
        <div className="flex flex-wrap items-center gap-3">
          <Toggle
            checked={enabled}
            onChange={(value) => patch({ enabled: value })}
            label={enabled ? "Enabled" : "Disabled"}
          />
          <div className="grid grid-cols-2 overflow-hidden rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)]">
            <button
              type="button"
              disabled={!enabled}
              onClick={() => {
                if (!roundRobin) return;
                patch({ roundRobin: false });
              }}
              className={cn(
                "min-h-11 px-3 text-xs font-medium",
                !roundRobin ? "bg-[var(--accent)] text-[var(--on-accent)]" : "text-[var(--text-muted)] hover:bg-[var(--surface-hover)]"
              )}
            >
              Fallback
            </button>
            <button
              type="button"
              disabled={!enabled}
              onClick={() => {
                if (roundRobin) return;
                patch({ roundRobin: true });
              }}
              className={cn(
                "min-h-11 px-3 text-xs font-medium",
                roundRobin ? "bg-[var(--accent)] text-[var(--on-accent)]" : "text-[var(--text-muted)] hover:bg-[var(--surface-hover)]"
              )}
            >
              Round robin
            </button>
          </div>
        </div>
      </div>

      {expanded ? (
        <div className="flex min-w-0 flex-col gap-2 border-t border-[var(--border-subtle)] bg-[var(--surface-muted)] p-3 sm:p-4">
          {models.map((model, index) => (
            <div
              key={`${model}-${index}`}
              className="flex min-w-0 flex-wrap items-center gap-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
            >
              <span className="font-mono text-xs tabular-nums text-[var(--accent)]">
                {String(index + 1).padStart(2, "0")}
              </span>
              <code className="min-w-0 flex-1 break-all font-mono text-xs text-[var(--text)]">{model}</code>
              <div className="flex shrink-0 items-center gap-1">
                <Button
                  size="sm"
                  variant="secondary"
                  icon="arrow_upward"
                  aria-label={`Move ${model} up`}
                  onClick={() => handleMove(index, -1)}
                  disabled={!enabled || index === 0}
                />
                <Button
                  size="sm"
                  variant="secondary"
                  icon="arrow_downward"
                  aria-label={`Move ${model} down`}
                  onClick={() => handleMove(index, 1)}
                  disabled={!enabled || index === models.length - 1}
                />
                <Button
                  size="sm"
                  variant="danger-ghost"
                  icon="close"
                  aria-label={`Remove ${model}`}
                  onClick={() => handleRemove(index)}
                  disabled={!enabled}
                />
              </div>
            </div>
          ))}

          <div className="flex min-w-0 flex-wrap items-end gap-2">
            <div className="min-w-0 flex-1">
              <Select
                label="Add fallback model"
                value={addValue}
                onChange={(event) => setAddValue(event.target.value)}
                disabled={!enabled}
              >
                <option value="">Select a model</option>
                {allModelValues
                  .filter((value) => !models.includes(value))
                  .map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
              </Select>
            </div>
            <Button variant="secondary" icon="add" onClick={handleAdd} disabled={!enabled || !addValue}>
              Add
            </Button>
          </div>
        </div>
      ) : null}
    </article>
  );
}

export default function CapacityAdapterSection({ capacityAdapter, onChange, modelGroups }) {
  return (
    <div className="divide-y divide-[var(--border-subtle)]">
      {CAPACITY_ADAPTER_CAPS.map((cap) => (
        <CapacityAdapterCap
          key={cap.key}
          cap={cap}
          entry={capacityAdapter[cap.key] || EMPTY_CAP_ENTRY}
          onChange={(entry) => onChange({ ...capacityAdapter, [cap.key]: entry })}
          modelGroups={modelGroups}
        />
      ))}
    </div>
  );
}
