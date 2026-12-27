"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  PageHeader,
  DashboardPage,
  Panel,
  PanelHeader,
  PanelBody,
  Button,
  Badge,
  Select,
  LoadFailedState,
  Loading,
  Icon,
  cn,
} from "@/shared/components";
import ToolCard from "./components/ToolCard";
import { CLI_TOOL_LIST, CLI_TOOL_BY_ID } from "./toolConfig";

const WIZARD_TOOLS = CLI_TOOL_LIST.map((tool) => ({ value: tool.id, label: tool.name }));

export default function CLIToolsPageClient() {
  const [selectedToolId, setSelectedToolId] = useState("claude");
  const [scanResults, setScanResults] = useState(null);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState("");

  const [statuses, setStatuses] = useState({});
  const [statusesError, setStatusesError] = useState("");
  const [checkingStatuses, setCheckingStatuses] = useState(false);
  const [checkedOnce, setCheckedOnce] = useState(false);

  const selectedTool = CLI_TOOL_BY_ID[selectedToolId] || CLI_TOOL_LIST[0];

  const loadsStatuses = async () => {
    setCheckingStatuses(true);
    setStatusesError("");
    try {
      const res = await fetch("/api/cli-tools/all-statuses", { cache: "no-store" });
      if (!res.ok) {
        setStatusesError(`Status check failed (HTTP ${res.status}).`);
        return;
      }
      const data = await res.json();
      const next = {};
      for (const tool of CLI_TOOL_LIST) {
        const entry = Object.prototype.hasOwnProperty.call(data || {}, tool.id) ? data[tool.id] : undefined;
        if (entry === null) next[tool.id] = "failed";
        else if (entry === undefined) next[tool.id] = undefined;
        else if (entry.error) next[tool.id] = "failed";
        else if (typeof entry.installed === "boolean") next[tool.id] = { installed: entry.installed, message: entry.message || "" };
        else next[tool.id] = undefined;
      }
      setStatuses(next);
      setCheckedOnce(true);
    } catch (error) {
      setStatusesError(`Status check failed: ${error?.message || "network error"}.`);
    } finally {
      setCheckingStatuses(false);
    }
  };

  const handleScan = async () => {
    setScanning(true);
    setScanError("");
    try {
      const res = await fetch("/api/cli-tools/scan", { cache: "no-store" });
      if (!res.ok) {
        // A failed scan is a failed read, never "0 applications detected".
        setScanResults(null);
        setScanError(`Scan failed (HTTP ${res.status}).`);
        return;
      }
      const data = await res.json();
      const results = Array.isArray(data?.results) ? data.results : [];
      setScanResults(results);
      const firstDetected = results.find((result) => result.detected && CLI_TOOL_BY_ID[result.id]);
      if (firstDetected) setSelectedToolId(firstDetected.id);
    } catch (error) {
      setScanResults(null);
      setScanError(`Scan failed: ${error?.message || "network error"}.`);
    } finally {
      setScanning(false);
    }
  };

  const detectedCount = useMemo(
    () => (scanResults || []).filter((result) => result.detected).length,
    [scanResults]
  );

  const selectedStatus = statuses[selectedToolId];
  const selectedStatusText = useMemo(() => {
    if (checkingStatuses) return "Checking...";
    if (selectedStatus === undefined) return checkedOnce ? "Status unavailable for this client." : "";
    if (selectedStatus === "loading") return "Checking...";
    if (selectedStatus === "failed") return "Status check failed.";
    if (selectedStatus?.installed === true) return "Detected on this host.";
    if (selectedStatus?.installed === false) return selectedStatus.message || "Not installed on this host.";
    return "Status unavailable for this client.";
  }, [selectedStatus, checkedOnce, checkingStatuses]);

  return (
    <DashboardPage>
      <PageHeader
        eyebrow="Operate"
        title="Client setup"
        description="Connect coding clients to this gateway with one endpoint and one key."
      />

      <div className="flex min-w-0 flex-col gap-5">
        <Panel>
          <PanelHeader title="Setup wizard" count="2 steps" />
          <PanelBody className="flex flex-col gap-5">
            <section aria-labelledby="wizard-step-1" className="flex min-w-0 flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 id="wizard-step-1" className="m-0 text-sm font-semibold text-[var(--text)]">
                    1. Detect installed clients
                  </h3>
                  <p className="mt-1 text-xs leading-5 text-[var(--text-muted)]">
                    Scans local user folders and PATH entries for supported coding clients.
                  </p>
                </div>
                <Button variant="secondary" icon="search" onClick={handleScan} disabled={scanning}>
                  {scanning ? "Scanning..." : "Scan this machine"}
                </Button>
              </div>

              {scanError ? (
                <LoadFailedState
                  title="Scan failed"
                  message={`${scanError} Detector state is unknown; try again.`}
                  onRetry={handleScan}
                  retrying={scanning}
                />
              ) : null}

              {scanResults ? (
                <div className="flex min-w-0 flex-col gap-2">
                  <p className="m-0 text-xs text-[var(--text-muted)]" role="status">
                    {detectedCount > 0
                      ? `${detectedCount} of ${scanResults.length} scanned clients detected. Pick a client to configure it.`
                      : "No supported clients were detected on this host. You can still configure any client with a direct config file."}
                  </p>
                  <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                    {scanResults.map((result) => {
                      const configurable = Boolean(CLI_TOOL_BY_ID[result.id]);
                      const selectable = result.detected && configurable;
                      const evidence = Array.isArray(result.evidence) && result.evidence.length > 0 ? result.evidence[0] : "";
                      return (
                        <li key={result.id} className="min-w-0">
                          <button
                            type="button"
                            disabled={!selectable}
                            onClick={() => selectable && setSelectedToolId(result.id)}
                            aria-pressed={selectable ? selectedToolId === result.id : undefined}
                            className={cn(
                              "hit-target flex min-h-11 w-full min-w-0 flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] border px-3 py-2 text-start transition-colors",
                              selectable
                                ? "border-[var(--border-strong)] bg-[var(--surface)] hover:bg-[var(--surface-hover)]"
                                : "cursor-default border-[var(--border-subtle)] bg-[var(--surface)]",
                              selectable && selectedToolId === result.id && "border-[var(--accent)] bg-[var(--accent-pill-bg)]"
                            )}
                          >
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-medium text-[var(--text)]">{result.name || result.id}</span>
                              {evidence ? (
                                <span className="data-text mt-0.5 block truncate text-xs text-[var(--text-muted)]">{evidence}</span>
                              ) : null}
                              {result.error ? (
                                <span className="mt-0.5 block text-xs text-[var(--danger)]">Probe failed: {result.error}</span>
                              ) : null}
                            </span>
                            <Badge tone={result.detected ? "success" : "neutral"} dot>
                              {result.detected ? "Detected" : "Not found"}
                            </Badge>
                            {result.detected && !configurable ? (
                              <span className="text-xs text-[var(--text-muted)]">No direct setup page</span>
                            ) : null}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : null}
            </section>

            <section aria-labelledby="wizard-step-2" className="flex min-w-0 flex-col gap-3 border-t border-[var(--border-subtle)] pt-4">
              <div className="min-w-0">
                <h3 id="wizard-step-2" className="m-0 text-sm font-semibold text-[var(--text)]">
                  2. Check status and open the client guide
                </h3>
                <p className="mt-1 text-xs leading-5 text-[var(--text-muted)]">
                  Verifies whether the selected client is installed, then opens its setup page with the gateway URL and copyable snippet.
                </p>
              </div>

              <div className="grid min-w-0 gap-3 sm:grid-cols-[minmax(0,16rem)_auto] sm:items-end">
                <Select
                  label="Client"
                  value={selectedToolId}
                  onChange={(event) => {
                    setSelectedToolId(event.target.value);
                    setStatusesError("");
                  }}
                >
                  {WIZARD_TOOLS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
                <Button variant="secondary" icon="fact_check" onClick={loadsStatuses} disabled={checkingStatuses}>
                  {checkingStatuses ? "Checking..." : "Check status"}
                </Button>
              </div>

              {statusesError ? (
                <LoadFailedState
                  title="Status check failed"
                  message={`${statusesError} Detector state is unchanged.`}
                  onRetry={loadsStatuses}
                  retrying={checkingStatuses}
                />
              ) : null}

              {selectedStatusText ? (
                <p className="m-0 flex flex-wrap items-center gap-2 text-sm text-[var(--text)]" role="status">
                  {checkingStatuses || selectedStatus === "loading" ? (
                    <Badge tone="neutral">Checking</Badge>
                  ) : selectedStatus?.installed === true ? (
                    <Badge tone="success" dot>Installed</Badge>
                  ) : selectedStatus?.installed === false ? (
                    <Badge tone="neutral" dot>Not installed</Badge>
                  ) : selectedStatus === "failed" ? (
                    <Badge tone="danger" dot>Check failed</Badge>
                  ) : (
                    <Badge tone="neutral" dot>Unavailable</Badge>
                  )}
                  <span>{selectedStatusText}</span>
                </p>
              ) : null}

              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/dashboard/cli-tools/${selectedTool.id}`}
                  className="hit-target inline-flex min-h-11 items-center justify-center gap-2 rounded-[var(--radius-control)] border border-transparent bg-[var(--accent)] px-4 text-sm font-medium text-[var(--on-accent)] transition-colors hover:bg-[var(--accent-hover)]"
                >
                  Open {selectedTool.name} setup
                  <Icon name="arrow_forward" size={18} className="rtl:-scale-x-100" />
                </Link>
                <span className="text-xs text-[var(--text-muted)]">Next step: copy the gateway URL and apply the config snippet.</span>
              </div>
            </section>
          </PanelBody>
        </Panel>

        <Panel>
          <PanelHeader
            title="Clients"
            count={CLI_TOOL_LIST.length}
            actions={
              <Button variant="secondary" size="sm" icon="fact_check" onClick={loadsStatuses} disabled={checkingStatuses}>
                {checkingStatuses ? "Checking..." : "Check all statuses"}
              </Button>
            }
          />
          <div className="flex flex-col">
            {statusesError ? (
              <div className="p-4">
                <LoadFailedState
                  title="Statuses could not be refreshed"
                  message={`${statusesError} Existing status badges were kept.`}
                  onRetry={loadsStatuses}
                  retrying={checkingStatuses}
                />
              </div>
            ) : null}
            {CLI_TOOL_LIST.map((tool) => (
              <ToolCard key={tool.id} tool={tool} status={statuses[tool.id]} selected={selectedToolId === tool.id} />
            ))}
          </div>
        </Panel>

        {checkingStatuses && !checkedOnce ? (
          <Loading label="Checking client statuses" rows={2} />
        ) : null}
      </div>
    </DashboardPage>
  );
}
