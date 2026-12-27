"use client";

import { Badge, Button } from "@/shared/components";

const STRATEGY_PILLS = {
  fallback: { tone: "neutral", label: "Fallback" },
  "round-robin": { tone: "info", label: "Round robin" },
  fusion: { tone: "accent", label: "Fusion" },
};

export default function ComboRouteRow({ index, combo, strategy, testState, onEdit, onDelete, onTest }) {
  const strategyKey = strategy?.fallbackStrategy || "fallback";
  const pill = STRATEGY_PILLS[strategyKey] || STRATEGY_PILLS.fallback;
  const members = Array.isArray(combo.models) ? combo.models : [];
  const testing = Boolean(testState?.pending);

  return (
    <li className="flex min-w-0 flex-col gap-3 py-4 first:pt-0 last:pb-0">
      <div className="flex min-w-0 items-start gap-3">
        <span
          className="data-text mt-0.5 inline-flex h-7 min-w-7 shrink-0 items-center justify-center rounded-[var(--radius-compact)] bg-[var(--surface-muted)] px-1.5 text-xs text-[var(--text-muted)]"
          aria-hidden="true"
        >
          {String(index + 1).padStart(2, "0")}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <p className="m-0 min-w-0 truncate text-sm font-semibold text-[var(--text)]" title={combo.name}>
              <span className="sr-only">Position {index + 1}: </span>
              {combo.name}
            </p>
            <Badge tone={pill.tone}>{pill.label}</Badge>
            {testState?.pending ? (
              <Badge tone="warning">Testing</Badge>
            ) : testState?.ok ? (
              <Badge tone="success" dot>
                {`OK${Number.isFinite(testState.latencyMs) ? ` ${testState.latencyMs} ms` : ""}`}
              </Badge>
            ) : testState && testState.ok === false ? (
              <Badge tone="danger" dot>Failed</Badge>
            ) : null}
          </div>
          <div className="mt-2 flex min-w-0 flex-wrap gap-1.5">
            {members.length > 0 ? (
              members.map((member, memberIndex) => (
                <span
                  key={`${member}-${memberIndex}`}
                  className="data-text inline-flex max-w-full items-center gap-1 rounded-[var(--radius-compact)] bg-[var(--surface-muted)] px-2 py-1 text-xs text-[var(--text)]"
                >
                  <span aria-hidden="true" className="text-[var(--text-muted)]">{memberIndex + 1}.</span>
                  <span className="min-w-0 break-all">{member}</span>
                </span>
              ))
            ) : (
              <span className="text-xs text-[var(--text-muted)]">No members yet</span>
            )}
          </div>
          {testState && testState.ok === false && testState.error ? (
            <p className="m-0 mt-1.5 break-words text-xs text-[var(--danger)]">{testState.error}</p>
          ) : null}
        </div>
      </div>
      <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
        <Button size="sm" variant="secondary" icon="science" onClick={() => onTest(combo)} disabled={testing}>
          {testing ? "Testing..." : "Test"}
        </Button>
        <Button size="sm" variant="secondary" icon="edit" onClick={() => onEdit(combo)}>
          Edit
        </Button>
        <Button size="sm" variant="danger-ghost" icon="delete" onClick={() => onDelete(combo)}>
          Delete
        </Button>
      </div>
    </li>
  );
}
