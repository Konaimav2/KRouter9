"use client";
/* eslint-disable react-hooks/immutability, react-hooks/set-state-in-effect, react-hooks/exhaustive-deps */

import { useState, useEffect, useRef, useCallback, lazy, Suspense } from "react";
import PropTypes from "prop-types";
import { Button, Input, CardSkeleton, Toggle, Badge } from "@/shared/components";
import PageHeader from "@/shared/components/PageHeader";
import CopyButton from "@/shared/components/CopyButton";
import Drawer from "@/shared/components/Drawer";
import { Dialog, ConfirmDialog } from "@/shared/components/overlays";
import { Check, CheckCircle2, CloudUpload, Copy, Eye, EyeOff, KeyRound, LoaderCircle, Search, Settings, Share2, ShieldCheck, Trash2 } from "lucide-react";
import { useNotificationStore } from "@/store/notificationStore";
import useSettingsStore from "@/store/settingsStore";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";
import {
  TUNNEL_BENEFITS,
  TUNNEL_PING_INTERVAL_MS,
  TUNNEL_PING_MAX_MS,
  STATUS_POLL_FAST_MS,
  REACHABLE_MISS_THRESHOLD,
  CLIENT_PING_FAST_MS,
} from "./endpointConstants";
import { clientPingUrl, clientPingAny } from "./endpointPing";
import EndpointRow from "./components/EndpointRow";
import ManageKeyModal from "./components/ManageKeyModal";
import StatusAlert from "./components/StatusAlert";
import SecurityWarning from "./components/SecurityWarning";
const ShareKeyDialog = lazy(() => import("./components/ShareKeyDialog"));
export default function APIPageClient({ machineId }) {
  const [keys, setKeys] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);
  const [newKeyName, setNewKeyName] = useState("");
  const [createdKey, setCreatedKey] = useState(null);
  const [confirmState, setConfirmState] = useState(null);
  const [manageKey, setManageKey] = useState(null);
  const [shareKey, setShareKey] = useState(null);
  const [rotatedKey, setRotatedKey] = useState(null);
  const [keyQuery, setKeyQuery] = useState("");
  const [keyStatus, setKeyStatus] = useState("all");
  const [keySort, setKeySort] = useState("name");

  const [requireApiKey, setRequireApiKey] = useState(false);
  const [requireLogin, setRequireLogin] = useState(true);
  const [hasPassword, setHasPassword] = useState(true);
 const [tunnelDashboardAccess, setTunnelDashboardAccess] = useState(false);

 // Cloudflare Tunnel state
  const [tunnelChecking, setTunnelChecking] = useState(true);
  const [tunnelEnabled, setTunnelEnabled] = useState(false);
  const [tunnelReachable, setTunnelReachable] = useState(false);
  const [tunnelUrl, setTunnelUrl] = useState("");
  const [tunnelPublicUrl, setTunnelPublicUrl] = useState("");
  const [tunnelLoading, setTunnelLoading] = useState(false);
  const [keysLoadError, setKeysLoadError] = useState("");
  const [tunnelProgress, setTunnelProgress] = useState("");
  const [tunnelStatus, setTunnelStatus] = useState(null);
  const [showEnableTunnelModal, setShowEnableTunnelModal] = useState(false);
  const [showDisableTunnelModal, setShowDisableTunnelModal] = useState(false);

  // Tailscale state
  const [tsEnabled, setTsEnabled] = useState(false);
  const [tsReachable, setTsReachable] = useState(false);
  const [tsUrl, setTsUrl] = useState("");
  const [tsLoading, setTsLoading] = useState(false);
  const [tsProgress, setTsProgress] = useState("");
  const [tsStatus, setTsStatus] = useState(null);
  const [tsAuthUrl, setTsAuthUrl] = useState("");
  const [tsAuthLabel, setTsAuthLabel] = useState("");
  const [tsInstalled, setTsInstalled] = useState(null); // null=checking, true/false
  const [tsInstalling, setTsInstalling] = useState(false);
  const [tsInstallLog, setTsInstallLog] = useState([]);
  const [tsSudoPassword, setTsSudoPassword] = useState("");
  const [tsConnecting, setTsConnecting] = useState(false);
  const [showTsModal, setShowTsModal] = useState(false);
  const [showDisableTsModal, setShowDisableTsModal] = useState(false);
  const tsLogRef = useRef(null);

  // Debounce reachable=false: server may briefly return false during background refresh.
  // Only flip UI to "reconnecting" after N consecutive misses to avoid spinner flicker.
  const tunnelMissRef = useRef(0);
  const tsMissRef = useRef(0);
  // Browser-side reachable cache (independent of backend DNS quirks)
  const tunnelClientReachableRef = useRef(false);
  const tsClientReachableRef = useRef(false);
  // Track whether reachable=true was ever observed in this session.
  // Distinguishes "Checking..." (initial cold cache) from "Reconnecting..." (lost connection).
  const tunnelEverReachableRef = useRef(false);
  const tsEverReachableRef = useRef(false);
  const [tunnelEverReachable, setTunnelEverReachable] = useState(false);
  const [tsEverReachable, setTsEverReachable] = useState(false);

  // API key visibility: masked metadata only at rest. Reveal/copy fetch the raw
  // secret via the guarded single-record endpoint and clear it ≤15s + on
  // dismiss/navigate. Copy discards the transient immediately after writing.
  const [revealedKeys, setRevealedKeys] = useState({}); // id -> raw string (transient)
  const [revealError, setRevealError] = useState(null);
  const revealTimersRef = useRef(new Map()); // id -> timeout handle

  // Client-side local/remote detection (UI hint only, not a security gate)
  const [isRemoteHost, setIsRemoteHost] = useState(false);
  useEffect(() => {
    if (typeof window !== "undefined")
      setIsRemoteHost(!["localhost", "127.0.0.1", "::1"].includes(window.location.hostname));
  }, []);

  // Clear any revealed secret when the page unmounts / user navigates away.
  useEffect(() => {
    const timers = revealTimersRef.current;
    return () => {
      for (const t of timers.values()) clearTimeout(t);
      timers.clear();
      setRevealedKeys({});
    };
  }, []);

  const clearRevealedKey = useCallback((keyId) => {
    const timers = revealTimersRef.current;
    const t = timers.get(keyId);
    if (t) {
      clearTimeout(t);
      timers.delete(keyId);
    }
    setRevealedKeys((prev) => {
      if (!(keyId in prev)) return prev;
      const next = { ...prev };
      delete next[keyId];
      return next;
    });
  }, []);

  const scheduleRevealClear = useCallback((keyId) => {
    const timers = revealTimersRef.current;
    const prev = timers.get(keyId);
    if (prev) clearTimeout(prev);
    timers.set(keyId, setTimeout(() => {
      timers.delete(keyId);
      setRevealedKeys((old) => {
        if (!(keyId in old)) return old;
        const next = { ...old };
        delete next[keyId];
        return next;
      });
    }, 15_000));
  }, []);

  const [newKeyExpiresAt, setNewKeyExpiresAt] = useState("");
  const [expiryNow, setExpiryNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setExpiryNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const { copied, copy } = useCopyToClipboard();
  const notify = useNotificationStore.getState();
  const copyWithFeedback = async (text, id) => {
    try {
      await copy(text, id);
      notify.success("Copied to clipboard.");
    } catch {
      notify.error("Copy failed. Check clipboard permissions and try again.");
    }
  };
  const reportTunnelStatus = (status) => {
    setTunnelStatus(status);
    if (status?.type === "success") notify.success(status.message);
    else if (status?.type === "error") notify.error("Cloudflare action failed. Check the endpoint details and try again.");
  };
  const reportTsStatus = (status) => {
    setTsStatus(status);
    if (status?.type === "success") notify.success(status.message);
    else if (status?.type === "error") notify.error("Tailscale action failed. Check the endpoint details and try again.");
  };

  // Guarded single-record read: the raw secret lives in state for <=15s,
  // cleared on hide/delete/toggle/unmount. List/detail APIs carry maskedKey
  // only; the raw string never flows through them.
  const revealKey = useCallback(async (keyId) => {
    if (!keyId) return;
    if (revealedKeys[keyId]) {
      clearRevealedKey(keyId);
      return;
    }
    setRevealError(null);
    try {
      const res = await fetch(`/api/keys/${keyId}/reveal?confirm=true`, { cache: "no-store" });
      if (!res.ok) {
        setRevealError(res.status === 404 ? "Key not found." : res.status === 429 ? "Too many reveal requests. Try again shortly." : "Reveal failed.");
        notify.error("Could not reveal API key. Try again.");
        return;
      }
      const data = await res.json();
      if (!data || typeof data.key !== "string" || !data.key) {
        setRevealError("Reveal failed.");
        notify.error("Could not reveal API key. Try again.");
        return;
      }
      setRevealedKeys((prev) => ({ ...prev, [keyId]: data.key }));
      scheduleRevealClear(keyId);
      notify.success("API key revealed. It will hide after 15 seconds.");
    } catch {
      setRevealError("Reveal failed.");
      notify.error("Could not reveal API key. Try again.");
    }
  }, [revealedKeys, clearRevealedKey, scheduleRevealClear, notify]);

  // Copy via the guarded read; the transient is discarded immediately after
  // the clipboard write so the raw secret never rests in state.
  const copyKeyViaReveal = useCallback(async (keyId) => {
    if (!keyId) return;
    setRevealError(null);
    try {
      const res = await fetch(`/api/keys/${keyId}/reveal?confirm=true`, { cache: "no-store" });
      if (!res.ok) {
        setRevealError(res.status === 404 ? "Key not found." : res.status === 429 ? "Too many reveal requests. Try again shortly." : "Copy failed.");
        notify.error("Copy failed. Check clipboard permissions and try again.");
        return;
      }
      const data = await res.json();
      if (!data || typeof data.key !== "string" || !data.key) {
        setRevealError("Copy failed.");
        notify.error("Copy failed. Check clipboard permissions and try again.");
        return;
      }
      await copy(data.key, keyId);
      notify.success("API key copied.");
      // Discard: never retain a copy-transient; drop any prior reveal too.
      clearRevealedKey(keyId);
    } catch {
      setRevealError("Copy failed.");
      notify.error("Copy failed. Check clipboard permissions and try again.");
    }
  }, [clearRevealedKey, copy, notify]);

  // Security gate: block remote exposure while dashboard uses default password or login is off.
  const isLoginUnsafe = !requireLogin || !hasPassword;
  const unsafeReason = !requireLogin
    ? "Enable \"Require login\" and set a custom password before activating the tunnel."
    : "Change the default dashboard password before activating the tunnel.";

  // Auto-scroll install log
  useEffect(() => {
    if (tsLogRef.current) tsLogRef.current.scrollTop = tsLogRef.current.scrollHeight;
  }, [tsInstallLog]);

  useEffect(() => {
    fetchData();
    loadSettings();
  }, []);

  // Status poll: only while degraded (not yet reachable). Stop once healthy to avoid spam.
  // Visibility re-check: refresh once when tab becomes visible.
  useEffect(() => {
    const anyEnabled = tunnelEnabled || tsEnabled;
    if (!anyEnabled) return;
    const tunnelHealthy = !tunnelEnabled || tunnelReachable;
    const tsHealthy = !tsEnabled || tsReachable;
    const allHealthy = tunnelHealthy && tsHealthy;
    const onVisible = () => { if (!document.hidden) syncTunnelStatus(); };
    document.addEventListener("visibilitychange", onVisible);
    if (allHealthy) return () => document.removeEventListener("visibilitychange", onVisible);
    const timer = setInterval(() => { if (!document.hidden) syncTunnelStatus(); }, STATUS_POLL_FAST_MS);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [tunnelEnabled, tsEnabled, tunnelReachable, tsReachable]);

  // Browser-side periodic ping: probes tunnel/tailscale URLs directly so UI stays
  // "reachable" even when backend DNS (1.1.1.1) hiccups on *.ts.net or *.trycloudflare.com.
  // Adaptive: slow when healthy, fast when degraded; pause when tab hidden.
  useEffect(() => {
    const probeBoth = async () => {
      if (document.hidden) return;
      if (tunnelEnabled && (tunnelUrl || tunnelPublicUrl)) {
        const ok = await clientPingAny(tunnelPublicUrl, tunnelUrl);
        tunnelClientReachableRef.current = ok;
        if (ok) { tunnelMissRef.current = 0; setTunnelReachable(true); if (!tunnelEverReachableRef.current) { tunnelEverReachableRef.current = true; setTunnelEverReachable(true); } }
        else { tunnelMissRef.current += 1; if (tunnelMissRef.current >= REACHABLE_MISS_THRESHOLD) setTunnelReachable(false); }
      } else {
        tunnelClientReachableRef.current = false;
      }
      if (tsEnabled && tsUrl) {
        const ok = await clientPingUrl(tsUrl);
        tsClientReachableRef.current = ok;
        if (ok) { tsMissRef.current = 0; setTsReachable(true); if (!tsEverReachableRef.current) { tsEverReachableRef.current = true; setTsEverReachable(true); } }
        else { tsMissRef.current += 1; if (tsMissRef.current >= REACHABLE_MISS_THRESHOLD) setTsReachable(false); }
      } else {
        tsClientReachableRef.current = false;
      }
    };
    const anyEnabled = (tunnelEnabled && (tunnelUrl || tunnelPublicUrl)) || (tsEnabled && tsUrl);
    if (!anyEnabled) return;
    probeBoth();
    const tunnelHealthy = !tunnelEnabled || tunnelReachable;
    const tsHealthy = !tsEnabled || tsReachable;
    if (tunnelHealthy && tsHealthy) return;
    const id = setInterval(probeBoth, CLIENT_PING_FAST_MS);
    return () => clearInterval(id);
  }, [tunnelEnabled, tunnelUrl, tunnelPublicUrl, tsEnabled, tsUrl, tunnelReachable, tsReachable]);

  // Client-side reachable only (server no longer probes; watchdog handles backend health).
  // Miss-debounce: only flip to false after N consecutive misses.
  const updateReachable = useCallback((_unused, clientRef, missRef, setter, everRef, everSetter) => {
    const reachable = clientRef.current;
    if (reachable) {
      missRef.current = 0;
      setter(true);
      if (!everRef.current) {
        everRef.current = true;
        everSetter(true);
      }
    } else {
      missRef.current += 1;
      if (missRef.current >= REACHABLE_MISS_THRESHOLD) setter(false);
    }
  }, []);

  // Trust user intent (settingsEnabled): UI stays "enabled" while watchdog restarts process
  const syncTunnelStatus = async () => {
    try {
      const statusRes = await fetch("/api/tunnel/status", { cache: "no-store" });
      if (!statusRes.ok) return;
      const data = await statusRes.json();
      const tEnabled = data.tunnel?.settingsEnabled ?? data.tunnel?.enabled ?? false;
      const tUrl = data.tunnel?.tunnelUrl || "";
      setTunnelUrl(tUrl);
      setTunnelPublicUrl(data.tunnel?.publicUrl || "");
      setTunnelEnabled(tEnabled);
      updateReachable(null, tunnelClientReachableRef, tunnelMissRef, setTunnelReachable, tunnelEverReachableRef, setTunnelEverReachable);

      const tsEn = data.tailscale?.settingsEnabled ?? data.tailscale?.enabled ?? false;
      const tsUrlVal = data.tailscale?.tunnelUrl || "";
      setTsUrl(tsUrlVal);
      setTsEnabled(tsEn);
      updateReachable(null, tsClientReachableRef, tsMissRef, setTsReachable, tsEverReachableRef, setTsEverReachable);
    } catch { /* ignore poll errors */ }
  };

  const loadSettings = async () => {
    setTunnelChecking(true);
    try {
      const [settingsData, statusRes] = await Promise.all([
        useSettingsStore.getState().fetchSettings(),
        fetch("/api/tunnel/status", { cache: "no-store" })
      ]);
      if (settingsData) {
        setRequireApiKey(settingsData.requireApiKey || false);
        setRequireLogin(settingsData.requireLogin !== false);
        setHasPassword(settingsData.hasPassword || false);
        setTunnelDashboardAccess(settingsData.tunnelDashboardAccess || false);
      }
      if (statusRes.ok) {
        const data = await statusRes.json();
        const tEnabled = data.tunnel?.settingsEnabled ?? data.tunnel?.enabled ?? false;
        const tUrl = data.tunnel?.tunnelUrl || "";
        setTunnelUrl(tUrl);
        setTunnelPublicUrl(data.tunnel?.publicUrl || "");
        setTunnelEnabled(tEnabled);
        updateReachable(null, tunnelClientReachableRef, tunnelMissRef, setTunnelReachable, tunnelEverReachableRef, setTunnelEverReachable);

        const tsEn = data.tailscale?.settingsEnabled ?? data.tailscale?.enabled ?? false;
        const tsUrlVal = data.tailscale?.tunnelUrl || "";
        setTsUrl(tsUrlVal);
        setTsEnabled(tsEn);
        updateReachable(null, tsClientReachableRef, tsMissRef, setTsReachable, tsEverReachableRef, setTsEverReachable);
      }
    } catch (error) {
      console.log("Error loading settings:", error);
    } finally {
      setTunnelChecking(false);
    }
  };

  const handleTunnelDashboardAccess = async (value) => {
    try {
      const updated = await useSettingsStore.getState().patchSettings({ tunnelDashboardAccess: value });
      if (updated) {
        setTunnelDashboardAccess(value);
        notify.success(`Remote dashboard access ${value ? "enabled" : "disabled"}.`);
      } else notify.error("Could not update remote dashboard access. Try again.");
    } catch {
      notify.error("Could not update remote dashboard access. Try again.");
    }
  };

  const handleRequireApiKey = async (value) => {
    try {
      const updated = await useSettingsStore.getState().patchSettings({ requireApiKey: value });
      if (updated) {
        setRequireApiKey(value);
        notify.success(`API key requirement ${value ? "enabled" : "disabled"}.`);
      } else notify.error("Could not update API key requirement. Try again.");
    } catch {
      notify.error("Could not update API key requirement. Try again.");
    }
  };

  const fetchData = async () => {
    try {
      const fetchKeys = async () => {
        const res = await fetch("/api/keys");
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        return data.keys || [];
      };

      setKeysLoadError("");
      let existing;
      try {
        existing = await fetchKeys();
      } catch (error) {
        setKeysLoadError(`Could not load API keys: ${error.message}. No key was created.`);
        setKeys([]);
        return;
      }
      // Auto-provision a default key for first-time users so the endpoint works out of the box.
      if (existing.length === 0) {
        try {
          const createRes = await fetch("/api/keys", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name: "Default Key" }),
          });
          if (createRes.ok) existing = await fetchKeys();
        } catch { /* fall through to empty render */ }
      }
      setKeys(existing);
    } catch (error) {
      setKeysLoadError(`Could not load API keys: ${error.message}. No key was created.`);
      setKeys([]);
    } finally {
      setLoading(false);
    }
  };

  // u2500u2500u2500 Cloudflare Tunnel handlers
  // Ping tunnel health until reachable. Race multiple URLs (shortlink + direct) — 1 OK is enough.
  const pingTunnelHealth = async (...urls) => {
    setTunnelLoading(true);
    setTunnelProgress("Waiting for tunnel ready...");
    const targets = urls.filter(Boolean).map((u) => `${u}/api/health`);
    const start = Date.now();
    while (Date.now() - start < TUNNEL_PING_MAX_MS) {
      await new Promise((r) => setTimeout(r, TUNNEL_PING_INTERVAL_MS));
      const ok = await Promise.any(targets.map(async (h) => {
        const p = await fetch(h, { mode: "cors", cache: "no-store" });
        if (p.ok) return true;
        throw new Error("not ready");
      })).catch(() => false);
      if (ok) {
        setTunnelEnabled(true);
        setTunnelLoading(false);
        setTunnelProgress("");
        reportTunnelStatus({ type: "success", message: "Tunnel enabled" });
        return true;
      }
      // Every 5 pings (~10s), check if backend process still alive
      if ((Date.now() - start) % 10000 < TUNNEL_PING_INTERVAL_MS) {
        try {
          const statusRes = await fetch("/api/tunnel/status");
          if (statusRes.ok) {
            const status = await statusRes.json();
            if (!status.tunnel?.enabled) {
              reportTunnelStatus({ type: "error", message: "Tunnel process stopped unexpectedly." });
              setTunnelLoading(false);
              setTunnelProgress("");
              return false;
            }
          }
        } catch { /* ignore */ }
      }
    }
    reportTunnelStatus({ type: "error", message: "Tunnel created but not reachable. Please try again." });
    setTunnelLoading(false);
    setTunnelProgress("");
    return false;
  };

  const handleEnableTunnel = async () => {
    setShowEnableTunnelModal(false);
    setTunnelLoading(true);
    setTunnelStatus(null);
    setTunnelProgress("Creating tunnel...");

    // Poll download progress while enable request is pending
    let polling = true;
    const pollProgress = async () => {
      while (polling) {
        try {
          const r = await fetch("/api/tunnel/status");
          if (r.ok) {
            const s = await r.json();
            if (s.download?.downloading) {
              setTunnelProgress(`Downloading cloudflared... ${s.download.progress}%`);
            } else if (polling) {
              setTunnelProgress("Creating tunnel...");
            }
          }
        } catch { /* ignore */ }
        await new Promise((r) => setTimeout(r, 1000));
      }
    };
    pollProgress();

    try {
      const res = await fetch("/api/tunnel/enable", { method: "POST" });
      polling = false;
      const data = await res.json();
      if (!res.ok) {
        reportTunnelStatus({ type: "error", message: data.error || "Failed to enable tunnel" });
        return;
      }

      const url = data.tunnelUrl;
      if (!url) {
        reportTunnelStatus({ type: "error", message: "No tunnel URL returned" });
        return;
      }

      setTunnelUrl(url);
      setTunnelPublicUrl(data.publicUrl || "");
      await pingTunnelHealth(data.publicUrl, url);
    } catch (error) {
      reportTunnelStatus({ type: "error", message: error.message });
    } finally {
      polling = false;
      setTunnelLoading(false);
      setTunnelProgress("");
    }
  };

  const handleDisableTunnel = async () => {
    setTunnelLoading(true);
    setTunnelStatus(null);
    try {
      const res = await fetch("/api/tunnel/disable", { method: "POST" });
      const data = await res.json();
      if (res.ok) {
        setTunnelEnabled(false);
        setTunnelUrl("");
        setShowDisableTunnelModal(false);
        reportTunnelStatus({ type: "success", message: "Tunnel disabled" });
      } else {
        reportTunnelStatus({ type: "error", message: data.error || "Failed to disable tunnel" });
      }
    } catch (error) {
      reportTunnelStatus({ type: "error", message: error.message });
    } finally {
      setTunnelLoading(false);
    }
  };

  // u2500u2500u2500 Tailscale handlers
  const checkTailscaleInstalled = async () => {
    setTsInstalled(null);
    try {
      const res = await fetch("/api/tunnel/tailscale-check");
      if (res.ok) {
        const data = await res.json();
        setTsInstalled(data.installed);
        return data;
      }
    } catch { /* ignore */ }
    setTsInstalled(false);
    return { installed: false };
  };

  const handleInstallTailscale = async () => {
    setTsInstalling(true);
    setTsStatus(null);
    setTsInstallLog([]);
    try {
      const res = await fetch("/api/tunnel/tailscale-install", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sudoPassword: tsSudoPassword }),
      });
      setTsSudoPassword("");

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split("\n\n");
        buffer = parts.pop() || "";
        for (const part of parts) {
          const lines = part.split("\n");
          let event = "progress";
          let data = null;
          for (const line of lines) {
            if (line.startsWith("event: ")) event = line.slice(7).trim();
            if (line.startsWith("data: ")) {
              try { data = JSON.parse(line.slice(6)); } catch { /* skip */ }
            }
          }
          if (!data) continue;
          if (event === "progress") {
            setTsInstallLog((prev) => [...prev.slice(-50), data.message]);
          } else if (event === "done") {
            setTsInstalled(true);
            setTsInstalling(false);
            setShowTsModal(false);
            handleConnectTailscale();
            return;
          } else if (event === "error") {
            reportTsStatus({ type: "error", message: data.error || "Install failed" });
          }
        }
      }
    } catch (e) {
      reportTsStatus({ type: "error", message: e.message });
    } finally {
      setTsInstalling(false);
    }
  };

  // Ping Tailscale health until reachable
  const pingTsHealth = async (url) => {
    setTsProgress("Waiting for Tailscale ready...");
    const healthUrl = `${url}/api/health`;
    const start = Date.now();
    while (Date.now() - start < TUNNEL_PING_MAX_MS) {
      await new Promise((r) => setTimeout(r, TUNNEL_PING_INTERVAL_MS));
      try {
        const ping = await fetch(healthUrl, { mode: "no-cors", cache: "no-store" });
        if (ping.ok || ping.type === "opaque") return true;
      } catch { /* not ready yet */ }
    }
    return false;
  };

  // Show inline login button instead of auto-opening popup (browsers block popups
  // opened after async work because the user gesture is lost).
  const requestUserAuth = (url, label) => {
    setTsAuthUrl(url);
    setTsAuthLabel(label);
  };

  const clearUserAuth = () => {
    setTsAuthUrl("");
    setTsAuthLabel("");
  };

  const handleConnectTailscale = async () => {
    setShowTsModal(false);
    setTsConnecting(true);
    setTsLoading(true);
    setTsStatus(null);
    setTsProgress("Connecting...");
    clearUserAuth();
    try {
      const res = await fetch("/api/tunnel/tailscale-enable", { method: "POST" });
      const data = await res.json();

      if (res.ok && data.success) {
        setTsUrl(data.tunnelUrl || "");
        const reachable = await pingTsHealth(data.tunnelUrl);
        setTsEnabled(true);
        reportTsStatus(reachable ? { type: "success", message: "Tailscale enabled" } : { type: "warning", message: "Connected but not reachable yet." });
        return;
      }

      if (data.needsLogin && data.authUrl) {
        requestUserAuth(data.authUrl, "Open Login Page");
        setTsProgress("Login required. Click \"Open Login Page\" to continue");
        for (let i = 0; i < 40; i++) {
          await new Promise((r) => setTimeout(r, 3000));
          try {
            const r2 = await fetch("/api/tunnel/tailscale-check");
            if (r2.ok) {
              const check = await r2.json();
              if (check.loggedIn) {
                clearUserAuth();
                setTsProgress("Starting funnel...");
                const res2 = await fetch("/api/tunnel/tailscale-enable", { method: "POST" });
                const data2 = await res2.json();
                if (res2.ok && data2.success) {
                  setTsUrl(data2.tunnelUrl || "");
                  const ok2 = await pingTsHealth(data2.tunnelUrl);
                  setTsEnabled(true);
                  reportTsStatus(ok2 ? { type: "success", message: "Tailscale enabled" } : { type: "warning", message: "Connected but not reachable yet." });
                } else if (data2.funnelNotEnabled && data2.enableUrl) {
                  await pollFunnelEnable(data2.enableUrl);
                } else {
                  reportTsStatus({ type: "error", message: data2.error || "Failed to start funnel" });
                }
                return;
              }
            }
          } catch { /* retry */ }
        }
        clearUserAuth();
        reportTsStatus({ type: "error", message: "Login timed out. Please try again." });
        return;
      }

      if (data.funnelNotEnabled && data.enableUrl) {
        await pollFunnelEnable(data.enableUrl);
        return;
      }

      reportTsStatus({ type: "error", message: data.error || "Failed to connect" });
    } catch (error) {
      reportTsStatus({ type: "error", message: error.message });
    } finally {
      setTsLoading(false);
      setTsConnecting(false);
      setTsProgress("");
      clearUserAuth();
    }
  };

  const pollFunnelEnable = async (enableUrl) => {
    requestUserAuth(enableUrl, "Open Funnel Settings");
    setTsProgress("Click \"Open Funnel Settings\" to enable Funnel...");
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 3000));
      try {
        const res = await fetch("/api/tunnel/tailscale-enable", { method: "POST" });
        const data = await res.json();
        if (res.ok && data.success) {
          clearUserAuth();
          setTsUrl(data.tunnelUrl || "");
          const ok3 = await pingTsHealth(data.tunnelUrl);
          setTsEnabled(true);
          reportTsStatus(ok3 ? { type: "success", message: "Tailscale enabled" } : { type: "warning", message: "Connected but not reachable yet." });
          return;
        }
        if (data.funnelNotEnabled) continue;
        if (data.error) {
          clearUserAuth();
          reportTsStatus({ type: "error", message: data.error });
          return;
        }
      } catch { /* retry */ }
    }
    clearUserAuth();
    reportTsStatus({ type: "error", message: "Timed out waiting for Funnel to be enabled." });
  };

  const handleDisableTailscale = async () => {
    setTsLoading(true);
    setTsStatus(null);
    try {
      const res = await fetch("/api/tunnel/tailscale-disable", { method: "POST" });
      const data = await res.json();
      if (res.ok) {
        setTsEnabled(false);
        setTsUrl("");
        setShowDisableTsModal(false);
        reportTsStatus({ type: "success", message: "Tailscale disabled" });
      } else {
        reportTsStatus({ type: "error", message: data.error || "Failed to disable Tailscale" });
      }
    } catch (e) {
      reportTsStatus({ type: "error", message: e.message });
    } finally {
      setTsLoading(false);
    }
  };

  const handleOpenTsModal = async () => {
    setTsStatus(null);
    setTsInstallLog([]);
    const data = await checkTailscaleInstalled();
    if (data?.installed && data?.hasCachedPassword) {
      handleConnectTailscale();
    } else {
      setShowTsModal(true);
    }
  };

  const handleCreateKey = async () => {
    if (!newKeyName.trim()) return;

    const expiry = newKeyExpiresAt ? new Date(newKeyExpiresAt) : null;
    if (expiry && (!Number.isFinite(expiry.getTime()) || expiry.getTime() <= Date.now())) {
      notify.error("Choose an expiry in the future, or leave it blank.");
      return;
    }
    try {
      const res = await fetch("/api/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newKeyName, expiresAt: expiry ? expiry.toISOString() : null }),
      });
      const data = await res.json();

      if (res.ok) {
        setCreatedKey(data.key);
        notify.success("API key created. Copy it before closing this dialog.");
        await fetchData();
        setNewKeyName("");
        setNewKeyExpiresAt("");
        setShowAddModal(false);
      } else notify.error("Could not create API key. Check the expiry and try again.");
    } catch {
      notify.error("Could not create API key. Try again.");
    }
  };

  const handleDeleteKey = async (id) => {
    setConfirmState({
      title: "Delete API Key",
      message: "Delete this API key?",
      onConfirm: async () => {
        setConfirmState(null);
        try {
          const res = await fetch(`/api/keys/${id}`, { method: "DELETE" });
          if (res.ok) {
            setKeys(keys.filter((k) => k.id !== id));
            clearRevealedKey(id);
          }
        } catch (error) {
          console.log("Error deleting key:", error);
        }
      }
    });
  };

  const handleToggleKey = async (id, isActive) => {
    try {
      const res = await fetch(`/api/keys/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive }),
      });
      if (res.ok) {
        // Pause/resume invalidates any transient reveal for that key.
        clearRevealedKey(id);
        setKeys(prev => prev.map(k => k.id === id ? { ...k, isActive } : k));
        notify.success(`API key ${isActive ? "resumed" : "paused"}.`);
      } else notify.error("Could not update API key status. Try again.");
    } catch {
      notify.error("Could not update API key status. Try again.");
    }
  };

  const maskKey = (fullKey) => {
    if (!fullKey || fullKey.length <= 10) return fullKey || "";
    return fullKey.slice(0, 6) + "•".repeat(fullKey.length - 10) + fullKey.slice(-4);
  };

  // Client fallback only: rows prefer the server mask (key.maskedKey).
  // Raw strings never arrive via list/detail — only via the guarded reveal.
  const displayMask = (key) => key.maskedKey || maskKey(key.key);

  const [baseUrl, setBaseUrl] = useState("/v1");

  // Hydration fix: Only access window on client side
  useEffect(() => {
    if (typeof window !== "undefined") {
      setBaseUrl(`${window.location.origin}/v1`);
    }
  }, []);

  if (loading) {
    return (
      <div className="flex min-w-0 flex-col gap-8" role="status" aria-busy="true">
        <span className="sr-only">Loading endpoint configuration</span>
        <CardSkeleton />
        <CardSkeleton />
      </div>
    );
  }

  const currentEndpoint = baseUrl;

  const filteredKeys = [...keys]
    .filter((key) => key.name.toLowerCase().includes(keyQuery.toLowerCase()))
    .filter((key) => keyStatus === "all" || (keyStatus === "active" ? key.isActive !== false : key.isActive === false))
    .sort((a, b) => keySort === "created"
      ? new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      : a.name.localeCompare(b.name));

  return (
    <div className="min-w-0 max-w-full">
      <PageHeader
        title="Endpoint & API keys"
        description="Local gateway URL, exposure routes, and the named keys that reach it."
        actions={<Button icon="key" onClick={() => setShowAddModal(true)}>Create key</Button>}
      />

      <div className="flex min-w-0 flex-col gap-5">
        <div className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <section
            className="surface-panel flex min-w-0 flex-col overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-panel)]"
            aria-labelledby="local-gateway-title"
          >
            <header className="flex min-h-14 flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-4 py-3">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <h2 id="local-gateway-title" className="text-base font-semibold text-[var(--text)]">Local gateway</h2>
                <Badge variant="default" size="sm" dot>Configured</Badge>
                <span className="rounded-[var(--radius-compact)] bg-[var(--surface-muted)] px-2 py-0.5 text-micro font-medium text-[var(--text-muted)]">Host</span>
              </div>
              <CopyButton text={currentEndpoint} label="Copy local gateway URL" />
            </header>
            <div className="flex min-w-0 flex-col gap-4 px-4 py-4">
              <div className="flex min-w-0 flex-col gap-2">
                <span className="text-micro font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">Base URL</span>
                <code className="gateway-url-value code-surface block w-full rounded-[var(--radius-control)] px-3 py-3 text-[13px] leading-5">{currentEndpoint}</code>
              </div>
              <dl className="grid min-w-0 gap-x-4 gap-y-1 border-t border-[var(--border-subtle)] pt-3 text-xs sm:grid-cols-[auto_minmax(0,1fr)]">
                <dt className="text-[var(--text-muted)]">Clients</dt>
                <dd className="m-0 text-[var(--text)]">OpenAI-compatible and Anthropic-compatible SDKs and CLI tools.</dd>
                <dt className="text-[var(--text-muted)]">Scope</dt>
                <dd className="m-0 text-[var(--text)]">Requests sent to this URL resolve through your provider connections and combos.</dd>
              </dl>
            </div>
          </section>

          <section
            className="surface-panel flex min-w-0 flex-col overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-panel)]"
            aria-labelledby="security-title"
          >
            <header className="flex min-h-14 flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-4 py-3">
              <div className="min-w-0">
                <h2 id="security-title" className="text-base font-semibold text-[var(--text)]">Security</h2>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">Credential requirement and remote exposure state.</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={requireApiKey ? "success" : "warning"} size="sm" dot>API key {requireApiKey ? "required" : "not required"}</Badge>
                <Badge variant={tunnelEnabled || tsEnabled ? "info" : "default"} size="sm" dot>Remote exposure {tunnelEnabled || tsEnabled ? "on" : "off"}</Badge>
              </div>
            </header>
            <div className="flex min-w-0 flex-col gap-3 px-4 py-4">
              <dl className="grid min-w-0 grid-cols-1 gap-2 text-xs sm:grid-cols-2">
                <div className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3 py-2">
                  <dt className="text-[var(--text-muted)]">Credential gate</dt>
                  <dd className="m-0 mt-1 text-sm font-medium text-[var(--text)]">{requireApiKey ? "Key required" : "Open access"}</dd>
                </div>
                <div className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3 py-2">
                  <dt className="text-[var(--text-muted)]">Exposure</dt>
                  <dd className="m-0 mt-1 text-sm font-medium text-[var(--text)]">{tunnelEnabled || tsEnabled ? "Remote routes active" : "Local only"}</dd>
                </div>
              </dl>
              {(isLoginUnsafe || (isRemoteHost && !requireApiKey)) && (
                <SecurityWarning message={isLoginUnsafe ? unsafeReason : "Remote API access is open without a required key."} action={{ label: "Open settings", href: "/dashboard/profile" }} />
              )}
            </div>
          </section>
        </div>

        <section
          className="surface-panel min-w-0 overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-panel)]"
          aria-labelledby="endpoints-title"
        >
          <header className="flex min-h-14 flex-col gap-1 border-b border-[var(--border-subtle)] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <h2 id="endpoints-title" className="text-base font-semibold text-[var(--text)]">Remote access</h2>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">Cloudflare Tunnel and Tailscale Funnel exposure routes.</p>
            </div>
          </header>
          <div className="hidden grid-cols-[7rem_8rem_minmax(0,1fr)_7rem_minmax(9rem,auto)] border-b border-[var(--border)] bg-[var(--surface-muted)] px-4 py-2 text-xs font-semibold text-[var(--text-muted)] md:grid">
            <span>Route</span><span>Status</span><span>Base URL</span><span>Access</span><span>Actions</span>
          </div>
          <div className="divide-y divide-[var(--border-subtle)]">
            <EndpointRow label="Cloudflare" url={tunnelEnabled ? `${tunnelPublicUrl || tunnelUrl}/v1` : "Not configured"} copyId="tunnel_url" copied={copied} onCopy={copyWithFeedback} status={tunnelLoading ? tunnelProgress || "Connecting" : tunnelEnabled ? (tunnelReachable ? "Connected" : "Reconnecting") : "Off"} access={tunnelDashboardAccess ? "Dashboard and API" : "API only"} disabled={!tunnelEnabled} actions={<Button size="sm" variant="secondary" disabled={tunnelLoading} onClick={() => tunnelEnabled ? setShowDisableTunnelModal(true) : setShowEnableTunnelModal(true)}>{tunnelEnabled ? "Disable" : "Enable"}</Button>} />
            <EndpointRow label="Tailscale" url={tsEnabled ? `${tsUrl}/v1` : "Not configured"} copyId="ts_url" copied={copied} onCopy={copyWithFeedback} status={tsLoading ? tsProgress || "Connecting" : tsEnabled ? (tsReachable ? "Connected" : "Reconnecting") : "Off"} access={tunnelDashboardAccess ? "Dashboard and API" : "API only"} disabled={!tsEnabled} actions={<Button size="sm" variant="secondary" disabled={tsLoading} onClick={() => tsEnabled ? setShowDisableTsModal(true) : handleOpenTsModal()}>{tsEnabled ? "Disable" : "Enable"}</Button>} />
          </div>
          {(tunnelEnabled || tsEnabled) && (
            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--border-subtle)] bg-[var(--surface-muted)] px-4 py-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-[var(--text)]">Dashboard access</p>
                <p className="text-xs text-[var(--text-muted)]">Allow authenticated dashboard access through remote routes.</p>
              </div>
              <Toggle checked={tunnelDashboardAccess} ariaLabel="Allow dashboard access through remote routes" onChange={() => handleTunnelDashboardAccess(!tunnelDashboardAccess)} />
            </div>
          )}
          {tunnelStatus && <div className="border-t border-[var(--border-subtle)] px-4 py-3"><StatusAlert status={tunnelStatus} /></div>}
          {tsStatus && <div className="border-t border-[var(--border-subtle)] px-4 py-3"><StatusAlert status={tsStatus} /></div>}
        </section>

        <section
          id="require-api-key"
          className="surface-panel min-w-0 overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-panel)]"
          aria-labelledby="keys-title"
        >
          <header className="flex min-h-14 flex-col gap-1 border-b border-[var(--border-subtle)] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <h2 id="keys-title" className="text-base font-semibold text-[var(--text)]">API keys <span className="font-normal text-[var(--text-muted)]">({filteredKeys.length})</span></h2>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">Named credentials, scope policy, and per-key limits.</p>
            </div>
            <p className="text-xs text-[var(--text-muted)]">Secrets stay masked until you reveal one key.</p>
          </header>

          <div className="grid min-w-0 gap-2 border-b border-[var(--border-subtle)] bg-[var(--surface-muted)] p-3 md:grid-cols-[minmax(0,1fr)_auto_auto_auto] md:items-center">
            <label className="relative min-w-0">
              <Search aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-[var(--text-muted)]" />
              <span className="sr-only">Search keys</span>
              <input type="search" value={keyQuery} onChange={(event) => setKeyQuery(event.target.value)} className="min-h-11 w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] ps-9 pe-3 text-sm text-[var(--text)] placeholder:text-[var(--input-placeholder)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring-color)]" placeholder="Search keys" />
            </label>
            <label className="min-w-0">
              <span className="sr-only">Status</span>
              <select value={keyStatus} onChange={(event) => setKeyStatus(event.target.value)} className="min-h-11 w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm text-[var(--text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring-color)]">
                <option value="all">All statuses</option>
                <option value="active">Active</option>
                <option value="paused">Paused</option>
              </select>
            </label>
            <label className="min-w-0">
              <span className="sr-only">Sort keys</span>
              <select value={keySort} onChange={(event) => setKeySort(event.target.value)} className="min-h-11 w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm text-[var(--text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring-color)]">
                <option value="name">Name</option>
                <option value="created">Newest</option>
              </select>
            </label>
            <label className="flex min-h-11 items-center gap-2 px-2 text-sm text-[var(--text)]">
              <Toggle size="sm" checked={requireApiKey} ariaLabel="Require API key" onChange={() => handleRequireApiKey(!requireApiKey)} />
              Require API key
            </label>
          </div>

          {revealError && <p className="border-b border-[var(--border-subtle)] px-4 py-2 text-sm text-[var(--danger)]" role="alert">{revealError}</p>}
          {keysLoadError ? (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-3 px-4 py-6 text-sm text-[var(--danger)]">
              <span>{keysLoadError}</span>
              <button type="button" className="min-h-11 min-w-11 items-center justify-center font-semibold underline" onClick={() => { setLoading(true); fetchData(); }}>Retry</button>
            </div>
          ) : !filteredKeys.length ? (
            <div className="px-4 py-12 text-center">
              <KeyRound className="mx-auto size-7 text-[var(--text-muted)]" aria-hidden="true" />
              <p className="mt-3 font-semibold text-[var(--text)]">{keys.length ? "No keys match this search." : "No API keys yet"}</p>
              <p className="mt-1 text-sm text-[var(--text-muted)]">{keys.length ? "Clear search or change the status filter." : "Create a named key before sending requests to /v1."}</p>
              {keys.length ? (
                <button type="button" className="mt-3 inline-flex min-h-11 items-center text-sm font-medium text-[var(--accent)] hover:underline" onClick={() => { setKeyQuery(""); setKeyStatus("all"); }}>Clear search</button>
              ) : (
                <Button className="mt-4" onClick={() => setShowAddModal(true)}>Create key</Button>
              )}
            </div>
          ) : (
            <div className="endpoint-key-table-wrap w-full min-w-0 overflow-x-auto">
              <table className="endpoint-key-table w-full min-w-[52rem] border-collapse text-start text-[13px] leading-5">
                <caption className="sr-only">Key ledger</caption>
                <thead>
                  <tr className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-xs font-semibold text-[var(--text-muted)]">
                    <th scope="col" className="px-4 py-2.5 text-start font-semibold">Name</th>
                    <th scope="col" className="px-4 py-2.5 text-start font-semibold">Masked value</th>
                    <th scope="col" className="px-4 py-2.5 text-start font-semibold">Scopes</th>
                    <th scope="col" className="px-4 py-2.5 text-start font-semibold">Usage / limit</th>
                    <th scope="col" className="px-4 py-2.5 text-start font-semibold">Status</th>
                    <th scope="col" className="px-4 py-2.5 text-end font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredKeys.map((key) => {
                    const active = key.isActive !== false;
                    return (
                      <tr key={key.id} className="endpoint-key-row border-b border-[var(--border-subtle)] last:border-b-0 hover:bg-[var(--surface-hover)]">
                        <td className="endpoint-key-col-primary px-4 py-3 align-middle">
                          <p className="break-words text-sm font-medium text-[var(--text)]">{key.name}</p>
                          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                            Created <span className="font-mono">{new Date(key.createdAt).toLocaleDateString()}</span>
                          </p>
                          {key.expiresAt && Date.parse(key.expiresAt) > expiryNow && Date.parse(key.expiresAt) - expiryNow < 24 * 60 * 60 * 1000 && (
                            <span className="mt-1 inline-flex items-center rounded-[var(--radius-pill)] bg-[var(--warning-pill-bg)] px-2 py-0.5 text-xs font-semibold text-[var(--warning)]">Expires within 24h</span>
                          )}
                        </td>
                        <td className="px-4 py-3 align-middle">
                          <div className="flex min-w-0 items-center gap-1">
                            <code className="min-w-0 max-w-[16rem] flex-1 break-all font-[var(--font-data)] text-[13px] text-[var(--text-muted)]" title={displayMask(key)}>{revealedKeys[key.id] || displayMask(key)}</code>
                            <button type="button" onClick={() => revealKey(key.id)} className="grid size-11 shrink-0 place-content-center rounded-[var(--radius-control)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]" aria-label={revealedKeys[key.id] ? `Hide ${key.name} key` : `Show ${key.name} key`}>
                              {revealedKeys[key.id] ? <EyeOff size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />}
                            </button>
                            <button type="button" onClick={() => copyKeyViaReveal(key.id)} className="grid size-11 shrink-0 place-content-center rounded-[var(--radius-control)] text-[var(--accent)] hover:bg-[var(--surface-hover)]" aria-label={`Copy ${key.name} key`}>
                              {copied === key.id ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                            </button>
                          </div>
                        </td>
                        <td className="px-4 py-3 align-middle text-xs text-[var(--text-muted)]">{key.modelPolicy === "whitelist" ? `${parsePolicyCount(key.allowedModels)} allowed` : key.modelPolicy === "blacklist" ? `${parsePolicyCount(key.blockedModels)} blocked` : "All models"}</td>
                        <td className="px-4 py-3 align-middle"><span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">{formatUsageLimit(key)}</span></td>
                        <td className="px-4 py-3 align-middle">
                          <Badge variant={active ? "success" : "default"} size="sm" dot>{active ? "Active" : "Paused"}</Badge>
                        </td>
                        <td className="px-4 py-3 align-middle">
                          <div className="flex shrink-0 items-center justify-end gap-1">
                            <Toggle size="sm" checked={key.isActive ?? true} onChange={(checked) => handleToggleKey(key.id, checked)} title={key.isActive ? "Pause key" : "Resume key"} ariaLabel={`${key.isActive ? "Pause" : "Resume"} ${key.name}`} />
                            <button type="button" onClick={() => setShareKey(key)} className="grid size-11 place-content-center rounded-[var(--radius-control)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]" aria-label={`Share ${key.name}`}>
                              <Share2 size={16} aria-hidden="true" />
                            </button>
                            <button type="button" onClick={() => setManageKey(key)} className="grid size-11 place-content-center rounded-[var(--radius-control)] text-[var(--accent)] hover:bg-[var(--surface-hover)]" aria-label={`Manage ${key.name}`}>
                              <Settings size={16} aria-hidden="true" />
                            </button>
                            <button type="button" onClick={() => handleDeleteKey(key.id)} className="grid size-11 place-content-center rounded-[var(--radius-control)] text-[var(--danger)] hover:bg-[var(--danger-wash)]" aria-label={`Delete ${key.name}`}>
                              <Trash2 size={16} aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Create Key drawer */}
      <Drawer
        isOpen={showAddModal}
        title="Create API key"
        onClose={() => {
          setShowAddModal(false);
          setNewKeyName("");
          setNewKeyExpiresAt("");
        }}
      >
        <div className="flex flex-col gap-4">
          <Input
            label="Key Name"
            value={newKeyName}
            onChange={(e) => setNewKeyName(e.target.value)}
            placeholder="Production Key"
          />
          <Input
            label="Expires at (optional)"
            type="datetime-local"
            value={newKeyExpiresAt}
            onChange={(event) => setNewKeyExpiresAt(event.target.value)}
          />
          <p className="text-xs text-[var(--text-muted)]">Uses your local timezone. Leave blank for a non-expiring key.</p>
          <div className="flex flex-col-reverse gap-2 border-t border-[var(--border)] pt-4 sm:flex-row sm:justify-end">
            <Button
              onClick={() => {
                setShowAddModal(false);
                setNewKeyName("");
                setNewKeyExpiresAt("");
              }}
              variant="ghost"
            >
              Cancel
            </Button>
            <Button onClick={handleCreateKey} disabled={!newKeyName.trim()}>
              Create
            </Button>
          </div>
        </div>
      </Drawer>

      {/* Created Key Modal */}
      <Modal
        isOpen={!!createdKey}
        title="API Key Created"
        onClose={() => setCreatedKey(null)}
      >
        <div className="flex flex-col gap-4">
          <div className="rounded-[var(--radius-control)] border border-[color-mix(in_srgb,var(--warning)_35%,var(--border))] bg-[var(--warning-wash)] p-4">
            <p className="mb-1 text-sm font-semibold text-[var(--warning)]">Save this key now!</p>
            <p className="text-sm text-[var(--text)]">This is the only time you will see this key. Store it securely.</p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              value={createdKey || ""}
              readOnly
              aria-label="Created API key"
              className="min-w-0 flex-1"
              inputClassName="font-mono text-sm"
            />
            <Button
              variant="secondary"
              icon={copied === "created_key" ? "check" : "content_copy"}
              onClick={() => copyWithFeedback(createdKey, "created_key")}
            >
              {copied === "created_key" ? "Copied!" : "Copy"}
            </Button>
          </div>
          <Button onClick={() => setCreatedKey(null)} fullWidth>
            Done
          </Button>
        </div>
      </Modal>

      {/* Manage Key drawer (remount per key so form state resets) */}
      <ManageKeyModal
        key={manageKey?.id || "none"}
        apiKey={manageKey}
        onClose={() => setManageKey(null)}
        onSaved={(updated) => {
          // Sanitized shape: metadata + maskedKey, never the raw secret.
          setKeys((prev) => prev.map((k) => (k.id === updated.id ? { ...k, ...updated } : k)));
          setManageKey(null);
        }}
        onRotated={(payload) => {
          // Sanitized shape: merge rotatedMeta only; the raw string goes to
          // the one-time modal and clears on dismiss, never into list state.
          const meta = payload?.rotatedMeta || payload;
          const raw = typeof payload?.key === "string" ? payload.key : null;
          if (meta?.id) setKeys((prev) => prev.map((k) => (k.id === meta.id ? { ...k, ...meta } : k)));
          setManageKey(null);
          setRotatedKey(raw);
        }}
      />

      {/* Share Key drawer (remount per key) */}
      {shareKey ? (
        <Suspense fallback={null}>
          <ShareKeyDialog
            key={shareKey.id}
            apiKey={shareKey}
            onClose={() => setShareKey(null)}
          />
        </Suspense>
      ) : null}

      {/* Rotated Key Modal */}
      <Modal
        isOpen={!!rotatedKey}
        title="API Key Rotated"
        onClose={() => setRotatedKey(null)}
      >
        <div className="flex flex-col gap-4">
          <div className="rounded-[var(--radius-control)] border border-[color-mix(in_srgb,var(--warning)_35%,var(--border))] bg-[var(--warning-wash)] p-4">
            <p className="mb-1 text-sm font-semibold text-[var(--warning)]">Save this key now!</p>
            <p className="text-sm text-[var(--text)]">The old key string stopped working. This is the only time you will see the new one.</p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              value={rotatedKey || ""}
              readOnly
              aria-label="Rotated API key"
              className="min-w-0 flex-1"
              inputClassName="font-mono text-sm"
            />
            <Button
              variant="secondary"
              icon={copied === "rotated_key" ? "check" : "content_copy"}
              onClick={() => copyWithFeedback(rotatedKey, "rotated_key")}
            >
              {copied === "rotated_key" ? "Copied!" : "Copy"}
            </Button>
          </div>
          <Button onClick={() => setRotatedKey(null)} fullWidth>
            Done
          </Button>
        </div>
      </Modal>

      {/* Enable Tunnel Modal */}
      <Modal
        isOpen={showEnableTunnelModal}
        title="Enable Tunnel"
        onClose={() => setShowEnableTunnelModal(false)}
      >
        <div className="flex flex-col gap-4">
          <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-muted)] p-4">
            <div className="flex items-start gap-3">
              <CloudUpload size={20} className="mt-0.5 shrink-0 text-[var(--accent)]" aria-hidden="true" />
              <div>
                <p className="mb-1 text-sm font-semibold text-[var(--text)]">Cloudflare Tunnel</p>
                <p className="text-sm text-[var(--text-muted)]">
                  Expose your local KRouter9 to the internet. No port forwarding, no static IP needed. Share endpoint URL with your team or use it in Cursor, Cline, and other AI tools from anywhere.
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {TUNNEL_BENEFITS.map((benefit) => (
              <div key={benefit.title} className="flex flex-col items-center rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-3 text-center">
                <ShieldCheck size={20} className="mb-1 text-[var(--accent)]" aria-hidden="true" />
                <p className="text-xs font-semibold text-[var(--text)]">{benefit.title}</p>
                <p className="text-xs text-[var(--text-muted)]">{benefit.desc}</p>
              </div>
            ))}
          </div>

          <p className="text-xs text-[var(--text-muted)]">
            Requires outbound port 7844 (TCP/UDP). Connection may take 10-30s.
          </p>

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button onClick={() => setShowEnableTunnelModal(false)} variant="ghost">Cancel</Button>
            <Button onClick={handleEnableTunnel}>Start Tunnel</Button>
          </div>
        </div>
      </Modal>

      {/* Disable Cloudflare Tunnel Modal */}
      <Modal
        isOpen={showDisableTunnelModal}
        title="Disable Tunnel"
        onClose={() => !tunnelLoading && setShowDisableTunnelModal(false)}
      >
        <div className="flex flex-col gap-4">
          <p className="text-sm text-[var(--text-muted)]">The Cloudflare tunnel will be disconnected. Remote access via tunnel URL will stop working.</p>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button onClick={() => setShowDisableTunnelModal(false)} variant="ghost" disabled={tunnelLoading}>Cancel</Button>
            <Button onClick={handleDisableTunnel} disabled={tunnelLoading} variant="danger">
              {tunnelLoading ? "Disabling..." : "Disable"}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Tailscale Modal */}
      <Modal
        isOpen={showTsModal}
        title="Tailscale Funnel"
        onClose={() => { if (!tsInstalling) { setShowTsModal(false); setTsSudoPassword(""); setTsStatus(null); } }}
      >
        <div className="flex flex-col gap-4">
          {/* Checking state */}
          {tsInstalled === null && (
            <p className="flex items-center gap-2 text-sm text-[var(--text-muted)]">
              <LoaderCircle size={16} className="shrink-0 animate-spin" aria-hidden="true" />
              Checking...
            </p>
          )}

          {/* Not installed */}
          {tsInstalled === false && !tsInstalling && (
            <div className="flex flex-col gap-3">
              <p className="text-sm text-[var(--text-muted)]">Tailscale is not installed. Install it to enable Funnel.</p>
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Button onClick={() => setShowTsModal(false)} variant="ghost">Cancel</Button>
                <Button onClick={handleInstallTailscale}>
                  Install Tailscale
                </Button>
              </div>
            </div>
          )}

          {/* Installing with progress log */}
          {tsInstalling && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-2 text-sm text-[var(--text-muted)]">
                <LoaderCircle size={16} className="shrink-0 animate-spin" aria-hidden="true" />
                Installing Tailscale...
              </div>
              {tsInstallLog.length > 0 && (
                <div ref={tsLogRef} className="log-surface max-h-40 overflow-y-auto rounded-[var(--radius-control)] p-2 font-mono text-xs text-[var(--code-muted)]">
                  {tsInstallLog.map((line, i) => (
                    <div key={i}>{line}</div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Installed: show Connect button */}
          {tsInstalled === true && !tsInstalling && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center gap-2 text-sm text-[var(--success)]">
                <CheckCircle2 size={16} aria-hidden="true" />
                Tailscale installed
              </div>
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Button onClick={() => setShowTsModal(false)} variant="ghost">Cancel</Button>
                <Button onClick={() => handleConnectTailscale()}>
                  Connect
                </Button>
              </div>
            </div>
          )}

          {tsStatus && <StatusAlert status={tsStatus} />}
        </div>
      </Modal>

      {/* Disable Tailscale Modal */}
      <Modal
        isOpen={showDisableTsModal}
        title="Disable Tailscale"
        onClose={() => !tsLoading && setShowDisableTsModal(false)}
      >
        <div className="flex flex-col gap-4">
          <p className="text-sm text-[var(--text-muted)]">Tailscale Funnel will be stopped. Remote access via Tailscale URL will stop working.</p>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button onClick={() => setShowDisableTsModal(false)} variant="ghost" disabled={tsLoading}>Cancel</Button>
            <Button onClick={handleDisableTailscale} disabled={tsLoading} variant="danger">
              {tsLoading ? "Disabling..." : "Disable"}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Confirm Modal */}
      <ConfirmModal
        isOpen={!!confirmState}
        onClose={() => setConfirmState(null)}
        onConfirm={confirmState?.onConfirm}
        title={confirmState?.title || "Confirm"}
        message={confirmState?.message}
        variant="danger"
      />
    </div>
  );
}



function parsePolicyCount(value) {
  if (Array.isArray(value)) return value.length;
  if (!value) return 0;
  try { const parsed = JSON.parse(value); return Array.isArray(parsed) ? parsed.length : 0; } catch { return String(value).split(",").filter(Boolean).length; }
}

function formatUsageLimit(key) {
  const parts = [];
  if (Number(key.rpmLimit) > 0) parts.push(`${key.rpmLimit} RPM`);
  if (Number(key.tpmLimit) > 0) parts.push(`${key.tpmLimit} TPM`);
  if (Number(key.perHourLimit) > 0) parts.push(`${key.perHourLimit}/hr`);
  if (Number(key.perDayLimit) > 0) parts.push(`${key.perDayLimit}/day`);
  if (Number(key.concurrencyLimit) > 0) parts.push(`${key.concurrencyLimit} concurrent`);
  if (Number(key.perDayTokenLimit) > 0) parts.push(`${key.perDayTokenLimit} tokens/day`);
  if (Number(key.creditLimit) > 0) parts.push(`${key.creditLimit} credit`);
  if (Number(key.quotaLimit) > 0) parts.push(`${key.quotaLimit} tokens`);
  return parts.length ? parts.join(" · ") : "Unlimited";
}

function Modal({ isOpen, title, onClose, children }) {
  return <Dialog open={isOpen} title={title} onDismiss={onClose}>{children}</Dialog>;
}

function ConfirmModal({ isOpen, onClose, onConfirm, title, message }) {
  return <ConfirmDialog open={isOpen} onCancel={onClose} onConfirm={onConfirm} title={title} description={message} actionLabel={title || "Continue"} destructive />;
}


APIPageClient.propTypes = {
  machineId: PropTypes.string.isRequired,
};
