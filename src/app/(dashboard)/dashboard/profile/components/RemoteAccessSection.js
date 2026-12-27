"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Badge,
  Button,
  ConfirmModal,
  CopyButton,
  Icon,
  Input,
  LoadFailedState,
  Panel,
  PanelBody,
  PanelHeader,
  Skeleton,
  Toggle,
  cn,
} from "@/shared/components";
import useSettingsStore from "@/store/settingsStore";
import { useNotificationStore } from "@/store/notificationStore";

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

export default function RemoteAccessSection({ settings }) {
  const patchSettings = useSettingsStore((s) => s.patchSettings);
  const successToast = useNotificationStore((s) => s.success);

  const [tunnel, setTunnel] = useState(null);
  const [tunnelLoading, setTunnelLoading] = useState(true);
  const [tunnelError, setTunnelError] = useState("");
  const [tunnelRetrying, setTunnelRetrying] = useState(false);
  const [tunnelBusy, setTunnelBusy] = useState("");
  const [tunnelStatus, setTunnelStatus] = useState(null);

  const [requireLoginBusy, setRequireLoginBusy] = useState(false);
  const [requireStatus, setRequireStatus] = useState(null);
  const [confirmLoginOff, setConfirmLoginOff] = useState(false);

  const [proxyUrl, setProxyUrl] = useState("");
  const [noProxy, setNoProxy] = useState(settings?.outboundNoProxy || "");
  const [proxyBusy, setProxyBusy] = useState("");
  const [proxyTestBusy, setProxyTestBusy] = useState(false);
  const [proxyStatus, setProxyStatus] = useState(null);

  const fetchTunnel = useCallback(async () => {
    setTunnelError("");
    try {
      const res = await fetch("/api/tunnel/status", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      setTunnel(data);
    } catch (error) {
      setTunnel(null);
      setTunnelError(error?.message || "network error");
    } finally {
      setTunnelLoading(false);
      setTunnelRetrying(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchTunnel();
  }, [fetchTunnel]);

  const retryTunnel = () => {
    setTunnelRetrying(true);
    fetchTunnel();
  };

  const handleTunnelAction = async (action) => {
    if (tunnelBusy) return;
    setTunnelBusy(action);
    setTunnelStatus(null);
    try {
      const res = await fetch(`/api/tunnel/${action}`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Tunnel ${action} failed (HTTP ${res.status}).`);
      const message =
        action === "enable" ? "Cloudflare tunnel enabled." : "Cloudflare tunnel disabled.";
      setTunnelStatus({ tone: "success", message });
      successToast(message, "Remote access");
      await fetchTunnel();
    } catch (error) {
      setTunnelStatus({
        tone: "error",
        message: error?.message || `Tunnel ${action} failed.`,
      });
    } finally {
      setTunnelBusy("");
    }
  };

  const requireLogin = settings?.requireLogin !== false;

  const applyRequireLogin = async (next) => {
    setRequireLoginBusy(true);
    setRequireStatus(null);
    const updated = await patchSettings({ requireLogin: next });
    setRequireLoginBusy(false);
    if (!updated) {
      setRequireStatus({
        tone: "error",
        message: "Login requirement could not be changed. The previous value is still active.",
      });
      return;
    }
    const message = next ? "Login is now required." : "Login requirement turned off.";
    setRequireStatus({ tone: "success", message });
    successToast(message, "Remote access");
  };

  const handleRequireLoginToggle = (next) => {
    if (requireLoginBusy) return;
    if (!next) {
      setConfirmLoginOff(true);
      return;
    }
    applyRequireLogin(true);
  };

  const handleProxyToggle = async (value) => {
    if (proxyBusy) return;
    setProxyBusy("toggle");
    setProxyStatus(null);
    const updated = await patchSettings({ outboundProxyEnabled: value });
    setProxyBusy("");
    if (!updated) {
      setProxyStatus({
        tone: "error",
        message: `Outbound proxy could not be turned ${value ? "on" : "off"}. The previous value is still active.`,
      });
      return;
    }
    setProxyStatus({
      tone: "success",
      message: value ? "Outbound proxy enabled." : "Outbound proxy disabled.",
    });
  };

  const handleSaveProxy = async (event) => {
    event.preventDefault();
    if (proxyBusy) return;
    setProxyBusy("save");
    setProxyStatus(null);
    const updated = await patchSettings({
      outboundProxyUrl: proxyUrl.trim(),
      outboundNoProxy: noProxy.trim(),
    });
    setProxyBusy("");
    if (!updated) {
      setProxyStatus({
        tone: "error",
        message: "Outbound proxy settings could not be saved. The previous values are still active.",
      });
      return;
    }
    setProxyUrl("");
    setProxyStatus({ tone: "success", message: "Outbound proxy settings saved." });
    successToast("Outbound proxy settings saved.", "Remote access");
  };

  const handleTestProxy = async () => {
    if (proxyTestBusy) return;
    const raw = proxyUrl.trim();
    if (!raw) {
      setProxyStatus({
        tone: "error",
        message: "Enter a proxy URL to test. The saved proxy URL is not returned to the browser.",
      });
      return;
    }
    setProxyTestBusy(true);
    setProxyStatus(null);
    try {
      const res = await fetch("/api/settings/proxy-test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ proxyUrl: raw }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) {
        throw new Error(data.error || `Proxy test failed (HTTP ${res.status}).`);
      }
      setProxyStatus({
        tone: "success",
        message: `Proxy test OK (${data.status ?? "connected"}) in ${data.elapsedMs ?? "?"}ms.`,
      });
    } catch (error) {
      setProxyStatus({
        tone: "error",
        message: error?.message || "Proxy test failed.",
      });
    } finally {
      setProxyTestBusy(false);
    }
  };

  const tunnelInfo = tunnel?.tunnel || null;
  const tunnelUrl = tunnelInfo ? tunnelInfo.publicUrl || tunnelInfo.tunnelUrl || "" : "";
  const tunnelBadge = tunnelError
    ? { tone: "neutral", label: "Unavailable" }
    : !tunnelInfo
      ? { tone: "neutral", label: "Off" }
      : tunnelInfo.enabled
        ? { tone: "success", label: "Connected" }
        : tunnelInfo.settingsEnabled
          ? { tone: "warning", label: "Starting" }
          : { tone: "neutral", label: "Off" };
  const proxyEnabled = settings?.outboundProxyEnabled === true;

  return (
    <Panel id="remote-access" tabIndex={-1} className="min-w-0 scroll-mt-4">
      <PanelHeader title="Remote access & tunnel" />
      <PanelBody className="flex flex-col gap-5">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="m-0 text-sm font-semibold text-[var(--text)]">Cloudflare tunnel</h3>
              <p className="mt-1 text-sm leading-5 text-[var(--text-muted)]">
                Expose this gateway through a Cloudflare quick tunnel. Enabling can take about 8
                seconds while DNS warms up at Cloudflare.
              </p>
            </div>
            {tunnelLoading && !tunnel ? (
              <Skeleton className="h-6 w-24" />
            ) : (
              <Badge tone={tunnelBadge.tone} dot>
                {tunnelBadge.label}
              </Badge>
            )}
          </div>

          {tunnelLoading && !tunnel && !tunnelError ? (
            <Skeleton className="h-16 w-full" />
          ) : null}

          {tunnelError ? (
            <LoadFailedState
              title="Tunnel status could not be loaded"
              message={`${tunnelError} Tunnel controls stay hidden until this read succeeds.`}
              onRetry={retryTunnel}
              retrying={tunnelRetrying}
            />
          ) : null}

          {tunnelInfo ? (
            <>
              <dl className="m-0 grid gap-2 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-4">
                <dt className="m-0 text-xs font-medium text-[var(--text-muted)]">Public URL</dt>
                <dd className="m-0 min-w-0">
                  {tunnelUrl ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <code className="data-text break-all text-xs text-[var(--text)]">{tunnelUrl}</code>
                      <CopyButton value={tunnelUrl} label="Copy URL" ariaLabel="Copy tunnel URL" />
                    </div>
                  ) : (
                    <span className="text-sm text-[var(--text-muted)]">N/A</span>
                  )}
                </dd>
              </dl>

              <div className="flex flex-wrap items-center gap-2">
                {tunnelInfo.enabled ? (
                  <Button
                    variant="danger-ghost"
                    icon="stop_circle"
                    onClick={() => handleTunnelAction("disable")}
                    disabled={Boolean(tunnelBusy)}
                  >
                    {tunnelBusy === "disable" ? "Disabling..." : "Disable tunnel"}
                  </Button>
                ) : (
                  <Button
                    icon="play_circle"
                    onClick={() => handleTunnelAction("enable")}
                    disabled={Boolean(tunnelBusy)}
                  >
                    {tunnelBusy === "enable" ? "Enabling..." : "Enable tunnel"}
                  </Button>
                )}
                <Button
                  variant="secondary"
                  icon="refresh"
                  onClick={retryTunnel}
                  disabled={tunnelLoading || Boolean(tunnelBusy)}
                >
                  {tunnelRetrying ? "Checking..." : "Refresh"}
                </Button>
              </div>
            </>
          ) : null}

          <Feedback status={tunnelStatus} />
        </div>

        <div className="flex flex-col gap-3 border-t border-[var(--border-subtle)] pt-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="m-0 text-sm font-semibold text-[var(--text)]">Login requirement</h3>
              <p className="mt-1 text-sm leading-5 text-[var(--text-muted)]">
                Require a dashboard session before any dashboard or API route is reachable.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {requireLoginBusy ? (
                <span className="text-xs text-[var(--text-muted)]">Saving...</span>
              ) : null}
              <Toggle
                id="require-login-toggle"
                checked={requireLogin}
                disabled={requireLoginBusy}
                onChange={handleRequireLoginToggle}
                label="Require login"
              />
            </div>
          </div>

          {!requireLogin ? (
            <div
              role="alert"
              className="flex items-start gap-3 rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-wash)] p-3"
            >
              <Icon name="warning" size={18} className="mt-0.5 shrink-0 text-[var(--danger)]" />
              <p className="m-0 text-sm leading-5 text-[var(--text)]">
                <strong className="font-semibold">Login is off.</strong> Every /api route on this
                instance is reachable without a session. Use this only on a trusted LAN and turn
                login back on before exposing the dashboard.
              </p>
            </div>
          ) : null}

          <Feedback status={requireStatus} />
        </div>

        <div className="flex flex-col gap-3 border-t border-[var(--border-subtle)] pt-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="m-0 text-sm font-semibold text-[var(--text)]">Outbound proxy</h3>
              <p className="mt-1 text-sm leading-5 text-[var(--text-muted)]">
                Route OAuth and provider requests through an HTTP proxy.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {proxyBusy === "toggle" ? (
                <span className="text-xs text-[var(--text-muted)]">Saving...</span>
              ) : null}
              <Toggle
                id="outbound-proxy-toggle"
                checked={proxyEnabled}
                disabled={Boolean(proxyBusy)}
                onChange={handleProxyToggle}
                label="Use outbound proxy"
              />
            </div>
          </div>

          {proxyEnabled ? (
            <form onSubmit={handleSaveProxy} className="flex flex-col gap-3">
              {settings?.outboundProxyUrlMasked ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-[var(--text-muted)]">Configured proxy</span>
                  <code className="data-text break-all text-xs text-[var(--text)]">
                    {settings.outboundProxyUrlMasked}
                  </code>
                </div>
              ) : null}

              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  label="Replacement proxy URL"
                  value={proxyUrl}
                  onChange={(event) => setProxyUrl(event.target.value)}
                  placeholder="http://host:port"
                  helper={
                    settings?.hasOutboundProxyAuth
                      ? "Leave blank to keep the configured proxy URL."
                      : "Leave blank to inherit an environment proxy, when available."
                  }
                  disabled={proxyBusy === "save" || proxyTestBusy}
                />
                <Input
                  label="No proxy"
                  value={noProxy}
                  onChange={(event) => setNoProxy(event.target.value)}
                  placeholder="localhost,.internal"
                  helper="Comma-separated hostnames or domains that bypass the proxy."
                  disabled={proxyBusy === "save" || proxyTestBusy}
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button type="submit" icon="save" disabled={proxyBusy === "save" || proxyTestBusy}>
                  {proxyBusy === "save" ? "Saving..." : "Save proxy"}
                </Button>
                <Button
                  variant="secondary"
                  icon="network_check"
                  onClick={handleTestProxy}
                  disabled={proxyBusy === "save" || proxyTestBusy}
                >
                  {proxyTestBusy ? "Testing..." : "Test proxy URL"}
                </Button>
              </div>
            </form>
          ) : null}

          <Feedback status={proxyStatus} />
        </div>
      </PanelBody>

      <ConfirmModal
        open={confirmLoginOff}
        onClose={() => {
          if (!requireLoginBusy) setConfirmLoginOff(false);
        }}
        onConfirm={() => {
          setConfirmLoginOff(false);
          applyRequireLogin(false);
        }}
        title="Turn off login?"
        message="Every /api route on this instance becomes reachable without a session. Only do this on a trusted LAN, and never while the dashboard is exposed to the internet."
        confirmLabel="Turn off login"
        cancelLabel="Cancel"
        danger
        confirming={requireLoginBusy}
      />
    </Panel>
  );
}
