"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { notFound, useRouter } from "next/navigation";
import {
  Badge,
  Button,
  ConfirmModal,
  DashboardPage,
  Icon,
  Input,
  LoadFailedState,
  Loading,
  PageHeader,
  Panel,
  PanelBody,
  PanelHeader,
} from "@/shared/components";
import {
  AI_PROVIDERS,
  APIKEY_PROVIDERS,
  WEB_COOKIE_PROVIDERS,
  OAUTH_PROVIDERS,
  getProviderAlias,
  getProviderByAlias,
  isAnthropicCompatibleProvider,
  isCustomEmbeddingProvider,
  isOpenAICompatibleProvider,
} from "@/shared/constants/providers";
import { getModelKind, getModelsByProviderId } from "@/shared/constants/models";
import { LIVE_CATALOG_PROVIDERS } from "@/shared/utils/selectableModels";
import { displayConnectionError } from "@/shared/utils/errorClass";
import { useNotificationStore } from "@/store/notificationStore";
import ConnectionEditDrawer from "./ConnectionEditDrawer";
import NodeEditDrawer from "./NodeEditDrawer";
import OverridesDrawer from "./OverridesDrawer";
import ProviderIcon from "./ProviderIcon";
import { formatTimestamp, getConnectionStatusInfo } from "./providerUtils";
import { resolveCustomProviderId } from "../utils";

function Definition({ label, children }) {
  return (
    <div className="min-w-0">
      <dt className="m-0 text-xs font-medium text-[var(--text-muted)]">{label}</dt>
      <dd className="m-0 mt-1 break-words text-sm text-[var(--text)]">{children}</dd>
    </div>
  );
}

function ModelRow({ model, modelFull, isDisabled, testState, onTest, onToggleDisabled, onRemoveCustom }) {
  const label = model.name && model.name !== model.id ? model.name : model.id;
  return (
    <li className="flex min-h-14 min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 py-2 first:pt-0 last:pb-0">
      <div className="min-w-0 flex-1 basis-44">
        <p className="data-text m-0 truncate text-[13px] font-medium text-[var(--text)]" title={modelFull}>
          {label}
        </p>
        <p className="m-0 mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[var(--text-muted)]">
          {model.isCustomModel ? <Badge tone="info" compact>Custom</Badge> : null}
          {isDisabled ? <Badge tone="warning" compact>Disabled</Badge> : null}
          <span className="data-text min-w-0 truncate" title={modelFull}>{modelFull}</span>
        </p>
        {testState && !testState.pending && testState.ok === false && testState.error ? (
          <p className="m-0 mt-1 break-words text-xs text-[var(--danger)]">{testState.error}</p>
        ) : null}
      </div>
      <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
        {testState ? (
          testState.pending ? (
            <Badge tone="warning">Testing</Badge>
          ) : testState.ok ? (
            <Badge tone="success" dot>
              {`OK${Number.isFinite(testState.latencyMs) ? ` ${testState.latencyMs} ms` : ""}`}
            </Badge>
          ) : (
            <Badge tone="danger" dot>Failed</Badge>
          )
        ) : null}
        <Button
          size="sm"
          variant="ghost"
          icon="science"
          className="w-11 px-0"
          title={`Test ${model.id}`}
          aria-label={`Test model ${model.id}`}
          onClick={() => onTest(model.id)}
          disabled={testState?.pending}
        />
        <Button
          size="sm"
          variant="ghost"
          icon={isDisabled ? "toggle_on" : "toggle_off"}
          className="w-11 px-0"
          title={isDisabled ? `Enable ${model.id}` : `Disable ${model.id}`}
          aria-label={isDisabled ? `Enable model ${model.id}` : `Disable model ${model.id}`}
          onClick={() => onToggleDisabled(model.id, isDisabled)}
        />
        {model.isCustomModel ? (
          <Button
            size="sm"
            variant="ghost"
            icon="delete"
            className="w-11 px-0 text-[var(--danger)] hover:bg-[var(--danger-wash)]"
            title={`Remove ${model.id}`}
            aria-label={`Remove custom model ${model.id}`}
            onClick={() => onRemoveCustom(model.id)}
          />
        ) : null}
      </div>
    </li>
  );
}

export default function ProviderDetailClient({ providerParam: routeParam }) {
  const router = useRouter();
  const notify = useNotificationStore.getState();

  const [state, setState] = useState({ loading: true, error: "", data: null });
  const [retrying, setRetrying] = useState(false);

  const [testStates, setTestStates] = useState({});
  const [actionError, setActionError] = useState("");
  const [newModelId, setNewModelId] = useState("");
  const [addingModel, setAddingModel] = useState(false);
  const [addModelError, setAddModelError] = useState("");

  const [connectionEditor, setConnectionEditor] = useState(null);
  const [overridesOpen, setOverridesOpen] = useState(false);
  const [nodeEditorOpen, setNodeEditorOpen] = useState(false);
  const [confirmState, setConfirmState] = useState(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const loadData = useCallback(async () => {
    const [connectionsRes, nodesRes] = await Promise.all([
      fetch("/api/providers?mode=full", { cache: "no-store" }),
      fetch("/api/provider-nodes", { cache: "no-store" }),
    ]);
    const [connectionsData, nodesData] = await Promise.all([
      connectionsRes.json().catch(() => ({})),
      nodesRes.json().catch(() => ({})),
    ]);
    if (!connectionsRes.ok) throw new Error(connectionsData.error || "Failed to load provider connections");
    if (!nodesRes.ok) throw new Error(nodesData.error || "Failed to load provider nodes");

    const connections = Array.isArray(connectionsData.connections) ? connectionsData.connections : [];
    const nodes = Array.isArray(nodesData.nodes) ? nodesData.nodes : [];

    // F16-routes: resolve a `custom-<slug>` route param to the real node id
    // now that the node list is loaded. A legacy raw node id or a
    // non-custom param passes through unchanged.
    const resolvedParam = resolveCustomProviderId(nodes, routeParam) || routeParam;
    const resolvedIsCustom =
      isOpenAICompatibleProvider(resolvedParam) ||
      isAnthropicCompatibleProvider(resolvedParam) ||
      isCustomEmbeddingProvider(resolvedParam);

    const node = resolvedIsCustom ? nodes.find((item) => item.id === resolvedParam) || null : null;
    const builtIn = resolvedIsCustom ? null : AI_PROVIDERS[resolvedParam] || getProviderByAlias(resolvedParam);

    if (resolvedIsCustom ? !node : !builtIn) {
      return { invalid: true };
    }

    const providerId = resolvedIsCustom ? node.id : builtIn.id;
    const alias = resolvedIsCustom ? node.prefix || node.id : getProviderAlias(providerId);
    const storageAlias = resolvedIsCustom ? providerId : alias;
    const providerConnections = connections.filter((conn) => conn.provider === providerId);

    const [disabledRes, customRes] = await Promise.all([
      fetch(`/api/models/disabled?providerAlias=${encodeURIComponent(storageAlias)}`, { cache: "no-store" }),
      fetch("/api/models/custom", { cache: "no-store" }),
    ]);
    const [disabledData, customData] = await Promise.all([
      disabledRes.json().catch(() => ({})),
      customRes.json().catch(() => ({})),
    ]);
    if (!disabledRes.ok) throw new Error(disabledData.error || "Failed to load disabled models");
    if (!customRes.ok) throw new Error(customData.error || "Failed to load custom models");

    let liveModels = [];
    let liveWarning = "";
    if (!resolvedIsCustom && LIVE_CATALOG_PROVIDERS.includes(providerId)) {
      const activeConn = providerConnections.find((conn) => conn.isActive !== false);
      if (activeConn) {
        try {
          const liveRes = await fetch(`/api/providers/${encodeURIComponent(activeConn.id)}/models`, {
            cache: "no-store",
          });
          const liveData = await liveRes.json().catch(() => ({}));
          if (liveRes.ok && Array.isArray(liveData.models)) {
            liveModels = liveData.models;
            liveWarning = liveData.warning || "";
          } else {
            liveWarning = liveData.warning || liveData.error || `Live model catalog unavailable (status ${liveRes.status}). Showing the static catalog.`;
          }
        } catch {
          liveWarning = "Live model catalog unavailable. Showing the static catalog.";
        }
      }
    }

    return {
      invalid: false,
      connections,
      nodes,
      node,
      builtIn,
      providerId,
      alias,
      storageAlias,
      disabledIds: Array.isArray(disabledData.ids) ? disabledData.ids : [],
      customModels: Array.isArray(customData.models) ? customData.models : [],
      liveModels,
      liveWarning,
    };
    // Intentionally depends on the immutable route param only: loadData
    // re-derives isCustomParam/providerId itself from the freshly-loaded
    // node list every call, so depending on the state it sets would create
    // a load -> setProviderParam -> reload loop.
  }, [routeParam]);

  useEffect(() => {
    let alive = true;
    loadData()
      .then((data) => {
        if (!alive) return;
        setState({ loading: false, error: "", data });
      })
      .catch((error) => {
        if (!alive) return;
        setState({ loading: false, error: error.message || "Failed to load provider", data: null });
      });
    return () => {
      alive = false;
    };
  }, [loadData]);

  const retryLoad = async () => {
    setRetrying(true);
    setState((prev) => ({ ...prev, loading: true, error: "" }));
    try {
      const data = await loadData();
      setState({ loading: false, error: "", data });
    } catch (error) {
      setState({ loading: false, error: error.message || "Failed to load provider", data: null });
    } finally {
      setRetrying(false);
    }
  };

  const updateData = (updater) => {
    setState((prev) => (prev.data ? { ...prev, data: updater(prev.data) } : prev));
  };

  const data = state.data;

  const derived = useMemo(() => {
    if (!data || data.invalid) return null;
    const providerConns = data.connections
      .filter((conn) => conn.provider === data.providerId)
      .sort((a, b) => (a.priority ?? 999) - (b.priority ?? 999));
    const providerInfo = data.builtIn || {
      id: data.node.id,
      name: data.node.name || data.node.id,
      alias: data.node.prefix || data.node.id,
    };
    const displayName = providerInfo.name || data.providerId;

    const builtInModels = data.builtIn
      ? getModelsByProviderId(data.providerId)
          .filter((model) => {
            const kind = getModelKind(model);
            return !kind || kind === "llm";
          })
          .map((model) => ({ id: model.id, name: model.name || model.id }))
      : [];
    const sourceModels = data.liveModels.length > 0
      ? data.liveModels
          .filter((model) => model && (model.id || model.name))
          .map((model) => ({ id: model.id || model.name, name: model.name || model.id }))
      : builtInModels;

    const seen = new Set(sourceModels.map((model) => model.id));
    const customForProvider = data.customModels
      .filter((model) => {
        if (!model || !model.id || String(model.id).startsWith("__placeholder__")) return false;
        if (model.providerAlias !== data.storageAlias && model.providerAlias !== data.alias) return false;
        const kind = getModelKind(model);
        return !kind || kind === "llm";
      })
      .map((model) => ({ id: model.id, name: model.name || model.id }));

    const merged = [
      ...sourceModels.map((model) => ({ ...model, isCustomModel: false })),
      ...customForProvider
        .filter((model) => !seen.has(model.id))
        .map((model) => ({ ...model, isCustomModel: true })),
    ];
    const disabledSet = new Set(data.disabledIds);
    const enabledModels = merged.filter((model) => !disabledSet.has(model.id));
    const disabledModels = merged.filter((model) => disabledSet.has(model.id));

    const isCookie = Boolean(WEB_COOKIE_PROVIDERS?.[data.providerId]);
    const authModes = providerInfo.authModes || [];
    const supportsApiKey = data.builtIn
      ? Boolean(APIKEY_PROVIDERS[data.providerId]) || authModes.includes("apikey") || isCookie
      : true;
    const isOAuthOnly = Boolean(OAUTH_PROVIDERS?.[data.providerId]) && !supportsApiKey;
    const apiKeyRequired = data.builtIn ? providerInfo.noAuth !== true : true;

    return {
      providerConns,
      providerInfo,
      displayName,
      enabledModels,
      disabledModels,
      supportsApiKey,
      isOAuthOnly,
      apiKeyRequired,
      credentialLabel: isCookie ? "Cookie value" : "API Key",
    };
  }, [data]);

  if (state.loading) {
    return (
      <DashboardPage>
        <PageHeader eyebrow="Providers" title="Provider" description="Loading provider details." />
        <Panel className="min-w-0 overflow-hidden">
          <PanelBody>
            <Loading label="Loading provider details" rows={5} />
          </PanelBody>
        </Panel>
      </DashboardPage>
    );
  }

  if (state.error) {
    return (
      <DashboardPage>
        <PageHeader eyebrow="Providers" title="Provider" description="Provider details could not be loaded." />
        <LoadFailedState
          title="Could not load this provider"
          message={`${state.error} Nothing is shown until this read succeeds.`}
          onRetry={retryLoad}
          retrying={retrying}
        />
      </DashboardPage>
    );
  }

  if (!data || data.invalid || !derived) {
    notFound();
  }

  const { providerConns, displayName, enabledModels, disabledModels, supportsApiKey, isOAuthOnly, apiKeyRequired, credentialLabel } = derived;
  const isCustomNode = Boolean(data.node);

  const modelFullId = (modelId) =>
    isCustomNode ? `${data.node.prefix || data.node.id}/${modelId}` : `${data.alias}/${modelId}`;

  const handleTestModel = async (modelId) => {
    const full = modelFullId(modelId);
    setTestStates((prev) => ({ ...prev, [modelId]: { pending: true } }));
    try {
      const res = await fetch("/api/models/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: full }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload.error || `Test request failed with status ${res.status}.`);
      const next = {
        pending: false,
        ok: payload.ok === true,
        latencyMs: payload.latencyMs,
        error: payload.error || "",
      };
      setTestStates((prev) => ({ ...prev, [modelId]: next }));
      if (next.ok) {
        notify.success(`${full} responded${Number.isFinite(payload.latencyMs) ? ` in ${payload.latencyMs} ms` : ""}.`);
      } else {
        notify.error(`${full} failed: ${payload.error || "Request failed"}.`);
      }
    } catch (error) {
      const next = { pending: false, ok: false, error: error.message || "Test failed." };
      setTestStates((prev) => ({ ...prev, [modelId]: next }));
      notify.error(next.error);
    }
  };

  const handleToggleModel = async (modelId, currentlyDisabled) => {
    setActionError("");
    try {
      let res;
      if (currentlyDisabled) {
        res = await fetch(
          `/api/models/disabled?providerAlias=${encodeURIComponent(data.storageAlias)}&id=${encodeURIComponent(modelId)}`,
          { method: "DELETE" }
        );
      } else {
        res = await fetch("/api/models/disabled", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ providerAlias: data.storageAlias, ids: [modelId] }),
        });
      }
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload.error || "Could not update the model state.");
      updateData((current) => ({
        ...current,
        disabledIds: currentlyDisabled
          ? current.disabledIds.filter((id) => id !== modelId)
          : [...new Set([...current.disabledIds, modelId])],
      }));
      notify.success(`Model ${modelId} ${currentlyDisabled ? "enabled" : "disabled"}.`);
    } catch (error) {
      setActionError(error.message || "Could not update the model state.");
      notify.error(error.message || "Could not update the model state.");
    }
  };

  const handleAddCustomModel = async (event) => {
    event.preventDefault();
    const modelId = newModelId.trim();
    if (!modelId) {
      setAddModelError("Enter a model id first.");
      return;
    }
    setAddingModel(true);
    setAddModelError("");
    try {
      const res = await fetch("/api/models/custom", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          providerAlias: data.storageAlias,
          id: modelId,
          type: "llm",
          name: modelId,
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload.error || "Could not add the custom model.");
      const added = payload.added || { providerAlias: data.storageAlias, id: modelId, type: "llm", name: modelId };
      updateData((current) => ({
        ...current,
        customModels: [...current.customModels, { ...added, providerAlias: added.providerAlias || data.storageAlias, id: added.id || modelId }],
      }));
      setNewModelId("");
      notify.success(`Custom model ${modelId} added.`);
      if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("customModelChanged"));
    } catch (error) {
      setAddModelError(error.message || "Could not add the custom model.");
    } finally {
      setAddingModel(false);
    }
  };

  const handleToggleConnection = async (conn) => {
    const nextActive = conn.isActive === false;
    const label = conn.name || conn.email || conn.id;
    setActionError("");
    try {
      const res = await fetch(`/api/providers/${encodeURIComponent(conn.id)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: nextActive }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload.error || "Could not update the connection.");
      updateData((current) => ({
        ...current,
        connections: current.connections.map((item) =>
          item.id === conn.id ? { ...item, isActive: nextActive } : item
        ),
      }));
      notify.success(`Connection "${label}" ${nextActive ? "enabled" : "disabled"}.`);
    } catch (error) {
      setActionError(error.message || "Could not update the connection.");
      notify.error(error.message || "Could not update the connection.");
    }
  };

  const handleConnectionSaved = (connection) => {
    const mode = connectionEditor?.mode || "add";
    setConnectionEditor(null);
    if (connection) {
      updateData((current) => ({
        ...current,
        connections: mode === "add"
          ? [...current.connections, connection]
          : current.connections.map((item) => (item.id === connection.id ? { ...item, ...connection } : item)),
      }));
    }
    notify.success(mode === "add" ? "Connection added." : "Connection saved.");
  };

  const handleNodeSaved = (node) => {
    setNodeEditorOpen(false);
    if (node) {
      updateData((current) => ({ ...current, node: { ...current.node, ...node } }));
    }
    notify.success("Endpoint saved.");
  };

  const runConfirm = async () => {
    if (!confirmState?.action) return;
    setConfirmBusy(true);
    try {
      await confirmState.action();
      setConfirmState(null);
    } catch (error) {
      setConfirmState(null);
      setActionError(error.message || "Action failed.");
      notify.error(error.message || "Action failed.");
    } finally {
      setConfirmBusy(false);
    }
  };

  const requestDeleteConnection = (conn) => {
    const label = conn.name || conn.email || conn.id;
    setConfirmState({
      title: "Delete connection",
      message: `Delete connection "${label}"? Requests will no longer route through it.`,
      confirmLabel: "Delete connection",
      danger: true,
      action: async () => {
        const res = await fetch(`/api/providers/${encodeURIComponent(conn.id)}`, { method: "DELETE" });
        const payload = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(payload.error || "Could not delete the connection.");
        updateData((current) => ({
          ...current,
          connections: current.connections.filter((item) => item.id !== conn.id),
        }));
        notify.success(`Connection "${label}" deleted.`);
      },
    });
  };

  const requestRemoveCustomModel = (modelId) => {
    setConfirmState({
      title: "Remove custom model",
      message: `Remove custom model "${modelId}" from this provider?`,
      confirmLabel: "Remove model",
      danger: true,
      action: async () => {
        const res = await fetch(
          `/api/models/custom?providerAlias=${encodeURIComponent(data.storageAlias)}&id=${encodeURIComponent(modelId)}&type=llm`,
          { method: "DELETE" }
        );
        const payload = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(payload.error || "Could not remove the custom model.");
        updateData((current) => ({
          ...current,
          customModels: current.customModels.filter((model) => model.id !== modelId),
        }));
        notify.success(`Custom model ${modelId} removed.`);
        if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("customModelChanged"));
      },
    });
  };

  const requestDeleteNode = () => {
    if (!data.node) return;
    setConfirmState({
      title: "Delete custom endpoint",
      message: `Delete custom endpoint "${displayName}"? Its connections are removed too and the model prefix stops routing.`,
      confirmLabel: "Delete endpoint",
      danger: true,
      action: async () => {
        const res = await fetch(`/api/provider-nodes/${encodeURIComponent(data.node.id)}`, {
          method: "DELETE",
        });
        const payload = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(payload.error || "Could not delete the endpoint.");
        notify.success(`Custom endpoint "${displayName}" deleted.`);
        router.push("/dashboard/providers");
      },
    });
  };

  const nodeTypeLabel = data.node
    ? data.node.type === "anthropic-compatible"
      ? "Anthropic compatible"
      : data.node.type === "custom-embedding"
        ? "Custom embedding"
        : "OpenAI compatible"
    : "";

  return (
    <DashboardPage>
      <nav aria-label="Breadcrumb" className="mb-2">
        <Link
          href="/dashboard/providers"
          className="hit-target inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-[var(--text-muted)] hover:text-[var(--accent)]"
        >
          <Icon name="arrow_back" size={18} />
          Back to Providers
        </Link>
      </nav>

      <PageHeader
        eyebrow="Providers"
        className="[overflow-wrap:anywhere]"
        title={displayName}
        description={isCustomNode ? `${nodeTypeLabel} endpoint at prefix ${data.node.prefix || "N/A"}.` : `Provider ${data.providerId} connections, models, and header overrides.`}
        actions={
          isCustomNode ? (
            <>
              <Button variant="secondary" icon="edit" onClick={() => setNodeEditorOpen(true)}>
                Edit endpoint
              </Button>
              <Button variant="danger-ghost" icon="delete" onClick={requestDeleteNode}>
                Delete endpoint
              </Button>
            </>
          ) : (
            <Button variant="secondary" icon="tune" onClick={() => setOverridesOpen(true)}>
              Header overrides
            </Button>
          )
        }
      />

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
          <PanelHeader
            title={
              <span className="inline-flex min-w-0 items-center gap-2.5">
                <ProviderIcon providerId={data.providerId} name={displayName} size={22} />
                <span className="min-w-0 truncate">{displayName}</span>
              </span>
            }
          />
          <PanelBody>
            <dl className="m-0 grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
              <Definition label="Provider ID">
                <span className="data-text break-all text-[13px]">{data.providerId}</span>
              </Definition>
              <Definition label={isCustomNode ? "Prefix" : "Model alias"}>
                <span className="data-text break-all text-[13px]">{isCustomNode ? data.node.prefix || "N/A" : data.alias || "N/A"}</span>
              </Definition>
              {isCustomNode ? (
                <>
                  <Definition label="Endpoint type">{nodeTypeLabel}{data.node.apiType ? ` (${data.node.apiType})` : ""}</Definition>
                  <Definition label="Base URL">
                    <span className="data-text break-all text-[13px]">{data.node.baseUrl || "N/A"}</span>
                  </Definition>
                  <Definition label="Updated">{formatTimestamp(data.node.updatedAt)}</Definition>
                </>
              ) : (
                <>
                  <Definition label="Connections">{providerConns.length}</Definition>
                  <Definition label="Models">{enabledModels.length}</Definition>
                </>
              )}
            </dl>
          </PanelBody>
        </Panel>

        <Panel className="min-w-0 overflow-hidden">
          <PanelHeader
            title="Connections"
            count={providerConns.length}
            actions={
              supportsApiKey ? (
                <Button
                  size="sm"
                  variant="secondary"
                  icon="add"
                  onClick={() => setConnectionEditor({ mode: "add" })}
                >
                  Add connection
                </Button>
              ) : null
            }
          />
          <PanelBody className="min-w-0">
            {providerConns.length === 0 ? (
              <div className="flex flex-col items-start gap-3 py-2">
                <p className="m-0 text-sm leading-5 text-[var(--text-muted)]">
                  {isOAuthOnly
                    ? "This provider connects through an OAuth sign-in flow. No API key connection is stored yet."
                    : apiKeyRequired
                      ? "No connections yet. Add a credential so requests can route through this provider."
                      : "This provider needs no credential and has no stored connections."}
                </p>
                {supportsApiKey ? (
                  <Button variant="secondary" icon="add" onClick={() => setConnectionEditor({ mode: "add" })}>
                    Add connection
                  </Button>
                ) : null}
              </div>
            ) : (
              <ul className="m-0 flex list-none flex-col divide-y divide-[var(--border-subtle)] p-0">
                {providerConns.map((conn) => {
                  const status = getConnectionStatusInfo(conn);
                  const label = conn.name || conn.email || conn.id;
                  const errorText = displayConnectionError(conn);
                  const active = conn.isActive !== false;
                  return (
                    <li
                      key={conn.id}
                      className="flex min-h-14 min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 py-2 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0 flex-1 basis-44">
                        <p className="m-0 truncate text-sm font-medium text-[var(--text)]" title={label}>{label}</p>
                        <p className="m-0 mt-0.5 truncate text-xs text-[var(--text-muted)]">
                          {conn.authType ? `${conn.authType} connection` : "Connection"}
                          {` · Priority ${conn.priority ?? "N/A"}`}
                        </p>
                        {status.tone === "danger" && errorText ? (
                          <p className="m-0 mt-1 break-words text-xs text-[var(--danger)]">{errorText}</p>
                        ) : null}
                      </div>
                      <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
                        <Badge tone={status.tone} dot>{status.label}</Badge>
                        <Button
                          size="sm"
                          variant="ghost"
                          icon={active ? "pause" : "play_arrow"}
                          className="w-11 px-0"
                          title={active ? `Pause ${label}` : `Resume ${label}`}
                          aria-label={active ? `Pause connection ${label}` : `Resume connection ${label}`}
                          onClick={() => handleToggleConnection(conn)}
                        />
                        <Button
                          size="sm"
                          variant="ghost"
                          icon="edit"
                          className="w-11 px-0"
                          title={`Edit ${label}`}
                          aria-label={`Edit connection ${label}`}
                          onClick={() => setConnectionEditor({ mode: "edit", connection: conn })}
                        />
                        <Button
                          size="sm"
                          variant="ghost"
                          icon="delete"
                          className="w-11 px-0 text-[var(--danger)] hover:bg-[var(--danger-wash)]"
                          title={`Delete ${label}`}
                          aria-label={`Delete connection ${label}`}
                          onClick={() => requestDeleteConnection(conn)}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </PanelBody>
        </Panel>

        <Panel className="min-w-0 overflow-hidden">
          <PanelHeader title="Models" count={enabledModels.length + disabledModels.length} />
          <PanelBody className="flex min-w-0 flex-col gap-4">
            {data.liveWarning ? (
              <div
                role="status"
                className="flex items-start gap-2 rounded-[var(--radius-control)] border border-[var(--warning)] bg-[var(--warning-wash)] px-3 py-2 text-sm text-[var(--text)]"
              >
                <Icon name="warning" size={18} className="mt-0.5 shrink-0 text-[var(--warning)]" />
                <span className="min-w-0 flex-1 break-words">{data.liveWarning}</span>
              </div>
            ) : null}

            {enabledModels.length === 0 && disabledModels.length === 0 ? (
              <div className="flex flex-col items-start gap-2 py-2">
                <p className="m-0 text-sm leading-5 text-[var(--text-muted)]">
                  No models are listed for this provider yet. Add a custom model id below, or connect a
                  credential so a live catalog can load.
                </p>
              </div>
            ) : (
              <>
                {enabledModels.length > 0 ? (
                  <ul className="m-0 flex list-none flex-col divide-y divide-[var(--border-subtle)] p-0">
                    {enabledModels.map((model) => (
                      <ModelRow
                        key={model.id}
                        model={model}
                        modelFull={modelFullId(model.id)}
                        isDisabled={false}
                        testState={testStates[model.id]}
                        onTest={handleTestModel}
                        onToggleDisabled={handleToggleModel}
                        onRemoveCustom={requestRemoveCustomModel}
                      />
                    ))}
                  </ul>
                ) : null}
                {disabledModels.length > 0 ? (
                  <div className="flex min-w-0 flex-col gap-2 border-t border-[var(--border-subtle)] pt-3">
                    <p className="m-0 text-xs font-medium text-[var(--text-muted)]">
                      Disabled models ({disabledModels.length})
                    </p>
                    <ul className="m-0 flex list-none flex-col divide-y divide-[var(--border-subtle)] p-0">
                      {disabledModels.map((model) => (
                        <ModelRow
                          key={model.id}
                          model={model}
                          modelFull={modelFullId(model.id)}
                          isDisabled
                          testState={testStates[model.id]}
                          onTest={handleTestModel}
                          onToggleDisabled={handleToggleModel}
                          onRemoveCustom={requestRemoveCustomModel}
                        />
                      ))}
                    </ul>
                  </div>
                ) : null}
              </>
            )}

            <form
              onSubmit={handleAddCustomModel}
              className="flex min-w-0 flex-col gap-2 border-t border-[var(--border-subtle)] pt-4 sm:flex-row sm:items-end"
            >
              <Input
                label="Add custom model id"
                placeholder="model-id"
                value={newModelId}
                onChange={(event) => {
                  setNewModelId(event.target.value);
                  if (addModelError) setAddModelError("");
                }}
                helper="Routed as the provider alias plus this id."
                error={addModelError}
                wrapperClassName="min-w-0 flex-1"
                disabled={addingModel}
              />
              <Button type="submit" variant="secondary" icon="add" disabled={addingModel} className="sm:mb-0">
                {addingModel ? "Adding..." : "Add model"}
              </Button>
            </form>
          </PanelBody>
        </Panel>
      </div>

      {connectionEditor ? (
        <ConnectionEditDrawer
          key={connectionEditor.mode === "edit" ? connectionEditor.connection.id : "add"}
          open
          mode={connectionEditor.mode}
          connection={connectionEditor.mode === "edit" ? connectionEditor.connection : null}
          providerId={data.providerId}
          providerName={displayName}
          credentialLabel={credentialLabel}
          apiKeyRequired={apiKeyRequired}
          onClose={() => setConnectionEditor(null)}
          onSaved={handleConnectionSaved}
        />
      ) : null}

      {overridesOpen ? (
        <OverridesDrawer
          open
          providerId={data.providerId}
          providerName={displayName}
          onClose={() => setOverridesOpen(false)}
        />
      ) : null}

      {nodeEditorOpen && data.node ? (
        <NodeEditDrawer
          open
          node={data.node}
          onClose={() => setNodeEditorOpen(false)}
          onSaved={handleNodeSaved}
        />
      ) : null}

      <ConfirmModal
        open={Boolean(confirmState)}
        onClose={() => !confirmBusy && setConfirmState(null)}
        onConfirm={runConfirm}
        title={confirmState?.title || "Confirm"}
        message={confirmState?.message || ""}
        confirmLabel={confirmState?.confirmLabel || "Confirm"}
        cancelLabel="Cancel"
        danger={Boolean(confirmState?.danger)}
        confirming={confirmBusy}
      />
    </DashboardPage>
  );
}
