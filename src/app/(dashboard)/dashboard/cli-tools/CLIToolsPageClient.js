"use client";

import { useState, useEffect } from "react";
import { CLI_TOOLS, MITM_TOOLS } from "@/shared/constants/cliTools";
import { MitmLinkCard } from "./components";
import { readKeyPresets } from "./components/cliEndpointPresets";
import ToolSummaryCard from "./components/ToolSummaryCard";
import SetupWizardCard from "./components/SetupWizardCard";

const ALL_STATUSES_URL = "/api/cli-tools/all-statuses";

function RowSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="grid gap-3 border-b border-[var(--border-subtle)] bg-[var(--surface)] px-4 py-3 last:border-b-0 sm:grid-cols-[minmax(0,1fr)_8rem_7rem] sm:items-center"
    >
      <span className="flex min-w-0 items-center gap-3">
        <span className="size-8 shrink-0 rounded-[var(--radius-compact)] bg-[var(--surface-muted)]" />
        <span className="flex min-w-0 flex-col gap-1.5">
          <span className="h-4 w-32 max-w-full rounded-[var(--radius-compact)] bg-[var(--surface-muted)]" />
          <span className="h-3 w-48 max-w-full rounded-[var(--radius-compact)] bg-[var(--surface-muted)]" />
        </span>
      </span>
      <span className="h-6 w-24 rounded-[var(--radius-pill)] bg-[var(--surface-muted)]" />
      <span className="h-10 w-24 rounded-[var(--radius-control)] bg-[var(--surface-muted)]" />
    </div>
  );
}

export default function CLIToolsPageClient({ machineId }) {
  const [loading, setLoading] = useState(true);
  const [toolStatuses, setToolStatuses] = useState({});
  const [statusError, setStatusError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  // Scrub legacy raw-key presets at page load, not only when a key select mounts.
  useEffect(() => { readKeyPresets(); }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const res = await fetch(ALL_STATUSES_URL);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (mounted) {
          setToolStatuses(data);
          setStatusError("");
        }
      } catch (error) {
        if (mounted) setStatusError(`Could not load CLI tool statuses: ${error.message}.`);
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [reloadKey]);

  const regularTools = Object.entries(CLI_TOOLS);
  const mitmTools = Object.entries(MITM_TOOLS);
  const setupTools = Object.entries(CLI_TOOLS).map(([toolId, tool]) => ({
    id: tool.id || toolId,
    name: tool.name || toolId,
    settingsFile: tool.settingsFile,
    description: tool.description,
    guideSteps: tool.guideSteps,
    envVars: tool.envVars,
  }));

  return (
    <div className="cli-tools-page mx-auto flex w-full max-w-[var(--layout-content-max)] flex-col gap-6 px-1 sm:px-0">
      <header className="flex flex-col gap-1">
        <h1 className="page-title text-title font-semibold text-[var(--text)]">Client setup</h1>
        <p className="max-w-[var(--layout-reading-max)] text-sm leading-6 text-[var(--text-muted)]">
          Detect installed clients first, then pick a registered client for its setup snippet and guide.
        </p>
      </header>

      {statusError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-wash)] px-4 py-3 text-sm text-[var(--danger)]"
        >
          <span className="min-w-0 break-words">{statusError}</span>
          <button
            type="button"
            onClick={() => { setLoading(true); setStatusError(""); setReloadKey((key) => key + 1); }}
            className="btn-secondary min-h-11 px-3 text-sm"
          >
            Retry
          </button>
        </div>
      )}

      <section className="surface-panel" aria-labelledby="cli-setup-wizard-heading">
        <header className="surface-panel__header">
          <div className="min-w-0">
            <h2 id="cli-setup-wizard-heading" className="text-lg font-semibold text-[var(--text)]">Setup wizard</h2>
            <p className="text-xs text-[var(--text-muted)]">Auto-detect local applications, then check status and copy the snippet.</p>
          </div>
        </header>
        <SetupWizardCard tools={setupTools} />
      </section>

      <section className="surface-panel" aria-labelledby="cli-registered-heading">
        <header className="surface-panel__header">
          <h2 id="cli-registered-heading" className="text-lg font-semibold text-[var(--text)]">Registered clients</h2>
          <span className="data-text ml-auto text-xs text-[var(--text-muted)]">
            {regularTools.length} registered
          </span>
        </header>
        {loading ? (
          <div role="status" aria-busy="true">
            <span className="sr-only">Loading registered clients</span>
            {regularTools.slice(0, 6).map(([toolId]) => (
              <RowSkeleton key={toolId} />
            ))}
          </div>
        ) : (
          regularTools.map(([toolId, tool]) => (
            <ToolSummaryCard
              key={toolId}
              toolId={toolId}
              tool={tool}
              status={toolStatuses[toolId]}
            />
          ))
        )}
      </section>

      <section className="surface-panel" aria-labelledby="cli-interception-heading">
        <header className="surface-panel__header">
          <h2 id="cli-interception-heading" className="text-lg font-semibold text-[var(--text)]">Interception tools</h2>
          <span className="data-text ml-auto text-xs text-[var(--text-muted)]">
            {mitmTools.length} registered
          </span>
        </header>
        {mitmTools.map(([toolId, tool]) => (
          <MitmLinkCard key={toolId} toolId={toolId} tool={tool} />
        ))}
      </section>
    </div>
  );
}
