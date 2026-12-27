"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  PageHeader,
  DashboardPage,
  Badge,
  Button,
  Toggle,
  CopyButton,
  ConfirmModal,
  LoadFailedState,
  Loading,
  Icon,
  cn,
} from "@/shared/components";
import { CONSOLE_LOG_CONFIG } from "@/shared/constants/config";
import { redactSensitiveText } from "@/lib/proxyMask.js";
import { useNotificationStore } from "@/store/notificationStore";
import { filterTokenRefreshSpam } from "./tokenRefreshSpam.js";

const LEVELS = ["ERROR", "WARN", "INFO", "LOG", "DEBUG"];
const LEVEL_STYLES = {
  ERROR: "text-[var(--danger)]",
  WARN: "text-[var(--warning)]",
  INFO: "text-[var(--info)]",
  LOG: "text-[var(--code-fg)]",
  DEBUG: "text-[var(--code-muted)]",
};
const LOG_WINDOW_MAX = 500;
const MAX_BUFFER = CONSOLE_LOG_CONFIG?.maxLines || 1000;
const MAX_STREAM_RETRIES = 3;

function parseLine(line) {
  const safe = redactSensitiveText(String(line ?? ""));
  const time = safe.match(/^\[([^\]]+)\]/)?.[1] || "--:--:--";
  const tags = [...safe.matchAll(/\[([^\]]+)\]/g)].map((match) => match[1]);
  const level = tags.find((tag) => LEVELS.includes(tag.toUpperCase()))?.toUpperCase() || "LOG";
  const source = tags.find((tag) => tag !== time && tag.toUpperCase() !== level) || "gateway";
  const message = safe.replace(/^(?:\[[^\]]+\]\s*)+/, "") || safe;
  return { safe, time, level, source, message };
}

export default function ConsoleLogClient() {
  const [logs, setLogs] = useState([]);
  const [logsLoading, setLogsLoading] = useState(true);
  const [fetchError, setFetchError] = useState("");
  const [streamState, setStreamState] = useState("connecting");
  const [retryAttempt, setRetryAttempt] = useState(0);

  const [levels, setLevels] = useState(() => new Set(LEVELS));
  // Hides noisy provider token-refresh lines by default; toggle OFF returns
  // every line (filterTokenRefreshSpam never drops the underlying buffer).
  const [hideTokenRefresh, setHideTokenRefresh] = useState(true);
  const [follow, setFollow] = useState(true);
  const [pausedCount, setPausedCount] = useState(0);
  const [viewEnd, setViewEnd] = useState(null);

  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [clearError, setClearError] = useState("");

  const followRef = useRef(true);
  const initRef = useRef(false);
  const logListRef = useRef(null);

  const successToast = useNotificationStore((s) => s.success);
  const errorToast = useNotificationStore((s) => s.error);

  useEffect(() => {
    followRef.current = follow;
  }, [follow]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/translator/console-logs", { cache: "no-store" });
        const data = await res.json().catch(() => null);
        if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
        if (cancelled) return;
        const incoming = Array.isArray(data?.logs) ? data.logs.map((line) => redactSensitiveText(line)) : [];
        if (!initRef.current) setLogs(incoming.slice(-MAX_BUFFER));
        setFetchError("");
      } catch (err) {
        if (cancelled) return;
        setFetchError(err?.message || "network error");
      } finally {
        if (!cancelled) setLogsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let source = null;
    let retryTimer = null;
    let attempts = 0;

    const connect = () => {
      if (cancelled) return;
      setStreamState(attempts === 0 ? "connecting" : "reconnecting");
      source = new EventSource("/api/translator/console-logs/stream");
      source.onopen = () => {
        if (cancelled) return;
        attempts = 0;
        setRetryAttempt(0);
        setStreamState("connected");
      };
      source.onmessage = (event) => {
        if (cancelled) return;
        let msg = null;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }
        if (!msg || typeof msg !== "object") return;
        if (msg.type === "init") {
          initRef.current = true;
          setLogsLoading(false);
          setFetchError("");
          setViewEnd(null);
          setStreamState("connected");
          const incoming = Array.isArray(msg.logs) ? msg.logs.map((line) => redactSensitiveText(line)) : [];
          setLogs(incoming.slice(-MAX_BUFFER));
        } else if (msg.type === "line" || msg.type === "lines") {
          const incoming = (msg.type === "line" ? [msg.line] : Array.isArray(msg.lines) ? msg.lines : [])
            .filter((line) => typeof line === "string")
            .map((line) => redactSensitiveText(line));
          if (incoming.length === 0) return;
          if (!followRef.current) setPausedCount((count) => count + incoming.length);
          setLogs((prev) => [...prev, ...incoming].slice(-MAX_BUFFER));
        } else if (msg.type === "clear") {
          setPausedCount(0);
          setViewEnd(null);
          setLogs([]);
        }
      };
      source.onerror = () => {
        if (cancelled) return;
        source?.close();
        if (attempts >= MAX_STREAM_RETRIES) {
          setStreamState("lost");
          return;
        }
        attempts += 1;
        setRetryAttempt(attempts);
        setStreamState("reconnecting");
        retryTimer = setTimeout(connect, 1500 * attempts);
      };
    };

    connect();
    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
      source?.close();
    };
  }, []);

  const parsedLogs = useMemo(
    () => logs.map((line, index) => ({ ...parseLine(line), key: `${index}` })),
    [logs]
  );

  const levelCounts = useMemo(() => {
    const counts = Object.fromEntries(LEVELS.map((level) => [level, 0]));
    for (const entry of parsedLogs) {
      if (counts[entry.level] !== undefined) counts[entry.level] += 1;
    }
    return counts;
  }, [parsedLogs]);

  const spamFiltered = useMemo(() => {
    const { visible, hiddenCount } = filterTokenRefreshSpam(
      parsedLogs.map((entry) => entry.safe),
      hideTokenRefresh
    );
    const visibleSet = new Set(visible);
    return { entries: parsedLogs.filter((entry) => visibleSet.has(entry.safe)), hiddenCount };
  }, [parsedLogs, hideTokenRefresh]);

  const filteredLogs = useMemo(
    () => spamFiltered.entries.filter((entry) => levels.has(entry.level)),
    [spamFiltered, levels]
  );

  const totalFiltered = filteredLogs.length;
  const windowEnd = viewEnd === null ? totalFiltered : Math.max(0, Math.min(viewEnd, totalFiltered));
  const windowStart = Math.max(0, windowEnd - LOG_WINDOW_MAX);
  const visibleLogs = useMemo(
    () => filteredLogs.slice(windowStart, windowEnd),
    [filteredLogs, windowStart, windowEnd]
  );
  const hasOlder = windowStart > 0;
  const isLatestWindow = viewEnd === null;

  useEffect(() => {
    if (!follow || viewEnd !== null || !logListRef.current) return;
    logListRef.current.scrollTop = logListRef.current.scrollHeight;
  }, [visibleLogs.length, follow, viewEnd]);

  const setFollowMode = (next) => {
    setFollow(next);
    followRef.current = next;
    if (next) {
      setViewEnd(null);
      setPausedCount(0);
    }
  };

  const toggleLevel = (level) => {
    setLevels((current) => {
      const next = new Set(current);
      if (next.has(level)) next.delete(level);
      else next.add(level);
      return next;
    });
    setViewEnd(null);
  };

  const showAllLevels = () => {
    setLevels(new Set(LEVELS));
    setViewEnd(null);
  };

  const loadOlder = useCallback(() => {
    setViewEnd(windowStart);
    setFollow(false);
    followRef.current = false;
    setPausedCount(0);
    if (logListRef.current) logListRef.current.scrollTop = 0;
  }, [windowStart]);

  const jumpToLatest = () => {
    setViewEnd(null);
    setFollow(true);
    followRef.current = true;
    setPausedCount(0);
  };

  const handleClear = async () => {
    setClearing(true);
    setClearError("");
    try {
      const res = await fetch("/api/translator/console-logs", { method: "DELETE" });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const message = data?.error || `Clear failed (HTTP ${res.status}).`;
        setClearError(message);
        errorToast(message, "Console log not cleared");
        setConfirmClearOpen(false);
        return;
      }
      setLogs([]);
      setPausedCount(0);
      setViewEnd(null);
      setConfirmClearOpen(false);
      successToast("The buffered console log was cleared.", "Console log cleared");
    } catch (err) {
      const message = `Clear failed: ${err?.message || "network error"}.`;
      setClearError(message);
      errorToast(message, "Console log not cleared");
      setConfirmClearOpen(false);
    } finally {
      setClearing(false);
    }
  };

  const copyValue = useMemo(() => visibleLogs.map((entry) => entry.safe).join("\n"), [visibleLogs]);

  const hardLoadFailed = !logsLoading && logs.length === 0 && Boolean(fetchError) && streamState === "lost";
  const backlogUnknown = !hardLoadFailed && logs.length === 0 && Boolean(fetchError) && streamState !== "connected";

  const statusInfo = (() => {
    if (streamState === "connected") return { tone: "success", label: "Connected" };
    if (streamState === "reconnecting") {
      return { tone: "warning", label: `Reconnecting (${retryAttempt} of ${MAX_STREAM_RETRIES})` };
    }
    if (streamState === "lost") return { tone: "danger", label: "Connection lost" };
    return { tone: "neutral", label: "Connecting" };
  })();

  return (
    <DashboardPage className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        eyebrow="Observe"
        title="Console Log"
        description="Sanitized gateway events, retained locally for operational review."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={statusInfo.tone} dot>
              {statusInfo.label}
            </Badge>
            <span className="data-text inline-flex min-h-8 items-center rounded-[var(--radius-pill)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 text-xs text-[var(--text-muted)]">
              {logs.length}/{MAX_BUFFER}
            </span>
          </div>
        }
      />

      <div className="flex min-w-0 flex-col gap-3">
        {streamState === "reconnecting" ? (
          <p role="status" className="m-0 rounded-[var(--radius-control)] border border-[var(--warning)] bg-[var(--warning-wash)] px-3 py-2 text-sm text-[var(--text)]">
            Live stream disconnected. Reconnecting (attempt {retryAttempt} of {MAX_STREAM_RETRIES})...
          </p>
        ) : null}
        {streamState === "lost" ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-wash)] px-3 py-2">
            <p role="status" className="m-0 text-sm text-[var(--danger)]">
              Connection lost. Reload to retry.
            </p>
            <Button variant="secondary" size="sm" icon="refresh" onClick={() => window.location.reload()}>
              Reload page
            </Button>
          </div>
        ) : null}
        {!follow ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--warning)] bg-[var(--warning-wash)] px-3 py-2">
            <p role="status" className="m-0 text-sm text-[var(--text)]">
              Paused: {pausedCount > 0 ? `${pausedCount} new line${pausedCount === 1 ? "" : "s"} received.` : "auto-scroll is off."}
            </p>
            <Button variant="secondary" size="sm" icon="vertical_align_bottom" onClick={jumpToLatest}>
              Jump to latest
            </Button>
          </div>
        ) : null}
        {fetchError && streamState !== "lost" ? (
          <p className="m-0 rounded-[var(--radius-control)] border border-[var(--warning)] bg-[var(--warning-wash)] px-3 py-2 text-sm text-[var(--text)]">
            Initial backlog could not be loaded ({fetchError}). Live lines still stream in.
          </p>
        ) : null}
        {clearError ? (
          <p role="alert" className="m-0 rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-wash)] px-3 py-2 text-sm text-[var(--danger)]">
            Could not clear the log: {clearError}. Retained lines were not deleted.
          </p>
        ) : null}
      </div>

      <section
        className="log-surface mt-3 flex h-[min(68dvh,760px)] min-h-[380px] min-w-0 flex-col overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border)]"
        aria-label="Gateway console log"
      >
        <div className="log-toolbar sticky top-0 z-[var(--z-sticky)] flex shrink-0 flex-col gap-2 border-b border-[var(--border)] bg-[var(--surface)] p-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <Toggle
              id="console-follow"
              checked={follow}
              onChange={setFollowMode}
              label="Follow"
            />
            <Toggle
              id="console-hide-token-refresh"
              checked={hideTokenRefresh}
              onChange={setHideTokenRefresh}
              label={spamFiltered.hiddenCount > 0 ? `Hide token refresh (${spamFiltered.hiddenCount})` : "Hide token refresh"}
            />
            <div className="flex min-w-0 flex-wrap items-center gap-1.5" role="group" aria-label="Log level filters">
              {LEVELS.map((level) => {
                const active = levels.has(level);
                return (
                  <button
                    key={level}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleLevel(level)}
                    className={cn(
                      "hit-target inline-flex min-h-11 items-center gap-1.5 rounded-[var(--radius-pill)] border px-3 text-xs font-medium transition-colors",
                      active
                        ? "border-[var(--accent)] bg-[var(--accent-pill-bg)] text-[var(--accent)]"
                        : "border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
                    )}
                  >
                    {level}
                    <span className="data-text text-[11px] tabular-nums">{levelCounts[level]}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-[var(--text-muted)]" role="status">
              {totalFiltered === parsedLogs.length
                ? `Showing ${visibleLogs.length} of ${parsedLogs.length} lines`
                : `Showing ${visibleLogs.length} of ${totalFiltered} filtered lines (${parsedLogs.length} total)`}
              {!isLatestWindow ? ", older window" : ""}
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                variant="secondary"
                size="sm"
                icon="history"
                onClick={loadOlder}
                disabled={!hasOlder}
              >
                Load older
              </Button>
              {!isLatestWindow ? (
                <Button variant="ghost" size="sm" icon="vertical_align_bottom" onClick={jumpToLatest}>
                  Latest
                </Button>
              ) : null}
              {visibleLogs.length > 0 ? (
                <CopyButton
                  value={copyValue}
                  label="Copy visible"
                  copiedLabel="Copied"
                  ariaLabel="Copy visible log lines"
                />
              ) : null}
              <Button
                variant="ghost"
                size="sm"
                icon="delete"
                onClick={() => setConfirmClearOpen(true)}
                disabled={logs.length === 0}
              >
                Clear
              </Button>
            </div>
          </div>
        </div>

        <div
          ref={logListRef}
          className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden bg-[var(--code-bg)]"
          role="log"
          aria-label="Console log lines"
          tabIndex={0}
        >
          {hardLoadFailed ? (
            <div className="p-4">
              <LoadFailedState
                title="Could not load console log"
                message={`${fetchError}. The live stream also could not connect. Reload to retry.`}
                onRetry={() => window.location.reload()}
              />
            </div>
          ) : (logsLoading && logs.length === 0 && streamState === "connecting" && !fetchError) || backlogUnknown ? (
            <div className="p-4">
              <Loading label="Loading console log" rows={5} />
              {backlogUnknown ? (
                <p className="mt-2 text-center text-xs text-[var(--code-muted)]" role="status">
                  Waiting for the live stream to deliver the backlog.
                </p>
              ) : null}
            </div>
          ) : parsedLogs.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-4 py-12 text-center">
              <Icon name="terminal" size={22} className="text-[var(--code-muted)]" />
              <p className="m-0 text-sm font-semibold text-[var(--code-fg)]">No log lines yet.</p>
              <p className="m-0 max-w-prose text-sm text-[var(--code-muted)]">
                Gateway console output appears here as soon as the server logs something.
              </p>
            </div>
          ) : visibleLogs.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-4 py-12 text-center">
              <Icon name="filter_alt_off" size={22} className="text-[var(--code-muted)]" />
              <p className="m-0 text-sm font-semibold text-[var(--code-fg)]">No lines match the selected levels.</p>
              <p className="m-0 max-w-prose text-sm text-[var(--code-muted)]">
                Select more level chips above or show every level again.
              </p>
              <Button variant="secondary" size="sm" onClick={showAllLevels}>
                Show all levels
              </Button>
            </div>
          ) : (
            <div>
              {visibleLogs.map((entry) => (
                <div
                  key={entry.key}
                  className="grid min-w-0 grid-cols-1 gap-0.5 border-b border-[var(--border-subtle)] px-3 py-1.5 last:border-b-0 md:grid-cols-[5.5rem_4.5rem_minmax(4rem,8rem)_minmax(0,1fr)] md:gap-2"
                >
                  <span className="data-text text-[13px] leading-[18px] text-[var(--code-muted)]">{entry.time}</span>
                  <span className={cn("data-text text-[13px] leading-[18px] font-semibold", LEVEL_STYLES[entry.level] || LEVEL_STYLES.LOG)}>
                    {entry.level}
                  </span>
                  <span className="data-text min-w-0 truncate text-[13px] leading-[18px] text-[var(--code-muted)]" title={entry.source}>
                    {entry.source}
                  </span>
                  <span className="data-text min-w-0 whitespace-pre-wrap break-words text-[13px] leading-[18px] text-[var(--code-fg)]">
                    {entry.message}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <ConfirmModal
        open={confirmClearOpen}
        onClose={() => {
          if (!clearing) setConfirmClearOpen(false);
        }}
        onConfirm={handleClear}
        title="Clear console log"
        message="This removes all buffered log lines from the gateway. New lines keep arriving. This cannot be undone."
        confirmLabel="Clear log"
        danger
        confirming={clearing}
      />
    </DashboardPage>
  );
}
