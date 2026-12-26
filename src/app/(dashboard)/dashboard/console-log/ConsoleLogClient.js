"use client";

import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { Check, Clipboard, Trash2 } from "lucide-react";
import { ConfirmDialog } from "@/shared/components/overlays";
import { CONSOLE_LOG_CONFIG } from "@/shared/constants/config";
import { filterTokenRefreshSpam } from "./tokenRefreshSpam";
import { redactSensitiveText } from "@/lib/proxyMask.js";
import LoadFailedState from "@/shared/components/LoadFailedState";

const LEVELS = ["ERROR", "WARN", "INFO", "LOG", "DEBUG"];
// Windowed rendering keeps the DOM bounded to a 500 row tail (DESIGN.md 7).
const LOG_WINDOW_MAX = 500;
const LEVEL_STYLES = {
  ERROR: "text-[var(--danger)]",
  WARN: "text-[var(--warning)]",
  INFO: "text-[var(--info)]",
  LOG: "text-[var(--code-fg)]",
  DEBUG: "text-[var(--code-muted)]",
};

function parseLine(line) {
  const safe = redactSensitiveText(line);
  const time = safe.match(/^\[([^\]]+)\]/)?.[1] || "--:--:--";
  const tags = [...safe.matchAll(/\[([^\]]+)\]/g)].map((match) => match[1]);
  const level = tags.find((tag) => LEVELS.includes(tag.toUpperCase()))?.toUpperCase() || "LOG";
  const source = tags.find((tag) => tag !== time && tag.toUpperCase() !== level) || "gateway";
  const message = safe.replace(/^(?:\[[^\]]+\]\s*)+/, "") || safe;
  return { safe, time, level, source, message };
}

function renderLine(line) {
  const parsed = parseLine(redactSensitiveText(line));
  return (
    <div className="log-row grid min-w-0 grid-cols-1 gap-1 border-b border-[var(--border-subtle)] px-3 py-2 last:border-b-0 md:grid-cols-[5.5rem_5.5rem_minmax(8rem,10rem)_minmax(0,1fr)] md:gap-0">
      <div className="log-row__time font-[var(--font-data)] tabular-nums slashed-zero text-[var(--code-muted)]">{parsed.time}</div>
      <div className={`log-row__sep font-semibold ${LEVEL_STYLES[parsed.level] || LEVEL_STYLES.LOG}`}>{parsed.level}</div>
      <div className="log-row__sep min-w-0 truncate text-[var(--code-muted)]" title={parsed.source}>{parsed.source}</div>
      <div className="log-row__message min-w-0 whitespace-pre-wrap break-words text-[var(--code-fg)]">{parsed.message}</div>
    </div>
  );
}

export default function ConsoleLogClient() {
  const [logs, setLogs] = useState([]);
  const [connected, setConnected] = useState(false);
  const [hideTokenRefreshSpam, setHideTokenRefreshSpam] = useState(true);
  const [live, setLive] = useState(true);
  const [levels, setLevels] = useState(new Set(LEVELS));
  const [query, setQuery] = useState("");
  const [bufferedCount, setBufferedCount] = useState(0);
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearError, setClearError] = useState("");
  const [copied, setCopied] = useState(false);
  const [atTail, setAtTail] = useState(true);
  const [viewEnd, setViewEnd] = useState(null);
  const logRef = useRef(null);
  const liveRef = useRef(true);
  const pausedBufferRef = useRef([]);
  // A stream that fails before delivering data is a load failure, not "No logs yet".
  const [streamError, setStreamError] = useState(false);
  const sourceRef = useRef(null);
  const receivedInitRef = useRef(false);

  const { visible: spamFilteredLogs, hiddenCount } = useMemo(
    () => filterTokenRefreshSpam(logs, hideTokenRefreshSpam),
    [logs, hideTokenRefreshSpam],
  );
  const visibleLogs = useMemo(() => spamFilteredLogs.filter((line) => {
    const parsed = parseLine(line);
    return levels.has(parsed.level) && (!query || parsed.safe.toLowerCase().includes(query.toLowerCase()));
  }), [spamFilteredLogs, levels, query]);

  const levelCounts = useMemo(() => {
    const counts = Object.fromEntries(LEVELS.map((level) => [level, 0]));
    const needle = query.toLowerCase();
    for (const line of spamFilteredLogs) {
      const parsed = parseLine(line);
      if (needle && !parsed.safe.toLowerCase().includes(needle)) continue;
      if (counts[parsed.level] !== undefined) counts[parsed.level] += 1;
    }
    return counts;
  }, [spamFilteredLogs, query]);

  const windowed = useMemo(() => {
    const total = visibleLogs.length;
    const end = viewEnd === null ? total : Math.max(0, Math.min(viewEnd, total));
    const start = Math.max(0, end - LOG_WINDOW_MAX);
    return {
      rows: visibleLogs.slice(start, end),
      start,
      end,
      hiddenOlder: start,
      hiddenNewer: total - end,
    };
  }, [visibleLogs, viewEnd]);

  const clearLogs = useCallback(async () => {
    try {
      const res = await fetch("/api/translator/console-logs", { method: "DELETE" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setConfirmClear(false);
      setClearError("");
      setViewEnd(null);
    } catch (err) {
      setConfirmClear(false);
      setClearError(`Could not clear the log: ${err.message}. Retained lines were not deleted.`);
    }
  }, []);

  const copyVisible = useCallback(async () => {
    if (!visibleLogs.length) return;
    await navigator.clipboard.writeText(visibleLogs.map(redactSensitiveText).join("\n"));
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  }, [visibleLogs]);

  const setLiveMode = useCallback((next) => {
    liveRef.current = next;
    setLive(next);
    if (!next) return;
    const buffered = pausedBufferRef.current;
    pausedBufferRef.current = [];
    setBufferedCount(0);
    if (buffered.length) setLogs((prev) => [...prev, ...buffered].slice(-CONSOLE_LOG_CONFIG.maxLines));
  }, []);

  const connectStream = useCallback(() => {
    sourceRef.current?.close();
    receivedInitRef.current = false;
    setStreamError(false);
    const es = new EventSource("/api/translator/console-logs/stream");
    sourceRef.current = es;
    es.onopen = () => setConnected(true);
    es.onmessage = (event) => {
      const msg = JSON.parse(event.data);
      if (msg.type === "init") {
        receivedInitRef.current = true;
        setStreamError(false);
        setViewEnd(null);
        setLogs(msg.logs.map(redactSensitiveText).slice(-CONSOLE_LOG_CONFIG.maxLines));
      }
      else if (msg.type === "line" || msg.type === "lines") {
        const incoming = (msg.type === "line" ? [msg.line] : msg.lines).map(redactSensitiveText);
        if (!liveRef.current) {
          pausedBufferRef.current.push(...incoming);
          setBufferedCount(pausedBufferRef.current.length);
        } else {
          setLogs((prev) => [...prev, ...incoming].slice(-CONSOLE_LOG_CONFIG.maxLines));
        }
      } else if (msg.type === "clear") {
        pausedBufferRef.current = [];
        setBufferedCount(0);
        setViewEnd(null);
        setLogs([]);
      }
    };
    es.onerror = () => {
      setConnected(false);
      // EventSource retries transient drops itself (CONNECTING). It gives up
      // (CLOSED) on an HTTP error; before any data that is a failed load.
      if (!receivedInitRef.current || es.readyState === 2) setStreamError(true);
    };
  }, []);

  useEffect(() => {
    // Opening the stream intentionally updates local connection state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    connectStream();
    return () => sourceRef.current?.close();
  }, [connectStream]);

  useEffect(() => {
    if (!atTail || viewEnd !== null || !logRef.current) return;
    logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [windowed, atTail, viewEnd]);

  const toggleLevel = (level) => {
    setViewEnd(null);
    setAtTail(true);
    setLevels((current) => {
      const next = new Set(current);
      if (next.has(level)) next.delete(level);
      else next.add(level);
      return next;
    });
  };

  const updateQuery = (value) => {
    setQuery(value);
    setViewEnd(null);
    setAtTail(true);
  };

  const updateHideSpam = (checked) => {
    setHideTokenRefreshSpam(checked);
    setViewEnd(null);
    setAtTail(true);
  };

  const loadOlder = useCallback(() => {
    const total = visibleLogs.length;
    const currentEnd = viewEnd === null ? total : Math.max(0, Math.min(viewEnd, total));
    setViewEnd(Math.max(0, currentEnd - LOG_WINDOW_MAX));
    if (logRef.current) logRef.current.scrollTop = 0;
  }, [visibleLogs.length, viewEnd]);

  const jumpToLatest = useCallback(() => {
    setViewEnd(null);
    setAtTail(true);
  }, []);

  return (
    <div className="console-log-page flex min-w-0 flex-col gap-4">
      <header className="page-header console-log-header">
        <div className="page-header__text min-w-0">
          <p className="text-micro font-semibold uppercase tracking-[0.04em] text-[var(--accent)]">Observe</p>
          <h1 className="page-title text-title font-semibold tracking-[-0.02em]">Console Log</h1>
          <p className="page-header__description mt-1 text-sm text-[var(--text-muted)]">Sanitized gateway events, retained locally for operational review.</p>
        </div>
        <div className="page-header__actions">
          <span className="inline-flex min-h-8 items-center gap-2 rounded-[var(--radius-pill)] border border-[var(--border)] bg-[var(--surface)] px-3 text-xs text-[var(--text)]" role="status" aria-live="polite">
            <span aria-hidden="true" className={`h-2 w-2 rounded-full ${connected ? "bg-[var(--success)]" : "bg-[var(--danger)]"}`} />
            {connected ? "Connected" : "Disconnected"}
          </span>
          <span className="data-text inline-flex min-h-8 items-center rounded-[var(--radius-pill)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 text-xs text-[var(--text-muted)]">{logs.length}/{CONSOLE_LOG_CONFIG.maxLines}</span>
          <span className="text-xs text-[var(--text-muted)]">Gateway</span>
        </div>
      </header>

      {!live && <p className="m-0 rounded-[var(--radius-control)] border border-[var(--warning)] bg-[var(--warning-wash)] px-4 py-2 text-sm text-[var(--text)]" role="status">Paused: {bufferedCount} new lines buffered.</p>}

      <section className="log-surface console-log-surface flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden" aria-label="Gateway console log">
        <div className="log-toolbar sticky top-0 z-[var(--z-sticky)] flex flex-col gap-2 border-b border-[var(--border)] bg-[var(--surface)]">
          <div className="flex flex-wrap items-center gap-2 p-3 pb-0">
            <button
              type="button"
              role="switch"
              aria-checked={live}
              aria-label="Follow new lines"
              onClick={() => setLiveMode(!live)}
              className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm text-[var(--text)] transition-colors hover:bg-[var(--surface-hover)]"
            >
              <span className="log-switch__track" aria-hidden="true"><span className="log-switch__thumb" /></span>
              <span>Follow</span>
            </button>

            <div className="flex min-w-0 flex-wrap items-center gap-2" role="group" aria-label="Log level filters">
              {LEVELS.map((level) => {
                const active = levels.has(level);
                return (
                  <button
                    key={level}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleLevel(level)}
                    className={`inline-flex min-h-11 items-center gap-1.5 rounded-[var(--radius-pill)] border px-3 text-xs font-medium transition-colors ${active ? "border-[var(--accent)] bg-[var(--accent-pill-bg)] text-[var(--accent)]" : "border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"}`}
                  >
                    {level}
                    <span className="font-[var(--font-data)] text-[11px] tabular-nums slashed-zero">{levelCounts[level]}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 px-3 pb-3">
            <label className="min-w-0 flex-[1_1_12rem]">
              <span className="sr-only">Search logs</span>
              <input
                type="search"
                value={query}
                onChange={(event) => updateQuery(event.target.value)}
                placeholder="Search logs"
                className="min-h-11 w-full min-w-0 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)] placeholder:text-[var(--input-placeholder)] focus:border-[var(--accent)]"
              />
            </label>

            <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 px-1 text-sm text-[var(--text-muted)]">
              <input type="checkbox" checked={hideTokenRefreshSpam} onChange={(event) => updateHideSpam(event.target.checked)} />
              <span>Hide refresh noise{hiddenCount > 0 ? ` (${hiddenCount})` : ""}</span>
            </label>

            <span className="ms-auto flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!visibleLogs.length}
                onClick={copyVisible}
                className="log-copy inline-flex min-h-11 items-center justify-center gap-2 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm font-medium text-[var(--text)] transition-colors hover:bg-[var(--surface-hover)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {copied ? <Check size={15} aria-hidden="true" /> : <Clipboard size={15} aria-hidden="true" />}
                {copied ? "Copied" : "Copy visible"}
              </button>
              <span className="sr-only" aria-live="polite">{copied ? "Copied to clipboard" : ""}</span>

              <button
                type="button"
                disabled={!logs.length}
                onClick={() => setConfirmClear(true)}
                className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm font-medium text-[var(--danger)] transition-colors hover:bg-[var(--danger-wash)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Trash2 size={15} aria-hidden="true" />
                Clear
              </button>
            </span>
          </div>
        </div>

        {streamError && <div className="border-b border-[var(--border)] p-3"><LoadFailedState title="Couldn't load the console log" message={logs.length ? "The live log stream failed. Lines below may be stale. Retry to reconnect." : "The live log stream could not be opened, so no lines can be shown. Retry to reconnect."} onRetry={connectStream} /></div>}
        {clearError && <p role="alert" className="mx-3 my-2 rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-wash)] px-3 py-2 text-sm text-[var(--danger)]">{clearError}</p>}

        <div
          ref={logRef}
          tabIndex={0}
          role="region"
          aria-label="Log lines"
          onScroll={(event) => {
            const node = event.currentTarget;
            setAtTail(node.scrollHeight - node.scrollTop - node.clientHeight < 24);
          }}
          className="log-viewport max-h-[calc(100dvh-19rem)] min-h-[20rem] flex-1 overflow-auto overscroll-contain bg-[var(--code-bg)] font-[var(--font-data)] text-[13px] leading-[18px] text-[var(--code-fg)]"
        >
          {windowed.hiddenOlder > 0 && (
            <div className="flex justify-center border-b border-[var(--border)] bg-[var(--surface)] p-2">
              <button
                type="button"
                onClick={loadOlder}
                className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm font-medium text-[var(--text)] transition-colors hover:bg-[var(--surface-hover)]"
              >
                Load older
                <span className="font-[var(--font-data)] text-[11px] tabular-nums slashed-zero">({windowed.hiddenOlder})</span>
              </button>
            </div>
          )}
          {windowed.rows.length ? windowed.rows.map((line, index) => <div key={`${windowed.start + index}-${line.slice(0, 24)}`}>{renderLine(line)}</div>) : (
            <div className="grid min-h-[20rem] place-content-center px-4 text-center text-[var(--code-muted)]">
              <p className="font-semibold text-[var(--code-fg)]">{logs.length ? "No logs match these filters." : streamError ? "Log stream unavailable" : "No logs yet"}</p>
              <p className="mt-1">{logs.length ? "Clear filters to see retained events." : streamError ? "Retry above to reconnect." : "Events will appear when the gateway writes a log."}</p>
            </div>
          )}
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--text-muted)]">
          <span className="min-w-0">
            {visibleLogs.length} visible / {logs.length} retained
            {windowed.rows.length < visibleLogs.length ? ` · showing ${windowed.rows.length}` : ""}
            {` · Follow tail ${live && atTail && viewEnd === null ? "on" : "off"}`}
          </span>
          {(viewEnd !== null || !atTail) && (
            <button
              type="button"
              onClick={jumpToLatest}
              className="inline-flex min-h-11 items-center rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm text-[var(--accent)] transition-colors hover:bg-[var(--surface-hover)]"
            >
              Jump to latest
            </button>
          )}
        </footer>
      </section>
      <ConfirmDialog open={confirmClear} onCancel={() => setConfirmClear(false)} onConfirm={clearLogs} title={`Clear ${logs.length} retained log lines?`} description="This cannot be undone." actionLabel="Clear log" cancelLabel="Cancel" destructive />
    </div>
  );
}
