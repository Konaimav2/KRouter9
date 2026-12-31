"use client";

import Icon from "@/shared/components/Icon";
import { useState, useEffect, useRef } from "react";
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors } from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { restrictToVerticalAxis, restrictToParentElement } from "@dnd-kit/modifiers";
import { Badge, Button, Modal, Input, CardSkeleton, ModelSelectModal, ConfirmModal, CapacityBadges, Toggle } from "@/shared/components";
import PageHeader from "@/shared/components/PageHeader";
import Disclosure from "@/shared/components/Disclosure";
import LoadFailedState from "@/shared/components/LoadFailedState";
import { useNotificationStore } from "@/store/notificationStore";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";
import { useModelCaps } from "@/shared/hooks/useModelCaps";
import { isOpenAICompatibleProvider, isAnthropicCompatibleProvider } from "@/shared/constants/providers";

// Validate combo name: only a-z, A-Z, 0-9, -, _
const VALID_NAME_REGEX = /^[a-zA-Z0-9_.\-]+$/;

// Capacity adapter: global fallback pools of models per input-modality capability.
// A request needing a capability the target model/combo lacks switches straight
// to the first enabled model here instead of erroring or dropping the data.
const CAPACITY_ADAPTER_CAPS = [
  { key: "vision", label: "Vision", icon: "visibility", desc: "Images" },
  // pdf, videoInput temporarily hidden - no translator support yet for those blocks.
  { key: "audioInput", label: "Audio", icon: "graphic_eq", desc: "Audio input" },
];
// Retired IDs must never become the default: oc/mimo-v2.5-free stopped being served
// upstream (verified 2026-10-25), so the successor keeps an emptied combo routable.
const DEFAULT_FALLBACK_MODEL = "oc/mimo-v2.6-flash-free";
const EMPTY_CAP_ENTRY = { enabled: true, roundRobin: false, models: [] };
const EMPTY_CAPACITY_ADAPTER = {
  vision: { ...EMPTY_CAP_ENTRY },
  pdf: { ...EMPTY_CAP_ENTRY },
  audioInput: { ...EMPTY_CAP_ENTRY },
  videoInput: { ...EMPTY_CAP_ENTRY },
};
// Backward-compat: legacy stored form was an array of {model, enabled}.
function normalizeCapEntry(entry) {
  if (Array.isArray(entry)) {
    return { enabled: true, roundRobin: false, models: entry.map((e) => e?.model || e).filter(Boolean) };
  }
  if (entry && typeof entry === "object") {
    return {
      enabled: entry.enabled !== false,
      roundRobin: !!entry.roundRobin,
      models: Array.isArray(entry.models) ? entry.models.filter(Boolean) : [],
    };
  }
  return { ...EMPTY_CAP_ENTRY };
}

export default function CombosPage() {
  const [combos, setCombos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [openComboId, setOpenComboId] = useState(null);
  const [activeProviders, setActiveProviders] = useState([]);
  const [comboStrategies, setComboStrategies] = useState({});
  const [capacityAdapter, setCapacityAdapter] = useState(EMPTY_CAPACITY_ADAPTER);
  const { getCaps } = useModelCaps();
  const [confirmState, setConfirmState] = useState(null);
  const [fetchError, setFetchError] = useState("");
  const [actionError, setActionError] = useState("");
  const { copied, copy } = useCopyToClipboard();
  const notify = useNotificationStore();
  // Coalesces capacity-adapter success toasts: one toast 1.5 s after the last successful PATCH.
  const adapterToastTimerRef = useRef(null);
  const adapterToastIdRef = useRef(null);

  useEffect(() => () => clearTimeout(adapterToastTimerRef.current), []);

  useEffect(() => {
    // Initial load intentionally synchronizes remote state after mount.
    // eslint-disable-next-line react-hooks/immutability
    fetchData();
  }, []);

  const fetchData = async () => {
    setFetchError("");
    try {
      const [combosRes, providersRes, settingsRes] = await Promise.all([
        fetch("/api/combos"),
        fetch("/api/providers?mode=full"),
        fetch("/api/settings"),
      ]);
      const combosData = await combosRes.json();
      const providersData = await providersRes.json();
      const settingsData = settingsRes.ok ? await settingsRes.json() : {};
      if (!combosRes.ok) setFetchError("Combos could not be loaded. Retry without losing adapter controls.");
      if (!providersRes.ok) setFetchError((current) => current || "Provider models could not be loaded. Retry to restore model selection.");
      
      // Only LLM combos here - webSearch/webFetch combos belong to media-providers/web
      if (combosRes.ok) setCombos((combosData.combos || []).filter(c => !c.kind || c.kind === "llm"));
      if (providersRes.ok) {
        setActiveProviders((providersData.connections || []).filter((c) => c.isActive !== false));
      }
      setComboStrategies(settingsData.comboStrategies || {});
      const rawAdapter = settingsData.capacityAdapter || {};
      const normalized = {};
      for (const cap of CAPACITY_ADAPTER_CAPS) {
        normalized[cap.key] = normalizeCapEntry(rawAdapter[cap.key]);
      }
      setCapacityAdapter(normalized);
    } catch (error) {
      console.log("Error fetching data:", error);
      setFetchError("Routing data could not be loaded. Check the gateway and retry.");
    } finally {
      setLoading(false);
    }
  };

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
        // Keep exactly one live adapter toast, however slowly the user edits.
        if (adapterToastIdRef.current != null) notify.removeNotification(adapterToastIdRef.current);
        adapterToastIdRef.current = notify.success("Capacity adapter saved");
      }, 1500);
    } catch (error) {
      clearTimeout(adapterToastTimerRef.current);
      adapterToastTimerRef.current = null;
      setCapacityAdapter(previous);
      setActionError(`Could not save the capacity adapter: ${error.message}. The previous setting is still active.`);
    }
  };

  const handleCreate = async (data) => {
    try {
      const res = await fetch("/api/combos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (res.ok) {
        await fetchData();
        setShowCreateModal(false);
        notify.success(`Combo “${data?.name}” created`);
        return { ok: true };
      }
      const err = await res.json();
      return { ok: false, error: err.error || "Failed to create combo" };
    } catch (error) {
      console.log("Error creating combo:", error);
      return { ok: false, error: "Network error. Check the gateway and retry." };
    }
  };

  const handleUpdate = async (id, data, oldName) => {
    try {
      const res = await fetch(`/api/combos/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (res.ok) {
        // comboStrategies is keyed by combo name - migrate the entry on rename
        // so the renamed route keeps its strategy instead of going stale.
        const nextName = data?.name;
        let migrationError = "";
        if (nextName && oldName && nextName !== oldName && comboStrategies[oldName]) {
          const updated = { ...comboStrategies };
          updated[nextName] = updated[oldName];
          delete updated[oldName];
          try {
            const migRes = await fetch("/api/settings", {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ comboStrategies: updated }),
            });
            if (!migRes.ok) migrationError = `HTTP ${migRes.status}`;
          } catch (error) {
            console.log("Error migrating combo strategy:", error);
            migrationError = "network error";
          }
          if (!migrationError) setComboStrategies(updated);
        }
        await fetchData();
        if (migrationError) {
          notify.warning(`Combo “${nextName}” saved, but its routing strategy could not be moved (${migrationError}). Re-select the strategy.`);
        } else {
          notify.success(`Combo “${data?.name || oldName}” saved`);
        }
        return { ok: true };
      }
      const err = await res.json();
      return { ok: false, error: err.error || "Failed to update combo" };
    } catch (error) {
      console.log("Error updating combo:", error);
      return { ok: false, error: "Network error. Check the gateway and retry." };
    }
  };

  const handleRename = async (id, oldName, newName, models) =>
    handleUpdate(id, { name: newName, models }, oldName);

  const handleDelete = async (id, name) => {
    setConfirmState({
      title: "Delete Combo",
      message: `Delete combo “${name}”? This removes the route alias but does not delete provider models.`,
      onConfirm: async () => {
        setConfirmState(null);
        try {
          const res = await fetch(`/api/combos/${id}`, { method: "DELETE" });
          if (res.ok) {
            setCombos(combos.filter(c => c.id !== id));
            notify.success(`Combo “${name}” deleted`);
          } else {
            let reason = `HTTP ${res.status}`;
            try {
              const err = await res.json();
              if (err?.error) reason = err.error;
            } catch {
              // Non-JSON body: keep the HTTP status as the reason.
            }
            notify.error(`Could not delete combo “${name}”: ${reason}`);
          }
        } catch (error) {
          console.log("Error deleting combo:", error);
          notify.error(`Could not delete combo “${name}”: network error. Check the gateway and retry.`);
        }
      }
    });
  };

  // Merge a per-combo strategy patch into settings.comboStrategies. Passing an empty
  // patch (strategy back to default "fallback") drops the entry entirely.
  const handleSetComboStrategy = async (comboName, patch) => {
    try {
      const updated = { ...comboStrategies };
      const next = { ...(updated[comboName] || {}), ...patch };
      // Prune to keep settings clean: default fallback with no extras = no entry.
      if (!next.fallbackStrategy || next.fallbackStrategy === "fallback") {
        delete updated[comboName];
      } else {
        updated[comboName] = next;
      }

      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ comboStrategies: updated }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      setComboStrategies(updated);
      setActionError("");
      notify.success("Combo strategy saved");
    } catch (error) {
      setActionError(`Could not save the combo strategy: ${error.message}. The previous strategy is still active.`);
    }
  };

  if (loading) {
    return (
      <div className="combo-page flex min-w-0 flex-col" role="status" aria-busy="true">
        <span className="sr-only">Loading routing configuration</span>
        <PageHeader
          title="Combos"
          description="Ordered model routes behind one alias."
          actions={<Button icon="add" aria-disabled="true" className="pointer-events-none opacity-50">Create combo</Button>}
        />
        <div className="grid gap-4">
          <CardSkeleton />
          <CardSkeleton />
          <CardSkeleton />
          <CardSkeleton />
        </div>
      </div>
    );
  }

  return (
    <div className="combo-page flex min-w-0 flex-col">
      <PageHeader
        title="Combos"
        description="Ordered model routes behind one alias. Fallback begins at position 01 and advances only when a model cannot serve the request."
        actions={<Button icon="add" onClick={() => setShowCreateModal(true)}>Create combo</Button>}
      />

      <div className="combo-sections flex min-w-0 flex-col gap-5">
        <section className="combo-panel overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-panel)]" aria-labelledby="combo-track-title">
          <header className="combo-panel__header flex min-h-14 flex-col gap-2 border-b border-[var(--border-subtle)] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <h2 id="combo-track-title" className="text-lg font-semibold text-[var(--text)]">Routes</h2>
              <p className="text-xs text-[var(--text-muted)]">{combos.length} ordered route{combos.length === 1 ? "" : "s"} in evaluation order.</p>
            </div>
            <p className="text-xs text-[var(--text-muted)]">Position 01 is tried first.</p>
          </header>

          {actionError && (
            <div className="flex flex-col gap-3 border-b border-[var(--border-subtle)] bg-[var(--danger-wash)] p-4 sm:flex-row sm:items-center sm:justify-between" role="alert">
              <span className="flex items-center gap-2 text-sm text-[var(--danger)]"><Icon name="error" />{actionError}</span>
              <Button size="sm" variant="secondary" onClick={() => setActionError("")}>Dismiss</Button>
            </div>
          )}
          {fetchError ? (
            <div className="p-4">
              <LoadFailedState title="Routing data could not be loaded" message={fetchError} onRetry={fetchData} />
            </div>
          ) : combos.length === 0 ? (
            <div className="combo-empty flex flex-col items-center gap-3 px-4 py-12 text-center">
              <span className="combo-empty__mark grid size-11 place-items-center rounded-[var(--radius-pill)] border border-[var(--border-strong)] bg-[var(--surface-muted)] text-[var(--accent)]">
                <Icon name="route" size={22} />
              </span>
              <p className="font-semibold text-[var(--text)]">No combos yet</p>
              <p className="mx-auto max-w-lg text-sm text-[var(--text-muted)]">Create an ordered route. Fallback begins at position 01 and advances only when a model cannot serve the request.</p>
              <Button icon="add" onClick={() => setShowCreateModal(true)}>Create combo</Button>
            </div>
          ) : (
            <ol className="combo-route-list m-0 flex list-none flex-col divide-y divide-[var(--border-subtle)] p-0">
              {combos.map((combo, routeIndex) => (
                <li key={combo.id} className="min-w-0">
                  <ComboCard
                    routeIndex={routeIndex}
                    combo={combo}
                    getCaps={getCaps}
                    activeProviders={activeProviders}
                    copied={copied}
                    onCopy={copy}
                    onDelete={() => handleDelete(combo.id, combo.name)}
                    onChangeModels={(models) => handleUpdate(combo.id, { name: combo.name, models }, combo.name)}
                    onRename={(newName, models) => handleRename(combo.id, combo.name, newName, models)}
                    strategy={comboStrategies[combo.name] || {}}
                    onSetStrategy={(patch) => handleSetComboStrategy(combo.name, patch)}
                    expanded={openComboId === combo.id}
                    onToggleExpanded={(nextOpen) => setOpenComboId(nextOpen ? combo.id : null)}
                  />
                </li>
              ))}
            </ol>
          )}
        </section>

        <Disclosure
          id="routing-model"
          className="shadow-[var(--shadow-panel)]"
          summary={(
            <span className="flex flex-wrap items-center gap-2">
              <span id="route-mode-title" className="text-lg font-semibold text-[var(--text)]">Routing model</span>
              <span className="text-xs font-normal text-[var(--text-muted)]">One alias, three ways to route a request.</span>
            </span>
          )}
        >
          <ol className="m-0 flex list-none flex-col gap-0 p-0">
            {[
              ["01", "Fallback", "Try each model in order until one succeeds.", "One successful call", "route"],
              ["02", "Round robin", "Rotate the starting model across requests.", "One successful call", "sync_alt"],
              ["03", "Fusion", "Run the panel in parallel, then ask a judge to synthesize.", "Panel calls + judge call", "gavel"],
            ].map(([step, title, copyText, cost, icon]) => (
              <li key={title} className="grid min-w-0 grid-cols-[2.25rem_minmax(0,1fr)] gap-x-3 border-t border-[var(--border-subtle)] py-3 first:border-t-0 first:pt-0 last:pb-0 sm:grid-cols-[2.25rem_minmax(0,1fr)_auto] sm:items-start">
                <span className="font-mono text-xs leading-5 tabular-nums text-[var(--accent)]">{step}</span>
                <div className="min-w-0">
                  <p className="flex items-center gap-2 font-semibold text-[var(--text)]"><Icon name={icon} size={16} className="shrink-0 text-[var(--text-muted)]" />{title}</p>
                  <p className="mt-1 text-sm text-[var(--text-muted)]">{copyText}</p>
                </div>
                <p className="col-start-2 mt-1 font-mono text-xs text-[var(--text-muted)] sm:col-start-3 sm:mt-0 sm:text-end">Cost: {cost}</p>
              </li>
            ))}
          </ol>
        </Disclosure>

        <section className="combo-panel overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-panel)]" aria-labelledby="capacity-route-title">
          <header className="combo-panel__header min-h-14 border-b border-[var(--border-subtle)] px-4 py-3">
            <h2 id="capacity-route-title" className="text-lg font-semibold text-[var(--text)]">Capacity adapters</h2>
            <p className="text-xs text-[var(--text-muted)]">Capability-specific fallback pools remain independent from combos.</p>
          </header>
          <CapacityAdapterSection
            capacityAdapter={capacityAdapter}
            onChange={handleSetCapacityAdapter}
            activeProviders={activeProviders}
            getCaps={getCaps}
          />
        </section>
      </div>

      {showCreateModal && (
        <ComboFormModal key="create" isOpen={showCreateModal} onClose={() => setShowCreateModal(false)} onSave={handleCreate} activeProviders={activeProviders} />
      )}
      <ConfirmModal isOpen={!!confirmState} onClose={() => setConfirmState(null)} onConfirm={confirmState?.onConfirm} title={confirmState?.title || "Confirm"} message={confirmState?.message} variant="danger" />
    </div>
  );
}

const STRATEGY_OPTIONS = [
  { value: "fallback", label: "Fallback: try in order", shortLabel: "Fallback" },
  { value: "round-robin", label: "Round Robin: rotate", shortLabel: "Round robin" },
  { value: "fusion", label: "Fusion: panel + judge", shortLabel: "Fusion" },
];

function ComboCard({ routeIndex = 0, combo, getCaps, activeProviders = [], copied, onCopy, onDelete, onChangeModels, onRename, strategy = {}, onSetStrategy, expanded = false, onToggleExpanded = () => {} }) {
  const [showJudgeSelect, setShowJudgeSelect] = useState(false);
  const [showAddModel, setShowAddModel] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const commandRef = useRef(null);
  const dragSourceRef = useRef(-1);
  const modelInputRef = useRef(null);
  const [dropPosition, setDropPosition] = useState(null);
  const [reorderIndex, setReorderIndex] = useState(-1);

  useEffect(() => {
    if (!commandOpen) return undefined;
    const handleOutside = (event) => {
      if (commandRef.current && !commandRef.current.contains(event.target)) setCommandOpen(false);
    };
    const handleKey = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setCommandOpen(false);
        commandRef.current?.querySelector("button")?.focus();
      }
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [commandOpen]);
  const [draftModels, setDraftModels] = useState(combo.models);
  // Inline member rename: edits one model ID at its existing position. The draft stays a
  // flat array of "<alias>/<model>" strings - no schema change, no display labels.
  const [editingIndex, setEditingIndex] = useState(-1);
  const [editingValue, setEditingValue] = useState("");
  const [editError, setEditError] = useState("");
  const [draftName, setDraftName] = useState(combo.name);
  const [nameError, setNameError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [announcement, setAnnouncement] = useState("");
  const current = strategy.fallbackStrategy || "fallback";
  const judge = strategy.judgeModel || "";
  const isFusion = current === "fusion";
  const strategyOption = STRATEGY_OPTIONS.find((option) => option.value === current) || STRATEGY_OPTIONS[0];
  const strategyVariant = current === "fusion" ? "primary" : current === "round-robin" ? "info" : "default";
  const positionLabel = String(routeIndex + 1).padStart(2, "0");
  const trimmedName = draftName.trim();
  const nameChanged = trimmedName !== combo.name;
  // While a member field is open every index-shifting action (move, remove, drag, a second
  // edit, the Add model button and the picker's select/deselect) is locked, so editingIndex
  // always points at the slot being edited. Conversely, no member edit can start or commit
  // while the add-model picker is open, so the picker never mutates the list under an edit.
  const routeLocked = editingIndex >= 0;
  const editBlocked = routeLocked || showAddModel;
  // Single source for the list Save route would persist; used by both `dirty` and saveMembers.
  const memberEditOpen = routeLocked && editingIndex < draftModels.length;
  const pendingValue = memberEditOpen ? editingValue.trim() : "";
  const pendingModels = memberEditOpen && pendingValue
    ? draftModels.map((model, index) => (index === editingIndex ? pendingValue : model))
    : draftModels;
  const dirty = nameChanged || pendingModels.length !== combo.models.length || pendingModels.some((model, index) => model !== combo.models[index]);

  useEffect(() => {
    if (editingIndex >= 0) modelInputRef.current?.focus();
  }, [editingIndex]);

  const validateDraftName = (value) => {
    if (!value.trim()) {
      setNameError("Name is required");
      return false;
    }
    if (!VALID_NAME_REGEX.test(value.trim())) {
      setNameError("Only letters, numbers, -, _ and . allowed");
      return false;
    }
    setNameError("");
    return true;
  };

  const handleDraftNameChange = (e) => {
    const value = e.target.value;
    setDraftName(value);
    if (value) validateDraftName(value);
    else setNameError("");
  };

  const moveModel = (index, delta) => {
    if (routeLocked) return;
    const target = index + delta;
    if (target < 0 || target >= draftModels.length) return;
    const next = [...draftModels];
    [next[index], next[target]] = [next[target], next[index]];
    setAnnouncement(`${draftModels[index]} moved from position ${index + 1} to ${target + 1}`);
    setDraftModels(next);
  };

  const handleReorderKeyDown = (index, event) => {
    if (routeLocked) return;
    if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      setReorderIndex((active) => (active === index ? -1 : index));
      return;
    }
    if (event.key === "Escape") {
      setReorderIndex(-1);
      return;
    }
    if (reorderIndex !== index) return;
    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (index > 0) {
        moveModel(index, -1);
        setReorderIndex(index - 1);
      }
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      if (index < draftModels.length - 1) {
        moveModel(index, 1);
        setReorderIndex(index + 1);
      }
    }
  };

  const removeModel = (index) => {
    if (routeLocked) return;
    setDraftModels(draftModels.filter((_, itemIndex) => itemIndex !== index));
  };

  const startEdit = (index) => {
    if (editBlocked) return;
    setEditingIndex(index);
    setEditingValue(draftModels[index]);
    setEditError("");
  };

  const cancelEdit = () => {
    setEditingIndex(-1);
    setEditingValue("");
    setEditError("");
  };

  const commitEdit = (index) => {
    if (showAddModel) return;
    const next = editingValue.trim();
    if (!next) {
      setEditError("Model ID cannot be empty.");
      return;
    }
    if (next === draftModels[index]) {
      cancelEdit();
      return;
    }
    const updated = [...draftModels];
    updated[index] = next; // same index keeps route order; still a string array
    setDraftModels(updated);
    setAnnouncement(`${draftModels[index]} renamed to ${next} at position ${index + 1}`);
    cancelEdit();
  };

  const saveMembers = async () => {
    if (saving) return;
    if (memberEditOpen && !pendingValue) {
      setEditError("Model ID cannot be empty.");
      return;
    }
    const modelsToSave = pendingModels;
    if (!dirty) return;
    setSaveError("");
    if (nameChanged && !validateDraftName(draftName)) return;
    setSaving(true);
    try {
      const result = nameChanged
        ? await onRename(trimmedName, modelsToSave)
        : await onChangeModels(modelsToSave);
      if (result && result.ok === false) {
        setSaveError(result.error || "Failed to update combo");
        return;
      }
      setDraftModels(modelsToSave);
      cancelEdit();
      setNameError("");
      // The toast (aria-live region in DashboardLayout) is the single save announcement.
      onToggleExpanded(false);
    } catch {
      setSaveError("Network error. Check the gateway and retry.");
    } finally {
      setSaving(false);
    }
  };

  const cancelRoute = () => {
    setDraftModels(combo.models);
    setDraftName(combo.name);
    cancelEdit();
    setNameError("");
    setSaveError("");
    onToggleExpanded(false);
  };

  const testCombo = async () => {
    setTesting(true);
    setTestResult(null);
    const started = performance.now();
    try {
      const res = await fetch("/api/models/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: combo.name, kind: "llm" }),
      });
      const data = await res.json();
      setTestResult({ ok: res.ok && data.ok !== false, code: res.status, latency: Math.round(performance.now() - started), error: data.error || "" });
    } catch {
      setTestResult({ ok: false, code: "NET", latency: Math.round(performance.now() - started), error: "Network error. Check the gateway and retry." });
    } finally {
      setTesting(false);
    }
  };

  return (
    <article className="combo-route">
      <div className="combo-route__row grid min-h-[var(--row-h-comfortable)] gap-3 px-4 py-4 lg:grid-cols-[minmax(220px,1fr)_minmax(0,1.45fr)_auto] lg:items-start">
        <div className="flex min-w-0 items-start gap-3 text-start">
          <span className="combo-route__position flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-[var(--radius-compact)] border border-[var(--border-strong)] bg-[var(--surface-muted)] font-mono text-xs tabular-nums text-[var(--accent)]"><span className="sr-only">Route position </span>{positionLabel}</span>
          <div className="min-w-0">
            <span className="flex min-w-0 flex-wrap items-center gap-2">
              <code className="block min-w-0 max-w-full truncate font-mono text-sm font-semibold text-[var(--text)]" title={combo.name}>{combo.name}</code>
              <Badge variant={strategyVariant} size="sm" dot>{strategyOption.shortLabel}</Badge>
            </span>
            <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-muted)]">
              <span>{combo.models.length} member{combo.models.length === 1 ? "" : "s"}</span>
              {isFusion && <span>Judge: <code className="font-mono text-[var(--text)]">{judge || "auto"}</code></span>}
            </span>
          </div>
        </div>
        <div className="combo-route__chain flex min-w-0 flex-col gap-1.5">
          <span className="text-micro font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">Model chain</span>
          <div className="flex min-w-0 flex-wrap items-center gap-2" role="group" aria-label="Ordered route preview">
            {combo.models.length === 0 ? (
              <span className="text-xs text-[var(--text-muted)]">No members yet</span>
            ) : combo.models.slice(0, 4).map((model, index) => (
              <span key={`${model}-${index}`} className="flex min-w-0 max-w-full items-center gap-2">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-[var(--radius-compact)] border border-[var(--border-strong)] bg-[var(--surface)] font-mono text-micro text-[var(--accent)]">{String(index + 1).padStart(2, "0")}</span>
                <code className="min-w-0 max-w-full break-all rounded-[var(--radius-compact)] bg-[var(--surface-muted)] px-1.5 py-0.5 font-mono text-xs text-[var(--text)]" title={model}>{model}</code>
                {index < Math.min(combo.models.length, 4) - 1 ? <Icon name="arrow_forward" size={14} className="combo-mirror-x shrink-0 text-[var(--text-muted)]" /> : null}
              </span>
            ))}
            {combo.models.length > 4 ? <span className="font-mono text-micro tabular-nums text-[var(--text-muted)]">+{combo.models.length - 4} more</span> : null}
          </div>
        </div>
        <div className="combo-route__actions flex items-center justify-end gap-2 lg:self-center">
          <ActionButton icon={copied === `combo-${combo.id}` ? "check" : "copy"} label="Copy" onClick={() => onCopy(combo.name, `combo-${combo.id}`)} />
          <ActionButton icon={testing ? "progress_activity" : "play_arrow"} label={testing ? "Testing" : "Test"} onClick={testCombo} disabled={testing || combo.models.length === 0} spin={testing} />
          <div ref={commandRef} className="relative">
            <ActionButton icon="more_horiz" label="Manage" onClick={() => setCommandOpen((value) => !value)} />
            {commandOpen ? <div role="menu" className="opacity-100 starting:opacity-0 transition-opacity duration-[var(--duration-base)] ease-[var(--ease-enter)] motion-reduce:transition-none [&:has(:focus-visible)]:transition-none absolute end-0 top-full z-[var(--z-popover)] mt-1 w-48 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface-raised)] py-1 shadow-[var(--shadow-menu)]"><button type="button" role="menuitem" onClick={() => { onToggleExpanded(!expanded); setCommandOpen(false); }} className="flex min-h-11 w-full items-center gap-2 px-3 text-start text-sm text-[var(--text)] hover:bg-[var(--surface-hover)]"><Icon name="tune" size={16} />Manage route</button><button type="button" role="menuitem" onClick={() => { setCommandOpen(false); onDelete(); }} className="flex min-h-11 w-full items-center gap-2 px-3 text-start text-sm text-[var(--danger)] hover:bg-[var(--danger-wash)]"><Icon name="delete" size={16} />Delete combo</button></div> : null}
          </div>
        </div>
      </div>

      {isFusion && (
        <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] bg-[var(--surface-muted)] px-4 py-2 text-xs">
          <Icon name="gavel" size={16} className="text-[var(--text-muted)]" /><span className="font-medium text-[var(--text)]">Judge</span>
          <button type="button" onClick={() => setShowJudgeSelect(true)} className="min-h-11 max-w-full truncate rounded-[var(--radius-control)] border border-dashed border-[var(--border-strong)] bg-[var(--surface)] px-3 font-mono text-[var(--accent)]">{judge || `Auto: ${combo.models[0] || "first model"}`}</button>
          {judge && <button type="button" onClick={() => onSetStrategy({ judgeModel: "" })} className="min-h-11 px-2 text-[var(--danger)]">Reset</button>}
        </div>
      )}

      {expanded && (
        <section className="combo-route__editor border-t border-[var(--border-subtle)] bg-[var(--surface-muted)] p-3 sm:p-4" aria-label={`Edit ${combo.name} route`}>
          <div className="flex flex-col gap-4">
            <header className="flex min-w-0 flex-col gap-1">
              <h3 className="text-sm font-semibold text-[var(--text)]">Edit route</h3>
              <p className="text-xs text-[var(--text-muted)]">Rename the alias, choose a strategy, then reorder members. Position 01 runs first.</p>
            </header>
            <div className="grid min-w-0 gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
              <div className="min-w-0">
                <label htmlFor={`rename-${combo.id}`} className="mb-1 block text-xs font-medium text-[var(--text-muted)]">Combo name</label>
                <Input
                  id={`rename-${combo.id}`}
                  aria-label="Rename combo"
                  value={draftName}
                  onChange={handleDraftNameChange}
                  placeholder={combo.name}
                  error={nameError}
                />
              </div>
              <div className="min-w-0">
                <span id={`strategy-${combo.id}`} className="mb-1 block text-xs font-medium text-[var(--text-muted)]">Routing strategy</span>
                <div className="grid grid-cols-3 overflow-hidden rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)]" role="group" aria-label="Routing strategy" aria-labelledby={`strategy-${combo.id}`}>{STRATEGY_OPTIONS.map((option) => <button key={option.value} type="button" aria-pressed={current === option.value} onClick={() => { if (current === option.value) return; onSetStrategy({ fallbackStrategy: option.value }); }} className={`min-h-11 px-3 text-xs font-medium ${current === option.value ? "bg-[var(--accent)] text-[var(--on-accent)]" : "text-[var(--text-muted)] hover:bg-[var(--surface-hover)]"}`}>{option.shortLabel}</button>)}</div>
              </div>
            </div>
            <div className="flex min-w-0 flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">Members</h4>
                <span className="font-mono text-micro tabular-nums text-[var(--text-muted)]">{String(draftModels.length).padStart(2, "0")} slot{draftModels.length === 1 ? "" : "s"}</span>
              </div>
            <p className="sr-only">Press Space or Enter on a reorder handle to pick up a member, use the arrow keys to move it, and press Escape to cancel.</p>
            {draftModels.map((model, index) => (
              <div
                key={`${model}-${index}`}
                draggable={!routeLocked}
                onDragStart={(event) => {
                  if (routeLocked) { event.preventDefault(); return; }
                  dragSourceRef.current = index;
                  event.dataTransfer.effectAllowed = "move";
                  event.dataTransfer.setData("text/plain", String(index));
                }}
                onDragOver={(event) => {
                  if (routeLocked || dragSourceRef.current < 0) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = "move";
                  const rect = event.currentTarget.getBoundingClientRect();
                  setDropPosition(index + (event.clientY >= rect.top + rect.height / 2 ? 1 : 0));
                }}
                onDragLeave={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget)) setDropPosition(null);
                }}
                onDragEnd={() => { dragSourceRef.current = -1; setDropPosition(null); }}
                onDrop={(event) => {
                  event.preventDefault();
                  if (routeLocked) { dragSourceRef.current = -1; setDropPosition(null); return; }
                  const source = dragSourceRef.current;
                  const rect = event.currentTarget.getBoundingClientRect();
                  const slot = index + (event.clientY >= rect.top + rect.height / 2 ? 1 : 0);
                  const target = slot - (source < slot ? 1 : 0);
                  dragSourceRef.current = -1;
                  setDropPosition(null);
                  if (source < 0 || source >= draftModels.length || source === target) return;
                  setDraftModels(arrayMove(draftModels, source, target));
                  setAnnouncement(`${draftModels[source]} moved from position ${source + 1} to ${target + 1}`);
                }}
                className={`relative grid min-h-14 grid-cols-[2.5rem_minmax(0,1fr)] items-center gap-x-3 gap-y-2 border bg-[var(--surface)] px-3 py-2 sm:grid-cols-[2.5rem_minmax(0,1fr)_auto] sm:gap-3 ${editingIndex === index ? "border-[var(--accent)]" : "cursor-grab border-[var(--border)] active:cursor-grabbing"}`}
              >
                {dropPosition === index || (index === draftModels.length - 1 && dropPosition === draftModels.length) ? <span data-testid="combo-drop-indicator" aria-hidden="true" className={`pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-[var(--accent)] ${dropPosition === index ? "top-0" : "bottom-0"}`} /> : null}
                <div className="row-span-2 flex h-full flex-col items-center justify-center border-e border-[var(--border-strong)] pe-3 font-mono text-xs tabular-nums text-[var(--accent)] sm:row-span-1">{String(index + 1).padStart(2, "0")}</div>
                <div className="min-w-0">{editingIndex === index ? (<div className="flex flex-col gap-1"><div className="flex flex-wrap items-center gap-2 sm:flex-nowrap"><input ref={modelInputRef} autoFocus value={editingValue} onChange={(event) => { setEditingValue(event.target.value); setEditError(""); }} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); commitEdit(index); } else if (event.key === "Escape") { event.preventDefault(); cancelEdit(); } }} aria-label={`Model ID at position ${index + 1}`} aria-invalid={editError ? "true" : undefined} className="min-h-11 min-w-0 basis-full rounded-[var(--radius-compact)] border border-[var(--border-strong)] bg-[var(--surface)] px-2 font-mono text-xs text-[var(--text)] sm:basis-0 sm:flex-1" /><IconButton icon="check" label={`Save model ID at position ${index + 1}`} onClick={() => commitEdit(index)} /><IconButton icon="close" label={`Cancel editing position ${index + 1}`} onClick={cancelEdit} /></div>{editError && <p role="alert" className="text-[11px] text-[var(--danger)]">{editError}</p>}</div>) : (<button type="button" onClick={() => startEdit(index)} disabled={editBlocked} aria-label={`Edit model ID ${model}`} className="flex min-h-11 w-full cursor-text items-center break-all text-start font-mono text-xs text-[var(--text)] hover:text-[var(--accent)] disabled:cursor-not-allowed disabled:hover:text-[var(--text)]">{model}</button>)}<div className="mt-1 flex flex-wrap items-center gap-2"><span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]"><span className="size-2 rounded-full border border-[var(--text-subtle)]" />Not tested</span><CapacityBadges caps={getCaps?.(model)} /></div></div>
                <div className="col-start-2 flex flex-wrap items-center gap-2 sm:col-start-auto">
                  <button
                    type="button"
                    aria-label={`Reorder ${model}`}
                    aria-pressed={reorderIndex === index}
                    title="Drag to reorder. Press Space or Enter, arrow keys move, Escape cancels."
                    onKeyDown={(event) => handleReorderKeyDown(index, event)}
                    onBlur={() => { if (reorderIndex === index) setReorderIndex(-1); }}
                    disabled={routeLocked}
                    className={`inline-flex size-11 shrink-0 touch-none items-center justify-center rounded-[var(--radius-compact)] disabled:cursor-not-allowed disabled:opacity-40 ${reorderIndex === index ? "bg-[var(--accent-wash)] text-[var(--accent)]" : "cursor-grab text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)] active:cursor-grabbing"}`}
                  >
                    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><circle cx="9" cy="4" r="2" /><circle cx="15" cy="4" r="2" /><circle cx="9" cy="12" r="2" /><circle cx="15" cy="12" r="2" /><circle cx="9" cy="20" r="2" /><circle cx="15" cy="20" r="2" /></svg>
                  </button>
                  <IconButton icon="edit" label={`Rename ${model}`} onClick={() => startEdit(index)} disabled={editBlocked} />
                  <IconButton icon="arrow_upward" label={`Move ${model} up`} onClick={() => moveModel(index, -1)} disabled={routeLocked || index === 0} />
                  <IconButton icon="arrow_downward" label={`Move ${model} down`} onClick={() => moveModel(index, 1)} disabled={routeLocked || index === draftModels.length - 1} />
                  <IconButton icon="close" label={`Remove ${model}`} onClick={() => removeModel(index)} disabled={routeLocked} danger />
                </div>
              </div>
            ))}
              <button type="button" onClick={() => { if (!routeLocked) setShowAddModel(true); }} disabled={routeLocked} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-[var(--radius-control)] border border-dashed border-[var(--border-strong)] bg-[var(--surface)] font-medium text-[var(--accent)] hover:bg-[var(--accent-wash)] disabled:cursor-not-allowed disabled:opacity-40"><Icon name="add" size={17} />Add model</button>
            </div>
            {saveError && <p role="alert" className="text-xs text-[var(--danger)]">{saveError}</p>}
            <div className="flex flex-col gap-2 border-t border-[var(--border-subtle)] pt-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-[var(--text-muted)]">{dirty ? "Unsaved order changes" : "Route order saved"}</p>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" onClick={cancelRoute} disabled={saving}>Cancel</Button>
                <Button size="sm" onClick={saveMembers} loading={saving} disabled={!dirty || !!nameError || saving}>Save route</Button>
              </div>
            </div>
          </div>
        </section>
      )}

      {testResult && (
        <div className={`flex flex-wrap items-center gap-3 border-t px-4 py-3 text-xs ${testResult.ok ? "border-[var(--success)] bg-[var(--success-wash)]" : "border-[var(--danger)] bg-[var(--danger-wash)]"}`} role="status">
          <Icon name={testResult.ok ? "check_circle" : "error"} size={17} className={testResult.ok ? "text-[var(--success)]" : "text-[var(--danger)]"} />
          <code className="font-mono">{combo.name}</code><span className="font-mono tabular-nums">HTTP {testResult.code}</span><span className="font-mono tabular-nums">{testResult.latency} ms</span><span>{testResult.ok ? "Route succeeded" : testResult.error || "Route failed. Inspect provider status and retry."}</span>
        </div>
      )}
      <span className="sr-only" aria-live="polite">{announcement}</span>

      {showJudgeSelect && <ModelSelectModal isOpen={showJudgeSelect} onClose={() => setShowJudgeSelect(false)} onSelect={(model) => { onSetStrategy({ judgeModel: model?.value || "" }); setShowJudgeSelect(false); }} activeProviders={activeProviders} title="Select judge model" addedModelValues={judge ? [judge] : []} closeOnSelect />}
      {showAddModel && <ModelSelectModal isOpen={showAddModel} onClose={() => setShowAddModel(false)} onSelect={(model) => { if (routeLocked) return; if (model?.value && !draftModels.includes(model.value)) setDraftModels([...draftModels, model.value]); }} onDeselect={(model) => { if (routeLocked) return; setDraftModels(draftModels.filter((value) => value !== model?.value)); }} onSelectBatch={(items) => { if (routeLocked) return; const vals = items.map((m) => m?.value || m?.name || m).filter(Boolean); setDraftModels((prev) => [...new Set([...prev, ...vals])]); }} onDeselectBatch={(items) => { if (routeLocked) return; const vals = new Set(items.map((m) => m?.value || m?.name || m).filter(Boolean)); setDraftModels((prev) => prev.filter((value) => !vals.has(value))); }} activeProviders={activeProviders} title={`Add model to ${combo.name}`} addedModelValues={draftModels} includeCombos excludeComboNames={[combo.name]} closeOnSelect={false} />}
    </article>
  );
}

function ActionButton({ icon, label, onClick, danger = false, disabled = false, spin = false }) {
  return <button type="button" onClick={onClick} disabled={disabled} className={`flex min-h-11 min-w-11 flex-col items-center justify-center gap-0.5 rounded-[var(--radius-control)] px-2 text-micro transition-colors duration-[var(--duration-base)] ease-[var(--ease-standard)] motion-reduce:transition-none disabled:cursor-not-allowed disabled:opacity-40 ${danger ? "text-[var(--danger)] hover:bg-[var(--danger-wash)]" : "text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"}`}><Icon name={icon} size={17} className={spin ? "animate-spin" : ""} /><span>{label}</span></button>;
}

function IconButton({ icon, label, onClick, disabled = false, danger = false }) {
  return <button type="button" aria-label={label} title={label} onClick={onClick} disabled={disabled} className={`flex size-11 shrink-0 items-center justify-center rounded-[var(--radius-control)] disabled:cursor-not-allowed disabled:opacity-30 ${danger ? "text-[var(--danger)] hover:bg-[var(--danger-wash)]" : "text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"}`}><Icon name={icon} size={17} /></button>;
}

function CapacityAdapterSection({ capacityAdapter, onChange, activeProviders, getCaps }) {
  return (
    <div className="divide-y divide-[var(--border-subtle)]">
      {CAPACITY_ADAPTER_CAPS.map((cap) => (
        <CapacityAdapterCap key={cap.key} cap={cap} entry={capacityAdapter[cap.key] || EMPTY_CAP_ENTRY} onChange={(entry) => onChange({ ...capacityAdapter, [cap.key]: entry })} activeProviders={activeProviders} getCaps={getCaps} />
      ))}
    </div>
  );
}

function CapacityAdapterCap({ cap, entry, onChange, activeProviders, getCaps }) {
  const [showModelSelect, setShowModelSelect] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const { enabled, roundRobin, models } = entry;
  const patch = (value) => onChange({ ...entry, ...value });
  const handleAdd = (model) => { if (model?.value && !models.includes(model.value)) patch({ models: [...models, model.value] }); };
  const handleRemove = (index) => { const next = models.filter((_, itemIndex) => itemIndex !== index); patch({ models: next.length === 0 ? [DEFAULT_FALLBACK_MODEL] : next }); };
  const handleMove = (index, delta) => { const target = index + delta; if (target < 0 || target >= models.length) return; const next = [...models]; [next[index], next[target]] = [next[target], next[index]]; patch({ models: next }); };

  return (
    <article className={enabled ? "" : "bg-[var(--surface-muted)]"}>
      <div className="grid gap-3 px-4 py-4 md:grid-cols-[minmax(220px,1fr)_auto] md:items-center">
        <button type="button" onClick={() => setExpanded((value) => !value)} aria-expanded={expanded} className="flex min-w-0 items-center gap-3 text-start">
          <Icon name={expanded ? "chevron_down" : "chevron_right"} size={18} className="shrink-0 text-[var(--text-muted)]" />
          <span className="flex size-11 shrink-0 items-center justify-center rounded-[var(--radius-compact)] border border-[var(--border-strong)] bg-[var(--surface)]"><Icon name={cap.icon} size={18} className="text-[var(--accent)]" /></span>
          <span className="min-w-0"><span className="block font-semibold text-[var(--text)]">{cap.label} pool</span><span className="block text-xs text-[var(--text-muted)]">{models.length} model{models.length === 1 ? "" : "s"} · {cap.desc}. Switches when the requested route lacks this capability.</span></span>
        </button>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex min-h-11 items-center gap-2 text-xs text-[var(--text)]"><Toggle checked={enabled} onChange={(value) => patch({ enabled: value })} ariaLabel={`${cap.label} pool enabled`} size="sm" /><span>{enabled ? "Enabled" : "Disabled"}</span></label>
          <div className="grid grid-cols-2 overflow-hidden rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)]">
            <button type="button" disabled={!enabled} onClick={() => { if (!roundRobin) return; patch({ roundRobin: false }); }} className={`min-h-11 px-3 text-xs font-medium ${!roundRobin ? "bg-[var(--accent)] text-[var(--on-accent)]" : "text-[var(--text-muted)] hover:bg-[var(--surface-hover)]"}`}>Fallback</button>
            <button type="button" disabled={!enabled} onClick={() => { if (roundRobin) return; patch({ roundRobin: true }); }} className={`min-h-11 px-3 text-xs font-medium ${roundRobin ? "bg-[var(--accent)] text-[var(--on-accent)]" : "text-[var(--text-muted)] hover:bg-[var(--surface-hover)]"}`}>Round robin</button>
          </div>
        </div>
      </div>
      {expanded && <div className="space-y-2 border-t border-[var(--border-subtle)] bg-[var(--surface-muted)] p-3 sm:p-4">
        {models.map((model, index) => (
          <div
            key={`${model}-${index}`}
            draggable={enabled}
            onDragStart={(event) => event.dataTransfer.setData("text/plain", String(index))}
            onDragOver={(event) => { if (enabled) event.preventDefault(); }}
            onDrop={(event) => {
              event.preventDefault();
              if (!enabled) return;
              const source = Number.parseInt(event.dataTransfer.getData("text/plain"), 10);
              if (!Number.isInteger(source) || source === index) return;
              patch({ models: arrayMove(models, source, index) });
              setAnnouncement(`${models[source]} moved from position ${source + 1} to ${index + 1}`);
            }}
            className={`grid min-h-14 grid-cols-[2.5rem_minmax(0,1fr)] items-center gap-x-3 gap-y-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2 sm:grid-cols-[2.5rem_minmax(0,1fr)_auto] sm:gap-3 ${enabled ? "cursor-grab active:cursor-grabbing" : ""}`}
          >
            <span className="row-span-2 self-stretch border-e border-[var(--border-strong)] pe-3 text-center font-mono text-xs tabular-nums text-[var(--accent)] sm:row-span-1 sm:self-auto">{String(index + 1).padStart(2, "0")}</span>
            <div className="min-w-0"><code className="block break-all font-mono text-xs text-[var(--text)]">{model}</code><div className="mt-1 flex flex-wrap items-center gap-2"><span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]"><Icon name={cap.icon} size={13} />{cap.desc}</span><CapacityBadges caps={getCaps?.(model)} /></div></div>
            <div className="col-start-2 flex flex-wrap items-center gap-2 sm:col-start-auto">
              <IconButton icon="arrow_upward" label={`Move ${model} up`} onClick={() => handleMove(index, -1)} disabled={!enabled || index === 0} />
              <IconButton icon="arrow_downward" label={`Move ${model} down`} onClick={() => handleMove(index, 1)} disabled={!enabled || index === models.length - 1} />
              <IconButton icon="close" label={`Remove ${model}`} onClick={() => handleRemove(index)} disabled={!enabled} danger />
            </div>
          </div>
        ))}
        <button type="button" disabled={!enabled} onClick={() => setShowModelSelect(true)} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-[var(--radius-control)] border border-dashed border-[var(--border-strong)] bg-[var(--surface)] font-medium text-[var(--accent)] hover:bg-[var(--accent-wash)] disabled:cursor-not-allowed disabled:text-[var(--text-muted)] disabled:opacity-50"><Icon name="add" size={17} />Add fallback model</button>
      </div>}
      <span className="sr-only" aria-live="polite">{announcement}</span>
      {showModelSelect && <ModelSelectModal isOpen={showModelSelect} onClose={() => setShowModelSelect(false)} onSelect={handleAdd} onDeselect={(model) => { const next = models.filter((value) => value !== model?.value); patch({ models: next.length === 0 ? [DEFAULT_FALLBACK_MODEL] : next }); }} onSelectBatch={(items) => { const vals = items.map((m) => m?.value || m?.name || m).filter(Boolean); const next = [...new Set([...models, ...vals])]; patch({ models: next.length === 0 ? [DEFAULT_FALLBACK_MODEL] : next }); }} onDeselectBatch={(items) => { const vals = new Set(items.map((m) => m?.value || m?.name || m).filter(Boolean)); const next = models.filter((value) => !vals.has(value)); patch({ models: next.length === 0 ? [DEFAULT_FALLBACK_MODEL] : next }); }} activeProviders={activeProviders} title={`Add ${cap.label} model`} addedModelValues={models} capFilter={cap.key} includeCombos closeOnSelect={false} />}
    </article>
  );
}

function ModelItem({ id, index, model, isFirst, isLast, onRename, onMoveUp, onMoveDown, onRemove }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useSortable({ id });
  const style = {
    transform: CSS.Transform.toString(transform),
    // no transition - prevents the CSS settle animation fighting React's re-render on drop
    opacity: isDragging ? 0.4 : 1,
    zIndex: isDragging ? 999 : undefined,
  };
  const [renaming, setRenaming] = useState(false);
  const [draft, setDraft] = useState(model);
  const commit = () => {
    const trimmed = draft.trim();
    if (trimmed && trimmed !== model) onRename(trimmed);
    else setDraft(model);
    setRenaming(false);
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter") commit();
    if (e.key === "Escape") { setDraft(model); setRenaming(false); }
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      role="listitem"
      className={`combo-member-row group flex min-w-0 flex-wrap items-center gap-2 rounded-[var(--radius-control)] border border-transparent bg-[var(--surface-muted)] px-2 py-1.5 transition-colors duration-[var(--duration-base)] ease-[var(--ease-standard)] motion-reduce:transition-none ${isDragging ? "border-[var(--accent)] shadow-[var(--shadow-menu)]" : ""}`}
    >
      <span className="combo-member-index inline-flex min-h-11 min-w-8 shrink-0 items-center justify-center font-mono text-micro tabular-nums text-[var(--text-muted)]">{String(index + 1).padStart(2, "0")}</span>

      <div className="combo-member-field min-w-0 flex-1">
        {renaming ? (
          <input
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={handleKeyDown}
            aria-label={`Model ID at position ${index + 1}`}
            className="min-h-11 w-full min-w-0 rounded-[var(--radius-compact)] border border-[var(--accent)] bg-[var(--surface)] px-2 font-mono text-xs text-[var(--text)] outline-none"
          />
        ) : (
          <button
            type="button"
            onClick={() => setRenaming(true)}
            className="flex min-h-11 w-full min-w-0 cursor-text items-center truncate rounded-[var(--radius-compact)] px-2 text-start font-mono text-xs text-[var(--text)] hover:bg-[var(--surface-hover)]"
            title="Click to rename"
          >
            {model}
          </button>
        )}
      </div>

      <div className="combo-member-actions ms-auto flex flex-none flex-wrap items-center gap-2">
        {/* Drag handle */}
        <button
          {...attributes}
          {...listeners}
          type="button"
          aria-label="Drag to reorder"
          className="inline-flex size-11 shrink-0 cursor-grab touch-none items-center justify-center rounded-[var(--radius-control)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)] active:cursor-grabbing"
          title="Drag to reorder"
        >
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
            <circle cx="9" cy="4" r="2" /><circle cx="15" cy="4" r="2" />
            <circle cx="9" cy="12" r="2" /><circle cx="15" cy="12" r="2" />
            <circle cx="9" cy="20" r="2" /><circle cx="15" cy="20" r="2" />
          </svg>
        </button>

        {/* Priority arrows */}
        <button
          type="button"
          onClick={onMoveUp}
          disabled={isFirst}
          aria-label={`Move up ${model}`}
          className={`inline-flex size-11 shrink-0 items-center justify-center rounded-[var(--radius-control)] ${isFirst ? "cursor-not-allowed text-[var(--text-subtle)] opacity-50" : "text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"}`}
          title="Move up"
        >
          <Icon name="arrow_upward" size={16} />
        </button>
        <button
          type="button"
          onClick={onMoveDown}
          disabled={isLast}
          aria-label={`Move down ${model}`}
          className={`inline-flex size-11 shrink-0 items-center justify-center rounded-[var(--radius-control)] ${isLast ? "cursor-not-allowed text-[var(--text-subtle)] opacity-50" : "text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"}`}
          title="Move down"
        >
          <Icon name="arrow_downward" size={16} />
        </button>

        {/* Remove */}
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove ${model}`}
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-[var(--radius-control)] text-[var(--danger)] transition-colors duration-[var(--duration-base)] ease-[var(--ease-standard)] hover:bg-[var(--danger-wash)] motion-reduce:transition-none"
          title="Remove"
        >
          <Icon name="close" size={16} />
        </button>
      </div>
    </div>
  );
}

function ComboFormModal({ isOpen, combo, onClose, onSave, activeProviders, kindFilter = null }) {
  // Initialize state with combo values - key prop on parent handles reset on remount
  const [name, setName] = useState(combo?.name || "");
  const [models, setModels] = useState(combo?.models || []);
  const [showModelSelect, setShowModelSelect] = useState(false);
  const [saving, setSaving] = useState(false);
  const [nameError, setNameError] = useState("");
  const [modelAliases, setModelAliases] = useState({});
  const [announcement, setAnnouncement] = useState("");

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  // Use stable index-based IDs so duplicates and similar names are handled correctly
  const modelItems = models.map((model, i) => ({ uid: `item-${i}`, model }));

  const handleDragEnd = (event) => {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      const oldIndex = modelItems.findIndex((m) => m.uid === active.id);
      const newIndex = modelItems.findIndex((m) => m.uid === over.id);
      if (oldIndex !== -1 && newIndex !== -1) {
        setModels((prev) => arrayMove(prev, oldIndex, newIndex));
        setAnnouncement(`${modelItems[oldIndex].model} moved from position ${oldIndex + 1} to ${newIndex + 1}`);
      }
    }
  };

  const fetchModalData = async () => {
    try {
      const aliasesRes = await fetch("/api/models/alias");
      if (!aliasesRes.ok) return;
      const aliasesData = await aliasesRes.json();
      setModelAliases(aliasesData.aliases || {});
    } catch (error) {
      console.error("Error fetching modal data:", error);
    }
  };

  useEffect(() => {
    // Modal data is fetched only while the modal is mounted open.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (isOpen) fetchModalData();
  }, [isOpen]);

  const validateName = (value) => {
    if (!value.trim()) {
      setNameError("Name is required");
      return false;
    }
    if (!VALID_NAME_REGEX.test(value)) {
      setNameError("Only letters, numbers, -, _ and . allowed");
      return false;
    }
    setNameError("");
    return true;
  };

  const handleNameChange = (e) => {
    const value = e.target.value;
    setName(value);
    if (value) validateName(value);
    else setNameError("");
  };

  const handleAddModel = (model) => {
    if (!models.includes(model.value)) {
      setModels([...models, model.value]);
    }
  };

  const handleDeselectModel = (model) => {
    setModels(models.filter((m) => m !== model.value));
  };

  const handleRemoveModel = (index) => {
    setModels(models.filter((_, i) => i !== index));
  };

  const handleMoveUp = (index) => {
    if (index === 0) return;
    const newModels = [...models];
    [newModels[index - 1], newModels[index]] = [newModels[index], newModels[index - 1]];
    setModels(newModels);
    setAnnouncement(`${models[index]} moved from position ${index + 1} to ${index}`);
  };

  const handleMoveDown = (index) => {
    if (index === models.length - 1) return;
    const newModels = [...models];
    [newModels[index], newModels[index + 1]] = [newModels[index + 1], newModels[index]];
    setModels(newModels);
    setAnnouncement(`${models[index]} moved from position ${index + 1} to ${index + 2}`);
  };

  const handleSave = async () => {
    if (!validateName(name)) return;
    setSaving(true);
    await onSave({ name: name.trim(), models });
    setSaving(false);
  };


  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title="Create Combo"
      >
        <div className="flex flex-col gap-4">
          {/* Name */}
          <div>
            <Input
              label="Combo Name"
              value={name}
              onChange={handleNameChange}
              placeholder="my-combo"
              error={nameError}
              hint="Only letters, numbers, -, _ and . allowed"
            />
          </div>

          {/* Models */}
          <div>
            <label className="mb-1.5 block text-sm font-medium text-[var(--text)]">Models</label>

            {models.length === 0 ? (
              <div className="flex flex-col items-center gap-2 rounded-[var(--radius-control)] border border-dashed border-[var(--border-strong)] bg-[var(--surface-muted)] px-4 py-5 text-center">
                <Icon name="layers" size={20} className="text-[var(--text-muted)]" />
                <p className="text-xs text-[var(--text-muted)]">No models added yet</p>
              </div>
            ) : (
            <div role="list" aria-label="Combo members" className="combo-member-list flex max-h-[55vh] min-w-0 flex-col gap-2 overflow-y-auto p-1 sm:max-h-[350px]">
              <p className="sr-only">Press Space or Enter on a drag handle to pick up a model, use the arrow keys to move it, and press Escape to cancel.</p>
              <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd} modifiers={[restrictToVerticalAxis, restrictToParentElement]}>
                <SortableContext items={modelItems.map((m) => m.uid)} strategy={verticalListSortingStrategy}>
                  {modelItems.map(({ uid, model }, index) => (
                    <ModelItem
                      key={uid}
                      id={uid}
                      index={index}
                      model={model}
                      isFirst={index === 0}
                      isLast={index === modelItems.length - 1}
                      onRename={(newVal) => {
                        const updated = [...models];
                        updated[index] = newVal;
                        setModels(updated);
                      }}
                      onMoveUp={() => handleMoveUp(index)}
                      onMoveDown={() => handleMoveDown(index)}
                      onRemove={() => handleRemoveModel(index)}
                    />
                  ))}
                </SortableContext>
              </DndContext>
            </div>
            )}
            <span className="sr-only" aria-live="polite">{announcement}</span>

            {/* Add Model button */}
            <button
              type="button"
              onClick={() => setShowModelSelect(true)}
              className="mt-2 flex min-h-12 w-full items-center justify-center gap-2 rounded-[var(--radius-control)] border border-dashed border-[var(--border-strong)] bg-[var(--surface)] text-sm font-medium text-[var(--accent)] transition-colors duration-[var(--duration-base)] ease-[var(--ease-standard)] hover:bg-[var(--accent-wash)] motion-reduce:transition-none"
            >
              <Icon name="add" size={17} />
              Add Model
            </button>
          </div>

          {/* Actions */}
          <div className="flex flex-col gap-2 border-t border-[var(--border-subtle)] pt-3 sm:flex-row sm:justify-end">
            <Button type="button" onClick={onClose} variant="secondary" fullWidth size="sm" className="sm:w-auto">
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleSave}
              fullWidth
              size="sm"
              className="sm:w-auto"
              disabled={!name.trim() || !!nameError || saving}
            >
              {saving ? "Saving..." : "Create"}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Model Select Modal */}
      {showModelSelect && (
        <ModelSelectModal
          isOpen={showModelSelect}
          onClose={() => setShowModelSelect(false)}
          onSelect={handleAddModel}
          onDeselect={handleDeselectModel}
          activeProviders={activeProviders}
          modelAliases={modelAliases}
          title="Add Model to Combo"
          kindFilter={kindFilter}
          addedModelValues={models}
          closeOnSelect={false}
        />
      )}
    </>
  );
}
