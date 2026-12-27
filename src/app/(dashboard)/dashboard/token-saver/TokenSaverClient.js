"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Badge,
  Button,
  ConfirmModal,
  DashboardPage,
  Disclosure,
  Icon,
  Input,
  LoadFailedState,
  Loading,
  PageHeader,
  Panel,
  PanelBody,
  PanelHeader,
  Select,
  Toggle,
  cn,
} from "@/shared/components";
import useSettingsStore from "@/store/settingsStore";
import { useNotificationStore } from "@/store/notificationStore";
import { HEADROOM_IMAGE, buildHeadroomRunCommand, headroomSampleMessages } from "@/shared/constants/headroom";

const CAVEMAN_LEVEL_OPTIONS = [
  { value: "lite", label: "Lite" },
  { value: "full", label: "Full" },
  { value: "ultra", label: "Ultra" },
  { value: "wenyan-lite", label: "Wenyan lite" },
  { value: "wenyan", label: "Wenyan" },
  { value: "wenyan-ultra", label: "Wenyan ultra" },
];

const PONYTAIL_LEVEL_OPTIONS = [
  { value: "lite", label: "Lite" },
  { value: "full", label: "Full" },
  { value: "ultra", label: "Ultra" },
];

const WENYAN_LEVELS = new Set(["wenyan-lite", "wenyan", "wenyan-ultra"]);

const EXTRA_INFO = {
  code: "Syntax-aware compression for source code via tree-sitter.",
  ml: "Model-based Kompress compression. Downloads about 1 GB.",
};

const STAGE_EXPLANATIONS = [
  { name: "RTK", detail: "Compacts git, grep, tree, and log tool output before routing." },
  { name: "PXPIPE", detail: "Multimodal prompt encoding for prompts above the configured threshold." },
  { name: "Headroom", detail: "Compresses prompt and context payloads through the local Headroom service." },
  { name: "Caveman", detail: "Terse response posture that trims filler and padding in model replies." },
  { name: "Ponytail", detail: "Coding posture that favors minimal, reuse-first changes in replies." },
];

function Feedback({ status }) {
  if (!status?.message) return null;
  const isError = status.tone === "error";
  return (
    <div
      role={isError ? "alert" : "status"}
      className={cn(
        "flex items-start gap-2 text-sm leading-5",
        isError ? "text-[var(--danger)]" : "text-[var(--success)]"
      )}
    >
      <Icon
        name={isError ? "error" : "check_circle"}
        size={18}
        className="mt-0.5 shrink-0"
      />
      <span className="min-w-0 break-words">{status.message}</span>
    </div>
  );
}

function formatTokens(value) {
  const num = Number(value);
  return Number.isFinite(num) ? num.toLocaleString("en-US") : "N/A";
}

function InstallLog() {
  const [log, setLog] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    const tick = async () => {
      try {
        const res = await fetch("/api/headroom/extras?log=1", { cache: "no-store" });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
        if (alive) {
          setLog(typeof data.log === "string" ? data.log : "");
          setError("");
        }
      } catch (err) {
        if (alive) setError(err?.message || "network error");
      }
    };
    tick();
    const timer = setInterval(tick, 1500);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);

  if (error) {
    return (
      <p role="alert" className="m-0 text-xs text-[var(--danger)]">
        Install log could not be loaded ({error}). It retries every 1.5 seconds.
      </p>
    );
  }

  return (
    <pre
      tabIndex={0}
      role="group"
      aria-label="Headroom install log"
      className="code-surface data-text m-0 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-[var(--radius-control)] border border-[var(--border-strong)] p-2 text-[11px] leading-4"
    >
      {log || "No install log recorded yet."}
    </pre>
  );
}

export default function TokenSaverClient() {
  const settings = useSettingsStore((s) => s.settings);
  const loading = useSettingsStore((s) => s.loading);
  const settingsError = useSettingsStore((s) => s.error);
  const fetchSettings = useSettingsStore((s) => s.fetchSettings);
  const patchSettings = useSettingsStore((s) => s.patchSettings);
  const successToast = useNotificationStore((s) => s.success);

  const [retryingSettings, setRetryingSettings] = useState(false);
  const [savingStage, setSavingStage] = useState("");
  const [stageStatus, setStageStatus] = useState(null);

  const [status, setStatus] = useState(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [statusError, setStatusError] = useState("");
  const [statusRetrying, setStatusRetrying] = useState(false);
  const [actionBusy, setActionBusy] = useState("");
  const [actionError, setActionError] = useState("");

  const [extras, setExtras] = useState(null);
  const [extrasError, setExtrasError] = useState("");
  const [extrasBusy, setExtrasBusy] = useState("");
  const [extrasActionError, setExtrasActionError] = useState("");
  const [extrasActionStatus, setExtrasActionStatus] = useState(null);
  const [confirmExtra, setConfirmExtra] = useState(null);

  const [stats, setStats] = useState(null);
  const [statsLoading, setStatsLoading] = useState(false);
  const [statsRetry, setStatsRetry] = useState(0);

  const [verifyResult, setVerifyResult] = useState(null);
  const [copiedRunCommand, setCopiedRunCommand] = useState(false);

  const [pxpipeStatus, setPxpipeStatus] = useState(null);
  const [pxpipeStatusError, setPxpipeStatusError] = useState("");
  const [pxpipeActionBusy, setPxpipeActionBusy] = useState("");
  const [pxpipeActionError, setPxpipeActionError] = useState("");
  const [pxpipeSavings, setPxpipeSavings] = useState(null);

  const loadSettings = useCallback(
    async ({ showRetry = false } = {}) => {
      if (showRetry) setRetryingSettings(true);
      try {
        await fetchSettings({ force: true });
      } finally {
        if (showRetry) setRetryingSettings(false);
      }
    },
    [fetchSettings]
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadSettings();
  }, [loadSettings]);

  const refreshHeadroom = useCallback(async () => {
    setStatusError("");
    setExtrasError("");
    try {
      const res = await fetch("/api/headroom/status", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      setStatus(data);
      if (data.installed) {
        try {
          const er = await fetch("/api/headroom/extras", { cache: "no-store" });
          const ed = await er.json().catch(() => ({}));
          if (!er.ok) throw new Error(ed.error || `HTTP ${er.status}`);
          setExtras({
            available: Array.isArray(ed.available) ? ed.available : ["code", "ml"],
            installed: ed.installed === true,
            version: ed.version ?? null,
            extras: ed.extras || { code: false, ml: false },
          });
        } catch (err) {
          setExtras(null);
          setExtrasError(err?.message || "network error");
        }
      } else {
        setExtras(null);
      }
    } catch (err) {
      setStatus(null);
      setExtras(null);
      setStatusError(err?.message || "network error");
    } finally {
      setStatusLoading(false);
      setStatusRetrying(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refreshHeadroom();
  }, [refreshHeadroom]);

  const headroomRunning = status?.running === true;
  // `localUrl` is only `false` when the configured Headroom URL points off
  // loopback; absent/undefined still counts as local (matches /lib/headroom/detect.js).
  const headroomLocalUrl = status?.localUrl !== false;

  useEffect(() => {
    if (!headroomRunning) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setStats(null);
      return undefined;
    }
    let alive = true;
     
    setStatsLoading(true);
    setStats(null);
    fetch("/api/headroom/proxy/stats", { cache: "no-store" })
      .then((res) => {
        if (!res.ok) throw new Error("stats");
        return res.json();
      })
      .then((data) => {
        if (!alive) return;
        const compression = data?.summary?.compression;
        const before = Number(compression?.total_tokens_before);
        if (!Number.isFinite(before)) {
          setStats({ error: true });
          return;
        }
        if (before <= 0) {
          setStats({ empty: true });
          return;
        }
        const saved = Number(
          compression?.total_tokens_removed ?? compression?.total_tokens_saved_all_layers ?? 0
        );
        const pctRaw = Number(compression?.avg_compression_pct);
        setStats({
          before,
          saved: Number.isFinite(saved) ? saved : 0,
          pct: Number.isFinite(pctRaw) ? pctRaw : null,
        });
      })
      .catch(() => {
        if (alive) setStats({ error: true });
      })
      .finally(() => {
        if (alive) setStatsLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [headroomRunning, statsRetry]);

  const refreshPxpipe = useCallback(async () => {
    setPxpipeStatusError("");
    try {
      const res = await fetch("/api/pxpipe/status", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      setPxpipeStatus(data);
    } catch (err) {
      setPxpipeStatus(null);
      setPxpipeStatusError(err?.message || "network error");
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refreshPxpipe();
  }, [refreshPxpipe]);

  const pxpipeRunning = pxpipeStatus?.running === true;

  useEffect(() => {
    if (!pxpipeRunning) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPxpipeSavings(null);
      return undefined;
    }
    let alive = true;
    fetch("/api/pxpipe/stats", { cache: "no-store" })
      .then((res) => {
        if (!res.ok) throw new Error("stats");
        return res.json();
      })
      .then((data) => {
        if (!alive) return;
        const w = data?.windows?.all;
        const before = Number(w?.tokensBeforeEst);
        if (!Number.isFinite(before)) {
          setPxpipeSavings({ error: true });
          return;
        }
        if (before <= 0) {
          setPxpipeSavings({ empty: true });
          return;
        }
        const after = Number(w.tokensAfterEst);
        const saved = Number(w.tokensSavedEst);
        setPxpipeSavings({
          before,
          after: Number.isFinite(after) ? after : Math.max(0, before - saved),
          saved: Number.isFinite(saved) ? saved : 0,
          pct: w.savedPct != null ? Number(w.savedPct) : null,
        });
      })
      .catch(() => {
        if (alive) setPxpipeSavings({ error: true });
      });
    return () => {
      alive = false;
    };
  }, [pxpipeRunning, statsRetry]);

  const runPxpipeAction = async (kind, url, successMessage) => {
    if (pxpipeActionBusy) return;
    setPxpipeActionBusy(kind);
    setPxpipeActionError("");
    try {
      const res = await fetch(url, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Request failed (HTTP ${res.status}).`);
      await refreshPxpipe();
      successToast(successMessage, "PXPIPE");
    } catch (err) {
      setPxpipeActionError(err?.message || "Action failed.");
    } finally {
      setPxpipeActionBusy("");
    }
  };

  const saveStage = async (stageId, patch, successMessage, errorSubject) => {
    if (savingStage) return;
    setSavingStage(stageId);
    setStageStatus(null);
    const updated = await patchSettings(patch);
    setSavingStage("");
    if (!updated) {
      setStageStatus({
        tone: "error",
        message: `Could not save ${errorSubject}. The previous value is still active.`,
      });
      return;
    }
    setStageStatus({ tone: "success", message: successMessage });
  };

  const runHeadroomAction = async (kind, url, successMessage) => {
    if (actionBusy) return;
    setActionBusy(kind);
    setActionError("");
    try {
      const res = await fetch(url, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Request failed (HTTP ${res.status}).`);
      await refreshHeadroom();
      successToast(successMessage, "Headroom");
    } catch (err) {
      setActionError(err?.message || "Action failed.");
    } finally {
      setActionBusy("");
    }
  };

  // Proves the proxy end to end: /health (the status probe above) can be green
  // while /v1/compress is actually broken. Goes through the SSRF-guarded
  // dashboard proxy route, never straight from the browser, so the configured
  // URL keeps its private-address restriction.
  const handleVerifyService = useCallback(async () => {
    setVerifyResult({ loading: true });
    const started = performance.now();
    try {
      const res = await fetch("/api/headroom/proxy/v1/compress", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: "gpt-5", messages: headroomSampleMessages() }),
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) {
        setVerifyResult({ ok: false, error: `Service returned HTTP ${res.status}` });
        return;
      }
      const data = await res.json().catch(() => ({}));
      setVerifyResult({
        ok: true,
        before: data.tokens_before ?? 0,
        after: data.tokens_after ?? 0,
        ms: Math.round(performance.now() - started),
      });
    } catch (err) {
      setVerifyResult({ ok: false, error: err?.message || "Request failed" });
    }
  }, []);

  const runExtrasAction = async (action, extra) => {
    if (extrasBusy) return;
    setExtrasBusy(extra);
    setExtrasActionError("");
    setExtrasActionStatus(null);
    try {
      const res = await fetch("/api/headroom/extras", {
        method: action === "install" ? "POST" : "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ extras: [extra] }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Request failed (HTTP ${res.status}).`);
      const message =
        action === "install"
          ? `Installed the [${extra}] extra.`
          : `Removed the [${extra}] extra.`;
      setExtrasActionStatus({
        tone: "success",
        message: `${message} Re-check the service to see the updated state.`,
      });
      successToast(message, "Headroom extras");
      await refreshHeadroom();
    } catch (err) {
      setExtrasActionError(err?.message || `Could not ${action} the [${extra}] extra.`);
    } finally {
      setExtrasBusy("");
    }
  };

  const handleExtraAction = (action, extra) => {
    if (extrasBusy) return;
    if (action === "install" && extra === "ml") {
      setConfirmExtra({
        action,
        extra,
        title: "Install [ml]?",
        message: "[ml] downloads about 1 GB (torch and huggingface-hub). Continue?",
        confirmLabel: "Install [ml]",
        danger: false,
      });
      return;
    }
    if (action === "remove") {
      setConfirmExtra({
        action,
        extra,
        title: `Remove [${extra}]?`,
        message: `Remove the [${extra}] extra and its packages?`,
        confirmLabel: "Remove",
        danger: true,
      });
      return;
    }
    runExtrasAction(action, extra);
  };

  const rtkEnabled = settings?.rtkEnabled !== false;
  const pxpipeEnabled = settings?.pxpipeEnabled === true;
  const pxpipeMinChars = Number.isFinite(Number(settings?.pxpipeMinChars))
    ? Number(settings.pxpipeMinChars)
    : 25000;
  const headroomEnabled = settings?.headroomEnabled === true;
  const cavemanEnabled = settings?.cavemanEnabled === true;
  const cavemanLevel = settings?.cavemanLevel || "full";
  const ponytailEnabled = settings?.ponytailEnabled === true;
  const ponytailLevel = settings?.ponytailLevel || "full";

  const headroomToggleDisabled =
    !status || statusError || !headroomRunning || savingStage === "headroom";

  const handlePxpipeMinCharsBlur = (event) => {
    const next = Math.max(0, Math.round(Number(event.target.value)) || 25000);
    saveStage("pxpipeMinChars", { pxpipeMinChars: next }, `Minimum prompt size set to ${next} chars.`, "the PXPIPE minimum prompt size");
  };

  const stages = [
    {
      id: "rtk",
      index: "01",
      title: "RTK",
      description: "Compacts git, grep, tree, and log tool output before routing.",
      enabled: rtkEnabled,
      disabled: savingStage === "rtk",
      onToggle: (value) =>
        saveStage("rtk", { rtkEnabled: value }, `RTK ${value ? "enabled" : "disabled"}.`, "RTK"),
      level: null,
    },
    {
      id: "pxpipe",
      index: "02",
      title: "PXPIPE",
      description: "Multimodal prompt encoding for prompts above the configured threshold.",
      enabled: pxpipeEnabled,
      disabled: savingStage === "pxpipe",
      onToggle: (value) =>
        saveStage(
          "pxpipe",
          { pxpipeEnabled: value },
          `PXPIPE ${value ? "enabled" : "disabled"}.`,
          "PXPIPE"
        ),
      level: null,
      extra: (
        <div className="mt-2 flex flex-col gap-2">
          <label className="grid max-w-56 gap-1 text-xs font-medium text-[var(--text-muted)]">
            Minimum prompt size (chars)
            <Input
              type="number"
              min={0}
              defaultValue={String(pxpipeMinChars)}
              onBlur={handlePxpipeMinCharsBlur}
              aria-label="PXPIPE minimum prompt size in characters"
            />
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={pxpipeRunning ? "success" : pxpipeStatus?.installed ? "neutral" : "neutral"} dot>
              {!pxpipeStatus
                ? "Checking..."
                : pxpipeStatus.installing
                  ? "Installing..."
                  : !pxpipeStatus.installed
                    ? "Not installed"
                    : pxpipeRunning
                      ? "Running"
                      : "Stopped"}
            </Badge>
            {!pxpipeStatus?.installed ? (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => runPxpipeAction("install", "/api/pxpipe/install", "PXPIPE installed.")}
                disabled={Boolean(pxpipeActionBusy) || pxpipeStatus?.installing}
              >
                {pxpipeActionBusy === "install" ? "Installing..." : "Install"}
              </Button>
            ) : pxpipeRunning ? (
              <>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => runPxpipeAction("restart", "/api/pxpipe/restart", "PXPIPE restarted.")}
                  disabled={Boolean(pxpipeActionBusy)}
                >
                  {pxpipeActionBusy === "restart" ? "Restarting..." : "Restart"}
                </Button>
                <Button
                  size="sm"
                  variant="danger-ghost"
                  onClick={() => runPxpipeAction("stop", "/api/pxpipe/stop", "PXPIPE stopped.")}
                  disabled={Boolean(pxpipeActionBusy)}
                >
                  {pxpipeActionBusy === "stop" ? "Stopping..." : "Stop"}
                </Button>
              </>
            ) : (
              <Button
                size="sm"
                onClick={() => runPxpipeAction("start", "/api/pxpipe/start", "PXPIPE started.")}
                disabled={Boolean(pxpipeActionBusy)}
              >
                {pxpipeActionBusy === "start" ? "Starting..." : "Start"}
              </Button>
            )}
            <Button size="sm" variant="secondary" onClick={refreshPxpipe}>
              Re-check
            </Button>
          </div>
          {pxpipeStatusError ? (
            <p role="alert" className="m-0 text-xs text-[var(--danger)]">
              {pxpipeStatusError}
            </p>
          ) : null}
          {pxpipeActionError ? (
            <p role="alert" className="m-0 text-xs text-[var(--danger)]">
              {pxpipeActionError}
            </p>
          ) : null}
        </div>
      ),
    },
    {
      id: "headroom",
      index: "03",
      title: "Headroom",
      description:
        "Prompt and context compression through the local Headroom service. Start the service before enabling.",
      enabled: headroomEnabled,
      disabled: headroomToggleDisabled,
      onToggle: (value) =>
        saveStage(
          "headroom",
          { headroomEnabled: value },
          `Headroom ${value ? "enabled" : "disabled"}.`,
          "Headroom"
        ),
      level: null,
      helper: !headroomRunning ? (
        <a
          href="#headroom-service"
          className="hit-target inline-flex min-h-11 items-center text-sm font-medium text-[var(--accent)] underline underline-offset-4 hover:text-[var(--accent-hover)]"
        >
          Open Headroom service
        </a>
      ) : null,
    },
    {
      id: "caveman",
      index: "04",
      title: "Caveman",
      description: "Terse response posture to shorten model replies.",
      enabled: cavemanEnabled,
      disabled: savingStage === "caveman",
      onToggle: (value) =>
        saveStage(
          "caveman",
          { cavemanEnabled: value },
          `Caveman ${value ? "enabled" : "disabled"}.`,
          "Caveman"
        ),
      level: {
        label: "Caveman level",
        value: cavemanLevel,
        options: CAVEMAN_LEVEL_OPTIONS,
        onChange: (level) =>
          saveStage(
            "cavemanLevel",
            { cavemanLevel: level, cavemanWenyanOptIn: WENYAN_LEVELS.has(level) },
            `Caveman level set to ${level}.`,
            "the Caveman level"
          ),
      },
    },
    {
      id: "ponytail",
      index: "05",
      title: "Ponytail",
      description: "Coding posture that favors minimal, reuse-first changes in replies.",
      enabled: ponytailEnabled,
      disabled: savingStage === "ponytail",
      onToggle: (value) =>
        saveStage(
          "ponytail",
          { ponytailEnabled: value },
          `Ponytail ${value ? "enabled" : "disabled"}.`,
          "Ponytail"
        ),
      level: {
        label: "Ponytail level",
        value: ponytailLevel,
        options: PONYTAIL_LEVEL_OPTIONS,
        onChange: (level) =>
          saveStage(
            "ponytailLevel",
            { ponytailLevel: level },
            `Ponytail level set to ${level}.`,
            "the Ponytail level"
          ),
      },
    },
  ];

  const enabledCount = [rtkEnabled, pxpipeEnabled, headroomEnabled, cavemanEnabled, ponytailEnabled].filter(
    Boolean
  ).length;

  const extrasInstalled = extras?.extras || status?.extras || { code: false, ml: false };
  const availableExtras = extras?.available || ["code", "ml"];

  const showSettingsLoading = loading && !settings && !settingsError;
  const showSettingsError = !settings && Boolean(settingsError);

  return (
    <DashboardPage>
      <PageHeader
        eyebrow="Observe"
        title="Token Saver"
        description="Compress prompts, tool output, and model replies before requests reach providers."
      />

      <div className="flex min-w-0 flex-col gap-5">
        {showSettingsLoading ? (
          <Loading label="Loading token saver settings" rows={4} />
        ) : null}

        {showSettingsError ? (
          <LoadFailedState
            title="Token saver settings could not be loaded"
            message="Unable to read /api/settings, so stage controls stay hidden. Retry to load the saved values."
            onRetry={() => loadSettings({ showRetry: true })}
            retrying={retryingSettings}
          />
        ) : null}

        {settings ? (
          <>
            {settingsError ? (
              <LoadFailedState
                title="Settings refresh failed"
                message="Showing the last settings loaded in this tab. Retry to confirm current values."
                onRetry={() => loadSettings({ showRetry: true })}
                retrying={retryingSettings}
              />
            ) : null}

            <Panel className="min-w-0">
              <PanelHeader
                title="Stages"
                actions={
                  <span className="data-text inline-flex min-h-8 items-center rounded-[var(--radius-pill)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 text-xs text-[var(--text-muted)]">
                    {enabledCount} / 5 enabled
                  </span>
                }
              />
              <PanelBody className="p-0">
                {stageStatus ? (
                  <div className="px-5 py-3">
                    <Feedback status={stageStatus} />
                  </div>
                ) : null}
                <ul className="m-0 flex list-none flex-col divide-y divide-[var(--border-subtle)] p-0">
                  {stages.map((stage) => {
                    const toggleId = `stage-toggle-${stage.id}`;
                    const headroomUnavailable =
                      stage.id === "headroom" && (!status || Boolean(statusError) || !headroomRunning);
                    return (
                      <li
                        key={stage.id}
                        className="flex min-w-0 flex-wrap items-start gap-3 px-5 py-4"
                      >
                        <span
                          aria-hidden="true"
                          className="data-text inline-flex size-9 shrink-0 items-center justify-center rounded-[var(--radius-compact)] border border-[var(--border)] bg-[var(--surface-muted)] text-xs text-[var(--accent)]"
                        >
                          {stage.index}
                        </span>
                        <div className="min-w-0 flex-1 basis-52">
                          <p className="m-0 text-sm font-semibold text-[var(--text)]">
                            {stage.title}
                          </p>
                          <p className="mt-1 text-sm leading-5 text-[var(--text-muted)]">
                            {stage.description}
                          </p>
                          <p
                            className={cn(
                              "mt-1 text-xs font-medium",
                              stage.enabled ? "text-[var(--success)]" : "text-[var(--text-muted)]"
                            )}
                          >
                            {headroomUnavailable
                              ? stage.enabled
                                ? "Enabled, service not running."
                                : "Headroom service is not running."
                              : stage.enabled
                                ? "Enabled"
                                : "Disabled"}
                          </p>
                          {stage.helper}
                          {stage.extra}
                          {stage.level && stage.enabled ? (
                            <div className="mt-2 w-full max-w-56">
                              <Select
                                label={stage.level.label}
                                value={stage.level.value}
                                onChange={(event) => stage.level.onChange(event.target.value)}
                                disabled={Boolean(savingStage)}
                              >
                                {stage.level.options.map((option) => (
                                  <option key={option.value} value={option.value}>
                                    {option.label}
                                  </option>
                                ))}
                              </Select>
                            </div>
                          ) : null}
                        </div>
                        <div className="ms-auto flex shrink-0 items-center gap-2">
                          {savingStage === stage.id ||
                          savingStage === `${stage.id}Level` ? (
                            <span className="text-xs text-[var(--text-muted)]">Saving...</span>
                          ) : null}
                          <label htmlFor={toggleId} className="sr-only">
                            {stage.title} enabled
                          </label>
                          <Toggle
                            id={toggleId}
                            checked={stage.enabled}
                            disabled={stage.disabled}
                            onChange={stage.onToggle}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </PanelBody>
            </Panel>

            <Panel id="headroom-service" tabIndex={-1} className="min-w-0 scroll-mt-4">
              <PanelHeader
                title="Headroom service"
                actions={
                  <Button
                    variant="secondary"
                    size="sm"
                    icon="refresh"
                    onClick={() => {
                      setStatusRetrying(true);
                      refreshHeadroom();
                    }}
                    disabled={statusLoading || Boolean(actionBusy) || Boolean(extrasBusy)}
                  >
                    {statusRetrying || statusLoading ? "Checking..." : "Re-check"}
                  </Button>
                }
              />
              <PanelBody className="flex flex-col gap-4">
                {statusLoading && !status && !statusError ? (
                  <Loading label="Checking Headroom service" rows={2} />
                ) : null}

                {statusError ? (
                  <LoadFailedState
                    title="Headroom status could not be loaded"
                    message={`${statusError} Service controls stay hidden until this read succeeds.`}
                    onRetry={() => {
                      setStatusRetrying(true);
                      refreshHeadroom();
                    }}
                    retrying={statusRetrying}
                  />
                ) : null}

                {status ? (
                  <>
                    <dl className="m-0 grid grid-cols-2 gap-px overflow-hidden rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--border-subtle)] lg:grid-cols-4">
                      <div className="flex min-w-0 flex-col gap-1 bg-[var(--surface)] p-3">
                        <dt className="m-0 text-micro font-medium uppercase tracking-[0.04em] text-[var(--text-muted)]">
                          Service
                        </dt>
                        <dd className="m-0">
                          <Badge tone={headroomRunning ? "success" : "neutral"} dot>
                            {headroomRunning ? "Running" : "Stopped"}
                          </Badge>
                        </dd>
                      </div>
                      <div className="flex min-w-0 flex-col gap-1 bg-[var(--surface)] p-3">
                        <dt className="m-0 text-micro font-medium uppercase tracking-[0.04em] text-[var(--text-muted)]">
                          Installed
                        </dt>
                        <dd className="m-0 text-sm font-semibold text-[var(--text)]">
                          {status.installed ? "Installed" : "Not installed"}
                        </dd>
                      </div>
                      <div className="flex min-w-0 flex-col gap-1 bg-[var(--surface)] p-3">
                        <dt className="m-0 text-micro font-medium uppercase tracking-[0.04em] text-[var(--text-muted)]">
                          Version
                        </dt>
                        <dd className="data-text m-0 text-sm font-semibold text-[var(--text)]">
                          {status.version || "N/A"}
                        </dd>
                      </div>
                      <div className="flex min-w-0 flex-col gap-1 bg-[var(--surface)] p-3">
                        <dt className="m-0 text-micro font-medium uppercase tracking-[0.04em] text-[var(--text-muted)]">
                          Managed PID
                        </dt>
                        <dd className="data-text m-0 text-sm font-semibold text-[var(--text)]">
                          {status.managedPid ?? "N/A"}
                        </dd>
                      </div>
                    </dl>

                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <span className="text-xs font-medium text-[var(--text-muted)]">
                        Service URL
                      </span>
                      <code className="data-text break-all text-xs text-[var(--text)]">
                        {status.url || settings.headroomUrl || "N/A"}
                      </code>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {!headroomRunning && status.canStart ? (
                        <Button
                          icon="play_circle"
                          onClick={() =>
                            runHeadroomAction(
                              "start",
                              "/api/headroom/start",
                              "Headroom service started."
                            )
                          }
                          disabled={Boolean(actionBusy)}
                        >
                          {actionBusy === "start" ? "Starting..." : "Start service"}
                        </Button>
                      ) : null}
                      {headroomRunning && status.managedPid ? (
                        <Button
                          variant="secondary"
                          icon="restart_alt"
                          onClick={() =>
                            runHeadroomAction(
                              "restart",
                              "/api/headroom/restart",
                              "Headroom service restarted."
                            )
                          }
                          disabled={Boolean(actionBusy)}
                        >
                          {actionBusy === "restart" ? "Restarting..." : "Restart service"}
                        </Button>
                      ) : null}
                      {headroomRunning && status.managedPid ? (
                        <Button
                          variant="danger-ghost"
                          icon="stop_circle"
                          onClick={() =>
                            runHeadroomAction(
                              "stop",
                              "/api/headroom/stop",
                              "Headroom service stopped."
                            )
                          }
                          disabled={Boolean(actionBusy)}
                        >
                          {actionBusy === "stop" ? "Stopping..." : "Stop service"}
                        </Button>
                      ) : null}
                    </div>

                    {!status.installed ? (
                      <p className="m-0 text-sm leading-5 text-[var(--text-muted)]">
                        Headroom CLI is not installed on this host. Install headroom-ai[proxy] with
                        Python 3.10 or newer, then re-check.
                      </p>
                    ) : null}
                    {status.installed && !headroomRunning && status.localUrl === false ? (
                      <p className="m-0 text-sm leading-5 text-[var(--text-muted)]">
                        This Headroom URL points outside loopback, so the service must be started
                        outside KRouter9.
                      </p>
                    ) : null}
                    {headroomRunning && !status.managedPid ? (
                      <p className="m-0 text-sm leading-5 text-[var(--text-muted)]">
                        This service was started outside KRouter9. Stop or restart it from its own
                        process.
                      </p>
                    ) : null}

                    {/* Container setup is the alternative to the pip install path above: a
                        pinned, published image published on loopback only, with the explicit
                        in-container-bind acknowledgement. Once the service is reachable there is
                        nothing left to configure by hand, so the run command is hidden. */}
                    {!headroomLocalUrl && !headroomRunning ? (
                      <div className="flex flex-col gap-2 border-t border-[var(--border-subtle)] pt-4">
                        <p className="m-0 text-sm leading-5 text-[var(--text-muted)]">
                          Or run the published container image ({HEADROOM_IMAGE}), pinned, publishing
                          the port on loopback only. The acknowledgement variable is what lets the
                          proxy bind inside the container.
                        </p>
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
                          <pre
                            tabIndex={0}
                            role="group"
                            aria-label="Headroom run command"
                            className="code-surface min-w-0 flex-1 overflow-x-auto rounded-[var(--radius-control)] border border-[var(--border-subtle)] p-3 font-mono text-[13px] leading-[18px]"
                          >
                            {buildHeadroomRunCommand()}
                          </pre>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(buildHeadroomRunCommand());
                                setCopiedRunCommand(true);
                                setTimeout(() => setCopiedRunCommand(false), 1600);
                              } catch {
                                // Clipboard access can be denied; the command stays visible to copy by hand.
                              }
                            }}
                          >
                            {copiedRunCommand ? "Copied" : "Copy run command"}
                          </Button>
                        </div>
                      </div>
                    ) : null}
                    {!headroomLocalUrl && headroomRunning ? (
                      <p className="m-0 text-sm leading-5 text-[var(--success)]">
                        Service running from {HEADROOM_IMAGE}. Nothing to configure by hand.
                      </p>
                    ) : null}

                    {/* Proves the proxy end to end even before Headroom is enabled for traffic:
                        /health (the status probe above) can read green while /v1/compress is
                        actually broken. */}
                    <div className="flex flex-wrap items-center gap-3 border-t border-[var(--border-subtle)] pt-4">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={handleVerifyService}
                        disabled={Boolean(verifyResult?.loading)}
                      >
                        {verifyResult?.loading ? "Testing..." : "Test service"}
                      </Button>
                      {verifyResult && !verifyResult.loading ? (
                        verifyResult.ok ? (
                          <p role="status" className="m-0 text-xs text-[var(--success)]">
                            Reachable · {verifyResult.before} → {verifyResult.after} tokens ·{" "}
                            {verifyResult.ms} ms
                          </p>
                        ) : (
                          <p role="alert" className="m-0 text-xs text-[var(--danger)]">
                            Test failed: {verifyResult.error}
                          </p>
                        )
                      ) : null}
                    </div>

                    {actionError ? (
                      <p
                        role="alert"
                        className="m-0 flex items-start gap-2 text-sm leading-5 text-[var(--danger)]"
                      >
                        <Icon name="error" size={18} className="mt-0.5 shrink-0" />
                        <span className="min-w-0 break-words">{actionError}</span>
                      </p>
                    ) : null}

                    {status.installed ? (
                      <div className="flex flex-col gap-3 border-t border-[var(--border-subtle)] pt-4">
                        <h3 className="m-0 text-sm font-semibold text-[var(--text)]">
                          Compression extras
                        </h3>
                        <p className="m-0 text-sm leading-5 text-[var(--text-muted)]">
                          Optional packages that extend compression. Installing runs pip on the
                          gateway host.
                        </p>

                        {extrasError ? (
                          <LoadFailedState
                            title="Extras status could not be loaded"
                            message={`${extrasError} Extras controls stay hidden until this read succeeds.`}
                            onRetry={() => {
                              setStatusRetrying(true);
                              refreshHeadroom();
                            }}
                            retrying={statusRetrying}
                          />
                        ) : (
                          <ul className="m-0 flex list-none flex-col divide-y divide-[var(--border-subtle)] border-y border-[var(--border-subtle)] p-0">
                            {availableExtras.map((extra) => {
                              const installed = extrasInstalled[extra] === true;
                              const busy = extrasBusy === extra;
                              return (
                                <li
                                  key={extra}
                                  className="flex flex-wrap items-center justify-between gap-3 py-2"
                                >
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="data-text text-sm text-[var(--text)]">
                                        [{extra}]
                                      </span>
                                      <Badge tone={installed ? "success" : "neutral"} dot>
                                        {installed ? "Installed" : "Not installed"}
                                      </Badge>
                                    </div>
                                    <p className="m-0 mt-1 text-sm leading-5 text-[var(--text-muted)]">
                                      {EXTRA_INFO[extra] || "Optional compression package."}
                                    </p>
                                  </div>
                                  {installed ? (
                                    <Button
                                      variant="danger-ghost"
                                      size="sm"
                                      onClick={() => handleExtraAction("remove", extra)}
                                      disabled={Boolean(extrasBusy)}
                                    >
                                      {busy ? "Removing..." : `Remove [${extra}]`}
                                    </Button>
                                  ) : (
                                    <Button
                                      variant="secondary"
                                      size="sm"
                                      icon="download"
                                      onClick={() => handleExtraAction("install", extra)}
                                      disabled={Boolean(extrasBusy)}
                                    >
                                      {busy ? "Installing..." : `Install [${extra}]`}
                                    </Button>
                                  )}
                                </li>
                              );
                            })}
                          </ul>
                        )}

                        {extrasActionError ? (
                          <p
                            role="alert"
                            className="m-0 flex items-start gap-2 text-sm leading-5 text-[var(--danger)]"
                          >
                            <Icon name="error" size={18} className="mt-0.5 shrink-0" />
                            <span className="min-w-0 break-words">{extrasActionError}</span>
                          </p>
                        ) : null}
                        <Feedback status={extrasActionStatus} />

                        <Disclosure summary="Install log">
                          <InstallLog />
                        </Disclosure>
                      </div>
                    ) : null}
                  </>
                ) : null}
              </PanelBody>
            </Panel>

            <Panel className="min-w-0">
              <PanelHeader title="Measured savings" />
              <PanelBody className="flex flex-col gap-3">
                {!headroomRunning ? (
                  <p className="m-0 text-sm leading-5 text-[var(--text-muted)]">
                    Headroom service is not running, so no measured savings are available.
                  </p>
                ) : statsLoading && !stats ? (
                  <Loading label="Loading Headroom savings" rows={1} />
                ) : stats?.error ? (
                  <div
                    role="alert"
                    className="flex flex-wrap items-center gap-2 text-sm text-[var(--danger)]"
                  >
                    <Icon name="error" size={18} className="shrink-0" />
                    <span>Headroom stats could not be loaded.</span>
                    <Button
                      variant="secondary"
                      size="sm"
                      icon="refresh"
                      onClick={() => setStatsRetry((n) => n + 1)}
                    >
                      Retry
                    </Button>
                  </div>
                ) : stats?.empty ? (
                  <p className="m-0 text-sm leading-5 text-[var(--text-muted)]">
                    No measured traffic yet. Totals appear after a request passes through Headroom.
                  </p>
                ) : stats ? (
                  <dl className="m-0 grid grid-cols-1 divide-y divide-[var(--border-subtle)] rounded-[var(--radius-control)] border border-[var(--border)] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                    <div className="flex min-w-0 flex-col gap-1 p-4">
                      <dt className="m-0 text-micro font-medium uppercase tracking-[0.04em] text-[var(--text-muted)]">
                        Tokens before
                      </dt>
                      <dd className="data-text m-0 text-xl font-semibold text-[var(--text)]">
                        {formatTokens(stats.before)}
                      </dd>
                    </div>
                    <div className="flex min-w-0 flex-col gap-1 p-4">
                      <dt className="m-0 text-micro font-medium uppercase tracking-[0.04em] text-[var(--text-muted)]">
                        Tokens removed
                      </dt>
                      <dd className="data-text m-0 text-xl font-semibold text-[var(--text)]">
                        {formatTokens(stats.saved)}
                      </dd>
                    </div>
                    <div className="flex min-w-0 flex-col gap-1 p-4">
                      <dt className="m-0 text-micro font-medium uppercase tracking-[0.04em] text-[var(--text-muted)]">
                        Average compression
                      </dt>
                      <dd className="data-text m-0 text-xl font-semibold text-[var(--text)]">
                        {stats.pct != null ? `${stats.pct}%` : "N/A"}
                      </dd>
                    </div>
                  </dl>
                ) : null}

                <p className="m-0 text-xs leading-5 text-[var(--text-muted)]">
                  Totals reported by the Headroom service, not this gateway&apos;s billing. RTK,
                  Caveman, and Ponytail are not measured per request.
                </p>
              </PanelBody>
            </Panel>

            <Panel className="min-w-0">
              <PanelHeader title="Per-stage evidence" />
              <PanelBody className="p-0">
                <div tabIndex={0} role="region" aria-label="Current savings evidence table" className="overflow-x-auto">
                  <table className="w-full min-w-[480px] border-collapse text-[13px] leading-[18px]">
                    <thead>
                      <tr className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
                        <th scope="col" className="p-2 text-start font-medium">Stage</th>
                        <th scope="col" className="p-2 text-start font-medium">State</th>
                        <th scope="col" className="p-2 text-start font-medium">Evidence</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      <tr className="hover:bg-[var(--surface-hover)]">
                        <td className="p-2 font-medium">PXPIPE</td>
                        <td className="p-2">
                          <span className={pxpipeEnabled ? "font-semibold text-[var(--success)]" : "text-[var(--text-muted)]"}>
                            {pxpipeEnabled ? "Enabled" : "Disabled"}
                          </span>
                        </td>
                        <td className="p-2">
                          {pxpipeSavings?.error ? (
                            <span className="inline-flex flex-wrap items-center gap-2">
                              <span role="alert" className="font-mono text-[var(--danger)]">stats unavailable</span>
                              <button
                                type="button"
                                onClick={() => setStatsRetry((n) => n + 1)}
                                className="inline-flex min-h-11 items-center px-2 font-sans font-semibold text-[var(--danger)] underline underline-offset-4"
                              >
                                Retry
                              </button>
                            </span>
                          ) : pxpipeSavings?.before != null ? (
                            <span className="font-mono tabular-nums text-[var(--text)]">
                              {formatTokens(pxpipeSavings.before)} → {formatTokens(pxpipeSavings.after)}{" "}
                              ({formatTokens(pxpipeSavings.saved)} saved{pxpipeSavings.pct != null ? ` · ${pxpipeSavings.pct}%` : ""})
                            </span>
                          ) : (
                            <span className="text-[var(--text-muted)]">Awaiting measured traffic</span>
                          )}
                        </td>
                      </tr>
                      <tr className="hover:bg-[var(--surface-hover)]">
                        <td className="p-2 font-medium">
                          <span>Output compression</span>
                          <span className="block text-[11px] leading-4 text-[var(--text-muted)]">Headroom</span>
                        </td>
                        <td className="p-2">
                          <span className={headroomEnabled ? "font-semibold text-[var(--success)]" : "text-[var(--text-muted)]"}>
                            {headroomEnabled ? "Enabled" : "Disabled"}
                          </span>
                        </td>
                        <td className="p-2">
                          <div className="space-y-0.5">
                            {stats?.error || (!headroomRunning) ? (
                              <span className="inline-flex flex-wrap items-center gap-2">
                                <span role="alert" className="font-mono text-[var(--danger)]">stats unavailable</span>
                                <button
                                  type="button"
                                  onClick={() => setStatsRetry((n) => n + 1)}
                                  className="inline-flex min-h-11 items-center px-2 font-sans font-semibold text-[var(--danger)] underline underline-offset-4"
                                >
                                  Retry
                                </button>
                              </span>
                            ) : stats?.before != null ? (
                              <span className="font-mono tabular-nums text-[var(--text)]">
                                {formatTokens(stats.before)} → {formatTokens(Math.max(0, stats.before - stats.saved))}{" "}
                                ({formatTokens(stats.saved)} saved{stats.pct != null ? ` · ${stats.pct}% avg` : ""})
                              </span>
                            ) : (
                              <span className="text-[var(--text-muted)]">Awaiting measured traffic</span>
                            )}
                            <span className="block text-[11px] leading-4 text-[var(--text-muted)]">
                              Headroom service totals, not this gateway&apos;s billing
                            </span>
                          </div>
                        </td>
                      </tr>
                      <tr className="hover:bg-[var(--surface-hover)]">
                        <td className="p-2 font-medium">Caveman</td>
                        <td className="p-2">
                          <span className={cavemanEnabled ? "font-semibold text-[var(--success)]" : "text-[var(--text-muted)]"}>
                            {cavemanEnabled ? "Enabled" : "Disabled"}
                          </span>
                        </td>
                        <td className="p-2">
                          <span className="italic text-[var(--text-muted)]">not measured per request</span>
                        </td>
                      </tr>
                      <tr className="hover:bg-[var(--surface-hover)]">
                        <td className="p-2 font-medium">Ponytail</td>
                        <td className="p-2">
                          <span className={ponytailEnabled ? "font-semibold text-[var(--success)]" : "text-[var(--text-muted)]"}>
                            {ponytailEnabled ? "Enabled" : "Disabled"}
                          </span>
                        </td>
                        <td className="p-2">
                          <span className="italic text-[var(--text-muted)]">not measured per request</span>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </PanelBody>
            </Panel>

            <Panel className="min-w-0">
              <PanelHeader title="How these stages work" />
              <PanelBody>
                <dl className="m-0 grid gap-4 sm:grid-cols-2">
                  {STAGE_EXPLANATIONS.map((item) => (
                    <div key={item.name} className="flex min-w-0 flex-col gap-1">
                      <dt className="m-0 text-sm font-semibold text-[var(--text)]">{item.name}</dt>
                      <dd className="m-0 text-sm leading-5 text-[var(--text-muted)]">
                        {item.detail}
                      </dd>
                    </div>
                  ))}
                </dl>
              </PanelBody>
            </Panel>
          </>
        ) : null}
      </div>

      <ConfirmModal
        open={Boolean(confirmExtra)}
        onClose={() => {
          if (!extrasBusy) setConfirmExtra(null);
        }}
        onConfirm={() => {
          if (!confirmExtra) return;
          const request = confirmExtra;
          setConfirmExtra(null);
          runExtrasAction(request.action, request.extra);
        }}
        title={confirmExtra?.title || "Confirm"}
        message={confirmExtra?.message || ""}
        confirmLabel={confirmExtra?.confirmLabel || "Confirm"}
        cancelLabel="Cancel"
        danger={confirmExtra?.danger === true}
        confirming={Boolean(extrasBusy)}
      />
    </DashboardPage>
  );
}
