"use client";

import { useState, useEffect } from "react";
import Icon from "@/shared/components/Icon";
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
      className="grid gap-3 border-b border-[var(--border-subtle)] bg-[var(--surface)] px-4 py-3 last:border-b-0 sm:grid-cols-[minmax(0,1fr)_9rem_auto] sm:items-center"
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
  const detectedCount = regularTools.filter(([toolId]) => toolStatuses?.[toolId]?.installed === true).length;

  return (
    <div className="cli-tools-page mx-auto flex w-full max-w-[var(--layout-content-max)] flex-col gap-5 px-1 sm:px-0">
      <header className="cli-tools-hero flex flex-col gap-4 border-b border-[var(--border)] pb-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <p className="cli-tools-hero__eyebrow text-micro font-semibold uppercase tracking-[0.04em] text-[var(--accent)]">Guided setup</p>
          <h1 className="page-title text-title font-semibold text-[var(--text)]">Client setup</h1>
          <p className="mt-1 max-w-[var(--layout-reading-max)] text-sm leading-6 text-[var(--text-muted)]">
            Run the detector, pick a registered client, then copy its snippet or open its setup guide.
          </p>
        </div>
        <dl className="cli-tools-hero__counts m-0 grid grid-cols-3 gap-px overflow-hidden rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--border-subtle)]">
          <div className="flex min-w-0 flex-col gap-0.5 bg-[var(--surface)] px-3 py-2">
            <dt className="text-micro text-[var(--text-muted)]">Registered</dt>
            <dd className="data-text m-0 text-base font-semibold text-[var(--text)]">{regularTools.length}</dd>
          </div>
          <div className="flex min-w-0 flex-col gap-0.5 bg-[var(--surface)] px-3 py-2">
            <dt className="text-micro text-[var(--text-muted)]">Detected</dt>
            <dd className="data-text m-0 text-base font-semibold text-[var(--text)]">{loading ? "N/A" : statusError ? "N/A" : detectedCount}</dd>
          </div>
          <div className="flex min-w-0 flex-col gap-0.5 bg-[var(--surface)] px-3 py-2">
            <dt className="text-micro text-[var(--text-muted)]">Interception</dt>
            <dd className="data-text m-0 text-base font-semibold text-[var(--text)]">{mitmTools.length}</dd>
          </div>
        </dl>
      </header>

      {statusError && (
        <div className="cli-tools-status-error flex flex-wrap items-center gap-3 rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-wash)] px-4 py-3 text-sm text-[var(--text)]">
          <Icon name="error" size={18} className="shrink-0 text-[var(--danger)]" />
          <span role="alert" className="min-w-0 flex-1 break-words">{statusError}</span>
          <button
            type="button"
            onClick={() => { setLoading(true); setStatusError(""); setReloadKey((key) => key + 1); }}
            className="btn-secondary min-h-11 px-3 text-sm"
          >
            Retry
          </button>
        </div>
      )}

      <div className="grid min-w-0 items-start gap-5 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <section className="surface-panel min-w-0" aria-labelledby="cli-setup-wizard-heading">
          <header className="surface-panel__header">
            <div className="min-w-0">
              <p className="text-micro font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">Step sequence</p>
              <h2 id="cli-setup-wizard-heading" className="text-lg font-semibold text-[var(--text)]">Setup wizard</h2>
              <p className="text-xs text-[var(--text-muted)]">Detect local applications, inspect the detector state, then apply the snippet.</p>
            </div>
          </header>
          <SetupWizardCard tools={setupTools} />
        </section>

        <div className="flex min-w-0 flex-col gap-5">
          <section className="surface-panel min-w-0" aria-labelledby="cli-registered-heading">
            <header className="surface-panel__header">
              <h2 id="cli-registered-heading" className="text-lg font-semibold text-[var(--text)]">Registered clients</h2>
              <span className="data-text ms-auto text-xs text-[var(--text-muted)]">
                {regularTools.length} registered
              </span>
            </header>
            {loading ? (
              <div role="status" aria-busy="true">
                <span className="sr-only">Loading registered clients</span>
                {regularTools.slice(0, 4).map(([toolId]) => (
                  <RowSkeleton key={toolId} />
                ))}
              </div>
            ) : (
              <ul className="cli-tool-list m-0 list-none p-0">
                {regularTools.map(([toolId, tool]) => (
                  <li key={toolId}>
                    <ToolSummaryCard
                      toolId={toolId}
                      tool={tool}
                      status={toolStatuses[toolId]}
                    />
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="surface-panel min-w-0" aria-labelledby="cli-interception-heading">
            <header className="surface-panel__header">
              <h2 id="cli-interception-heading" className="text-lg font-semibold text-[var(--text)]">Interception tools</h2>
              <span className="data-text ms-auto text-xs text-[var(--text-muted)]">
                {mitmTools.length} registered
              </span>
            </header>
            <ul className="m-0 list-none p-0">
              {mitmTools.map(([toolId, tool]) => (
                <li key={toolId}>
                  <MitmLinkCard toolId={toolId} tool={tool} />
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
