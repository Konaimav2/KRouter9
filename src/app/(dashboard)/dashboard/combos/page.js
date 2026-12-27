"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Button,
  ConfirmModal,
  DashboardPage,
  Icon,
  LoadFailedState,
  Loading,
  PageHeader,
  Panel,
  PanelBody,
  PanelHeader,
} from "@/shared/components";
import { buildModelGroups } from "@/shared/utils/selectableModels";
import { useNotificationStore } from "@/store/notificationStore";
import ComboFormDrawer from "./components/ComboFormDrawer";
import ComboRouteRow from "./components/ComboRouteRow";
import RoutingExplainer from "./components/RoutingExplainer";
import CapacityAdapterSection, {
  CAPACITY_ADAPTER_CAPS,
  EMPTY_CAPACITY_ADAPTER,
  normalizeCapEntry,
} from "./components/CapacityAdapterSection";

export default function CombosPage() {
  const notify = useNotificationStore.getState();

  const [combos, setCombos] = useState([]);
  const [connections, setConnections] = useState([]);
  const [aliases, setAliases] = useState({});
  const [comboStrategies, setComboStrategies] = useState({});
  const [capacityAdapter, setCapacityAdapter] = useState(EMPTY_CAPACITY_ADAPTER);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retrying, setRetrying] = useState(false);

  const [editor, setEditor] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [testStates, setTestStates] = useState({});

  // Coalesces capacity-adapter success toasts: one toast 1.5s after the last
  // successful PATCH, keeping exactly one live toast however slowly the user edits.
  const adapterToastTimerRef = useRef(null);
  const adapterToastIdRef = useRef(null);

  useEffect(() => () => clearTimeout(adapterToastTimerRef.current), []);

  const loadAll = useCallback(async () => {
    const [combosRes, providersRes, settingsRes, aliasesRes] = await Promise.all([
      fetch("/api/combos", { cache: "no-store" }),
      fetch("/api/providers?mode=full", { cache: "no-store" }),
      fetch("/api/settings", { cache: "no-store" }),
      fetch("/api/models/alias", { cache: "no-store" }),
    ]);
    const [combosData, providersData, settingsData, aliasesData] = await Promise.all([
      combosRes.json().catch(() => ({})),
      providersRes.json().catch(() => ({})),
      settingsRes.json().catch(() => ({})),
      aliasesRes.json().catch(() => ({})),
    ]);
    if (!combosRes.ok) throw new Error(`Combos could not be loaded${combosData.error ? `: ${combosData.error}` : "."}`);
    if (!providersRes.ok) throw new Error(`Provider connections could not be loaded${providersData.error ? `: ${providersData.error}` : "."}`);
    if (!settingsRes.ok) throw new Error(`Routing settings could not be loaded${settingsData.error ? `: ${settingsData.error}` : "."}`);
    if (!aliasesRes.ok) throw new Error(`Model aliases could not be loaded${aliasesData.error ? `: ${aliasesData.error}` : "."}`);
    const rawAdapter = settingsData.capacityAdapter || {};
    const normalizedAdapter = {};
    for (const cap of CAPACITY_ADAPTER_CAPS) {
      normalizedAdapter[cap.key] = normalizeCapEntry(rawAdapter[cap.key]);
    }
    return {
      combos: Array.isArray(combosData.combos) ? combosData.combos : [],
      connections: Array.isArray(providersData.connections) ? providersData.connections : [],
      comboStrategies: settingsData.comboStrategies && typeof settingsData.comboStrategies === "object"
        ? settingsData.comboStrategies
        : {},
      aliases: aliasesData.aliases && typeof aliasesData.aliases === "object" ? aliasesData.aliases : {},
      capacityAdapter: normalizedAdapter,
    };
  }, []);

  useEffect(() => {
    let alive = true;
    loadAll()
      .then((data) => {
        if (!alive) return;
        setCombos(data.combos);
        setConnections(data.connections);
        setComboStrategies(data.comboStrategies);
        setAliases(data.aliases);
        setCapacityAdapter(data.capacityAdapter);
        setError("");
      })
      .catch((err) => {
        if (!alive) return;
        setError(err.message || "Combos could not be loaded.");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [loadAll]);

  const retryLoad = async () => {
    setRetrying(true);
    setLoading(true);
    setError("");
    try {
      const data = await loadAll();
      setCombos(data.combos);
      setConnections(data.connections);
      setComboStrategies(data.comboStrategies);
      setAliases(data.aliases);
      setCapacityAdapter(data.capacityAdapter);
    } catch (err) {
      setError(err.message || "Combos could not be loaded.");
    } finally {
      setLoading(false);
      setRetrying(false);
    }
  };

  const refresh = async () => {
    const data = await loadAll();
    setCombos(data.combos);
    setConnections(data.connections);
    setComboStrategies(data.comboStrategies);
    setAliases(data.aliases);
    setCapacityAdapter(data.capacityAdapter);
    setError("");
  };

  // D6: coalesces capacity-adapter success toasts; clears the pending toast
  // timer on failure or unmount so a stale "saved" never fires after a revert.
  const handleSetCapacityAdapter = async (next) => {
    const previous = capacityAdapter;
    setCapacityAdapter(next);
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ capacityAdapter: next }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setActionError("");
      clearTimeout(adapterToastTimerRef.current);
      adapterToastTimerRef.current = setTimeout(() => {
        adapterToastTimerRef.current = null;
        if (adapterToastIdRef.current != null) notify.removeNotification(adapterToastIdRef.current);
        adapterToastIdRef.current = notify.success("Capacity adapter saved");
      }, 1500);
    } catch (err) {
      clearTimeout(adapterToastTimerRef.current);
      adapterToastTimerRef.current = null;
      setCapacityAdapter(previous);
      setActionError(err.message || "Could not save the capacity adapter.");
    }
  };

  const llmCombos = useMemo(
    () => combos.filter((combo) => !combo.kind || combo.kind === "llm"),
    [combos]
  );

  const modelGroups = useMemo(() => {
    const active = connections.filter((conn) => conn.isActive !== false);
    const groups = buildModelGroups({
      connections: active,
      allConnections: connections,
      modelAliases: aliases,
    });
    return Object.entries(groups)
      .map(([id, group]) => ({ id, ...group }))
      .filter((group) => Array.isArray(group.models) && group.models.length > 0);
  }, [connections, aliases]);

  const handleSaved = async (result) => {
    const mode = editor?.mode;
    setEditor(null);
    if (result?.warning) notify.warning(result.warning);
    else notify.success(mode === "create" ? "Combo created." : "Combo saved.");
    try {
      await refresh();
    } catch (err) {
      setError(err.message || "Combos could not be reloaded.");
    }
  };

  const handleDelete = async () => {
    const target = deleteTarget;
    if (!target) return;
    setDeleteBusy(true);
    setActionError("");
    try {
      const res = await fetch(`/api/combos/${encodeURIComponent(target.id)}`, { method: "DELETE" });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload.error || "Could not delete the combo.");
      setCombos((prev) => prev.filter((combo) => combo.id !== target.id));
      setDeleteTarget(null);
      notify.success(`Combo "${target.name}" deleted.`);
    } catch (err) {
      setDeleteTarget(null);
      setActionError(err.message || "Could not delete the combo.");
      notify.error(err.message || "Could not delete the combo.");
    } finally {
      setDeleteBusy(false);
    }
  };

  const handleTest = async (combo) => {
    setTestStates((prev) => ({ ...prev, [combo.id]: { pending: true } }));
    try {
      const res = await fetch("/api/models/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: combo.name }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload.error || `Test request failed with status ${res.status}.`);
      const next = {
        pending: false,
        ok: payload.ok === true,
        latencyMs: payload.latencyMs,
        error: payload.error || "",
      };
      setTestStates((prev) => ({ ...prev, [combo.id]: next }));
      if (next.ok) {
        notify.success(`Combo "${combo.name}" responded${Number.isFinite(payload.latencyMs) ? ` in ${payload.latencyMs} ms` : ""}.`);
      } else {
        notify.error(`Combo "${combo.name}" failed: ${payload.error || "Request failed"}.`);
      }
    } catch (err) {
      const next = { pending: false, ok: false, error: err.message || "Test failed." };
      setTestStates((prev) => ({ ...prev, [combo.id]: next }));
      notify.error(next.error);
    }
  };

  return (
    <DashboardPage>
      <PageHeader
        eyebrow="Operate"
        title="Combos"
        description="Route one model name across an ordered chain of provider models."
        actions={
          <Button icon="add" onClick={() => setEditor({ mode: "create" })} disabled={loading || Boolean(error)}>
            Create combo
          </Button>
        }
      />

      {loading ? (
        <Panel className="min-w-0 overflow-hidden">
          <PanelBody>
            <Loading label="Loading combos" rows={5} />
          </PanelBody>
        </Panel>
      ) : error ? (
        <LoadFailedState
          title="Could not load combos"
          message={`${error} Routes stay hidden until this read succeeds.`}
          onRetry={retryLoad}
          retrying={retrying}
        />
      ) : (
        <div className="flex min-w-0 flex-col gap-5">
          {actionError ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-wash)] px-3 py-2 text-sm text-[var(--text)]"
            >
              <Icon name="error" size={18} className="mt-0.5 shrink-0 text-[var(--danger)]" />
              <span className="min-w-0 flex-1 break-words">{actionError}</span>
              <button
                type="button"
                onClick={() => setActionError("")}
                aria-label="Dismiss error"
                className="hit-target -me-1 grid size-8 shrink-0 place-items-center rounded-[var(--radius-compact)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)]"
              >
                <Icon name="close" size={16} />
              </button>
            </div>
          ) : null}

          <Panel className="min-w-0 overflow-hidden">
            <PanelHeader title="Routes" count={llmCombos.length} />
            <PanelBody className="min-w-0">
              {llmCombos.length === 0 ? (
                <div className="flex flex-col items-center gap-3 py-8 text-center">
                  <span className="grid size-12 place-items-center rounded-full border border-[var(--border)] bg-[var(--surface-muted)] text-[var(--accent)]">
                    <Icon name="account_tree" size={24} />
                  </span>
                  <p className="m-0 text-sm font-semibold text-[var(--text)]">No combos yet</p>
                  <p className="m-0 max-w-md text-sm leading-5 text-[var(--text-muted)]">
                    Create a combo to group provider models behind one name that clients can call as a
                    model id.
                  </p>
                  <Button icon="add" onClick={() => setEditor({ mode: "create" })}>
                    Create combo
                  </Button>
                </div>
              ) : (
                <ul className="m-0 flex list-none flex-col divide-y divide-[var(--border-subtle)] p-0">
                  {llmCombos.map((combo, index) => (
                    <ComboRouteRow
                      key={combo.id}
                      index={index}
                      combo={combo}
                      strategy={comboStrategies[combo.name] || {}}
                      testState={testStates[combo.id]}
                      onEdit={(target) => setEditor({ mode: "edit", combo: target })}
                      onDelete={(target) => {
                        setActionError("");
                        setDeleteTarget(target);
                      }}
                      onTest={handleTest}
                    />
                  ))}
                </ul>
              )}
            </PanelBody>
          </Panel>

          <Panel className="min-w-0 overflow-hidden">
            <PanelHeader title="Routing model" />
            <PanelBody>
              <RoutingExplainer />
            </PanelBody>
          </Panel>

          <Panel className="min-w-0 overflow-hidden">
            <PanelHeader title="Capacity adapters">
              <p className="m-0 w-full text-xs text-[var(--text-muted)]">
                Capability-specific fallback pools remain independent from combos.
              </p>
            </PanelHeader>
            <CapacityAdapterSection
              capacityAdapter={capacityAdapter}
              onChange={handleSetCapacityAdapter}
              modelGroups={modelGroups}
            />
          </Panel>
        </div>
      )}

      {editor ? (
        <ComboFormDrawer
          key={editor.mode === "edit" ? editor.combo.id : "create"}
          open
          mode={editor.mode}
          combo={editor.mode === "edit" ? editor.combo : null}
          strategy={editor.mode === "edit" ? comboStrategies[editor.combo.name] || {} : {}}
          modelGroups={modelGroups}
          onClose={() => setEditor(null)}
          onSaved={handleSaved}
        />
      ) : null}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => !deleteBusy && setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete combo"
        message={
          deleteTarget
            ? `Delete combo "${deleteTarget.name}"? This removes the route name but does not delete provider models.`
            : ""
        }
        confirmLabel="Delete combo"
        cancelLabel="Cancel"
        danger
        confirming={deleteBusy}
      />
    </DashboardPage>
  );
}
