"use client";

import { useState, useEffect, useRef, useSyncExternalStore } from "react";
import Link from "next/link";
import Icon from "@/shared/components/Icon";
import { CLI_SCAN_TARGETS } from "@/shared/constants/cliScanTargets";

const subscribeToOrigin = () => () => {};

function hasDeclaredCopyableSetup(tool) {
  const guideSteps = tool?.guideSteps ?? tool?.steps;
  const hasStepValue = Array.isArray(guideSteps) && guideSteps.some((step) => step?.value);
  return hasStepValue || Boolean(tool?.envVars?.baseUrl);
}

export default function SetupWizardCard({ tools = [] }) {
  const [selectedId, setSelectedId] = useState("");
  const [query, setQuery] = useState("");
  const [scanning, setScanning] = useState(false);
  const [scanResults, setScanResults] = useState(null);
  const [scanError, setScanError] = useState("");

  const allTools = tools.some((t) => t.id === "vscode")
    ? tools
    : [...tools, { id: "vscode", name: "VS Code", description: "Visual Studio Code editor" }];

  const normalizedQuery = query.trim().toLowerCase();
  const visibleTools = normalizedQuery
    ? allTools.filter((tool) => `${tool.name} ${tool.id}`.toLowerCase().includes(normalizedQuery))
    : allTools;
  // Derived, not an effect: prefer the first visible client with a declared
  // copyable setup snippet or guide, otherwise the first visible tool. A filter
  // that hides the previous selection moves to a suitable match instead of
  // leaving a dead control.
  const preferredTool =
    visibleTools.find(hasDeclaredCopyableSetup) || visibleTools[0];
  const selectedToolId =
    selectedId && visibleTools.some((tool) => tool.id === selectedId)
      ? selectedId
      : preferredTool?.id || "";
  const selected = allTools.find((t) => t.id === selectedToolId) || null;
  const [checking, setChecking] = useState(false);
  const [statusState, setStatusState] = useState(null);
  const [copied, setCopied] = useState(false);
  const copyTimeoutRef = useRef(null);

  // Server and first client render agree on ""; the snapshot switches to the real
  // origin after hydration, so the snippet never causes a text mismatch.
  const origin = useSyncExternalStore(
    subscribeToOrigin,
    () => window.location.origin,
    () => ""
  );

  useEffect(() => {
    return () => {
      if (copyTimeoutRef.current) {
        clearTimeout(copyTimeoutRef.current);
      }
    };
  }, []);

  const handleToolChange = (e) => {
    setSelectedId(e.target.value);
    setStatusState(null);
  };

  const handleCheckStatus = async () => {
    setChecking(true);
    try {
      const res = await fetch("/api/cli-tools/all-statuses");
      if (!res.ok) {
        setStatusState("check-failed");
        return;
      }
      const data = await res.json();
      const toolData = data?.[selectedToolId];
      if (toolData === undefined) {
        // No status checker registered for this client.
        setStatusState("unavailable");
      } else if (toolData === null) {
        // The batch endpoint uses null when the getter threw.
        setStatusState("check-failed");
      } else if (toolData.error) {
        setStatusState("check-failed");
      } else if (toolData.installed === true) {
        setStatusState("detected");
      } else if (toolData.installed === false) {
        setStatusState("absent");
      } else {
        setStatusState("unavailable");
      }
    } catch {
      setStatusState("check-failed");
    } finally {
      setChecking(false);
    }
  };

  const handleAutoDetect = async () => {
    setScanning(true);
    setScanError("");
    try {
      const res = await fetch("/api/cli-tools/scan");
      if (!res.ok) {
        // A failed scan is a failed scan, never "0 applications detected".
        setScanResults(null);
        setScanError(`Scan failed (HTTP ${res.status})`);
        return;
      }
      const data = await res.json();
      setScanResults(data?.results || []);
    } catch (error) {
      setScanResults(null);
      setScanError(`Scan failed: ${error?.message || "network error"}`);
    } finally {
      setScanning(false);
    }
  };

  const handleSelectScanResult = (toolId, scanResult) => {
    setSelectedId(toolId);
    if (scanResult?.detected) {
      setStatusState("detected");
    } else if (scanResult?.error) {
      setStatusState("check-failed");
    } else {
      setStatusState(null);
    }
    const step2El = document.getElementById("setup-step-2");
    if (step2El) {
      step2El.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  };

  const baseUrl = origin ? `${origin}/v1` : "";
  const interpolate = (value) => String(value).replaceAll("{{baseUrl}}", baseUrl);
  // The catalog stores copyable values under guideSteps; steps is a legacy alias.
  const guideSteps = selected?.guideSteps ?? selected?.steps;
  const stepValues = Array.isArray(guideSteps)
    ? guideSteps.map((step) => step.value).filter(Boolean).map(interpolate)
    : [];
  const snippet = !origin
    ? ""
    : stepValues.length > 0
      ? stepValues.join("\n\n")
      : selected?.envVars?.baseUrl
        ? `export ${selected.envVars.baseUrl}="${baseUrl}"`
        : "";

  const handleCopy = async () => {
    if (typeof navigator === "undefined" || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(snippet);
      setCopied(true);
      if (copyTimeoutRef.current) {
        clearTimeout(copyTimeoutRef.current);
      }
      copyTimeoutRef.current = setTimeout(() => {
        setCopied(false);
      }, 1600);
    } catch {
      // clipboard write failed
    }
  };

  const renderStatus = () => {
    if (!statusState) return null;

    if (statusState === "detected") {
      return (
        <span
          data-state="detected"
          className="cli-status-pill cli-status-pill--success min-h-11 px-3 py-1.5 text-xs"
        >
          <Icon name="check_circle" size={16} />
          <span>Detected</span>
        </span>
      );
    }

    if (statusState === "unavailable") {
      return (
        <span
          data-state="unavailable"
          className="cli-status-pill min-h-11 px-3 py-1.5 text-xs"
        >
          <Icon name="help" size={16} />
          <span>No checker for this client</span>
        </span>
      );
    }

    if (statusState === "absent") {
      return (
        <span
          data-state="absent"
          className="cli-status-pill cli-status-pill--warning min-h-11 px-3 py-1.5 text-xs"
        >
          <Icon name="cancel" size={16} />
          <span>Absent</span>
        </span>
      );
    }

    if (statusState === "check-failed") {
      return (
        <span
          data-state="check-failed"
          className="cli-status-pill cli-status-pill--danger min-h-11 px-3 py-1.5 text-xs"
        >
          <Icon name="warning" size={16} />
          <span>Check failed</span>
        </span>
      );
    }

    return null;
  };

  const selectedScanItem = scanResults
    ? scanResults.find((r) => r.id === selectedToolId)
    : null;

  // One derived next step so the wizard always names the single action to take.
  let nextStep = "Run auto-detect to scan this machine, or choose a client from the list.";
  if (scanError) {
    nextStep = "Resolve the scan error above, then run auto-detect again.";
  } else if (statusState === "detected") {
    nextStep = snippet
      ? `Copy the snippet into ${selected?.name || "the client"} configuration.`
      : `Open the ${selected?.name || "client"} setup guide for manual steps.`;
  } else if (statusState === "absent") {
    nextStep = `Install ${selected?.name || "the client"}, then run Check Status again.`;
  } else if (statusState === "check-failed") {
    nextStep = "The status check failed. Retry Check Status before copying the snippet.";
  } else if (statusState === "unavailable") {
    nextStep = `No checker is registered for ${selected?.name || "this client"}. Follow the setup guide.`;
  } else if (scanResults !== null) {
    nextStep = selectedScanItem?.detected
      ? "This client was detected. Copy the snippet or open the setup guide."
      : "Pick a detected client, or choose another one from the list.";
  } else if (snippet) {
    nextStep = "Check the status for this client, then copy the snippet.";
  }

  const detectorSummary = statusState === "detected"
    ? "Detected"
    : statusState === "absent"
      ? "Absent"
      : statusState === "check-failed"
        ? "Check failed"
        : statusState === "unavailable"
          ? "No checker"
          : selectedScanItem
            ? selectedScanItem.detected
              ? "Detected by scan"
              : selectedScanItem.error
                ? "Scan check failed"
                : "Not found by scan"
            : "Not scanned";

  const detectorTone = statusState === "detected" || selectedScanItem?.detected
    ? "border-[var(--success)] bg-[var(--success-pill-bg)] text-[var(--success)]"
    : statusState === "absent"
      ? "border-[var(--warning)] bg-[var(--warning-pill-bg)] text-[var(--warning)]"
      : statusState === "check-failed"
        ? "border-[var(--danger)] bg-[var(--danger-pill-bg)] text-[var(--danger)]"
        : "border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]";

  return (
    <div className="cli-wizard min-w-0">
      <div className="cli-wizard__next flex flex-wrap items-center gap-3 border-b border-[var(--border-subtle)] bg-[var(--surface)] px-4 py-3">
        <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-compact)] border border-[var(--border)] bg-[var(--surface-muted)] text-[var(--accent)]">
          <Icon name="info" size={16} />
        </span>
        <p className="m-0 min-w-0 flex-1 text-sm text-[var(--text)]">
          <span className="me-2 text-micro font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">Next step</span>
          <span data-testid="cli-wizard-next-step">{nextStep}</span>
        </p>
        <span data-state-summary={detectorSummary} className={`cli-status-pill shrink-0 ${detectorTone}`}>
          <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
          <span>{detectorSummary}</span>
        </span>
      </div>

      <div className="grid min-w-0 lg:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)]">
        <div className="flex min-w-0 flex-col divide-y divide-[var(--border-subtle)]">
          {/* Stage 1: Detect a client */}
          <section aria-labelledby="cli-wizard-stage-1" className="flex min-w-0 flex-col gap-3 p-4">
            <header className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="data-text inline-flex size-7 shrink-0 items-center justify-center rounded-[var(--radius-compact)] border border-[var(--border)] bg-[var(--surface-muted)] text-xs font-semibold text-[var(--accent)]" aria-hidden="true">01</span>
              <h3 id="cli-wizard-stage-1" className="m-0 text-sm font-semibold text-[var(--text)]">Detect a client</h3>
              <span className="ms-auto text-xs text-[var(--text-muted)]">
                {scanResults !== null ? `${scanResults.filter((r) => r.detected).length} detected` : "Not scanned"}
              </span>
            </header>

            <button
              type="button"
              onClick={handleAutoDetect}
              disabled={scanning}
              className="btn-primary min-h-11 w-full"
            >
              <Icon
                name={scanning ? "progress_activity" : "radar"}
                size={16}
                className={scanning ? "animate-spin" : ""}
              />
              <span>{scanning ? "Scanning..." : "Auto-detect all applications"}</span>
            </button>

            {scanError && (
              <p role="alert" className="m-0 rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-wash)] px-3 py-2 text-xs text-[var(--danger)]">
                {scanError}
              </p>
            )}

            {!scanError && scanResults !== null && (
              <div className="flex flex-col gap-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] p-2">
                <span className="px-1 text-micro font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                  Scan results ({scanResults.filter((r) => r.detected).length} detected)
                </span>
                <div className="flex flex-col divide-y divide-[var(--border-subtle)]">
                  {scanResults.map((result) => {
                    const isSelected = result.id === selectedToolId;
                    const state = result.error
                      ? "check-failed"
                      : result.detected
                        ? "detected"
                        : "not-found";
                    return (
                      <button
                        key={result.id}
                        type="button"
                        onClick={() => handleSelectScanResult(result.id, result)}
                        className={`flex min-h-11 items-center justify-between gap-2 rounded-[var(--radius-compact)] p-1.5 text-left text-xs transition-colors hover:bg-[var(--surface-hover)] ${
                          isSelected ? "bg-[var(--accent-wash)] font-medium text-[var(--text)]" : "text-[var(--text)]"
                        }`}
                      >
                        <div className="flex min-w-0 flex-col">
                          <span className="truncate">{result.name}</span>
                          {result.detected && result.evidence?.length > 0 && (
                            <span
                              className="truncate font-mono text-micro text-[var(--text-muted)]"
                              title={result.evidence.join(", ")}
                            >
                              {result.evidence[0]}
                            </span>
                          )}
                        </div>
                        <div className="shrink-0">
                          {state === "detected" && (
                            <span
                              data-scan-state="detected"
                              className="inline-flex items-center gap-1 text-micro font-medium text-[var(--success)]"
                            >
                              <Icon name="check_circle" size={13} />
                              <span>Detected</span>
                            </span>
                          )}
                          {state === "not-found" && (
                            <span
                              data-scan-state="not-found"
                              className="inline-flex items-center gap-1 text-micro text-[var(--text-muted)]"
                            >
                              <Icon name="cancel" size={13} />
                              <span>Not found</span>
                            </span>
                          )}
                          {state === "check-failed" && (
                            <span
                              data-scan-state="check-failed"
                              className="inline-flex items-center gap-1 text-micro font-medium text-[var(--danger)]"
                              title={result.error || "Check failed"}
                            >
                              <Icon name="warning" size={13} />
                              <span>Check failed</span>
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <label
              htmlFor="setup-tool-search"
              className="text-xs font-medium text-[var(--text-muted)]"
            >
              Find a client
            </label>
            <input
              id="setup-tool-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Filter by name or id"
              className="cli-field"
            />
            {visibleTools.length > 0 ? (
              <select
                id="setup-tool-select"
                value={selectedToolId}
                onChange={handleToolChange}
                aria-label="Client to set up"
                className="cli-field"
              >
                {visibleTools.map((tool) => (
                  <option key={tool.id} value={tool.id}>
                    {tool.name}
                  </option>
                ))}
              </select>
            ) : (
              <p role="status" className="m-0 text-xs text-[var(--text-muted)]">
                No client matches this filter.
              </p>
            )}
          </section>

          {/* Stage 2: Inspect detector state */}
          <section id="setup-step-2" aria-labelledby="cli-wizard-stage-2" className="flex min-w-0 flex-col gap-3 p-4">
            <header className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="data-text inline-flex size-7 shrink-0 items-center justify-center rounded-[var(--radius-compact)] border border-[var(--border)] bg-[var(--surface-muted)] text-xs font-semibold text-[var(--accent)]" aria-hidden="true">02</span>
              <h3 id="cli-wizard-stage-2" className="m-0 text-sm font-semibold text-[var(--text)]">Inspect detector state</h3>
            </header>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCheckStatus}
                disabled={checking || !selectedToolId}
                className="btn-secondary min-h-11"
              >
                <Icon
                  name={checking ? "progress_activity" : "refresh"}
                  size={16}
                  className={checking ? "animate-spin" : ""}
                />
                <span>{checking ? "Checking..." : "Check Status"}</span>
              </button>
              {renderStatus()}
            </div>

            <dl className="m-0 flex min-w-0 flex-col gap-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-muted)] p-3">
              <div className="flex min-w-0 flex-wrap items-start gap-x-3 gap-y-1">
                <dt className="shrink-0 text-xs font-semibold text-[var(--text)]">Detector status:</dt>
                <dd className="m-0 min-w-0 flex-1 break-words text-xs text-[var(--text-muted)]">
                  {selectedScanItem ? (
                    selectedScanItem.error
                      ? "Check failed"
                      : selectedScanItem.detected
                        ? `Detected (${selectedScanItem.evidence.join(", ")})`
                        : "Not found"
                  ) : (
                    "Not scanned: no local detector"
                  )}
                </dd>
              </div>
              <div className="flex min-w-0 flex-wrap items-start gap-x-3 gap-y-1">
                <dt className="shrink-0 text-xs font-semibold text-[var(--text)]">Scanned:</dt>
                <dd className="m-0 min-w-0 flex-1 break-words text-xs text-[var(--text-muted)]">
                  {CLI_SCAN_TARGETS[selectedToolId] && CLI_SCAN_TARGETS[selectedToolId].length > 0 ? (
                    CLI_SCAN_TARGETS[selectedToolId].map((target, idx) => (
                      <span key={target}>
                        {idx > 0 ? ", " : ""}
                        <code className="break-all font-mono">{target}</code>
                      </span>
                    ))
                  ) : (
                    "No scanner registered for this client. Follow the setup guide link."
                  )}
                </dd>
              </div>
            </dl>

            {selectedToolId && snippet && (tools.some((t) => t.id === selectedToolId) || selectedToolId === "vscode") ? (
              <a
                href={`#tool-${selectedToolId}`}
                className="inline-flex min-h-11 w-fit items-center gap-1.5 text-xs font-medium text-[var(--accent)] hover:text-[var(--accent-hover)]"
              >
                <span>Open {selected?.name} setup</span>
                <Icon name="arrow_downward" size={14} />
              </a>
            ) : null}
          </section>
        </div>

        {/* Stage 3: Apply the snippet */}
        <section aria-labelledby="cli-wizard-stage-3" className="flex min-w-0 flex-col gap-3 border-t border-[var(--border-subtle)] bg-[var(--surface-muted)] p-4 lg:border-s lg:border-t-0">
          <header className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="data-text inline-flex size-7 shrink-0 items-center justify-center rounded-[var(--radius-compact)] border border-[var(--border)] bg-[var(--surface)] text-xs font-semibold text-[var(--accent)]" aria-hidden="true">03</span>
            <h3 id="cli-wizard-stage-3" className="m-0 text-sm font-semibold text-[var(--text)]">Apply the setup snippet</h3>
          </header>

          {selected?.settingsFile ? (
            <p className="m-0 text-xs text-[var(--text-muted)]">
              Config file: <code className="break-all font-mono text-[var(--text)]">{selected.settingsFile}</code>
            </p>
          ) : null}

          <div className="flex min-w-0 flex-col gap-2">
            <pre
              suppressHydrationWarning
              tabIndex={0}
              role="group"
              aria-label="Command"
              className={`code-surface flex min-h-[48px] min-w-0 items-center rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--code-bg)] px-3 py-3 font-mono text-xs text-[var(--code-fg)] ${snippet ? "overflow-x-auto" : "whitespace-pre-wrap break-words"}`}
            >
              <code className={snippet ? undefined : "min-w-0 flex-1 break-words whitespace-pre-wrap"}>{!origin ? "Resolving gateway URL…" : snippet || "No copy-paste snippet is declared for this client."}</code>
            </pre>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopy}
                disabled={!snippet}
                className="btn-secondary min-h-11 min-w-[96px] shrink-0"
                aria-label="Copy environment variable snippet"
              >
                <Icon name={copied ? "check" : "copy"} size={16} />
                <span>{copied ? "Copied" : "Copy"}</span>
              </button>
              <span className="sr-only" aria-live="polite">{copied ? "Copied to clipboard" : ""}</span>
              <span className="text-xs text-[var(--text-muted)]">
                {snippet ? "Paste this value, then restart the client." : "Use the setup guide for this client."}
              </span>
            </div>
          </div>

          {origin && !snippet && selectedToolId ? (
            <Link
              href={`/dashboard/cli-tools/${selectedToolId}`}
              className="inline-flex min-h-11 w-fit items-center gap-1.5 text-xs font-medium text-[var(--accent)] hover:text-[var(--accent-hover)]"
            >
              <span>Open {selected?.name || "client"} setup guide</span>
              <Icon name="arrow_forward" size={14} />
            </Link>
          ) : null}
        </section>
      </div>
    </div>
  );
}
