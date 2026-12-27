"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  PageHeader,
  DashboardPage,
  Panel,
  PanelHeader,
  PanelBody,
  Button,
  Icon,
  LoadFailedState,
  Loading,
  ConfirmModal,
} from "@/shared/components";
import { FREE_PROVIDERS } from "@/shared/constants/providers";
import { useNotificationStore } from "@/store/notificationStore";
import PoolHealthStrip from "./components/PoolHealthStrip";
import PoolCard from "./components/PoolCard";
import PoolFormDrawer from "./components/PoolFormDrawer";
import DeployDrawer from "./components/DeployDrawer";

export default function ProxyPoolsClient() {
  const [pools, setPools] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [settings, setSettings] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingPool, setEditingPool] = useState(null);
  const [deployOpen, setDeployOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const successToast = useNotificationStore((s) => s.success);
  const errorToast = useNotificationStore((s) => s.error);

  const loadPools = useCallback(async () => {
    setLoadError("");
    setLoading(true);
    try {
      const [poolsRes, settingsRes] = await Promise.all([
        fetch("/api/proxy-pools?includeUsage=true", { cache: "no-store" }),
        fetch("/api/settings", { cache: "no-store" }).catch(() => null),
      ]);
      if (!poolsRes.ok) {
        throw new Error(`HTTP ${poolsRes.status}`);
      }
      const data = await poolsRes.json();
      setPools(Array.isArray(data.proxyPools) ? data.proxyPools : []);
      if (settingsRes && settingsRes.ok) {
        const settingsData = await settingsRes.json().catch(() => null);
        setSettings(settingsData ? { ok: true, data: settingsData, error: "" } : { ok: false, data: null, error: "Invalid settings response" });
      } else {
        setSettings({ ok: false, data: null, error: settingsRes ? `HTTP ${settingsRes.status}` : "network error" });
      }
    } catch (error) {
      setLoadError(`Proxy pools could not be loaded (${error?.message || "network error"}).`);
      setPools((prev) => prev || null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Initial page read.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadPools();
  }, [loadPools]);

  const freeLaneByPool = useMemo(() => {
    const map = {};
    const strategies = settings?.ok ? settings.data?.providerStrategies || {} : {};
    for (const [providerId, override] of Object.entries(strategies)) {
      if (!override || !override.proxyPoolId) continue;
      if (!FREE_PROVIDERS[providerId]?.noAuth) continue;
      const label = FREE_PROVIDERS[providerId]?.name || providerId;
      if (!map[override.proxyPoolId]) map[override.proxyPoolId] = [];
      map[override.proxyPoolId].push(label);
    }
    return map;
  }, [settings]);

  const handleAdd = () => {
    setEditingPool(null);
    setFormOpen(true);
  };

  const handleEdit = (pool) => {
    setEditingPool(pool);
    setFormOpen(true);
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/proxy-pools/${deleteTarget.id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (res.status === 409) {
        const count = data.boundConnectionCount;
        errorToast(
          count != null
            ? `${deleteTarget.name} is in use by ${count} bound connection${count === 1 ? "" : "s"}. Unbind them first.`
            : data.error || "Proxy pool is currently in use.",
          "Pool not deleted"
        );
        setDeleteTarget(null);
        return;
      }
      if (!res.ok) {
        const message = data.error || `Delete failed (HTTP ${res.status}).`;
        errorToast(message, `${deleteTarget.name} not deleted`);
        return;
      }
      successToast(`${deleteTarget.name} was deleted.`, "Proxy pool deleted");
      setDeleteTarget(null);
      await loadPools();
    } catch (error) {
      errorToast(`Delete failed: ${error?.message || "network error"}.`, `${deleteTarget.name} not deleted`);
    } finally {
      setDeleting(false);
    }
  };

  const retrying = loading;

  return (
    <DashboardPage>
      <PageHeader
        eyebrow="Operate"
        title="Proxy Pools"
        description="Named proxy endpoints that bound provider connections route through."
        actions={
          <>
            <Button variant="secondary" icon="cloud_upload" onClick={() => setDeployOpen(true)}>
              Deploy relay
            </Button>
            <Button icon="add" onClick={handleAdd}>
              Add pool
            </Button>
          </>
        }
      />

      <div className="flex min-w-0 flex-col gap-5">
        {loading && pools === null ? <Loading label="Loading proxy pools" rows={4} /> : null}

        {!loading && loadError && pools === null ? (
          <LoadFailedState
            title="Proxy pools could not be loaded"
            message={`${loadError} Retry to load the pool list.`}
            onRetry={loadPools}
            retrying={retrying}
          />
        ) : null}

        {pools !== null ? (
          <>
            {loadError ? (
              <LoadFailedState
                title="Pool list refresh failed"
                message={`${loadError} Showing the last loaded pools.`}
                onRetry={loadPools}
                retrying={retrying}
              />
            ) : null}

            <PoolHealthStrip pools={pools} />

            {settings && !settings.ok ? (
              <p className="m-0 rounded-[var(--radius-control)] border border-[var(--warning)] bg-[var(--warning-wash)] px-3 py-2 text-sm leading-5 text-[var(--text)]">
                Settings could not be loaded ({settings.error}), so free-lane bindings are not shown. The pool list below is current.
              </p>
            ) : null}

            {pools.length === 0 ? (
              <Panel>
                <PanelBody className="flex flex-col items-start gap-3 py-8">
                  <span className="grid size-11 place-items-center rounded-[var(--radius-control)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
                    <Icon name="lan" size={22} />
                  </span>
                  <p className="m-0 text-sm font-semibold text-[var(--text)]">No proxy pools yet.</p>
                  <p className="m-0 max-w-prose text-sm leading-5 text-[var(--text-muted)]">
                    Add a proxy pool or deploy a relay to route bound provider connections through it.
                  </p>
                  <Button icon="add" onClick={handleAdd}>
                    Add pool
                  </Button>
                </PanelBody>
              </Panel>
            ) : (
              <div className="grid min-w-0 gap-4 xl:grid-cols-2">
                {pools.map((pool) => (
                  <PoolCard
                    key={pool.id}
                    pool={pool}
                    freeLaneProviders={freeLaneByPool[pool.id] || []}
                    onEdit={handleEdit}
                    onDelete={setDeleteTarget}
                    onChanged={loadPools}
                  />
                ))}
              </div>
            )}

            <Panel>
              <PanelHeader title="How pool binding works" />
              <PanelBody className="flex flex-col gap-3 text-sm leading-6 text-[var(--text-muted)]">
                <p className="m-0">
                  Connections bound to a pool send their upstream requests through that pool. Bind a provider connection from its edit sheet, or bind a no-auth provider through provider strategies.
                </p>
                <p className="m-0">
                  <span className="font-semibold text-[var(--text)]">Strict pool binding:</span> when enabled, a failed proxy never falls back to a direct connection. The request fails instead, so traffic does not leak around the pool.
                </p>
                <p className="m-0">
                  Pool endpoints stay masked everywhere in the dashboard. Revealing one shows a single URL for 30 seconds and is recorded in the audit log.
                </p>
              </PanelBody>
            </Panel>
          </>
        ) : null}
      </div>

      <PoolFormDrawer
        open={formOpen}
        pool={editingPool}
        onClose={() => {
          setFormOpen(false);
          setEditingPool(null);
        }}
        onSaved={() => loadPools()}
      />

      <DeployDrawer
        open={deployOpen}
        onClose={() => setDeployOpen(false)}
        onDeployed={() => loadPools()}
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        onConfirm={handleDeleteConfirm}
        title={deleteTarget ? `Delete ${deleteTarget.name}` : "Delete proxy pool"}
        message="This removes the proxy pool from the gateway. Connections currently bound to it block deletion until they are unbound. This cannot be undone."
        confirmLabel="Delete pool"
        danger
        confirming={deleting}
      />
    </DashboardPage>
  );
}
