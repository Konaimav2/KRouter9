"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { Button, Input, Toggle, ConfirmModal } from "@/shared/components";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";
import LoadFailedState from "@/shared/components/LoadFailedState";
import { getCurrentLocale, onLocaleChange } from "@/i18n/runtime";
import {
  WENYAN_LOCALES,
  CAVEMAN_LEVELS,
  PONYTAIL_LEVELS,
} from "../endpoint/endpointConstants";
import {
  HEADROOM_VERSION,
  HEADROOM_IMAGE,
  buildHeadroomRunCommand,
  headroomSampleMessages,
} from "@/shared/constants/headroom";

const formatTokens = (value) => new Intl.NumberFormat("en-US").format(Math.round(Number(value) || 0));

export default function TokenSaverClient() {
  const [rtkEnabled, setRtkEnabledState] = useState(false);
  const [settingsLoading, setSettingsLoading] = useState(true);
  const [settingsError, setSettingsError] = useState(false);
  const [settingsRetry, setSettingsRetry] = useState(0);
  const [headroomEnabled, setHeadroomEnabled] = useState(false);
  const [headroomUrl, setHeadroomUrl] = useState("http://localhost:8787");
  const [headroomTimeoutMs, setHeadroomTimeoutMs] = useState(3000);
  const [headroomStatus, setHeadroomStatus] = useState({
    installed: false,
    running: false,
    python: null,
    loading: true,
  });
  const [headroomActionLoading, setHeadroomActionLoading] = useState(false);
  const [headroomActionError, setHeadroomActionError] = useState("");
  const [verifyResult, setVerifyResult] = useState(null);
  const [savings, setSavings] = useState(null);
  const [pxpipeSavings, setPxpipeSavings] = useState(null);
  const [headroomExtras, setHeadroomExtras] = useState({
    version: null,
    extras: { code: false, ml: false },
    available: ["code", "ml"],
    loading: false,
  });
  const [pendingExtras, setPendingExtras] = useState([]);
  const [extrasActionLoading, setExtrasActionLoading] = useState(false);
  const [extrasActionError, setExtrasActionError] = useState("");
  const [removingExtra, setRemovingExtra] = useState(null);
  const [installLog, setInstallLog] = useState("");
  const [extrasConfirm, setExtrasConfirm] = useState(null);
  const [codeAware, setCodeAware] = useState(false);
  const [kompress, setKompress] = useState(true);
  const [restartingProxy, setRestartingProxy] = useState(false);
  const logPollRef = useRef(null);
  const [cavemanEnabled, setCavemanEnabled] = useState(false);
  const [cavemanLevel, setCavemanLevel] = useState("full");
  const [ponytailEnabled, setPonytailEnabled] = useState(false);
  const [ponytailLevel, setPonytailLevel] = useState("full");
  const [pxpipeEnabled, setPxpipeEnabled] = useState(false);
  const [pxpipeMinChars, setPxpipeMinChars] = useState(25000);
  const [pxpipeStatus, setPxpipeStatus] = useState({
    installed: false,
    installing: false,
    running: false,
    version: null,
    loading: true,
  });
  const [pxpipeHealth, setPxpipeHealth] = useState(null);
  const [pxpipeActionLoading, setPxpipeActionLoading] = useState(false);
  const [pxpipeActionError, setPxpipeActionError] = useState("");
  const [locale, setLocale] = useState("en");

  const { copied, copy } = useCopyToClipboard();
  const [settingsActionError, setSettingsActionError] = useState("");
  // Bumped by the "stats unavailable" Retry to re-run both stats reads (kept last: hook order).
  const [statsRetry, setStatsRetry] = useState(0);

  const patchSetting = async (patch) => {
    const res = await fetch("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || `Settings update failed (HTTP ${res.status})`);
    }
    return true;
  };

  // Locale synchronization intentionally updates local presentation state.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLocale(getCurrentLocale());
    return onLocaleChange(() => setLocale(getCurrentLocale()));
  }, []);

  const isWenyanLocale = WENYAN_LOCALES.includes(locale);
  const visibleCavemanLevels = isWenyanLocale
    ? CAVEMAN_LEVELS
    : CAVEMAN_LEVELS.filter((lvl) => !lvl.wenyan);

  // Leaving a Wenyan locale restores the supported non-Wenyan level.
  useEffect(() => {
    const current = CAVEMAN_LEVELS.find((lvl) => lvl.id === cavemanLevel);
    if (!settingsLoading && !settingsError && current?.wenyan && !isWenyanLocale) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setCavemanLevel("ultra");
      patchSetting({ cavemanLevel: "ultra" }).catch((error) => setSettingsActionError(error.message));
    }
  }, [isWenyanLocale, cavemanLevel, settingsLoading, settingsError]);

  const handleRtkEnabled = async (value) => {
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rtkEnabled: value }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setRtkEnabledState(value);
      setSettingsActionError("");
    } catch (error) {
      setSettingsActionError(`Could not save the RTK setting: ${error.message}. The previous value is still active.`);
    }
  };

  const handleCavemanEnabled = async (value) => {
    const previous = cavemanEnabled;
    setCavemanEnabled(value);
    try {
      await patchSetting({ cavemanEnabled: value });
      setSettingsActionError("");
    } catch (error) {
      setCavemanEnabled(previous);
      setSettingsActionError(error.message);
    }
  };

  const handleHeadroomEnabled = async (value) => {
    const nextUrl = headroomUrl.trim() || "http://localhost:8787";
    const previous = { enabled: headroomEnabled, url: headroomUrl };
    setHeadroomUrl(nextUrl);
    setHeadroomEnabled(value);
    try {
      await patchSetting({ headroomEnabled: value, headroomUrl: nextUrl });
      setSettingsActionError("");
    } catch (error) {
      setHeadroomEnabled(previous.enabled);
      setHeadroomUrl(previous.url);
      setSettingsActionError(error.message);
    }
  };

  const handleHeadroomUrlBlur = async () => {
    const next = headroomUrl.trim() || "http://localhost:8787";
    const previous = headroomUrl;
    setHeadroomUrl(next);
    try {
      await patchSetting({ headroomUrl: next });
      setSettingsActionError("");
      refreshHeadroomStatus();
    } catch (error) {
      setHeadroomUrl(previous);
      setSettingsActionError(error.message);
    }
  };

  const refreshHeadroomStatus = useCallback(async () => {
    setHeadroomStatus((s) => ({ ...s, loading: true }));
    try {
      const res = await fetch("/api/headroom/status", {
        headers: { "Cache-Control": "no-store" },
      });
      const data = await res.json();
      setHeadroomStatus({ ...data, loading: false });
      if (!data?.installed) {
        setHeadroomExtras({
          version: null,
          extras: { code: false, ml: false },
          available: ["code", "ml"],
          loading: false,
        });
        setPendingExtras([]);
        return;
      }
      try {
        const er = await fetch("/api/headroom/extras", {
          headers: { "Cache-Control": "no-store" },
        });
        if (!er.ok) throw new Error("extras status failed");
        const ed = await er.json();
        setHeadroomExtras((s) => ({
          ...s,
          version: ed.version ?? null,
          extras: ed.extras || { code: false, ml: false },
          available: ed.available || ["code", "ml"],
          loading: false,
        }));
        setPendingExtras([]);
      } catch {
        setHeadroomExtras({
          version: null,
          extras: { code: false, ml: false },
          available: ["code", "ml"],
          loading: false,
        });
        setPendingExtras([]);
      }
    } catch {
      setHeadroomStatus({
        installed: false,
        running: false,
        python: null,
        loading: false,
      });
      setHeadroomExtras({
        version: null,
        extras: { code: false, ml: false },
        available: ["code", "ml"],
        loading: false,
      });
      setPendingExtras([]);
    }
  }, []);

  const handleHeadroomStart = useCallback(async () => {
    setHeadroomActionError("");
    setHeadroomActionLoading(true);
    try {
      const res = await fetch("/api/headroom/start", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to start proxy");
      await refreshHeadroomStatus();
    } catch (e) {
      setHeadroomActionError(e.message);
    } finally {
      setHeadroomActionLoading(false);
    }
  }, [refreshHeadroomStatus]);

  const handleHeadroomStop = useCallback(async () => {
    setHeadroomActionLoading(true);
    try {
      await fetch("/api/headroom/stop", { method: "POST" });
      await refreshHeadroomStatus();
    } finally {
      setHeadroomActionLoading(false);
    }
  }, [refreshHeadroomStatus]);

  const togglePendingExtra = (extra) => {
    setPendingExtras((cur) =>
      cur.includes(extra) ? cur.filter((e) => e !== extra) : [...cur, extra]
    );
  };

  // Poll the install log tail while a pip install/uninstall is running.
  const startLogPolling = useCallback(() => {
    setInstallLog("");
    if (logPollRef.current) clearInterval(logPollRef.current);
    const tick = async () => {
      try {
        const r = await fetch("/api/headroom/extras?log=1", {
          headers: { "Cache-Control": "no-store" },
        });
        const d = await r.json().catch(() => ({}));
        if (typeof d.log === "string") setInstallLog(d.log);
      } catch { /* ignore transient poll errors */ }
    };
    tick();
    logPollRef.current = setInterval(tick, 1500);
  }, []);

  const stopLogPolling = useCallback(() => {
    if (logPollRef.current) {
      clearInterval(logPollRef.current);
      logPollRef.current = null;
    }
  }, []);

  useEffect(() => () => stopLogPolling(), [stopLogPolling]);

  const installExtrasConfirmed = useCallback(async () => {
    if (pendingExtras.length === 0) return;
    setExtrasActionLoading(true);
    setExtrasActionError("");
    startLogPolling();
    try {
      const res = await fetch("/api/headroom/extras", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ extras: pendingExtras }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Install failed");
      setHeadroomExtras((s) => ({
        ...s,
        version: data.version ?? s.version,
        extras: data.extras || s.extras,
      }));
      setPendingExtras([]);
    } catch (e) {
      setExtrasActionError(e.message);
    } finally {
      stopLogPolling();
      setExtrasActionLoading(false);
    }
  }, [pendingExtras, startLogPolling, stopLogPolling]);

  const removeExtraConfirmed = useCallback(async (extra) => {
    setRemovingExtra(extra);
    setExtrasActionError("");
    startLogPolling();
    try {
      const res = await fetch("/api/headroom/extras", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ extras: [extra] }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Remove failed");
      setHeadroomExtras((s) => ({
        ...s,
        version: data.version ?? s.version,
        extras: data.extras || s.extras,
      }));
    } catch (e) {
      setExtrasActionError(e.message);
    } finally {
      stopLogPolling();
      setRemovingExtra(null);
    }
  }, [startLogPolling, stopLogPolling]);

  const handleInstallExtras = useCallback(() => {
    if (pendingExtras.length === 0) return;
    // Warn about the heavy ~1GB torch download before installing [ml].
    if (pendingExtras.includes("ml")) {
      setExtrasConfirm({
        title: "Install [ml]",
        message: "[ml] downloads ~1 GB (torch + huggingface-hub). Continue?",
        confirmText: "Install",
        variant: "primary",
        onConfirm: installExtrasConfirmed,
      });
      return;
    }
    installExtrasConfirmed();
  }, [pendingExtras, installExtrasConfirmed]);

  const handleRemoveExtra = useCallback((extra) => {
    setExtrasConfirm({
      title: `Remove [${extra}]`,
      message: `Remove [${extra}] and its packages?`,
      confirmText: "Remove",
      variant: "danger",
      onConfirm: () => removeExtraConfirmed(extra),
    });
  }, [removeExtraConfirmed]);

  // Toggle an extra's active state (persist setting), then restart the proxy so
  // the new --code-aware / --disable-kompress flags take effect.
  const toggleExtraActive = useCallback(async (extra, value) => {
    setExtrasActionError("");
    if (extra === "code") setCodeAware(value);
    if (extra === "ml") setKompress(value);
    const key = extra === "code" ? "headroomCodeAware" : "headroomKompress";
    try {
      await patchSetting({ [key]: value });
    } catch (error) {
      setExtrasActionError(error.message);
      return;
    }
    if (!headroomStatus.running) return;
    setRestartingProxy(true);
    try {
      const res = await fetch("/api/headroom/restart", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Restart failed");
      await refreshHeadroomStatus();
    } catch (e) {
      setExtrasActionError(e.message);
    } finally {
      setRestartingProxy(false);
    }
  }, [headroomStatus.running, refreshHeadroomStatus]);

  const handleCavemanLevel = (level) => {
    setCavemanLevel(level);
    // Picking a wenyan level is the explicit opt-in (server falls back to
    // "ultra" without it); leaving wenyan clears the opt-in.
    const picked = CAVEMAN_LEVELS.find((lvl) => lvl.id === level);
    patchSetting({ cavemanLevel: level, cavemanWenyanOptIn: !!picked?.wenyan }).catch((error) => setSettingsActionError(error.message));
  };

  const handlePonytailEnabled = async (value) => {
    const previous = ponytailEnabled;
    setPonytailEnabled(value);
    try {
      await patchSetting({ ponytailEnabled: value });
      setSettingsActionError("");
    } catch (error) {
      setPonytailEnabled(previous);
      setSettingsActionError(error.message);
    }
  };

  const handlePonytailLevel = (level) => {
    setPonytailLevel(level);
    patchSetting({ ponytailLevel: level }).catch((error) => setSettingsActionError(error.message));
  };

  const refreshPxpipeStatus = useCallback(async () => {
    setPxpipeStatus((s) => ({ ...s, loading: true }));
    try {
      const res = await fetch("/api/pxpipe/status", {
        headers: { "Cache-Control": "no-store" },
      });
      const data = await res.json();
      setPxpipeStatus({ ...data, loading: false });
      if (typeof data.minChars === "number") setPxpipeMinChars(data.minChars);
    } catch {
      setPxpipeStatus({ installed: false, installing: false, running: false, version: null, loading: false });
    }
  }, []);

  const runPxpipeHealth = useCallback(async () => {
    try {
      const res = await fetch("/api/pxpipe/health", { method: "POST" });
      setPxpipeHealth(await res.json());
    } catch (e) {
      setPxpipeHealth({ healthy: false, checks: [], error: e.message });
    }
  }, []);

  const pxpipeAction = useCallback(
    async (endpoint) => {
      setPxpipeActionError("");
      setPxpipeActionLoading(true);
      try {
        const res = await fetch(`/api/pxpipe/${endpoint}`, { method: "POST" });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || `PXPIPE ${endpoint} failed`);
        await refreshPxpipeStatus();
        await runPxpipeHealth();
      } catch (e) {
        setPxpipeActionError(e.message);
      } finally {
        setPxpipeActionLoading(false);
      }
    },
    [refreshPxpipeStatus, runPxpipeHealth]
  );

  const handlePxpipeEnabled = (value) => {
    setPxpipeEnabled(value);
    patchSetting({ pxpipeEnabled: value }).catch((error) => setSettingsActionError(error.message));
  };

  const handlePxpipeMinCharsBlur = () => {
    const next = Math.max(0, Number(pxpipeMinChars) || 25000);
    setPxpipeMinChars(next);
    patchSetting({ pxpipeMinChars: next }).catch((error) => setSettingsActionError(error.message));
  };

  const handleHeadroomTimeoutBlur = () => {
    const raw = Math.round(Number(headroomTimeoutMs));
    const next = Number.isFinite(raw) && raw > 0 ? raw : 3000;
    setHeadroomTimeoutMs(next);
    patchSetting({ headroomTimeoutMs: next }).catch((error) => setSettingsActionError(error.message));
  };

  // Proves the proxy end to end: /health can be green while /v1/compress is broken.
  // The request goes through the SSRF-guarded dashboard proxy route, never straight
  // from the browser, so the configured URL keeps its private-address restriction.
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
      const data = await res.json();
      setVerifyResult({
        ok: true,
        before: data.tokens_before ?? 0,
        after: data.tokens_after ?? 0,
        saved: data.tokens_saved ?? 0,
        ms: Math.round(performance.now() - started),
      });
    } catch (e) {
      setVerifyResult({ ok: false, error: e?.message || "Request failed" });
    }
  }, []);

  useEffect(() => {
    // Do not call the stats route while the service is known to be unreachable:
    // the status probe already answered, and a 500 here only adds console noise.
    if (headroomStatus.loading || !headroomStatus.running) return undefined;
    let alive = true;
    fetch("/api/headroom/proxy/stats")
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error("stats"))))
      .then((data) => {
        if (!alive) return;
        const compression = data?.summary?.compression;
        const before = Number(compression?.total_tokens_before);
        if (!Number.isFinite(before)) {
          setSavings({ error: true });
          return;
        }
        if (before <= 0) {
          // The service answered; there is simply no traffic yet. That is not
          // an error, and it must not be reported as one.
          setSavings({ empty: true });
          return;
        }
        setSavings({
          before,
          saved: Number(compression.total_tokens_removed ?? compression.total_tokens_saved_all_layers ?? 0),
          pct: Number.isFinite(compression.avg_compression_pct) ? compression.avg_compression_pct : null,
        });
      })
      .catch(() => { if (alive) setSavings({ error: true }); });
    return () => { alive = false; };
  }, [headroomStatus.loading, headroomStatus.running, statsRetry]);

  useEffect(() => {
    let alive = true;
    fetch("/api/pxpipe/status", { headers: { "Cache-Control": "no-store" } })
      .then((res) => {
        if (!res.ok) throw new Error("PXPIPE status failed");
        return res.json();
      })
      .then(async (data) => {
        if (!alive) return;
        let before = Number(data?.tokensBeforeEst ?? data?.windows?.all?.tokensBeforeEst);
        let after = Number(data?.tokensAfterEst ?? data?.windows?.all?.tokensAfterEst);
        let saved = Number(data?.tokensSavedEst ?? data?.windows?.all?.tokensSavedEst);
        let pct = data?.savedPct ?? data?.windows?.all?.savedPct;

        let fallbackFailed = false;
        if (!Number.isFinite(before)) {
          try {
            const statsRes = await fetch("/api/pxpipe/stats");
            if (!statsRes.ok) {
              fallbackFailed = true;
            } else {
              const statsData = await statsRes.json();
              const w = statsData?.windows?.all;
              if (w && Number.isFinite(Number(w.tokensBeforeEst))) {
                before = Number(w.tokensBeforeEst);
                after = Number(w.tokensAfterEst);
                saved = Number(w.tokensSavedEst);
                pct = w.savedPct;
              }
            }
          } catch {
            fallbackFailed = true;
          }
        }

        if (!Number.isFinite(before)) {
          // A failed fallback read is an error, never "no traffic yet".
          setPxpipeSavings(fallbackFailed ? { error: true } : { awaiting: true });
        } else if (before > 0) {
          setPxpipeSavings({
            before,
            after: Number.isFinite(after) ? after : Math.max(0, before - saved),
            saved: Number.isFinite(saved) ? saved : Math.max(0, before - after),
            pct: pct != null ? Number(pct) : null,
          });
        } else {
          setPxpipeSavings({ awaiting: true });
        }
      })
      .catch(() => {
        if (alive) setPxpipeSavings({ error: true });
      });
    return () => {
      alive = false;
    };
  }, [statsRetry]);

  useEffect(() => {
    const loadSettings = async () => {
      try {
        const res = await fetch("/api/settings");
        if (!res.ok) throw new Error("Settings unavailable");
        if (res.ok) {
          const data = await res.json();
          setRtkEnabledState(data.rtkEnabled !== false);
          setHeadroomEnabled(!!data.headroomEnabled);
          setHeadroomUrl(data.headroomUrl || "http://localhost:8787");
          if (typeof data.headroomTimeoutMs === "number") setHeadroomTimeoutMs(data.headroomTimeoutMs);
          setCodeAware(data.headroomCodeAware === true);
          setKompress(data.headroomKompress !== false);
          setCavemanEnabled(!!data.cavemanEnabled);
          setCavemanLevel(data.cavemanLevel || "full");
          setPonytailEnabled(!!data.ponytailEnabled);
          setPonytailLevel(data.ponytailLevel || "full");
          setPxpipeEnabled(!!data.pxpipeEnabled);
          if (typeof data.pxpipeMinChars === "number") setPxpipeMinChars(data.pxpipeMinChars);
          setSettingsError(false);
          setSettingsLoading(false);
          refreshHeadroomStatus();
          // PRD: run the PXPIPE health check automatically when the page opens
          refreshPxpipeStatus().then(runPxpipeHealth);
        }
      } catch {
        setSettingsError(true);
        setSettingsLoading(false);
      }
    };
    loadSettings();
  }, [refreshHeadroomStatus, refreshPxpipeStatus, runPxpipeHealth, settingsRetry]);

  const headroomRunning = !!headroomStatus.running;
  const headroomLocalUrl = headroomStatus.localUrl !== false;
  const headroomCanStart = !!headroomStatus.canStart;
  const headroomManaged =
    headroomLocalUrl && !!headroomStatus.managedPid;

  const pxpipeHealthy = pxpipeHealth?.healthy === true;
  const pxpipeStatusLabel = pxpipeStatus.loading
    ? "Checking…"
    : pxpipeStatus.installing
      ? "Installing…"
      : !pxpipeStatus.installed
        ? "Not installed"
        : pxpipeHealthy
          ? "Healthy"
          : pxpipeStatus.running
            ? "Running"
            : "Stopped";
  const pxpipeChipClass =
    pxpipeHealthy || pxpipeStatus.running
      ? "bg-success/15 text-success"
      : "bg-warning/15 text-warning";

  const headroomSteps = [
    {
      id: "environment",
      label: "Environment check",
      state: headroomStatus.loading ? "Checking" : headroomStatus.python ? "Ready" : "Needs attention",
      body: headroomStatus.python ? `Python ${headroomStatus.python} detected.` : "Python ≥ 3.10 and pip are required for local managed mode.",
      recovery: !headroomStatus.loading && !headroomStatus.python ? "Install Python and pip for this platform, then re-check." : null,
    },
    {
      id: "install",
      label: "Install",
      state: headroomRunning ? "Complete" : !headroomLocalUrl ? "Container setup" : headroomStatus.installed ? "Complete" : "Approval required",
      body: !headroomLocalUrl
        ? "Run the published image as a sidecar on the Docker host: publish the port on loopback only, then test the service below. No server files to edit."
        : 'Package source: PyPI package headroom-ai with the proxy extra. Installation never runs on page load.',
      command: headroomLocalUrl && !headroomRunning ? 'pip install "headroom-ai[proxy]"' : null,
      recovery: !headroomRunning && headroomLocalUrl && !headroomStatus.installed ? "Run the reviewed command externally, then re-check." : null,
    },
    {
      id: "verify",
      label: "Verify service",
      state: headroomRunning ? "Reachable" : "Not reachable",
      body: headroomRunning ? `Service responds at ${headroomUrl}.` : `Start the service at ${headroomUrl}, then verify again.`,
      recovery: !headroomRunning ? "Check the process and port; external URLs must be started separately." : null,
    },
    {
      id: "enable",
      label: "Enable",
      state: headroomEnabled ? "Enabled" : headroomRunning ? "Ready" : "Blocked",
      body: headroomRunning ? "Route prompts through /v1/compress before provider routing." : "Enable becomes available after the service is reachable.",
    },
  ];

  // Stats Retry: re-probe Headroom (a stopped service is one cause) and re-read both stats routes.
  const retryStats = () => { setSavings(null); setPxpipeSavings(null); setStatsRetry((value) => value + 1); refreshHeadroomStatus(); };
  const retrySettings = () => { setSettingsActionError(""); setSettingsLoading(true); setSettingsError(false); setSettingsRetry((value) => value + 1); };

  if (settingsLoading || settingsError) {
    return (
      <section className="space-y-4 p-4 sm:p-6" aria-busy={settingsLoading}>
        <h1 className="text-title font-semibold tracking-[-0.02em]">Token Saver</h1>
        {settingsError ? (
          <LoadFailedState title="Token saver settings unavailable" message="Unable to load token saver settings. Retry before changing stages." onRetry={retrySettings} />
        ) : (
          <>
            <p role="status" className="text-sm text-text-muted">Loading token saver settings</p>
            <div aria-hidden="true" className="h-48 border border-border bg-surface-2 motion-safe:animate-pulse" />
          </>
        )}
      </section>
    );
  }

  return (
    <div className="space-y-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
        <div>
          <h1 className="text-title font-semibold tracking-[-0.02em]">Token Saver</h1>
          <p className="mt-1 text-xs text-text-muted">Token saver stages</p>
        </div>
        <p className="font-mono text-xs tabular-nums text-text-muted">{[rtkEnabled, headroomEnabled, cavemanEnabled, ponytailEnabled].filter(Boolean).length} / 4 stages enabled</p>
      </div>

      {settingsActionError && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 border border-danger bg-[var(--color-danger-wash)] px-3 py-2 text-xs text-danger">
          <span className="min-w-0 break-words">Settings not saved: {settingsActionError} Retry reloads the saved values.</span>
          <button type="button" onClick={retrySettings} className="inline-flex min-h-11 shrink-0 items-center px-3 font-semibold underline">Retry</button>
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.3fr)_minmax(320px,0.7fr)]">
        <section aria-labelledby="pipeline-title" className="border border-border bg-surface">
          <header className="border-b border-border bg-surface-2 px-4 py-3">
            <h2 id="pipeline-title" className="font-semibold">Compression pipeline</h2>
            <p className="mt-1 text-xs text-text-muted">Input moves through each enabled context stage before routing.</p>
          </header>
          {[
            { index: "01", title: "Tool output · RTK", detail: "git, grep, trees, and logs → 60–90% fewer input tokens", enabled: rtkEnabled, toggle: handleRtkEnabled },
            { index: "02", title: "Context · Headroom", detail: "Prompt compression through the verified Headroom service", enabled: headroomEnabled, href: "#headroom-install", disabled: !headroomRunning },
            { index: "03", title: "LLM output · Caveman", detail: "Terse response posture → fewer output tokens", enabled: cavemanEnabled, toggle: handleCavemanEnabled },
            { index: "04", title: "Coding posture · Ponytail", detail: "YAGNI, reuse, and deletion-over-addition guidance", enabled: ponytailEnabled, toggle: handlePonytailEnabled },
          ].map((stage) => (
            <div id={stage.index === "01" ? "rtk-stage" : undefined} key={stage.index} className="scroll-mt-24 grid gap-3 border-b border-border p-4 last:border-b-0 sm:grid-cols-[2rem_minmax(0,1fr)_auto] sm:items-center">
              <span className="font-mono text-xs tabular-nums text-primary">{stage.index}</span>
              <div><h3 className="font-semibold">{stage.title}</h3><p className="mt-1 text-sm text-text-muted">{stage.detail}</p><p className={`mt-1 text-xs ${stage.enabled ? "text-success" : "text-text-muted"}`}>{stage.enabled ? "Enabled" : stage.disabled ? "Waiting for verification" : "Disabled"}</p></div>
              {stage.href ? <a href={stage.href} className="inline-flex min-h-11 items-center px-3 text-sm text-primary underline underline-offset-4 focus-visible:shadow-[var(--focus-ring)]">Set up Headroom</a>
                : <Toggle checked={stage.enabled} disabled={stage.disabled} ariaLabel={`${stage.title} enabled`} onChange={() => stage.toggle(!stage.enabled)} />}
            </div>
          ))}
        </section>

        <aside aria-labelledby="savings-title" className="border border-border bg-surface p-4">
          <div className="border-b border-border pb-3">
            <h2 id="savings-title" className="font-semibold">Current savings evidence</h2>
            <p className="mt-1 text-xs text-text-muted">Per-stage token evidence and persisted status.</p>
          </div>
          <div tabIndex={0} role="region" aria-label="Current savings evidence table" className="mt-3 overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-border bg-surface-2 text-text-muted">
                  <th className="p-2 font-medium">Stage</th>
                  <th className="p-2 font-medium">State</th>
                  <th className="p-2 font-medium">Evidence</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                <tr className="hover:bg-surface-2">
                  <td className="p-2 font-medium">PXPIPE</td>
                  <td className="p-2">
                    <span className={pxpipeEnabled ? "font-semibold text-success" : "text-text-muted"}>
                      {pxpipeEnabled ? "Enabled" : "Disabled"}
                    </span>
                  </td>
                  <td className="p-2">
                    {pxpipeSavings?.error ? (
                      <span role="alert" className="inline-flex flex-wrap items-center gap-2 font-mono text-danger">stats unavailable <button type="button" onClick={retryStats} className="inline-flex min-h-11 items-center px-2 font-sans font-semibold underline">Retry</button></span>
                    ) : pxpipeSavings?.before != null ? (
                      <span className="font-mono tabular-nums">
                        {formatTokens(pxpipeSavings.before)} → {formatTokens(pxpipeSavings.after)} ({formatTokens(pxpipeSavings.saved)} saved{pxpipeSavings.pct != null ? ` · ${pxpipeSavings.pct}%` : ""})
                      </span>
                    ) : (
                      <span className="text-text-muted">Awaiting measured traffic</span>
                    )}
                  </td>
                </tr>
                <tr className="hover:bg-surface-2">
                  <td className="p-2 font-medium">
                    <div>
                      <span>Output compression</span>
                      <span className="block text-micro text-text-muted">Headroom</span>
                    </div>
                  </td>
                  <td className="p-2">
                    <span className={headroomEnabled ? "font-semibold text-success" : "text-text-muted"}>
                      {headroomEnabled ? "Enabled" : "Disabled"}
                    </span>
                  </td>
                  <td className="p-2">
                    <div className="space-y-0.5">
                      {savings?.error || (!headroomStatus.loading && !headroomStatus.running) ? (
                        <span role="alert" className="inline-flex flex-wrap items-center gap-2 font-mono text-danger">stats unavailable <button type="button" onClick={retryStats} className="inline-flex min-h-11 items-center px-2 font-sans font-semibold underline">Retry</button></span>
                      ) : savings?.before != null ? (
                        <span className="font-mono tabular-nums">
                          {formatTokens(savings.before)} → {formatTokens(Math.max(0, savings.before - savings.saved))} ({formatTokens(savings.saved)} saved{savings.pct != null ? ` · ${savings.pct}% avg` : ""})
                        </span>
                      ) : (
                        <span className="text-text-muted">Awaiting measured traffic</span>
                      )}
                      <span className="block text-micro text-text-muted">
                        {"Headroom service totals, not this gateway's billing"}
                      </span>
                    </div>
                  </td>
                </tr>
                <tr className="hover:bg-surface-2">
                  <td className="p-2 font-medium">Caveman</td>
                  <td className="p-2">
                    <span className={cavemanEnabled ? "font-semibold text-success" : "text-text-muted"}>
                      {cavemanEnabled ? "Enabled" : "Disabled"}
                    </span>
                  </td>
                  <td className="p-2">
                    <span className="italic text-text-muted">not measured per request</span>
                  </td>
                </tr>
                <tr className="hover:bg-surface-2">
                  <td className="p-2 font-medium">Ponytail</td>
                  <td className="p-2">
                    <span className={ponytailEnabled ? "font-semibold text-success" : "text-text-muted"}>
                      {ponytailEnabled ? "Enabled" : "Disabled"}
                    </span>
                  </td>
                  <td className="p-2">
                    <span className="italic text-text-muted">not measured per request</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-text-muted">{savings?.before != null ? "Totals reported by the Headroom service, not this gateway's billing. Estimates are never presented as cost." : "Evidence appears after a request passes through an enabled saver; estimates are never presented as billing."}</p>
        </aside>
      </div>

      <section aria-labelledby="headroom-title" className="border border-border bg-surface">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface-2 px-4 py-3">
          <div><h2 id="headroom-title" className="font-semibold">Headroom setup rail</h2><p className="mt-1 text-xs text-text-muted">Environment check → Install → Verify service → Enable</p></div>
          <Button size="sm" variant="secondary" onClick={refreshHeadroomStatus} disabled={headroomStatus.loading}>{headroomStatus.loading ? "Checking…" : "Re-check"}</Button>
        </header>
        <ol className="relative divide-y divide-border">
          {headroomSteps.map((step, index) => (
            <li id={`headroom-${step.id}`} key={step.id} className="scroll-mt-24 grid gap-3 p-4 sm:grid-cols-[2.5rem_minmax(0,1fr)]">
              <span className="grid size-9 place-items-center border-2 border-primary font-mono text-sm text-primary">{index + 1}</span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">{step.label}</h3><span className="text-xs font-semibold text-text-muted">{step.state}</span></div>
                <p className="mt-1 text-sm text-text-muted">{step.body}</p>
                {step.command && <div className="mt-3 flex flex-col gap-2 sm:flex-row"><pre tabIndex={0} aria-label="Command" className="min-w-0 flex-1 overflow-x-auto border border-border bg-[var(--color-code-bg)] p-3 font-mono text-xs text-[var(--color-code-fg)]">{step.command}</pre><Button size="sm" variant="secondary" onClick={() => copy(step.command)}>{copied ? "Copied" : "Copy command"}</Button></div>}
                {step.id === "install" && !headroomLocalUrl && !headroomRunning && (
                  <div className="mt-3 space-y-2">
                    <p className="text-xs text-text-muted">Published image, pinned to headroom {HEADROOM_VERSION}. Publish the port on loopback only; the acknowledgement variable is what lets the proxy bind inside the container. No Dockerfile to write.</p>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <pre tabIndex={0} aria-label="Headroom run command" className="min-w-0 flex-1 overflow-x-auto border border-border bg-[var(--color-code-bg)] p-3 font-mono text-xs text-[var(--color-code-fg)]">{buildHeadroomRunCommand()}</pre>
                      <Button size="sm" variant="secondary" onClick={() => copy(buildHeadroomRunCommand())}>{copied ? "Copied" : "Copy run command"}</Button>
                    </div>
                  </div>
                )}
                {step.id === "install" && !headroomLocalUrl && headroomRunning && (
                  <p className="mt-2 text-xs text-success">Service running from {HEADROOM_IMAGE}. Nothing to configure by hand.</p>
                )}
                {step.id === "verify" && <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_9rem]"><Input value={headroomUrl} onChange={(event) => setHeadroomUrl(event.target.value)} onBlur={handleHeadroomUrlBlur} aria-label="Headroom proxy URL" /><Input value={String(headroomTimeoutMs)} onChange={(event) => setHeadroomTimeoutMs(event.target.value)} onBlur={handleHeadroomTimeoutBlur} aria-label="Headroom timeout in milliseconds" /></div>}
                {step.id === "verify" && (
                  <div className="mt-3 flex flex-wrap items-center gap-3">
                    <Button size="sm" variant="secondary" onClick={handleVerifyService} disabled={!!verifyResult?.loading}>{verifyResult?.loading ? "Testing…" : "Test service"}</Button>
                    {verifyResult && !verifyResult.loading && (verifyResult.ok ? (
                      <p role="status" className="text-xs text-success">Reachable · {verifyResult.before} → {verifyResult.after} tokens · {verifyResult.ms} ms</p>
                    ) : (
                      <p role="alert" className="text-xs text-danger">Test failed: {verifyResult.error}</p>
                    ))}
                  </div>
                )}
                {step.id === "verify" && headroomCanStart && !headroomRunning && <Button className="mt-3" size="sm" onClick={handleHeadroomStart} disabled={headroomActionLoading}>{headroomActionLoading ? "Starting…" : "Start service"}</Button>}
                {step.id === "verify" && headroomManaged && headroomRunning && <Button className="mt-3" size="sm" variant="secondary" onClick={handleHeadroomStop} disabled={headroomActionLoading}>Stop service</Button>}
                {step.id === "enable" && <div className="mt-3 flex items-center gap-3"><Toggle checked={headroomEnabled} disabled={!headroomRunning} ariaLabel="Use Headroom for context compression" onChange={() => handleHeadroomEnabled(!headroomEnabled)} /><span className="text-sm">Use Headroom for context compression</span></div>}
                {step.recovery && <p className="mt-2 border-l-2 border-warning pl-3 text-xs text-warning">Recovery: {step.recovery}</p>}
              </div>
            </li>
          ))}
        </ol>
        {headroomStatus.installed && (
          <div className="border-t border-border bg-surface-2 p-4">
            <p className="mb-2 text-xs text-text-muted">Compression extras{headroomExtras.version ? ` · v${headroomExtras.version}` : ""}</p>
            {headroomExtras.available.map((extra) => {
              const installed = !!headroomExtras.extras[extra];
              const pending = pendingExtras.includes(extra);
              const active = extra === "code" ? codeAware : kompress;
              return (
                <div key={extra} className="flex flex-wrap items-center gap-3 border-t border-border py-2 text-xs first:border-t-0">
                  <code className="font-medium">[{extra}]</code>
                  <span className={installed ? "text-success" : "text-text-muted"}>{installed ? "Installed" : "Not installed"}</span>
                  {installed ? (
                    <>
                      <span>{active ? "Active" : "Inactive"}</span>
                      <Toggle size="sm" checked={active} disabled={restartingProxy} ariaLabel={`${extra.name || extra.id || "Extra proxy"} active`} onChange={() => toggleExtraActive(extra, !active)} />
                      <button type="button" onClick={() => handleRemoveExtra(extra)} disabled={removingExtra === extra} className="inline-flex min-h-11 items-center text-danger underline">{removingExtra === extra ? "Uninstalling…" : "Uninstall"}</button>
                    </>
                  ) : (
                    <label className="flex min-h-11 cursor-pointer items-center gap-2"><input type="checkbox" checked={pending} onChange={() => togglePendingExtra(extra)} /> Select to install</label>
                  )}
                </div>
              );
            })}
            {pendingExtras.length > 0 && <Button size="sm" onClick={handleInstallExtras} disabled={extrasActionLoading}>{extrasActionLoading ? "Installing…" : `Install [proxy,${pendingExtras.join(",")}]`}</Button>}
            {extrasActionError && <p className="mt-2 text-xs text-danger">{extrasActionError}</p>}
            {restartingProxy && <p className="mt-2 text-xs text-text-muted">Restarting proxy…</p>}
            {(extrasActionLoading || removingExtra) && installLog && <pre tabIndex={0} aria-label="Install log" className="mt-2 max-h-32 overflow-auto whitespace-pre-wrap bg-[var(--color-code-bg)] p-2 text-micro leading-tight text-[var(--color-code-fg)]">{installLog}</pre>}
            <p className="mt-2 text-xs text-text-muted">Installing adds the package; activate an installed extra with its toggle. The code extra enables AST compression. The ml extra enables Kompress-v2 and adds about 1 GB.</p>
          </div>
        )}
        {headroomActionError && <p className="border-t border-danger bg-danger/10 p-3 text-sm text-danger">{headroomActionError}</p>}
      </section>

      <section aria-labelledby="pxpipe-title" className="border border-border bg-surface">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface-2 px-4 py-3">
          <div><h2 id="pxpipe-title" className="font-semibold">PXPIPE</h2><p className="mt-1 text-xs text-text-muted">Multimodal prompt encoding for prompts above the configured threshold.</p></div>
          <span className={`text-xs font-semibold ${pxpipeChipClass}`}>{pxpipeStatusLabel}{pxpipeStatus.version ? ` · v${pxpipeStatus.version}` : ""}</span>
        </header>
        <div className="grid gap-4 p-4 lg:grid-cols-2">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3"><span className="text-sm font-medium">Use PXPIPE</span><Toggle checked={pxpipeEnabled} ariaLabel="Use PXPIPE" onChange={() => handlePxpipeEnabled(!pxpipeEnabled)} /></div>
            <label className="grid gap-1 text-sm font-medium">Minimum prompt size (chars)<Input value={String(pxpipeMinChars)} onChange={(event) => setPxpipeMinChars(event.target.value)} onBlur={handlePxpipeMinCharsBlur} aria-label="PXPIPE minimum prompt size in characters" /></label>
            <div className="flex flex-wrap gap-2">
              {!pxpipeStatus.installed ? <Button size="sm" onClick={() => pxpipeAction("install")} disabled={pxpipeActionLoading || pxpipeStatus.installing}>{pxpipeActionLoading || pxpipeStatus.installing ? "Installing…" : "Install"}</Button> : pxpipeStatus.running ? <><Button size="sm" variant="secondary" onClick={() => pxpipeAction("restart")} disabled={pxpipeActionLoading}>Restart</Button><Button size="sm" variant="secondary" onClick={() => pxpipeAction("stop")} disabled={pxpipeActionLoading}>Stop</Button></> : <Button size="sm" onClick={() => pxpipeAction("start")} disabled={pxpipeActionLoading}>{pxpipeActionLoading ? "Starting…" : "Start"}</Button>}
              {pxpipeStatus.installed && <Button size="sm" variant="secondary" onClick={() => pxpipeAction("install")} disabled={pxpipeActionLoading}>Repair</Button>}
              <Button size="sm" variant="secondary" onClick={() => refreshPxpipeStatus().then(runPxpipeHealth)}>Re-check</Button>
              <a href="/dashboard/pxpipe#logs" className="inline-flex min-h-11 items-center border border-border px-3 text-sm">Open logs</a>
            </div>
            {pxpipeActionError && <p className="text-sm text-danger">{pxpipeActionError}</p>}
          </div>
          <div className="border border-border p-3">
            <p className="mb-2 text-sm font-medium">Health check</p>
            {pxpipeHealth?.checks?.length > 0 ? pxpipeHealth.checks.map((check) => <div key={check.id} className="flex items-center justify-between gap-3 py-1 text-xs"><span className={check.ok ? "text-success" : "text-warning"}>{check.ok ? "Ready" : "Needs attention"} · {check.label}</span>{check.detail && <span className="max-w-[50%] truncate font-mono text-text-muted">{check.detail}</span>}</div>) : <p className="text-xs text-text-muted">No health result yet.</p>}
            {pxpipeHealth?.error && <p className="mt-2 text-xs text-danger">{pxpipeHealth.error}</p>}
          </div>
        </div>
      </section>

      <section aria-labelledby="output-title" className="border border-border bg-surface">
        <header className="border-b border-border bg-surface-2 px-4 py-3"><h2 id="output-title" className="font-semibold">Output compression</h2></header>
        <div className="grid gap-4 p-4 lg:grid-cols-2">
          <div className="border-l-2 border-primary pl-3"><div className="flex items-center justify-between gap-3"><div><h3 className="font-semibold">Caveman</h3><p className="text-sm text-text-muted">Choose response terseness.</p></div><Toggle checked={cavemanEnabled} ariaLabel="Enable Caveman" onChange={() => handleCavemanEnabled(!cavemanEnabled)} /></div>{cavemanEnabled && <div className="mt-3 flex flex-wrap gap-2">{visibleCavemanLevels.map((level) => <button key={level.id} type="button" onClick={() => handleCavemanLevel(level.id)} className={`border px-3 py-2 text-xs ${cavemanLevel === level.id ? "border-primary text-primary" : "border-border"}`}>{level.label}</button>)}</div>}</div>
          <div className="border-l-2 border-primary pl-3"><div className="flex items-center justify-between gap-3"><div><h3 className="font-semibold">Ponytail</h3><p className="text-sm text-text-muted">Choose coding restraint.</p></div><Toggle checked={ponytailEnabled} ariaLabel="Enable Ponytail" onChange={() => handlePonytailEnabled(!ponytailEnabled)} /></div>{ponytailEnabled && <div className="mt-3 flex flex-wrap gap-2">{PONYTAIL_LEVELS.map((level) => <button key={level.id} type="button" onClick={() => handlePonytailLevel(level.id)} className={`border px-3 py-2 text-xs ${ponytailLevel === level.id ? "border-primary text-primary" : "border-border"}`}>{level.label}</button>)}</div>}</div>
        </div>
      </section>

      <ConfirmModal
        isOpen={!!extrasConfirm}
        onClose={() => setExtrasConfirm(null)}
        onConfirm={() => {
          const fn = extrasConfirm?.onConfirm;
          setExtrasConfirm(null);
          fn?.();
        }}
        title={extrasConfirm?.title}
        message={extrasConfirm?.message}
        confirmText={extrasConfirm?.confirmText}
        variant={extrasConfirm?.variant}
      />
    </div>
  );
}
