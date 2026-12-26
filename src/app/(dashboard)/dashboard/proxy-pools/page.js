"use client";

import { useCallback, useEffect, useMemo, useState, useRef } from "react";
import { Button, CardSkeleton, Input, MaskedProxyValue, Modal, Toggle, ConfirmModal } from "@/shared/components";
import Drawer from "@/shared/components/Drawer";
import Icon from "@/shared/components/Icon";
import LoadFailedState from "@/shared/components/LoadFailedState";
import { useNotificationStore } from "@/store/notificationStore";
import { redactSensitiveText } from "@/lib/proxyMask.js";
import { FREE_PROVIDERS } from "@/shared/constants/providers";

function formatDateTime(value) {
  if (!value) return "Not recorded";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not recorded";
  return date.toLocaleString();
}

function getHealthState(status) {
  if (status === "active") {
    return {
      label: "Healthy",
      pill: "bg-[var(--success-pill-bg)] text-[var(--success)]",
      dot: "bg-[var(--success)]",
    };
  }
  if (status === "error") {
    return {
      label: "Failed",
      pill: "bg-[var(--danger-pill-bg)] text-[var(--danger)]",
      dot: "bg-[var(--danger)]",
    };
  }
  return {
    label: "Untested",
    pill: "bg-[var(--surface-muted)] text-[var(--text-muted)]",
    dot: "bg-[var(--text-subtle)]",
  };
}

function SummaryMetric({ label, value, dotClass }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5 bg-[var(--surface)] px-4 py-3">
      <dt className="flex min-w-0 items-center gap-1.5 text-micro font-medium uppercase tracking-[0.04em] text-[var(--text-muted)]">
        {dotClass ? <span aria-hidden="true" className={`proxy-status-dot size-2 shrink-0 rounded-full ${dotClass}`} /> : null}
        <span className="truncate">{label}</span>
      </dt>
      <dd className="data-text m-0 text-xl font-semibold leading-7 text-[var(--text)]">{value}</dd>
    </div>
  );
}

function normalizeFormData(data = {}, isEdit = false) {
  return {
    name: data.name || "",
    // On edit the browser never sees the real secret, so leave blank to keep it.
    proxyUrl: isEdit ? "" : data.proxyUrl || "",
    noProxy: isEdit ? "" : data.noProxy || "",
    isActive: data.isActive !== false,
    strictProxy: data.strictProxy === true,
  };
}

export default function ProxyPoolsPage() {
  const [proxyPools, setProxyPools] = useState([]);
  const [loading, setLoading] = useState(true);
  // A failed load is its own state: never fall through to the empty list.
  const [loadError, setLoadError] = useState(false);
  const [retrying, setRetrying] = useState(false);
  // Settings only feed the free-lane binding notes; a failure there warns
  // inline and never hides the pool list.
  const [settingsLoadFailed, setSettingsLoadFailed] = useState(false);
  const [showFormModal, setShowFormModal] = useState(false);
  const [showBatchImportModal, setShowBatchImportModal] = useState(false);
  const [showVercelModal, setShowVercelModal] = useState(false);
  const [showCloudflareModal, setShowCloudflareModal] = useState(false);
  const [showDenoModal, setShowDenoModal] = useState(false);
  const [showRelayMenu, setShowRelayMenu] = useState(false);
  const [editingProxyPool, setEditingProxyPool] = useState(null);
  const [formData, setFormData] = useState(normalizeFormData());
  const [batchImportText, setBatchImportText] = useState("");
  const [vercelForm, setVercelForm] = useState({ vercelToken: "", projectName: "vercel-relay" });
  const [cloudflareForm, setCloudflareForm] = useState({ accountId: "", apiToken: "", projectName: "cloudflare-relay" });
  const [denoForm, setDenoForm] = useState({ denoToken: "", orgDomain: "", projectName: "" });
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [deploying, setDeploying] = useState(false);
  const [testingId, setTestingId] = useState(null);
  const [selectedIds, setSelectedIds] = useState([]);
  const [healthChecking, setHealthChecking] = useState(false);
  const [healthProgress, setHealthProgress] = useState({ current: 0, total: 0 });
  const [bulkBusy, setBulkBusy] = useState(false);
  const [confirmState, setConfirmState] = useState(null);
  const [freeLaneBindings, setFreeLaneBindings] = useState({ pools: {}, rotation: [] });
  const relayMenuRef = useRef(null);
  const notify = useNotificationStore();

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (relayMenuRef.current && !relayMenuRef.current.contains(e.target)) {
        setShowRelayMenu(false);
      }
    };
    if (showRelayMenu) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [showRelayMenu]);

  const fetchProxyPools = useCallback(async () => {
    try {
      const [res, settingsRes] = await Promise.all([
        fetch("/api/proxy-pools?includeUsage=true", { cache: "no-store" }),
        fetch("/api/settings", { cache: "no-store" }).catch(() => null),
      ]);
      if (!res.ok) throw new Error(`Proxy pools load failed (HTTP ${res.status})`);
      const data = await res.json();
      setProxyPools(data.proxyPools || []);
      setLoadError(false);
      // Free-lane bindings live in settings.providerStrategies (no-auth providers have no
      // connection row), so surface them here where pools are managed.
      const settings = settingsRes?.ok ? await settingsRes.json().catch(() => null) : null;
      setSettingsLoadFailed(!settings);
      if (!settings) return;
      const strategies = settings.providerStrategies || {};
      const pools = {};
      const rotation = [];
      for (const [providerId, override] of Object.entries(strategies)) {
        if (!override || !FREE_PROVIDERS[providerId]?.noAuth) continue;
        if (override.rotateStrategy && override.rotateStrategy !== "none") {
          rotation.push({ providerId, strategy: override.rotateStrategy });
        } else if (override.proxyPoolId) {
          if (!pools[override.proxyPoolId]) pools[override.proxyPoolId] = [];
          pools[override.proxyPoolId].push(providerId);
        }
      }
      setFreeLaneBindings({ pools, rotation });
    } catch (error) {
      console.log("Error fetching proxy pools:", error);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  const retryLoad = async () => {
    setRetrying(true);
    try {
      await fetchProxyPools();
    } finally {
      setRetrying(false);
    }
  };

  // Initial API synchronization intentionally updates local view state.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchProxyPools();
  }, [fetchProxyPools]);

  const resetForm = () => {
    setEditingProxyPool(null);
    setFormData(normalizeFormData());
  };

  const openCreateModal = () => {
    resetForm();
    setShowFormModal(true);
  };

  const openEditModal = (proxyPool) => {
    setEditingProxyPool(proxyPool);
    setFormData(normalizeFormData(proxyPool, true));
    setShowFormModal(true);
  };

  const closeFormModal = () => {
    setShowFormModal(false);
    resetForm();
  };

  const handleSave = async () => {
    const isEdit = !!editingProxyPool;
    const payload = {
      name: formData.name.trim(),
      // Empty on edit = keep existing secret (backend ignores blank/masked).
      ...(formData.proxyUrl.trim() || !isEdit ? { proxyUrl: formData.proxyUrl.trim() } : {}),
      ...(formData.noProxy.trim() || !isEdit ? { noProxy: formData.noProxy.trim() } : {}),
      isActive: formData.isActive === true,
      strictProxy: formData.strictProxy === true,
    };

    if (!payload.name || (!isEdit && !payload.proxyUrl)) return;

    setSaving(true);
    try {
      const res = await fetch(isEdit ? `/api/proxy-pools/${editingProxyPool.id}` : "/api/proxy-pools", {
        method: isEdit ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        await fetchProxyPools();
        closeFormModal();
        notify.success(editingProxyPool ? "Proxy pool updated" : "Proxy pool created");
      } else {
        const data = await res.json();
        notify.error(data.error || "Failed to save proxy pool");
      }
    } catch (error) {
      console.log("Error saving proxy pool:", error);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (proxyPool) => {
    setConfirmState({
      title: "Delete Proxy Pool",
      message: `Delete proxy pool "${proxyPool.name}"?`,
      onConfirm: async () => {
        setConfirmState(null);
        try {
          const res = await fetch(`/api/proxy-pools/${proxyPool.id}`, { method: "DELETE" });
          if (res.ok) {
            setProxyPools((prev) => prev.filter((item) => item.id !== proxyPool.id));
            notify.success("Proxy pool deleted");
            return;
          }

          const data = await res.json();
          if (res.status === 409) {
            notify.warning(`Cannot delete: ${data.boundConnectionCount || 0} connection(s) are still using this pool.`);
          } else {
            notify.error(data.error || "Failed to delete proxy pool");
          }
        } catch (error) {
          console.log("Error deleting proxy pool:", error);
          notify.error("Failed to delete proxy pool");
        }
      }
    });
  };

  const handleTest = async (proxyPoolId) => {
    setTestingId(proxyPoolId);
    try {
      const res = await fetch(`/api/proxy-pools/${proxyPoolId}/test`, { method: "POST" });
      const data = await res.json();

      if (!res.ok) {
        notify.error(data.error || "Failed to test proxy");
        return;
      }

      await fetchProxyPools();
      notify.success(data.ok ? "Proxy test passed" : "Proxy test failed");
    } catch (error) {
      console.log("Error testing proxy pool:", error);
      notify.error("Failed to test proxy");
    } finally {
      setTestingId(null);
    }
  };

  const handleToggleActive = async (pool) => {
    const next = !pool.isActive;
    setProxyPools((prev) => prev.map((p) => p.id === pool.id ? { ...p, isActive: next } : p));
    try {
      const res = await fetch(`/api/proxy-pools/${pool.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: next }),
      });
      if (!res.ok) {
        setProxyPools((prev) => prev.map((p) => p.id === pool.id ? { ...p, isActive: pool.isActive } : p));
        notify.error("Failed to update active state");
      }
    } catch (error) {
      console.log("Error toggling active:", error);
      setProxyPools((prev) => prev.map((p) => p.id === pool.id ? { ...p, isActive: pool.isActive } : p));
    }
  };

  const allSelected = proxyPools.length > 0 && selectedIds.length === proxyPools.length;
  const toggleSelect = (id) => setSelectedIds((prev) => prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]);
  const toggleSelectAll = () => setSelectedIds(allSelected ? [] : proxyPools.map((p) => p.id));
  const clearSelection = () => setSelectedIds([]);

  const bulkSetActive = async (isActive) => {
    const targets = selectedIds.length > 0 ? selectedIds : proxyPools.map((p) => p.id);
    if (targets.length === 0) return;
    setBulkBusy(true);
    try {
      let ok = 0; let failed = 0;
      for (const id of targets) {
        try {
          const res = await fetch(`/api/proxy-pools/${id}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ isActive }),
          });
          if (res.ok) ok += 1; else failed += 1;
        } catch { failed += 1; }
      }
      await fetchProxyPools();
      notify.success(`${isActive ? "Activated" : "Deactivated"} ${ok}${failed ? `, failed ${failed}` : ""}`);
    } finally {
      setBulkBusy(false);
    }
  };

  const bulkDelete = async () => {
    if (selectedIds.length === 0) return;
    setConfirmState({
      title: "Delete Proxy Pools",
      message: `Delete ${selectedIds.length} proxy pool(s)?`,
      onConfirm: async () => {
        setConfirmState(null);
        setBulkBusy(true);
        try {
          let ok = 0; let blocked = 0; let failed = 0;
          for (const id of selectedIds) {
            try {
              const res = await fetch(`/api/proxy-pools/${id}`, { method: "DELETE" });
              if (res.ok) ok += 1;
              else if (res.status === 409) blocked += 1;
              else failed += 1;
            } catch { failed += 1; }
          }
          await fetchProxyPools();
          clearSelection();
          notify.success(`Deleted ${ok}${blocked ? `, ${blocked} bound` : ""}${failed ? `, ${failed} failed` : ""}`);
        } finally {
          setBulkBusy(false);
        }
      }
    });
  };

  const handleHealthCheck = async () => {
    const targets = selectedIds.length > 0
      ? proxyPools.filter((p) => selectedIds.includes(p.id))
      : proxyPools;
    if (targets.length === 0) return;
    setHealthChecking(true);
    setHealthProgress({ current: 0, total: targets.length });
    let alive = 0; const deadIds = [];
    let done = 0;
    const CONCURRENCY = 10;
    const queue = [...targets];

    const worker = async () => {
      while (queue.length > 0) {
        const pool = queue.shift();
        if (!pool) break;
        try {
          const res = await fetch(`/api/proxy-pools/${pool.id}/test`, { method: "POST" });
          const data = await res.json();
          if (res.ok && data.ok) alive += 1; else deadIds.push(pool.id);
        } catch {
          deadIds.push(pool.id);
        } finally {
          done += 1;
          setHealthProgress({ current: done, total: targets.length });
        }
      }
    };

    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, targets.length) }, worker));
    await fetchProxyPools();
    setHealthChecking(false);
    setHealthProgress({ current: 0, total: 0 });

    if (deadIds.length > 0) {
      setConfirmState({
        title: "Disable Dead Proxies",
        message: `Alive: ${alive}, Dead: ${deadIds.length}.\n\nDisable ${deadIds.length} dead proxies?`,
        onConfirm: async () => {
          setConfirmState(null);
          setBulkBusy(true);
          try {
            for (const id of deadIds) {
              try {
                await fetch(`/api/proxy-pools/${id}`, {
                  method: "PUT",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ isActive: false }),
                });
              } catch {}
            }
            await fetchProxyPools();
            notify.success(`Disabled ${deadIds.length} dead proxies`);
          } finally {
            setBulkBusy(false);
          }
        }
      });
    } else {
      notify.success(`Health check done. Alive: ${alive}, Dead: ${deadIds.length}`);
    }
  };

  // Cleanup selectedIds when pools change
  // Remove selections whose backing rows disappeared after a refresh.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSelectedIds((prev) => prev.filter((id) => proxyPools.some((p) => p.id === id)));
  }, [proxyPools]);

  const openBatchImportModal = () => {
    setBatchImportText("");
    setShowBatchImportModal(true);
  };

  const closeBatchImportModal = () => {
    if (importing) return;
    setShowBatchImportModal(false);
  };

  const openVercelModal = () => {
    setVercelForm({ vercelToken: "", projectName: "vercel-relay" });
    setShowVercelModal(true);
  };

  const closeVercelModal = () => {
    if (deploying) return;
    setShowVercelModal(false);
  };

  const openCloudflareModal = () => {
    setCloudflareForm({ accountId: "", apiToken: "", projectName: "cloudflare-relay" });
    setShowCloudflareModal(true);
  };

  const closeCloudflareModal = () => {
    if (deploying) return;
    setShowCloudflareModal(false);
  };

  const openDenoModal = () => {
    setDenoForm({ denoToken: "", orgDomain: "", projectName: "" });
    setShowDenoModal(true);
  };

  const closeDenoModal = () => {
    if (deploying) return;
    setShowDenoModal(false);
  };

  const handleVercelDeploy = async () => {
    if (!vercelForm.vercelToken.trim()) return;
    setDeploying(true);
    try {
      const res = await fetch("/api/proxy-pools/vercel-deploy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(vercelForm),
      });
      const data = await res.json();
      if (res.ok) {
        await fetchProxyPools();
        closeVercelModal();
        notify.success(`Deployed: ${data.deployUrl}`);
      } else {
        notify.error(data.error || "Deploy failed");
      }
    } catch (error) {
      console.log("Error deploying Vercel relay:", error);
      notify.error("Deploy failed");
    } finally {
      setDeploying(false);
    }
  };

  const handleCloudflareDeploy = async () => {
    if (!cloudflareForm.accountId.trim() || !cloudflareForm.apiToken.trim()) return;
    setDeploying(true);
    try {
      const res = await fetch("/api/proxy-pools/cloudflare-deploy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(cloudflareForm),
      });
      const data = await res.json();
      if (res.ok) {
        await fetchProxyPools();
        closeCloudflareModal();
        notify.success(`Deployed: ${data.deployUrl}`);
      } else {
        notify.error(data.error || "Deploy failed");
      }
    } catch (error) {
      console.log("Error deploying Cloudflare relay:", error);
      notify.error("Deploy failed");
    } finally {
      setDeploying(false);
    }
  };

  const handleDenoDeploy = async () => {
    if (!denoForm.denoToken.trim()) return;
    setDeploying(true);
    try {
      const res = await fetch("/api/proxy-pools/deno-deploy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(denoForm),
      });
      const data = await res.json();
      if (res.ok) {
        await fetchProxyPools();
        closeDenoModal();
        notify.success(`Deployed: ${data.deployUrl}`);
      } else {
        notify.error(data.error || "Deploy failed");
      }
    } catch (error) {
      console.log("Error deploying Deno relay:", error);
      notify.error("Deploy failed");
    } finally {
      setDeploying(false);
    }
  };

  const parseProxyLine = (line) => {
    const trimmed = line.trim();
    if (!trimmed) return null;

    if (trimmed.includes("://")) {
      const parsed = new URL(trimmed);
      const hostLabel = parsed.port ? `${parsed.hostname}:${parsed.port}` : parsed.hostname;
      return {
        proxyUrl: parsed.toString(),
        name: `Imported ${hostLabel}`,
      };
    }

    const parts = trimmed.split(":");
    if (parts.length === 4) {
      const [host, port, username, password] = parts;
      if (!host || !port || !username || !password) {
        throw new Error("Invalid host:port:user:pass format");
      }

      const proxyUrl = `http://${encodeURIComponent(username)}:${encodeURIComponent(password)}@${host}:${port}`;
      const parsed = new URL(proxyUrl);
      return {
        proxyUrl: parsed.toString(),
        name: `Imported ${host}:${port}`,
      };
    }

    throw new Error("Unsupported format");
  };

  const handleBatchImport = async () => {
    const lines = batchImportText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);

    if (lines.length === 0) {
      notify.warning("Please paste at least one proxy line.");
      return;
    }

    const parsedEntries = [];
    const invalidLines = [];

    lines.forEach((line, index) => {
      try {
        const parsed = parseProxyLine(line);
        if (parsed) {
          parsedEntries.push({
            ...parsed,
            lineNumber: index + 1,
          });
        }
      } catch (error) {
        invalidLines.push(`Line ${index + 1}: ${error.message}`);
      }
    });

    if (invalidLines.length > 0) {
      notify.error(`Invalid proxy format:\n${invalidLines.join("\n")}`);
      return;
    }

    setImporting(true);
    try {
      const existingKeys = new Set(
        proxyPools.map((pool) => `${(pool.proxyUrl || "").trim()}|||${(pool.noProxy || "").trim()}`)
      );

      let created = 0;
      let skipped = 0;
      let failed = 0;

      for (const entry of parsedEntries) {
        const dedupeKey = `${entry.proxyUrl}|||`;
        if (existingKeys.has(dedupeKey)) {
          skipped += 1;
          continue;
        }

        const res = await fetch("/api/proxy-pools", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: entry.name,
            proxyUrl: entry.proxyUrl,
            noProxy: "",
            isActive: true,
          }),
        });

        if (res.ok) {
          created += 1;
          existingKeys.add(dedupeKey);
        } else {
          failed += 1;
        }
      }

      await fetchProxyPools();
      setShowBatchImportModal(false);
      notify.success(`Batch import completed: Created ${created}, Skipped ${skipped}, Failed ${failed}`);
    } catch (error) {
      console.log("Error batch importing proxies:", error);
      notify.error("Batch import failed");
    } finally {
      setImporting(false);
    }
  };

  const poolSummary = useMemo(() => {
    let active = 0;
    let healthy = 0;
    let failed = 0;
    let bound = 0;
    let strict = 0;
    for (const pool of proxyPools) {
      if (pool.isActive === true) active += 1;
      if (pool.testStatus === "active") healthy += 1;
      else if (pool.testStatus === "error") failed += 1;
      if (pool.strictProxy === true) strict += 1;
      const boundCount = Number(pool.boundConnectionCount);
      if (Number.isFinite(boundCount) && boundCount > 0) bound += boundCount;
    }
    return {
      total: proxyPools.length,
      active,
      healthy,
      failed,
      untested: proxyPools.length - healthy - failed,
      bound,
      strict,
    };
  }, [proxyPools]);

  if (loading) {
    return (
      <div className="proxy-pools mx-auto flex w-full max-w-[var(--layout-content-max)] flex-col gap-5 sm:gap-6">
        <header className="proxy-pools-hero flex flex-col gap-4 border-b border-[var(--border)] pb-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <p className="text-micro font-semibold uppercase tracking-[0.04em] text-[var(--accent)]">Outbound routing</p>
            <h1 className="page-title text-title font-semibold">Proxy Pools</h1>
            <p className="m-0 mt-1 max-w-[64ch] text-sm text-[var(--text-muted)]">
              Manage outbound proxy routes, health checks, and strict binding for connections and free-provider lanes.
            </p>
          </div>
        </header>
        <div role="status" aria-busy="true" className="flex flex-col gap-3">
          <span className="sr-only">Loading proxy pools</span>
          <CardSkeleton />
          <CardSkeleton />
        </div>
      </div>
    );
  }

  const healthCells = [
    { label: "Total pools", value: poolSummary.total, dotClass: "" },
    { label: "Active", value: poolSummary.active, dotClass: "bg-[var(--accent)]" },
    { label: "Healthy", value: poolSummary.healthy, dotClass: "bg-[var(--success)]" },
    { label: "Failed", value: poolSummary.failed, dotClass: "bg-[var(--danger)]" },
    { label: "Untested", value: poolSummary.untested, dotClass: "bg-[var(--text-subtle)]" },
    { label: "Bound connections", value: poolSummary.bound, dotClass: "" },
  ];

  return (
    <div className="proxy-pools mx-auto flex w-full max-w-[var(--layout-content-max)] flex-col gap-5 sm:gap-6">
      <header className="proxy-pools-hero flex flex-col gap-4 border-b border-[var(--border)] pb-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <p className="text-micro font-semibold uppercase tracking-[0.04em] text-[var(--accent)]">Outbound routing</p>
          <h1 className="page-title text-title font-semibold">Proxy Pools</h1>
          <p className="m-0 mt-1 max-w-[64ch] text-sm text-[var(--text-muted)]">
            Manage outbound proxy routes, health checks, and strict binding for connections and free-provider lanes.
          </p>
        </div>

        <div className="grid w-full grid-cols-1 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
          <div className="relative" ref={relayMenuRef}>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              icon="rocket_launch"
              onClick={() => setShowRelayMenu(!showRelayMenu)}
              aria-haspopup="menu"
              aria-expanded={showRelayMenu}
              className="w-full sm:w-auto"
            >
              Deploy Relay
              <Icon name="expand_more" size={18} className={`ms-1 transition-transform ${showRelayMenu ? "rotate-180" : ""}`} />
            </Button>

            {showRelayMenu && (
              <div
                role="menu"
                className="proxy-relay-menu absolute start-0 top-full z-[var(--z-popover)] mt-1 w-56 max-w-[calc(100vw-2rem)] rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface-raised)] p-1 shadow-[var(--shadow-menu)] sm:start-auto sm:end-0"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    openCloudflareModal();
                    setShowRelayMenu(false);
                  }}
                  className="proxy-relay-menuitem flex min-h-11 w-full items-center gap-2 rounded-[var(--radius-compact)] px-3 py-2 text-start text-sm text-[var(--text)] hover:bg-[var(--surface-hover)]"
                >
                  <Icon name="cloud" size={20} />
                  Cloudflare Relay
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    openVercelModal();
                    setShowRelayMenu(false);
                  }}
                  className="proxy-relay-menuitem flex min-h-11 w-full items-center gap-2 rounded-[var(--radius-compact)] px-3 py-2 text-start text-sm text-[var(--text)] hover:bg-[var(--surface-hover)]"
                >
                  <Icon name="triangle" size={20} />
                  Vercel Relay
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    openDenoModal();
                    setShowRelayMenu(false);
                  }}
                  className="proxy-relay-menuitem flex min-h-11 w-full items-center gap-2 rounded-[var(--radius-compact)] px-3 py-2 text-start text-sm text-[var(--text)] hover:bg-[var(--surface-hover)]"
                >
                  <Icon name="terminal" size={20} />
                  Deno Relay
                </button>
              </div>
            )}
          </div>

          <Button type="button" size="sm" variant="secondary" icon="upload" onClick={openBatchImportModal} className="w-full sm:w-auto">
            Batch Import
          </Button>
          <Button type="button" size="sm" icon="add" onClick={openCreateModal} className="w-full sm:w-auto">
            Add Proxy Pool
          </Button>
        </div>
      </header>

      {!loadError && (
        <>
          <section className="surface-panel min-w-0" aria-labelledby="proxy-health-heading">
            <header className="surface-panel__header">
              <div className="min-w-0">
                <h2 id="proxy-health-heading" className="m-0 text-lg font-semibold text-[var(--text)]">Pool health</h2>
                <p className="m-0 mt-0.5 text-xs text-[var(--text-muted)]">
                  Recorded results from each pool&apos;s last test. Run Health Check to refresh them.
                </p>
              </div>
              <span className="proxy-status-pill inline-flex items-center gap-1.5 rounded-[var(--radius-pill)] bg-[var(--surface-muted)] px-2.5 py-1 text-xs font-medium text-[var(--text-muted)]">
                <Icon name="health_and_safety" size={16} />
                {poolSummary.healthy} of {poolSummary.total} healthy
              </span>
            </header>
            <dl className="proxy-health-strip m-0 grid grid-cols-2 gap-px overflow-hidden bg-[var(--border-subtle)] sm:grid-cols-3 lg:grid-cols-6">
              {healthCells.map((cell) => (
                <SummaryMetric key={cell.label} label={cell.label} value={cell.value} dotClass={cell.dotClass} />
              ))}
            </dl>
          </section>

          <details className="proxy-binding-disclosure overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-panel)]">
            <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm font-semibold text-[var(--text)] sm:px-5 [&::-webkit-details-marker]:hidden">
              <span className="flex min-w-0 items-center gap-2">
                <Icon name="shield_lock" size={18} className="shrink-0 text-[var(--accent)]" />
                <span>Strict pool binding</span>
              </span>
              <span className="flex items-center gap-2 text-xs font-normal text-[var(--text-muted)]">
                {poolSummary.strict > 0 ? `${poolSummary.strict} ${poolSummary.strict === 1 ? "pool enforces" : "pools enforce"} strict egress` : "How bound pools and direct fallback behave"}
                <Icon name="expand_more" size={18} className="proxy-binding-chevron shrink-0 transition-transform" />
              </span>
            </summary>
            <div className="border-t border-[var(--border-subtle)] px-4 py-4 sm:px-5">
              <dl className="m-0 grid gap-4 md:grid-cols-3">
                <div className="min-w-0">
                  <dt className="text-xs font-semibold text-[var(--text)]">Bound connections</dt>
                  <dd className="m-0 mt-1 text-sm leading-5 text-[var(--text-muted)]">
                    A connection assigned to a pool routes provider traffic through it. Unbound connections keep their own proxy or direct egress.
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-xs font-semibold text-[var(--text)]">Strict Proxy</dt>
                  <dd className="m-0 mt-1 text-sm leading-5 text-[var(--text-muted)]">
                    When enabled, the request fails if the proxy is unreachable instead of falling back to direct egress.
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-xs font-semibold text-[var(--text)]">Free-provider lanes</dt>
                  <dd className="m-0 mt-1 text-sm leading-5 text-[var(--text-muted)]">
                    A lane bound to a pool or rotation is always strict. Rotation uses every active pool and refuses direct egress when no active pool is usable.
                  </dd>
                </div>
              </dl>
              {poolSummary.strict > 0 ? (
                <p className="m-0 mt-4 text-xs text-[var(--text-muted)]">
                  {poolSummary.strict} {poolSummary.strict === 1 ? "pool enforces" : "pools enforce"} Strict Proxy.
                </p>
              ) : null}
            </div>
          </details>
        </>
      )}

      <section className="proxy-routes-panel min-w-0 overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-panel)]">
        <div className="flex min-h-14 flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-4 py-3 sm:px-5">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h2 className="m-0 text-lg font-semibold text-[var(--text)]">Pool routes</h2>
            <span className="data-text text-xs text-[var(--text-muted)]">
              {loadError ? "Not loaded" : `${poolSummary.total} total · ${poolSummary.active} active`}
            </span>
          </div>
          {!loadError && proxyPools.length > 0 && (
            <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-[var(--radius-control)] px-2 text-xs text-[var(--text-muted)]">
              <input type="checkbox" checked={allSelected} onChange={toggleSelectAll} className="size-4 accent-[var(--accent)]" />
              <span>{allSelected ? "Unselect all" : "Select all"}</span>
            </label>
          )}
        </div>

        {(selectedIds.length > 0 || healthChecking) && (
          <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border-subtle)] bg-[var(--surface-muted)] px-4 py-2 sm:px-5">
            <Icon name="checklist" size={18} className="shrink-0 text-[var(--accent)]" />
            <span className="text-xs font-medium text-[var(--text)]">
              {selectedIds.length > 0 ? `${selectedIds.length} selected` : "All pools"}
            </span>
            <div className="ms-auto flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                icon={healthChecking ? "progress_activity" : "health_and_safety"}
                onClick={handleHealthCheck}
                disabled={healthChecking || bulkBusy || proxyPools.length === 0}
              >
                {healthChecking ? `Checking ${healthProgress.current}/${healthProgress.total}` : "Health Check"}
              </Button>
              {selectedIds.length > 0 && (
                <>
                  <Button type="button" size="sm" variant="secondary" icon="toggle_on" onClick={() => bulkSetActive(true)} disabled={bulkBusy || healthChecking}>
                    Activate
                  </Button>
                  <Button type="button" size="sm" variant="secondary" icon="toggle_off" onClick={() => bulkSetActive(false)} disabled={bulkBusy || healthChecking}>
                    Deactivate
                  </Button>
                  <Button type="button" size="sm" variant="secondary" icon="delete" onClick={bulkDelete} disabled={bulkBusy || healthChecking}>
                    Delete
                  </Button>
                  <Button type="button" size="sm" variant="ghost" onClick={clearSelection} disabled={bulkBusy || healthChecking}>
                    Clear
                  </Button>
                </>
              )}
            </div>
          </div>
        )}

        {freeLaneBindings.rotation.length > 0 && (
          <div className="flex items-start gap-2 border-b border-[var(--border-subtle)] bg-[var(--info-wash)] px-4 py-3 text-xs text-[var(--text)] sm:px-5">
            <Icon name="sync_alt" size={18} className="mt-0.5 shrink-0 text-[var(--info)]" />
            <p className="m-0">
              Rotation active for {freeLaneBindings.rotation.map((lane) => `${lane.providerId} (${lane.strategy})`).join(", ")}. Every active pool is used, and the free lane refuses direct egress if none is usable.
            </p>
          </div>
        )}

        {!loadError && settingsLoadFailed && (
          <div
            data-testid="secondary-load-warning"
            role="status"
            className="flex items-start gap-2 border-b border-[var(--border-subtle)] bg-[var(--warning-wash)] px-4 py-3 text-xs text-[var(--text)] sm:px-5"
          >
            <Icon name="warning" size={18} className="mt-0.5 shrink-0 text-[var(--warning)]" />
            <span>Couldn&apos;t load settings, so free-lane bindings are not shown. The pool list below is current.</span>
          </div>
        )}

        {loadError ? (
          <div className="p-4 sm:p-5">
            <LoadFailedState
              title="Couldn't load proxy pools"
              message="The proxy pool list could not be loaded, so nothing below reflects saved pools. Retry to load them again."
              onRetry={retryLoad}
              retrying={retrying}
            />
          </div>
        ) : proxyPools.length === 0 ? (
          <div className="flex flex-col items-center gap-3 px-4 py-10 text-center sm:px-5">
            <span aria-hidden="true" className="grid size-12 place-items-center rounded-[var(--radius-pill)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
              <Icon name="route" size={24} />
            </span>
            <div className="min-w-0">
              <p className="m-0 text-sm font-semibold text-[var(--text)]">No proxy pool entries yet</p>
              <p className="m-0 mt-1 text-sm text-[var(--text-muted)]">Create a proxy pool entry, then assign it to connections.</p>
            </div>
            <Button type="button" icon="add" onClick={openCreateModal}>
              Add Proxy Pool
            </Button>
          </div>
        ) : proxyPools.map((pool, index) => {
          const health = getHealthState(pool.testStatus);
          const freeLaneProviders = freeLaneBindings.pools[pool.id] || [];
          const boundCount = Number.isFinite(Number(pool.boundConnectionCount)) ? Number(pool.boundConnectionCount) : 0;
          return (
            <article
              key={pool.id}
              className="proxy-pool-row grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-2 border-b border-[var(--border-subtle)] px-3 py-3 last:border-b-0 hover:bg-[var(--surface-hover)] sm:px-4 md:grid-cols-[auto_2rem_minmax(0,1fr)_auto] md:px-5"
            >
              <label className="flex size-11 min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-control)]">
                <input
                  type="checkbox"
                  checked={selectedIds.includes(pool.id)}
                  onChange={() => toggleSelect(pool.id)}
                  className="size-4 accent-[var(--accent)]"
                  aria-label={`Select ${pool.name}`}
                />
              </label>
              <span className="hidden pt-2.5 font-mono text-xs font-semibold tabular-nums text-[var(--accent)] md:block" aria-hidden="true">
                {String(index + 1).padStart(2, "0")}
              </span>
              <div className="min-w-0 py-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <h3 className="m-0 min-w-0 break-words text-sm font-semibold text-[var(--text)]">{pool.name}</h3>
                  <span className={`proxy-status-pill inline-flex items-center gap-1.5 rounded-[var(--radius-pill)] border px-2 py-0.5 text-micro font-medium ${health.pill}`}>
                    <span aria-hidden="true" className={`proxy-status-dot size-1.5 rounded-full ${health.dot}`} />
                    {health.label}
                  </span>
                  <span className={pool.isActive
                    ? "proxy-status-pill inline-flex items-center gap-1.5 rounded-[var(--radius-pill)] border border-[var(--success)] bg-[var(--success-pill-bg)] px-2 py-0.5 text-micro font-medium text-[var(--success)]"
                    : "proxy-status-pill inline-flex items-center gap-1.5 rounded-[var(--radius-pill)] border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-0.5 text-micro font-medium text-[var(--text-muted)]"}
                  >
                    <span aria-hidden="true" className={`proxy-status-dot size-1.5 rounded-full ${pool.isActive ? "bg-[var(--success)]" : "bg-[var(--text-subtle)]"}`} />
                    {pool.isActive ? "Active" : "Inactive"}
                  </span>
                  {pool.strictProxy === true && (
                    <span className="proxy-status-pill inline-flex items-center gap-1.5 rounded-[var(--radius-pill)] border border-[var(--info)] bg-[var(--info-pill-bg)] px-2 py-0.5 text-micro font-medium text-[var(--info)]">
                      <Icon name="lock" size={12} />
                      Strict
                    </span>
                  )}
                </div>

                <div className="mt-2 flex min-w-0 flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
                  <span className="text-micro font-medium uppercase tracking-[0.04em] text-[var(--text-muted)]">Proxy URL</span>
                  <MaskedProxyValue
                    masked={pool.proxyUrlMasked || "***"}
                    revealUrl={`/api/proxy-pools/${pool.id}/reveal`}
                    hasAuth={pool.hasProxyAuth === true}
                  />
                </div>

                <dl className="m-0 mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--text-muted)]">
                  <div className="flex items-center gap-1">
                    <dt className="m-0">Bound</dt>
                    <dd className="data-text m-0 text-[var(--text)]">{boundCount}</dd>
                  </div>
                  <div className="flex items-center gap-1">
                    <dt className="m-0">Last tested</dt>
                    <dd className="m-0 text-[var(--text)]">{formatDateTime(pool.lastTestedAt)}</dd>
                  </div>
                  <div className="flex items-center gap-1">
                    <dt className="m-0">No proxy</dt>
                    <dd className="m-0 text-[var(--text)]">{pool.noProxy ? "configured" : "none"}</dd>
                  </div>
                  {pool.type && (
                    <div className="flex items-center gap-1">
                      <dt className="m-0">Relay</dt>
                      <dd className="m-0 text-[var(--text)]">{pool.type}</dd>
                    </div>
                  )}
                  {freeLaneProviders.length ? (
                    <div className="flex items-center gap-1">
                      <dt className="m-0">Free lane</dt>
                      <dd className="m-0 text-[var(--accent)]">{freeLaneProviders.join(", ")}</dd>
                    </div>
                  ) : null}
                </dl>

                {pool.lastError && (
                  <p className="m-0 mt-2 flex items-start gap-1.5 break-words rounded-[var(--radius-compact)] bg-[var(--danger-wash)] px-2 py-1.5 text-xs text-[var(--danger)]">
                    <Icon name="error" size={14} className="mt-0.5 shrink-0" />
                    <span className="min-w-0 break-words">{redactSensitiveText(pool.lastError)}</span>
                  </p>
                )}
              </div>

              <div className="col-span-2 flex flex-wrap items-center justify-start gap-2 md:col-span-1 md:justify-end md:pt-2">
                <Toggle
                  ariaLabel={pool.isActive ? `Disable ${pool.name}` : `Enable ${pool.name}`}
                  size="sm"
                  checked={pool.isActive === true}
                  onChange={() => handleToggleActive(pool)}
                  title={pool.isActive ? "Disable" : "Enable"}
                />
                <button
                  type="button"
                  onClick={() => handleTest(pool.id)}
                  className="proxy-icon-button inline-flex size-11 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50"
                  aria-label={`Test ${pool.name}`}
                  title="Test proxy"
                  disabled={testingId === pool.id}
                >
                  <Icon name={testingId === pool.id ? "progress_activity" : "science"} size={18} />
                </button>
                <button
                  type="button"
                  onClick={() => openEditModal(pool)}
                  className="proxy-icon-button inline-flex size-11 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
                  aria-label={`Edit ${pool.name}`}
                  title="Edit"
                >
                  <Icon name="edit" size={18} />
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(pool)}
                  className="proxy-icon-button inline-flex size-11 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--danger)] transition-colors hover:bg-[var(--danger-wash)]"
                  aria-label={`Delete ${pool.name}`}
                  title="Delete"
                >
                  <Icon name="delete" size={18} />
                </button>
              </div>
            </article>
          );
        })}
      </section>

      <Modal
        isOpen={showBatchImportModal}
        title="Batch Import Proxies"
        onClose={closeBatchImportModal}
        footer={(
          <>
            <Button type="button" variant="secondary" onClick={closeBatchImportModal} disabled={importing}>
              Cancel
            </Button>
            <Button type="button" onClick={handleBatchImport} disabled={!batchImportText.trim() || importing}>
              {importing ? "Importing..." : "Import"}
            </Button>
          </>
        )}
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="proxy-batch-import" className="text-sm font-medium text-[var(--text)]">
              Paste Proxy List (One per line)
            </label>
            <textarea
              id="proxy-batch-import"
              value={batchImportText}
              onChange={(e) => setBatchImportText(e.target.value)}
              placeholder={"http://user:pass@127.0.0.1:7897\n127.0.0.1:7897:user:pass"}
              aria-describedby="proxy-batch-import-help"
              className="min-h-[180px] w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)] placeholder:text-[var(--input-placeholder)] transition-colors focus:border-[var(--accent)]"
            />
            <p id="proxy-batch-import-help" className="m-0 text-xs text-[var(--text-muted)]">
              Supported formats: protocol://user:pass@host:port, host:port:user:pass
            </p>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={showVercelModal}
        title="Deploy Vercel Relay"
        onClose={closeVercelModal}
        footer={(
          <>
            <Button type="button" variant="secondary" onClick={closeVercelModal} disabled={deploying}>
              Cancel
            </Button>
            <Button type="button" onClick={handleVercelDeploy} disabled={!vercelForm.vercelToken.trim() || deploying}>
              {deploying ? "Deploying... (may take ~1 min)" : "Deploy"}
            </Button>
          </>
        )}
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-muted)] p-4">
            <p className="m-0 text-sm font-semibold text-[var(--text)]">What is Vercel Relay?</p>
            <p className="m-0 text-xs leading-5 text-[var(--text-muted)]">
              Deploys an edge relay function to Vercel. All AI provider requests will be forwarded through Vercel&apos;s edge network, masking your real IP from providers.
            </p>
            <ul className="m-0 list-disc space-y-1 ps-4 text-xs leading-5 text-[var(--text-muted)]">
              <li>Your IP is replaced by Vercel&apos;s dynamic edge IPs (hundreds of IPs across 20+ global regions)</li>
              <li>Vercel serves millions of apps, so providers can&apos;t block Vercel IPs without affecting legitimate traffic</li>
              <li>Free tier: 100GB bandwidth/month, 500K edge invocations</li>
              <li>Deploy multiple relays on different accounts for more IP diversity</li>
            </ul>
          </div>
          <Input
            label="Vercel API Token"
            value={vercelForm.vercelToken}
            onChange={(e) => setVercelForm((prev) => ({ ...prev, vercelToken: e.target.value }))}
            placeholder="your-vercel-api-token"
            hint={<>Token is used once for deployment and not stored. <a href="https://vercel.com/account/tokens" target="_blank" rel="noopener noreferrer" className="font-medium text-[var(--accent)] underline-offset-2 hover:text-[var(--accent-hover)] hover:underline">Get token</a></>}
            type="password"
          />
          <Input
            label="Project Name"
            value={vercelForm.projectName}
            onChange={(e) => setVercelForm((prev) => ({ ...prev, projectName: e.target.value }))}
            placeholder="my-relay"
            hint="Unique name for your Vercel project. Leave empty for auto-generated name."
          />
        </div>
      </Modal>

      <Modal
        isOpen={showCloudflareModal}
        title="Deploy Cloudflare Relay"
        onClose={closeCloudflareModal}
        footer={(
          <>
            <Button type="button" variant="secondary" onClick={closeCloudflareModal} disabled={deploying}>
              Cancel
            </Button>
            <Button type="button" onClick={handleCloudflareDeploy} disabled={!cloudflareForm.accountId.trim() || !cloudflareForm.apiToken.trim() || deploying}>
              {deploying ? "Deploying..." : "Deploy Worker"}
            </Button>
          </>
        )}
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-muted)] p-4">
            <p className="m-0 text-sm font-semibold text-[var(--text)]">What is Cloudflare Relay?</p>
            <p className="m-0 text-xs leading-5 text-[var(--text-muted)]">
              Deploys a Cloudflare Worker as a proxy relay. All AI provider requests will be forwarded through Cloudflare&apos;s global edge network.
            </p>
            <ul className="m-0 list-disc space-y-1 ps-4 text-xs leading-5 text-[var(--text-muted)]">
              <li>High performance global routing and IP masking via Cloudflare Workers</li>
              <li>Free tier: 100,000 requests per day</li>
              <li>Requires Cloudflare Account ID and a Workers API Token (Edit Workers permission)</li>
            </ul>
            <div className="mt-1 border-t border-[var(--border-subtle)] pt-2 text-xs leading-5 text-[var(--text-muted)]">
              <p className="m-0 mb-1 font-semibold text-[var(--text)]">How to generate your API Token:</p>
              <ol className="m-0 list-decimal space-y-1 ps-4">
                <li>Go to <strong>My Profile</strong> → <strong>API Tokens</strong> → <strong>Create Token</strong></li>
                <li>Scroll down to <strong>Custom Token</strong> and click <strong>Get started</strong></li>
                <li>Under <strong>Permissions</strong>: Account | Workers Scripts | Edit</li>
                <li>Under <strong>Account Resources</strong>: Include | Account | <em>Your Account Name</em></li>
                <li>Click <strong>Continue to summary</strong> → <strong>Create Token</strong></li>
              </ol>
            </div>
          </div>
          <Input
            label="Account ID"
            value={cloudflareForm.accountId}
            onChange={(e) => setCloudflareForm((prev) => ({ ...prev, accountId: e.target.value }))}
            placeholder="your-cloudflare-account-id"
            hint={<>Found on the right side of the Cloudflare dashboard overview page.</>}
          />
          <Input
            label="API Token"
            value={cloudflareForm.apiToken}
            onChange={(e) => setCloudflareForm((prev) => ({ ...prev, apiToken: e.target.value }))}
            placeholder="your-cloudflare-api-token"
            hint={<>Requires &quot;Workers Scripts: Edit&quot; permission. <a href="https://dash.cloudflare.com/profile/api-tokens" target="_blank" rel="noopener noreferrer" className="font-medium text-[var(--accent)] underline-offset-2 hover:text-[var(--accent-hover)] hover:underline">Get token</a></>}
            type="password"
          />
          <Input
            label="Worker Name"
            value={cloudflareForm.projectName}
            onChange={(e) => setCloudflareForm((prev) => ({ ...prev, projectName: e.target.value }))}
            placeholder="my-relay"
            hint="Unique name for your Cloudflare Worker. Leave empty for auto-generated name."
          />
        </div>
      </Modal>

      <Modal
        isOpen={showDenoModal}
        title="Deploy Deno Relay"
        onClose={closeDenoModal}
        footer={(
          <>
            <Button type="button" variant="secondary" onClick={closeDenoModal} disabled={deploying}>
              Cancel
            </Button>
            <Button type="button" onClick={handleDenoDeploy} disabled={!denoForm.denoToken.trim() || deploying}>
              {deploying ? "Deploying..." : "Deploy Relay"}
            </Button>
          </>
        )}
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-muted)] p-4">
            <p className="m-0 text-sm font-semibold text-[var(--text)]">What is Deno Relay?</p>
            <p className="m-0 text-xs leading-5 text-[var(--text-muted)]">
              Deploys a relay worker to Deno Deploy&apos;s global edge network. All AI provider requests are forwarded through Deno&apos;s edge, masking your real IP.
            </p>
            <ul className="m-0 list-disc space-y-1 ps-4 text-xs leading-5 text-[var(--text-muted)]">
              <li>Deno Deploy v2 runs on a high-performance global edge network</li>
              <li>Free tier: 1M requests &amp; 100GiB outbound traffic per month</li>
              <li>No per-request CPU time limits (unlike Vercel/Cloudflare)</li>
              <li>Support up to 20 active apps &amp; 50 custom domains</li>
              <li>Deploy multiple relays for maximum IP diversity</li>
            </ul>
            <div className="mt-1 border-t border-[var(--border-subtle)] pt-2 text-xs leading-5 text-[var(--text-muted)]">
              <p className="m-0 mb-1 font-semibold text-[var(--text)]">How to generate API token:</p>
              <ol className="m-0 list-decimal space-y-1 ps-4">
                <li>Go to <strong>console.deno.com</strong></li>
                <li>Select your <strong>Organization</strong> → <strong>Settings</strong> → <strong>Organization Tokens</strong></li>
                <li>Create a <strong>Organization Token</strong> (prefix <strong>ddo_</strong>)</li>
              </ol>
            </div>
          </div>
          <Input
            label="Deno Deploy API Token"
            value={denoForm.denoToken}
            onChange={(e) => setDenoForm((prev) => ({ ...prev, denoToken: e.target.value }))}
            placeholder="ddo_xxxxxxxxxxxxxxxx"
            hint={<>Token is used once for deployment, not stored. Found in Organization Settings.</>}
            type="password"
          />
          <Input
            label="Organization Domain"
            value={denoForm.orgDomain}
            onChange={(e) => setDenoForm((prev) => ({ ...prev, orgDomain: e.target.value }))}
            placeholder="your-org.deno.net"
            hint="Organization's default domain. Your relay URL will be in the format: https://my-relay.your-org.deno.net"
          />
          <Input
            label="App Name"
            value={denoForm.projectName}
            onChange={(e) => setDenoForm((prev) => ({ ...prev, projectName: e.target.value }))}
            placeholder="deno-relay"
            hint="Unique app name. Leave empty for auto-generated name."
          />
        </div>
      </Modal>

      <Drawer
        isOpen={showFormModal}
        onClose={closeFormModal}
        title={editingProxyPool ? "Edit Proxy Pool" : "Add Proxy Pool"}
        width="md"
      >
        <div className="flex flex-col gap-4">
          {editingProxyPool ? (
            <p className="m-0 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-xs leading-5 text-[var(--text-muted)]">
              Saved URL and bypass list stay masked. Leave those fields blank to keep them unchanged.
            </p>
          ) : null}
          <Input
            label="Name"
            value={formData.name}
            onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}
            placeholder="Office Proxy"
          />
          <Input
            label="Proxy URL"
            type="password"
            value={formData.proxyUrl}
            onChange={(e) => setFormData((prev) => ({ ...prev, proxyUrl: e.target.value }))}
            placeholder="http://127.0.0.1:7897"
            hint={editingProxyPool ? "Leave blank to keep the current URL." : undefined}
          />
          <Input
            label="No Proxy"
            value={formData.noProxy}
            onChange={(e) => setFormData((prev) => ({ ...prev, noProxy: e.target.value }))}
            placeholder="localhost,127.0.0.1,.internal"
            hint="Comma-separated hosts/domains to bypass proxy"
          />

          <div className="flex flex-col divide-y divide-[var(--border-subtle)] rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)]">
            <div className="flex items-center justify-between gap-4 px-4 py-3">
              <div className="min-w-0">
                <p className="m-0 text-sm font-medium text-[var(--text)]">Active</p>
                <p className="m-0 mt-0.5 text-xs text-[var(--text-muted)]">Inactive pools are ignored by runtime resolution.</p>
              </div>
              <Toggle
                ariaLabel="Pool active"
                checked={formData.isActive === true}
                onChange={() => setFormData((prev) => ({ ...prev, isActive: !prev.isActive }))}
                disabled={saving}
              />
            </div>
            <div className="flex items-center justify-between gap-4 px-4 py-3">
              <div className="min-w-0">
                <p className="m-0 text-sm font-medium text-[var(--text)]">Strict Proxy</p>
                <p className="m-0 mt-0.5 text-xs text-[var(--text-muted)]">Fail request if proxy is unreachable instead of falling back to direct.</p>
              </div>
              <Toggle
                ariaLabel="Strict proxy"
                checked={formData.strictProxy === true}
                onChange={() => setFormData((prev) => ({ ...prev, strictProxy: !prev.strictProxy }))}
                disabled={saving}
              />
            </div>
          </div>

          <div className="flex flex-col gap-2 border-t border-[var(--border-subtle)] pt-4 sm:flex-row sm:justify-end">
            <Button type="button" variant="secondary" onClick={closeFormModal} disabled={saving}>
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleSave}
              disabled={!formData.name.trim() || (!editingProxyPool && !formData.proxyUrl.trim()) || saving}
            >
              {saving ? "Saving..." : "Save"}
            </Button>
          </div>
        </div>
      </Drawer>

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
