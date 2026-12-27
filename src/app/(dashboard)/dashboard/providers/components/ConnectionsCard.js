"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { getStatusVariant as getConnectionStatusVariant } from "@/shared/utils/connectionStatus";
import { displayConnectionError } from "@/shared/utils/errorClass";
import PropTypes from "prop-types";
import { Card, Badge, Button, Input, Modal, Select, Toggle, EditConnectionModal, ConfirmModal } from "@/shared/components";
import Icon from "@/shared/components/Icon";

// ── CooldownTimer ──────────────────────────────────────────────
function CooldownTimer({ until }) {
  const [remaining, setRemaining] = useState("");

  useEffect(() => {
    const update = () => {
      const diff = new Date(until).getTime() - Date.now();
      if (diff <= 0) { setRemaining(""); return; }
      const s = Math.floor(diff / 1000);
      if (s < 60) setRemaining(`${s}s`);
      else if (s < 3600) setRemaining(`${Math.floor(s / 60)}m ${s % 60}s`);
      else setRemaining(`${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`);
    };
    update();
    const t = setInterval(update, 1000);
    return () => clearInterval(t);
  }, [until]);

  if (!remaining) return null;
  return <span className="font-mono text-xs tabular-nums text-[var(--warning)]">{remaining}</span>;
}

CooldownTimer.propTypes = { until: PropTypes.string.isRequired };

// ── ConnectionRow ──────────────────────────────────────────────
function ConnectionRow({ connection, proxyPools, isOAuth, isFirst, isLast, onMoveUp, onMoveDown, onToggleActive, onUpdateProxy, onEdit, onDelete }) {
  const [showProxyDropdown, setShowProxyDropdown] = useState(false);
  const [updatingProxy, setUpdatingProxy] = useState(false);
  const [isCooldown, setIsCooldown] = useState(false);
  const proxyDropdownRef = useRef(null);

  const proxyPoolMap = new Map((proxyPools || []).map((p) => [p.id, p]));
  const boundProxyPoolId = connection.providerSpecificData?.proxyPoolId || null;
  const boundProxyPool = boundProxyPoolId ? proxyPoolMap.get(boundProxyPoolId) : null;
  const hasLegacyProxy = connection.providerSpecificData?.connectionProxyEnabled === true && (!!connection.providerSpecificData?.connectionProxyUrl || !!connection.providerSpecificData?.connectionProxyUrlMasked);
  const hasAnyProxy = !!boundProxyPoolId || hasLegacyProxy;

  const proxyDisplayText = boundProxyPool
    ? `Pool: ${boundProxyPool.name}`
    : boundProxyPoolId ? `Pool: ${boundProxyPoolId} (inactive/missing)`
    : hasLegacyProxy ? "Legacy proxy (credentials hidden)" : "";

  let maskedProxyUrl = "";
  // Server-masked fields only — never render a raw proxy URL (see proxyMask.js).
  const rawProxyUrl = boundProxyPool?.proxyUrlMasked
    || connection.providerSpecificData?.connectionProxyUrlMasked;
  if (rawProxyUrl) {
    try {
      const p = new URL(rawProxyUrl);
      maskedProxyUrl = `${p.protocol}//${p.hostname}${p.port ? `:${p.port}` : ""}`;
    } catch { maskedProxyUrl = rawProxyUrl; }
  }

  const noProxyText = boundProxyPool?.noProxy || connection.providerSpecificData?.connectionNoProxy || "";
  const proxyBadgeVariant = boundProxyPool?.isActive === true ? "success" : (boundProxyPoolId || hasLegacyProxy) ? "error" : "default";

  const modelLockUntil = Object.entries(connection)
    .filter(([k]) => k.startsWith("modelLock_"))
    .map(([, v]) => v).filter(Boolean).sort()[0] || null;

  useEffect(() => {
    const check = () => {
      const until = Object.entries(connection)
        .filter(([k]) => k.startsWith("modelLock_"))
        .map(([, v]) => v).filter(v => v && new Date(v).getTime() > Date.now()).sort()[0] || null;
      setIsCooldown(!!until);
    };
    check();
    const t = modelLockUntil ? setInterval(check, 1000) : null;
    return () => { if (t) clearInterval(t); };
  }, [modelLockUntil]);

  useEffect(() => {
    if (!showProxyDropdown) return;
    const handler = (e) => {
      if (proxyDropdownRef.current && !proxyDropdownRef.current.contains(e.target))
        setShowProxyDropdown(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [showProxyDropdown]);

  const effectiveStatus = connection.testStatus === "unavailable" && !isCooldown ? "active" : connection.testStatus;

  const getStatusVariant = () => getConnectionStatusVariant(connection.isActive, effectiveStatus);

  const displayName = isOAuth
    ? connection.name || connection.email || connection.displayName || "OAuth Account"
    : connection.name;

  const handleSelectProxy = async (poolId) => {
    setUpdatingProxy(true);
    try { await onUpdateProxy(poolId === "__none__" ? null : poolId); }
    finally { setUpdatingProxy(false); setShowProxyDropdown(false); }
  };

  return (
    <div className={`group flex flex-col gap-3 rounded-[var(--radius-control)] p-2 transition-colors sm:flex-row sm:items-center sm:justify-between ${connection.isActive === false ? "bg-[var(--surface-muted)]" : "hover:bg-[var(--surface-hover)]"}`}>
      <div className="flex w-full min-w-0 flex-1 items-start gap-3 sm:items-center">
        <div className="flex flex-col">
          <button onClick={onMoveUp} disabled={isFirst} aria-label={`Move ${displayName} up`} className={`inline-flex size-11 items-center justify-center rounded-[var(--radius-control)] ${isFirst ? "cursor-not-allowed text-[var(--text-muted)] opacity-50" : "text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--accent)]"}`}>
            <Icon name="arrow_upward" size={14} />
          </button>
          <button onClick={onMoveDown} disabled={isLast} aria-label={`Move ${displayName} down`} className={`inline-flex size-11 items-center justify-center rounded-[var(--radius-control)] ${isLast ? "cursor-not-allowed text-[var(--text-muted)] opacity-50" : "text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--accent)]"}`}>
            <Icon name="arrow_downward" size={14} />
          </button>
        </div>
        <Icon name={isOAuth ? "lock" : "key"} size={16} className="text-[var(--text-muted)]" />
        <div className="flex-1 min-w-0">
          <p className="truncate text-sm font-medium text-[var(--text)]">{displayName}</p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <Badge variant={getStatusVariant()} size="sm" dot>
              {connection.isActive === false ? "disabled" : (effectiveStatus || "Unknown")}
            </Badge>
            {hasAnyProxy && <Badge variant={proxyBadgeVariant} size="sm">Proxy</Badge>}
            {isCooldown && connection.isActive !== false && <CooldownTimer until={modelLockUntil} />}
            {displayConnectionError(connection) && connection.isActive !== false && (
              <span className="max-w-[300px] truncate text-xs text-[var(--danger)]" title={displayConnectionError(connection)}>{displayConnectionError(connection)}</span>
            )}
            <span className="text-xs text-[var(--text-muted)]">#{connection.priority > 0 ? connection.priority : "-"}</span>
          </div>
          {hasAnyProxy && (
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <span className="max-w-[420px] truncate text-micro text-[var(--text-muted)]" title={proxyDisplayText}>{proxyDisplayText}</span>
              {maskedProxyUrl && <code className="rounded-[var(--radius-compact)] bg-[var(--surface-muted)] px-1 py-0.5 font-mono text-micro text-[var(--text-muted)]">{maskedProxyUrl}</code>}
              {noProxyText && <span className="max-w-[320px] truncate text-micro text-[var(--text-muted)]" title={noProxyText}>no_proxy: {noProxyText}</span>}
            </div>
          )}
        </div>
      </div>
      <div className="flex w-full flex-wrap items-center justify-between gap-2 sm:w-auto sm:justify-end">
        <div className="flex flex-wrap gap-1">
          {(proxyPools || []).length > 0 && (
            <div className="relative" ref={proxyDropdownRef}>
              <button
                onClick={() => setShowProxyDropdown((v) => !v)}
                aria-expanded={showProxyDropdown}
                aria-controls={`proxy-pool-menu-${connection.id}`}
                className={`flex min-h-11 min-w-11 flex-col items-center justify-center rounded-[var(--radius-control)] px-2 py-1 transition-colors hover:bg-[var(--surface-muted)] ${hasAnyProxy ? "text-[var(--accent)]" : "text-[var(--text-muted)] hover:text-[var(--accent)]"}`}
                disabled={updatingProxy}
              >
                <Icon name={updatingProxy ? "progress_activity" : "lan"} size={18} className={updatingProxy ? "motion-safe:animate-spin" : ""} />
                <span className="text-micro leading-tight">Proxy</span>
              </button>
              {showProxyDropdown && (
                <div id={`proxy-pool-menu-${connection.id}`} className="absolute end-0 top-full z-[var(--z-popover)] mt-1 min-w-[160px] overflow-hidden rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface-raised)] py-1 shadow-[var(--shadow-menu)]">
                  <button onClick={() => handleSelectProxy("__none__")} className={`flex min-h-11 w-full items-center px-3 py-1.5 text-left text-sm hover:bg-[var(--surface-hover)] ${!boundProxyPoolId ? "font-medium text-[var(--accent)]" : "text-[var(--text)]"}`}>None</button>
                  {(proxyPools || []).map((pool) => (
                    <button key={pool.id} onClick={() => handleSelectProxy(pool.id)} className={`flex min-h-11 w-full items-center px-3 py-1.5 text-left text-sm hover:bg-[var(--surface-hover)] ${boundProxyPoolId === pool.id ? "font-medium text-[var(--accent)]" : "text-[var(--text)]"}`}>{pool.name}</button>
                  ))}
                </div>
              )}
            </div>
          )}
          <button onClick={onEdit} className="flex min-h-11 min-w-11 flex-col items-center justify-center rounded-[var(--radius-control)] px-2 py-1 text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--accent)]">
            <Icon name="edit" size={18} />
            <span className="text-micro leading-tight">Edit</span>
          </button>
          <button onClick={onDelete} className="flex min-h-11 min-w-11 flex-col items-center justify-center rounded-[var(--radius-control)] px-2 py-1 text-[var(--danger)] transition-colors hover:bg-[var(--danger-pill-bg)]">
            <Icon name="delete" size={18} />
            <span className="text-micro leading-tight">Delete</span>
          </button>
        </div>
        <Toggle size="sm" checked={connection.isActive ?? true} onChange={onToggleActive} title={(connection.isActive ?? true) ? "Disable" : "Enable"} />
      </div>
    </div>
  );
}

ConnectionRow.propTypes = {
  connection: PropTypes.shape({
    id: PropTypes.string,
    name: PropTypes.string,
    email: PropTypes.string,
    displayName: PropTypes.string,
    testStatus: PropTypes.string,
    isActive: PropTypes.bool,
    lastError: PropTypes.string,
    priority: PropTypes.number,
  }).isRequired,
  proxyPools: PropTypes.array,
  isOAuth: PropTypes.bool.isRequired,
  isFirst: PropTypes.bool.isRequired,
  isLast: PropTypes.bool.isRequired,
  onMoveUp: PropTypes.func.isRequired,
  onMoveDown: PropTypes.func.isRequired,
  onToggleActive: PropTypes.func.isRequired,
  onUpdateProxy: PropTypes.func,
  onEdit: PropTypes.func.isRequired,
  onDelete: PropTypes.func.isRequired,
};

// ── AddApiKeyModal ─────────────────────────────────────────────
function AddApiKeyModal({ isOpen, provider, providerName, proxyPools, onSave, onClose }) {
  const NONE = "__none__";
  const [formData, setFormData] = useState({ name: "", apiKey: "", priority: 1, proxyPoolId: NONE });
  const [validating, setValidating] = useState(false);
  const [validationResult, setValidationResult] = useState(null);
  const [saving, setSaving] = useState(false);

  const handleValidate = async () => {
    setValidating(true);
    try {
      const res = await fetch("/api/providers/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider, apiKey: formData.apiKey }),
      });
      const data = await res.json();
      setValidationResult(data.valid ? "success" : "failed");
    } catch { setValidationResult("failed"); }
    finally { setValidating(false); }
  };

  const handleSubmit = async () => {
    if (!provider || !formData.apiKey) return;
    setSaving(true);
    try {
      let isValid = false;
      try {
        setValidating(true); setValidationResult(null);
        const res = await fetch("/api/providers/validate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ provider, apiKey: formData.apiKey }),
        });
        const data = await res.json();
        isValid = !!data.valid;
        setValidationResult(isValid ? "success" : "failed");
      } catch { setValidationResult("failed"); }
      finally { setValidating(false); }
      await onSave({
        name: formData.name,
        apiKey: formData.apiKey,
        priority: formData.priority,
        proxyPoolId: formData.proxyPoolId === NONE ? null : formData.proxyPoolId,
        testStatus: isValid ? "active" : "unknown",
      });
    } finally { setSaving(false); }
  };

  if (!provider) return null;

  return (
    <Modal isOpen={isOpen} title={`Add ${providerName || provider} API Key`} onClose={onClose}>
      <div className="flex flex-col gap-4">
        <Input
          label="Name"
          value={formData.name}
          onChange={(e) => setFormData({ ...formData, name: e.target.value })}
          placeholder="Production Key"
        />
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <Input
            className="flex-1"
            label="API Key"
            type="password"
            value={formData.apiKey}
            onChange={(e) => setFormData({ ...formData, apiKey: e.target.value })}
          />
          <Button onClick={handleValidate} disabled={!formData.apiKey || validating || saving} variant="secondary">
            {validating ? "Checking..." : "Check"}
          </Button>
        </div>
        {validationResult && (
          <Badge variant={validationResult === "success" ? "success" : "error"}>
            {validationResult === "success" ? "Valid" : "Invalid"}
          </Badge>
        )}
        <Input
          label="Priority"
          type="number"
          min={1}
          value={formData.priority}
          onChange={(e) => setFormData({ ...formData, priority: Number.parseInt(e.target.value) || 1 })}
        />
        <Select label="Proxy Pool" value={formData.proxyPoolId} onChange={(e) => setFormData({ ...formData, proxyPoolId: e.target.value })}
          options={[{ value: NONE, label: "None" }, ...(proxyPools || []).map((p) => ({ value: p.id, label: p.name }))]} />
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button onClick={handleSubmit} fullWidth disabled={!formData.name || !formData.apiKey || saving}>
            {saving ? "Saving..." : "Save"}
          </Button>
          <Button onClick={onClose} variant="ghost" fullWidth>Cancel</Button>
        </div>
      </div>
    </Modal>
  );
}

AddApiKeyModal.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  provider: PropTypes.string,
  providerName: PropTypes.string,
  proxyPools: PropTypes.array,
  onSave: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired,
};

// ── ConnectionsCard ────────────────────────────────────────────
// Self-contained card: fetches, displays and manages all connections for a provider.
export default function ConnectionsCard({ providerId, isOAuth }) {
  const [connections, setConnections] = useState([]);
  const [proxyPools, setProxyPools] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [selectedConnection, setSelectedConnection] = useState(null);
  const [providerStrategy, setProviderStrategy] = useState(null);
  const [providerStickyLimit, setProviderStickyLimit] = useState("1");
  const [confirmState, setConfirmState] = useState(null);
  const [saveError, setSaveError] = useState("");

  const fetch_ = useCallback(async () => {
    try {
      const [connRes, proxyRes, settingsRes] = await Promise.all([
        fetch("/api/providers?mode=full", { cache: "no-store" }),
        fetch("/api/proxy-pools?isActive=true", { cache: "no-store" }),
        fetch("/api/settings", { cache: "no-store" }),
      ]);
      const connData = await connRes.json();
      const proxyData = await proxyRes.json();
      const settingsData = settingsRes.ok ? await settingsRes.json() : {};
      if (connRes.ok) setConnections((connData.connections || []).filter((c) => c.provider === providerId));
      if (proxyRes.ok) setProxyPools(proxyData.proxyPools || []);
      const override = (settingsData.providerStrategies || {})[providerId] || {};
      setProviderStrategy(override.fallbackStrategy || null);
      setProviderStickyLimit(override.stickyRoundRobinLimit != null ? String(override.stickyRoundRobinLimit) : "1");
    } catch (e) { console.log("ConnectionsCard fetch error:", e); }
    finally { setLoading(false); }
  }, [providerId]);

  useEffect(() => { fetch_(); }, [fetch_]);

  const saveStrategy = async (strategy, stickyLimit) => {
    try {
      const res = await fetch("/api/settings", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const current = data.providerStrategies || {};
      const override = {};
      if (strategy) override.fallbackStrategy = strategy;
      if (strategy === "round-robin" && stickyLimit !== "") override.stickyRoundRobinLimit = Number(stickyLimit) || 3;
      const updated = { ...current };
      if (Object.keys(override).length === 0) delete updated[providerId];
      else updated[providerId] = override;
      const patchRes = await fetch("/api/settings", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ providerStrategies: updated }) });
      if (!patchRes.ok) throw new Error(`HTTP ${patchRes.status}`);
      setSaveError("");
    } catch (e) {
      setSaveError(`Could not save the provider strategy: ${e.message}. Reloading the saved setting.`);
      await fetch_();
    }
  };

  const handleSwapPriority = async (i1, i2) => {
    const next = [...connections];
    [next[i1], next[i2]] = [next[i2], next[i1]];
    setConnections(next);
    try {
      // Sequential on purpose: every PUT renormalizes the provider's priorities to 1..N,
      // so two concurrent writes race on the tie-break and can land in the wrong order.
      await fetch(`/api/providers/${next[i1].id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ priority: i1 + 1 }) });
      await fetch(`/api/providers/${next[i2].id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ priority: i2 + 1 }) });
    } catch { await fetch_(); }
  };

  const handleDelete = async (id) => {
    setConfirmState({
      title: "Delete Connection",
      message: "Delete this connection?",
      onConfirm: async () => {
        setConfirmState(null);
        try {
          const res = await fetch(`/api/providers/${id}`, { method: "DELETE" });
          if (res.ok) setConnections((prev) => prev.filter((c) => c.id !== id));
        } catch (e) { console.log("delete error:", e); }
      }
    });
  };

  const handleToggleActive = async (id, isActive) => {
    try {
      const res = await fetch(`/api/providers/${id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ isActive }) });
      if (res.ok) setConnections((prev) => prev.map((c) => c.id === id ? { ...c, isActive } : c));
    } catch (e) { console.log("toggle error:", e); }
  };

  const handleUpdateProxy = async (connId, proxyPoolId) => {
    try {
      const res = await fetch(`/api/providers/${connId}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ proxyPoolId: proxyPoolId || null }) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setConnections((prev) => prev.map((c) => c.id === connId ? { ...c, providerSpecificData: { ...c.providerSpecificData, proxyPoolId: proxyPoolId || null } } : c));
      setSaveError("");
    } catch (e) {
      setSaveError(`Could not update the proxy binding: ${e.message}. The saved binding is unchanged.`);
    }
  };

  const handleSaveApiKey = async (formData) => {
    try {
      const res = await fetch("/api/providers", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ provider: providerId, ...formData }) });
      if (res.ok) { await fetch_(); setShowAddModal(false); }
    } catch (e) { console.log("save apikey error:", e); }
  };

  const handleUpdateConnection = async (formData) => {
    try {
      const res = await fetch(`/api/providers/${selectedConnection.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(formData) });
      if (res.ok) { await fetch_(); setShowEditModal(false); }
    } catch (e) { console.log("update connection error:", e); }
  };

  if (loading) return (
    <section className="overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-panel)] p-4">
      <div role="status" aria-busy="true">
        <span className="sr-only">Loading connections</span>
        <div aria-hidden="true" className="h-20 rounded-[var(--radius-control)] bg-[var(--surface-muted)]" />
      </div>
    </section>
  );

  return (
    <>
      <section className="overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-panel)]">
        <header className="flex min-h-14 flex-col gap-3 border-b border-[var(--border-subtle)] bg-[var(--surface-muted)] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-[var(--text)]">Connections</h2>
            <p className="text-xs text-[var(--text-muted)]">{connections.length} saved connection{connections.length === 1 ? "" : "s"} in priority order.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium text-[var(--text-muted)]">Round Robin</span>
            <Toggle
              ariaLabel="Round-robin provider strategy"
              checked={providerStrategy === "round-robin"}
              onChange={(enabled) => {
                const strategy = enabled ? "round-robin" : null;
                setProviderStrategy(strategy);
                if (enabled && !providerStickyLimit) setProviderStickyLimit("1");
                saveStrategy(strategy, enabled ? (providerStickyLimit || "1") : providerStickyLimit);
              }}
            />
            {providerStrategy === "round-robin" && (
              <div className="flex flex-wrap items-center gap-1.5">
                <label htmlFor={`sticky-limit-${providerId}`} className="text-sm text-[var(--text-muted)]">Sticky:</label>
                <input
                  id={`sticky-limit-${providerId}`}
                  type="number"
                  min={1}
                  value={providerStickyLimit}
                  onChange={(e) => { setProviderStickyLimit(e.target.value); saveStrategy("round-robin", e.target.value); }}
                  className="min-h-11 w-20 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-2 py-1 text-sm text-[var(--text)] focus:border-[var(--accent)]"
                />
              </div>
            )}
          </div>
        </header>

        <div className="px-4 py-3">
          {saveError && (
            <div role="alert" className="mb-3 rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-wash)] px-3 py-2 text-xs text-[var(--danger)]">
              {saveError}
            </div>
          )}

          {connections.length === 0 ? (
            <div className="flex flex-col items-start gap-3 py-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="text-sm font-medium text-[var(--text)]">No connections yet</p>
                <p className="text-xs text-[var(--text-muted)]">Add a key or authorize an account to start routing through this provider.</p>
              </div>
              <Button size="sm" icon="add" onClick={() => setShowAddModal(true)}>Add Connection</Button>
            </div>
          ) : (
            <>
              <div className="flex max-h-[500px] flex-col divide-y divide-[var(--border-subtle)] overflow-y-auto pe-1">
                {connections.map((conn, idx) => (
                  <ConnectionRow
                    key={conn.id}
                    connection={conn}
                    proxyPools={proxyPools}
                    isOAuth={isOAuth}
                    isFirst={idx === 0}
                    isLast={idx === connections.length - 1}
                    onMoveUp={() => handleSwapPriority(idx, idx - 1)}
                    onMoveDown={() => handleSwapPriority(idx, idx + 1)}
                    onToggleActive={(isActive) => handleToggleActive(conn.id, isActive)}
                    onUpdateProxy={(poolId) => handleUpdateProxy(conn.id, poolId)}
                    onEdit={() => { setSelectedConnection(conn); setShowEditModal(true); }}
                    onDelete={() => handleDelete(conn.id)}
                  />
                ))}
              </div>
              <div className="mt-4 flex justify-stretch border-t border-[var(--border-subtle)] pt-3 sm:justify-start">
                <Button size="sm" icon="add" onClick={() => setShowAddModal(true)}>Add</Button>
              </div>
            </>
          )}
        </div>
      </section>

      <AddApiKeyModal
        isOpen={showAddModal}
        provider={providerId}
        proxyPools={proxyPools}
        onSave={handleSaveApiKey}
        onClose={() => setShowAddModal(false)}
      />
      <EditConnectionModal
        isOpen={showEditModal}
        connection={selectedConnection}
        proxyPools={proxyPools}
        onSave={handleUpdateConnection}
        onClose={() => setShowEditModal(false)}
      />

      {/* Confirm Modal */}
      <ConfirmModal
        isOpen={!!confirmState}
        onClose={() => setConfirmState(null)}
        onConfirm={confirmState?.onConfirm}
        title={confirmState?.title || "Confirm"}
        message={confirmState?.message}
        variant="danger"
      />
    </>
  );
}

ConnectionsCard.propTypes = {
  providerId: PropTypes.string.isRequired,
  isOAuth: PropTypes.bool,
};
