"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Badge,
  Button,
  ConfirmModal,
  CopyButton,
  DashboardPage,
  LoadFailedState,
  Loading,
  Modal,
  PageHeader,
  Panel,
  PanelBody,
  PanelHeader,
} from "@/shared/components";
import { useNotificationStore } from "@/store/notificationStore";
import { DEFAULT_GATEWAY_ORIGIN, getGatewayOrigin } from "@/shared/utils/gatewayOrigin";
import EndpointRow from "./components/EndpointRow";
import KeyLedger from "./components/KeyLedger";
import ManageKeyModal from "./components/ManageKeyModal";
import SecurityWarning from "./components/SecurityWarning";
import StatusAlert from "./components/StatusAlert";

const REVEAL_HIDE_MS = 15000;

const HEALTH_PILLS = {
  checking: { tone: "neutral", label: "Checking gateway" },
  healthy: { tone: "success", label: "Gateway healthy" },
  degraded: { tone: "warning", label: "Gateway degraded" },
  unreachable: { tone: "danger", label: "Gateway unreachable" },
};

function tunnelPill(tunnel) {
  if (!tunnel) return { tone: "neutral", label: "Off" };
  if (tunnel.enabled) return { tone: "success", label: "Connected" };
  if (tunnel.settingsEnabled) return { tone: "warning", label: "Starting" };
  return { tone: "neutral", label: "Off" };
}

function tailscalePill(tailscale) {
  if (!tailscale) return { tone: "neutral", label: "Off" };
  if (tailscale.enabled && tailscale.running) return { tone: "success", label: "Connected" };
  if (tailscale.settingsEnabled) return { tone: "warning", label: "Starting" };
  return { tone: "neutral", label: "Off" };
}

export default function EndpointPageClient({ machineId }) {
  const notify = useNotificationStore.getState();

  const [keys, setKeys] = useState(null);
  const [keysLoading, setKeysLoading] = useState(true);
  const [keysError, setKeysError] = useState("");
  const [keysRetrying, setKeysRetrying] = useState(false);
  const [keysRefreshing, setKeysRefreshing] = useState(false);

  const [tunnelStatus, setTunnelStatus] = useState(null);
  const [tunnelLoading, setTunnelLoading] = useState(true);
  const [tunnelStatusError, setTunnelStatusError] = useState("");
  const [tunnelRetrying, setTunnelRetrying] = useState(false);
  const [tunnelBusy, setTunnelBusy] = useState(null);
  const [tunnelActionError, setTunnelActionError] = useState("");

  const [settings, setSettings] = useState(null);
  const [settingsLoading, setSettingsLoading] = useState(true);
  const [settingsError, setSettingsError] = useState("");
  const [settingsRetrying, setSettingsRetrying] = useState(false);

  const [health, setHealth] = useState("checking");
  const [healthChecking, setHealthChecking] = useState(false);

  const [actionError, setActionError] = useState("");
  const [revealConfirm, setRevealConfirm] = useState(null);
  const [revealBusy, setRevealBusy] = useState(false);
  const [revealed, setRevealed] = useState(null);
  const [oneTimeKey, setOneTimeKey] = useState(null);
  const [manage, setManage] = useState(null);
  const [rotateTarget, setRotateTarget] = useState(null);
  const [rotateBusy, setRotateBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const [origin, setOrigin] = useState(DEFAULT_GATEWAY_ORIGIN);

  const fetchKeys = useCallback(async () => {
    const res = await fetch("/api/keys", { cache: "no-store" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Request failed with status ${res.status}`);
    return Array.isArray(data.keys) ? data.keys : [];
  }, []);

  const fetchTunnel = useCallback(async () => {
    const res = await fetch("/api/tunnel/status", { cache: "no-store" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Request failed with status ${res.status}`);
    return data;
  }, []);

  const fetchSettings = useCallback(async () => {
    const res = await fetch("/api/settings", { cache: "no-store" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Request failed with status ${res.status}`);
    return data;
  }, []);

  const runHealthCheck = useCallback(async () => {
    setHealth("checking");
    try {
      const res = await fetch("/api/health", { cache: "no-store" });
      setHealth(res.ok ? "healthy" : "degraded");
    } catch {
      setHealth("unreachable");
    }
  }, []);

  useEffect(() => {
    let alive = true;

    (async () => {
      try {
        const loaded = await fetchKeys();
        if (!alive) return;
        setKeys(loaded);
        setKeysError("");
      } catch (error) {
        if (!alive) return;
        setKeys(null);
        setKeysError(error.message || "Failed to load API keys");
      } finally {
        if (alive) setKeysLoading(false);
      }
    })();

    (async () => {
      try {
        const loaded = await fetchTunnel();
        if (!alive) return;
        setTunnelStatus(loaded);
        setTunnelStatusError("");
      } catch (error) {
        if (!alive) return;
        setTunnelStatusError(error.message || "Failed to load tunnel status");
      } finally {
        if (alive) setTunnelLoading(false);
      }
    })();

    (async () => {
      try {
        const loaded = await fetchSettings();
        if (!alive) return;
        setSettings(loaded);
        setSettingsError("");
      } catch (error) {
        if (!alive) return;
        setSettingsError(error.message || "Failed to load settings");
      } finally {
        if (alive) setSettingsLoading(false);
      }
    })();

    (async () => {
      try {
        const res = await fetch("/api/health", { cache: "no-store" });
        if (alive) setHealth(res.ok ? "healthy" : "degraded");
      } catch {
        if (alive) setHealth("unreachable");
      }
    })();

    return () => {
      alive = false;
    };
  }, [fetchKeys, fetchTunnel, fetchSettings]);

  useEffect(() => {
    const syncOrigin = () => setOrigin(getGatewayOrigin());
    const timer = setTimeout(syncOrigin, 0);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!revealed) return undefined;
    const timer = setTimeout(() => setRevealed(null), REVEAL_HIDE_MS);
    return () => clearTimeout(timer);
  }, [revealed]);

  const gatewayUrl = useMemo(() => `${origin.replace(/\/+$/, "")}/v1`, [origin]);

  const refreshKeys = useCallback(async () => {
    try {
      const loaded = await fetchKeys();
      setKeys(loaded);
      setKeysError("");
    } catch (error) {
      setKeys(null);
      setKeysError(error.message || "Failed to refresh API keys");
    }
  }, [fetchKeys]);

  const handleRefreshKeys = async () => {
    setKeysRefreshing(true);
    await refreshKeys();
    setKeysRefreshing(false);
  };

  const retryKeys = async () => {
    setKeysRetrying(true);
    setKeysLoading(true);
    setKeysError("");
    try {
      const loaded = await fetchKeys();
      setKeys(loaded);
    } catch (error) {
      setKeys(null);
      setKeysError(error.message || "Failed to load API keys");
    } finally {
      setKeysLoading(false);
      setKeysRetrying(false);
    }
  };

  const retryTunnel = async () => {
    setTunnelRetrying(true);
    setTunnelStatusError("");
    try {
      const loaded = await fetchTunnel();
      setTunnelStatus(loaded);
    } catch (error) {
      setTunnelStatusError(error.message || "Failed to load tunnel status");
    } finally {
      setTunnelRetrying(false);
    }
  };

  const retrySettings = async () => {
    setSettingsRetrying(true);
    setSettingsError("");
    try {
      const loaded = await fetchSettings();
      setSettings(loaded);
    } catch (error) {
      setSettingsError(error.message || "Failed to load settings");
    } finally {
      setSettingsRetrying(false);
    }
  };

  const handleHealthRetry = async () => {
    if (healthChecking) return;
    setHealthChecking(true);
    await runHealthCheck();
    setHealthChecking(false);
  };

  // Guarded reveal: raw key only comes from the confirmed, rate-limited, no-store endpoint.
  const handleConfirmReveal = async () => {
    const target = revealConfirm;
    if (!target) return;
    setRevealBusy(true);
    setActionError("");
    try {
      const res = await fetch(`/api/keys/${encodeURIComponent(target.id)}/reveal?confirm=true`, {
        cache: "no-store",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const message = res.status === 429
          ? (data.error || "Too many reveal requests. Try again shortly.")
          : res.status === 404
            ? "Key not found."
            : (data.error || "Could not reveal API key.");
        setActionError(message);
        notify.error(message);
        setRevealConfirm(null);
        return;
      }
      if (typeof data.key !== "string" || !data.key) {
        const message = "Reveal returned no key value.";
        setActionError(message);
        notify.error(message);
        setRevealConfirm(null);
        return;
      }
      setRevealConfirm(null);
      setRevealed({ key: target, secret: data.key });
      notify.success("API key revealed. It hides after 15 seconds.");
    } catch {
      const message = "Could not reveal API key. Check the gateway and try again.";
      setActionError(message);
      notify.error(message);
      setRevealConfirm(null);
    } finally {
      setRevealBusy(false);
    }
  };

  const handleRotate = async () => {
    const target = rotateTarget;
    if (!target) return;
    setRotateBusy(true);
    setActionError("");
    try {
      const res = await fetch(`/api/keys/${encodeURIComponent(target.id)}/rotate`, {
        method: "POST",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not rotate the API key.");
      if (typeof data.key !== "string" || !data.key) {
        throw new Error("The key was rotated, but the server returned no new value. Reveal the key to read it.");
      }
      setRotateTarget(null);
      if (revealed?.key?.id === target.id) setRevealed(null);
      setOneTimeKey({
        title: "API key rotated",
        name: target.name || "API key",
        secret: data.key,
        note: "The previous value stopped working immediately. Copy the new key now; it is shown once.",
      });
      notify.success("API key rotated. Copy the new key now.");
      await refreshKeys();
    } catch (error) {
      setActionError(error.message || "Could not rotate the API key.");
      setRotateTarget(null);
      notify.error(error.message || "Could not rotate the API key.");
    } finally {
      setRotateBusy(false);
    }
  };

  const handleDelete = async () => {
    const target = deleteTarget;
    if (!target) return;
    setDeleteBusy(true);
    setActionError("");
    try {
      const res = await fetch(`/api/keys/${encodeURIComponent(target.id)}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not delete the API key.");
      setDeleteTarget(null);
      if (revealed?.key?.id === target.id) setRevealed(null);
      setKeys((prev) => (Array.isArray(prev) ? prev.filter((item) => item.id !== target.id) : prev));
      notify.success(`API key "${target.name || target.id}" deleted.`);
    } catch (error) {
      setDeleteTarget(null);
      setActionError(error.message || "Could not delete the API key.");
      notify.error(error.message || "Could not delete the API key.");
    } finally {
      setDeleteBusy(false);
    }
  };

  const handleCreated = async (created) => {
    setManage(null);
    setOneTimeKey({
      title: "API key created",
      name: created.name,
      secret: created.key,
      note: "Copy this key now. It is shown once here; later reads go through the confirmed Reveal action.",
    });
    notify.success(`API key "${created.name}" created. Copy it now.`);
    await refreshKeys();
  };

  const handleSaved = async (updated) => {
    setManage(null);
    if (updated && updated.id) {
      setKeys((prev) =>
        Array.isArray(prev) ? prev.map((item) => (item.id === updated.id ? { ...item, ...updated } : item)) : prev
      );
      if (revealed?.key?.id === updated.id && updated.isActive === false) setRevealed(null);
    }
    notify.success("API key saved.");
    await refreshKeys();
  };

  const handleTunnelAction = async (action) => {
    setTunnelBusy(action);
    setTunnelActionError("");
    try {
      const res = await fetch(`/api/tunnel/${action}`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Tunnel ${action} failed.`);
      notify.success(action === "enable" ? "Cloudflare tunnel enabled." : "Cloudflare tunnel disabled.");
      try {
        const loaded = await fetchTunnel();
        setTunnelStatus(loaded);
        setTunnelStatusError("");
      } catch (error) {
        setTunnelStatusError(error.message || "Could not refresh tunnel status.");
      }
    } catch (error) {
      setTunnelActionError(error.message || `Tunnel ${action} failed.`);
      notify.error(error.message || `Tunnel ${action} failed.`);
    } finally {
      setTunnelBusy(null);
    }
  };

  const tunnel = tunnelStatus?.tunnel || null;
  const tailscale = tunnelStatus?.tailscale || null;
  const tunnelUrl = tunnel ? `${tunnel.publicUrl || tunnel.tunnelUrl || ""}` : "";
  const tailscaleUrl = tailscale?.tunnelUrl ? `${tailscale.tunnelUrl}` : "";
  const tunnelBlockedBySecurity = Boolean(
    settings && (settings.requireLogin === false || !settings.hasPassword)
  );

  const healthPill = HEALTH_PILLS[health] || HEALTH_PILLS.checking;

  return (
    <DashboardPage>
      <PageHeader
        eyebrow="Operate"
        title="Endpoint & API keys"
        description="One gateway URL for every client. Copy the endpoint, manage keys, and control remote access."
        actions={
          <Button icon="add" onClick={() => setManage({ mode: "create" })}>
            Create key
          </Button>
        }
      />

      <div className="flex min-w-0 flex-col gap-5">
        <div className="grid min-w-0 gap-5 lg:grid-cols-2">
          <Panel className="min-w-0 overflow-hidden">
            <PanelHeader title="Local gateway" />
            <PanelBody className="flex min-w-0 flex-col gap-4">
              <EndpointRow
                label="OpenAI and Anthropic compatible URL"
                url={gatewayUrl}
                copyAriaLabel="Copy local gateway URL"
                helper="Point clients at this URL and send a key from the ledger below as a bearer token."
              />
              <dl className="m-0 flex min-w-0 flex-col gap-1 border-t border-[var(--border-subtle)] pt-3">
                <dt className="text-micro font-medium uppercase tracking-[0.04em] text-[var(--text-muted)]">
                  Machine ID
                </dt>
                <dd className="data-text m-0 truncate text-[13px] text-[var(--text)]" title={machineId || undefined}>
                  {machineId || "N/A"}
                </dd>
              </dl>
            </PanelBody>
          </Panel>

          <Panel className="min-w-0 overflow-hidden">
            <PanelHeader
              title="Health and security"
              actions={
                health !== "healthy" ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    icon="refresh"
                    onClick={handleHealthRetry}
                    disabled={healthChecking || health === "checking"}
                  >
                    {healthChecking ? "Checking..." : "Retry health"}
                  </Button>
                ) : null
              }
            />
            <PanelBody className="flex min-w-0 flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-medium text-[var(--text)]">Gateway health</span>
                <Badge tone={healthPill.tone} dot>{healthPill.label}</Badge>
              </div>
              {settings ? (
                <dl className="grid min-w-0 grid-cols-1 gap-2 text-xs sm:grid-cols-2">
                  <div className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3 py-2">
                    <dt className="text-[var(--text-muted)]">Credential gate</dt>
                    <dd className="m-0 mt-1 text-sm font-medium text-[var(--text)]">
                      {settings.requireApiKey ? "Key required" : "Open access"}
                    </dd>
                  </div>
                  <div className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3 py-2">
                    <dt className="text-[var(--text-muted)]">Exposure</dt>
                    <dd className="m-0 mt-1 text-sm font-medium text-[var(--text)]">
                      {tunnel?.enabled || tailscale?.enabled ? "Remote routes active" : "Local only"}
                    </dd>
                  </div>
                </dl>
              ) : null}
              <SecurityWarning
                settings={settings}
                loading={settingsLoading}
                error={settingsError}
                onRetry={retrySettings}
                retrying={settingsRetrying}
              />
            </PanelBody>
          </Panel>
        </div>

        <Panel className="min-w-0 overflow-hidden">
          <PanelHeader title="Remote access" />
          <PanelBody className="flex min-w-0 flex-col gap-3">
            {tunnelActionError ? (
              <StatusAlert tone="error" onDismiss={() => setTunnelActionError("")}>
                {tunnelActionError}
              </StatusAlert>
            ) : null}
            {tunnelLoading ? (
              <Loading label="Loading remote access status" rows={2} />
            ) : tunnelStatusError ? (
              <LoadFailedState
                title="Could not load remote access status"
                message={`${tunnelStatusError} Remote access controls stay hidden until this read succeeds.`}
                onRetry={retryTunnel}
                retrying={tunnelRetrying}
              />
            ) : (
              <div className="flex min-w-0 flex-col divide-y divide-[var(--border-subtle)]">
                <EndpointRow
                  label="Cloudflare tunnel"
                  url={tunnel?.enabled ? `${tunnelUrl}/v1` : ""}
                  configured={Boolean(tunnel?.enabled && tunnelUrl)}
                  status={tunnelBusy === "enable"
                    ? { tone: "warning", label: "Enabling..." }
                    : tunnelBusy === "disable"
                      ? { tone: "warning", label: "Disabling..." }
                      : tunnelPill(tunnel)}
                  copyAriaLabel="Copy Cloudflare tunnel URL"
                  helper={tunnelBlockedBySecurity
                    ? "Enable login and set a dashboard password in Settings before exposing this gateway."
                    : "Routes public traffic to this local gateway through a managed tunnel."}
                  actions={
                    <Button
                      size="sm"
                      variant="secondary"
                      icon={tunnel?.settingsEnabled ? "link_off" : "public"}
                      onClick={() => handleTunnelAction(tunnel?.settingsEnabled ? "disable" : "enable")}
                      disabled={tunnelBusy !== null || (!tunnel?.settingsEnabled && tunnelBlockedBySecurity)}
                    >
                      {tunnelBusy === "enable"
                        ? "Enabling..."
                        : tunnelBusy === "disable"
                          ? "Disabling..."
                          : tunnel?.settingsEnabled
                            ? "Disable"
                            : "Enable"}
                    </Button>
                  }
                />
                <EndpointRow
                  label="Tailscale funnel"
                  url={tailscale?.enabled ? `${tailscaleUrl}/v1` : ""}
                  configured={Boolean(tailscale?.enabled && tailscaleUrl)}
                  status={tailscalePill(tailscale)}
                  helper="Tailscale exposure is configured from the gateway host."
                />
              </div>
            )}
          </PanelBody>
        </Panel>

        <Panel className="min-w-0 overflow-hidden">
          <PanelHeader
            title="API keys"
            count={Array.isArray(keys) ? keys.length : undefined}
            actions={
              <Button
                size="sm"
                variant="secondary"
                icon="refresh"
                onClick={handleRefreshKeys}
                disabled={keysLoading || keysRefreshing}
              >
                {keysRefreshing ? "Refreshing..." : "Refresh"}
              </Button>
            }
          />
          <PanelBody className="flex min-w-0 flex-col gap-3">
            {actionError ? (
              <StatusAlert tone="error" onDismiss={() => setActionError("")}>
                {actionError}
              </StatusAlert>
            ) : null}
            <KeyLedger
              keys={keys}
              loading={keysLoading}
              error={keysError}
              retrying={keysRetrying}
              onRetry={retryKeys}
              onCreate={() => setManage({ mode: "create" })}
              onReveal={(key) => {
                setActionError("");
                setRevealConfirm(key);
              }}
              onEdit={(key) => {
                setActionError("");
                setManage({ mode: "edit", key });
              }}
              onRotate={(key) => {
                setActionError("");
                setRotateTarget(key);
              }}
              onDelete={(key) => {
                setActionError("");
                setDeleteTarget(key);
              }}
            />
          </PanelBody>
        </Panel>
      </div>

      {manage ? (
        <ManageKeyModal
          key={manage.mode === "edit" ? manage.key.id : "create"}
          mode={manage.mode}
          apiKey={manage.mode === "edit" ? manage.key : null}
          onClose={() => setManage(null)}
          onCreated={handleCreated}
          onSave={handleSaved}
        />
      ) : null}

      <ConfirmModal
        open={Boolean(revealConfirm)}
        onClose={() => !revealBusy && setRevealConfirm(null)}
        onConfirm={handleConfirmReveal}
        title="Reveal API key"
        message={
          revealConfirm
            ? `Show the raw value for "${revealConfirm.name || "this key"}"? The value stays visible for 15 seconds. Reveal requests are rate-limited.`
            : ""
        }
        confirmLabel="Reveal key"
        cancelLabel="Cancel"
        confirming={revealBusy}
      />

      <ConfirmModal
        open={Boolean(rotateTarget)}
        onClose={() => !rotateBusy && setRotateTarget(null)}
        onConfirm={handleRotate}
        title="Rotate API key"
        message={
          rotateTarget
            ? `Rotate "${rotateTarget.name || "this key"}"? The current key stops working immediately and a new value is shown once.`
            : ""
        }
        confirmLabel="Rotate key"
        cancelLabel="Cancel"
        danger
        confirming={rotateBusy}
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => !deleteBusy && setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete API key"
        message={
          deleteTarget
            ? `Delete "${deleteTarget.name || "this key"}"? Requests using this key will be rejected and this cannot be undone.`
            : ""
        }
        confirmLabel="Delete key"
        cancelLabel="Cancel"
        danger
        confirming={deleteBusy}
      />

      <Modal
        open={Boolean(revealed)}
        onClose={() => setRevealed(null)}
        title="API key revealed"
        width="md"
        footer={
          <Button variant="secondary" onClick={() => setRevealed(null)}>
            Hide now
          </Button>
        }
      >
        {revealed ? (
          <div className="flex min-w-0 flex-col gap-3">
            <p className="m-0 text-sm leading-5 text-[var(--text-muted)]">
              Raw value for <strong className="text-[var(--text)]">{revealed.key.name || "this key"}</strong>.
              It hides automatically after 15 seconds.
            </p>
            <div className="code-surface flex min-w-0 flex-col gap-2 rounded-[var(--radius-control)] p-3">
              <div className="flex items-center justify-end">
                <CopyButton
                  value={revealed.secret}
                  label="Copy key"
                  ariaLabel={`Copy API key for ${revealed.key.name || "this key"}`}
                />
              </div>
              <code className="data-text break-all text-[13px] leading-5 text-[var(--code-fg)]">
                {revealed.secret}
              </code>
            </div>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={Boolean(oneTimeKey)}
        onClose={() => setOneTimeKey(null)}
        title={oneTimeKey?.title || "API key"}
        width="md"
        footer={
          <Button onClick={() => setOneTimeKey(null)}>
            Close
          </Button>
        }
      >
        {oneTimeKey ? (
          <div className="flex min-w-0 flex-col gap-3">
            <p className="m-0 text-sm leading-5 text-[var(--text-muted)]">
              {oneTimeKey.name ? <strong className="text-[var(--text)]">{oneTimeKey.name}: </strong> : null}
              {oneTimeKey.note}
            </p>
            <div className="code-surface flex min-w-0 flex-col gap-2 rounded-[var(--radius-control)] p-3">
              <div className="flex items-center justify-end">
                <CopyButton
                  value={oneTimeKey.secret}
                  label="Copy key"
                  ariaLabel={`Copy new API key for ${oneTimeKey.name || "this key"}`}
                />
              </div>
              <code className="data-text break-all text-[13px] leading-5 text-[var(--code-fg)]">
                {oneTimeKey.secret}
              </code>
            </div>
          </div>
        ) : null}
      </Modal>
    </DashboardPage>
  );
}
