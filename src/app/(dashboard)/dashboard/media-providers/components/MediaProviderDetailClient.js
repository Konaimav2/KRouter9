"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { notFound, useRouter } from "next/navigation";
import {
  Badge,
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
import {
  AI_PROVIDERS,
  APIKEY_PROVIDERS,
  MEDIA_PROVIDER_KINDS,
  WEB_COOKIE_PROVIDERS,
  isCustomEmbeddingProvider,
} from "@/shared/constants/providers";
import { displayConnectionError } from "@/shared/utils/errorClass";
import { useNotificationStore } from "@/store/notificationStore";
import ProviderIcon from "@/app/(dashboard)/dashboard/providers/components/ProviderIcon";
import ConnectionEditDrawer from "@/app/(dashboard)/dashboard/providers/components/ConnectionEditDrawer";
import LinkButton from "@/app/(dashboard)/dashboard/providers/components/LinkButton";
import NodeEditDrawer from "@/app/(dashboard)/dashboard/providers/components/NodeEditDrawer";
import { getConnectionStatusInfo } from "@/app/(dashboard)/dashboard/providers/components/providerUtils";
import EmbeddingExampleCard from "../[kind]/[id]/components/EmbeddingExampleCard";
import GenericExampleCard from "../[kind]/[id]/components/GenericExampleCard";
import SttExampleCard from "../[kind]/[id]/components/SttExampleCard";
import TtsExampleCard from "../[kind]/[id]/components/TtsExampleCard";
import { KIND_EXAMPLE_CONFIG } from "../[kind]/[id]/components/exampleShared";

function Definition({ label, children }) {
  return (
    <div className="min-w-0">
      <dt className="m-0 text-xs font-medium text-[var(--text-muted)]">{label}</dt>
      <dd className="m-0 mt-1 break-words text-sm text-[var(--text)]">{children}</dd>
    </div>
  );
}

export default function MediaProviderDetailClient({ kind, id }) {
  const router = useRouter();
  const notify = useNotificationStore.getState();

  const kindConfig = MEDIA_PROVIDER_KINDS.find((item) => item.id === kind) || null;
  const isCustomParam = isCustomEmbeddingProvider(id) && kind === "embedding";

  const [state, setState] = useState({ loading: true, error: "", connections: [], nodes: [] });
  const [retrying, setRetrying] = useState(false);
  const [actionError, setActionError] = useState("");
  const [connectionEditorOpen, setConnectionEditorOpen] = useState(false);
  const [nodeEditorOpen, setNodeEditorOpen] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const loadData = useCallback(async () => {
    const [connectionsRes, nodesRes] = await Promise.all([
      fetch("/api/providers?mode=full", { cache: "no-store" }),
      isCustomParam
        ? fetch("/api/provider-nodes", { cache: "no-store" })
        : Promise.resolve(null),
    ]);
    const connectionsData = await connectionsRes.json().catch(() => ({}));
    if (!connectionsRes.ok) throw new Error(connectionsData.error || "Failed to load provider connections");
    let nodes = [];
    if (nodesRes) {
      const nodesData = await nodesRes.json().catch(() => ({}));
      if (!nodesRes.ok) throw new Error(nodesData.error || "Failed to load custom embedding endpoints");
      nodes = Array.isArray(nodesData.nodes) ? nodesData.nodes : [];
    }
    return {
      connections: Array.isArray(connectionsData.connections) ? connectionsData.connections : [],
      nodes,
    };
  }, [isCustomParam]);

  useEffect(() => {
    let alive = true;
    loadData()
      .then((data) => {
        if (!alive) return;
        setState({ loading: false, error: "", ...data });
      })
      .catch((error) => {
        if (!alive) return;
        setState((prev) => ({ ...prev, loading: false, error: error.message || "Failed to load provider" }));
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
      setState({ loading: false, error: "", ...data });
    } catch (error) {
      setState((prev) => ({ ...prev, loading: false, error: error.message || "Failed to load provider" }));
    } finally {
      setRetrying(false);
    }
  };

  const builtIn = !isCustomParam ? AI_PROVIDERS[id] || null : null;
  const customNode = isCustomParam ? state.nodes.find((node) => node.id === id) || null : null;
  const kindSupported = Boolean(
    kindConfig &&
      (isCustomParam
        ? Boolean(customNode)
        : builtIn && (builtIn.serviceKinds ?? ["llm"]).includes(kind))
  );

  if (state.loading) {
    return (
      <DashboardPage>
        <PageHeader
          eyebrow={kindConfig?.label || "Media"}
          title={builtIn?.name || "Media provider"}
          description="Loading provider details."
        />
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
        <PageHeader
          eyebrow={kindConfig?.label || "Media"}
          title={builtIn?.name || "Media provider"}
          description="Provider details could not be loaded."
        />
        <LoadFailedState
          title="Could not load this provider"
          message={`${state.error} Details stay hidden until this read succeeds.`}
          onRetry={retryLoad}
          retrying={retrying}
        />
      </DashboardPage>
    );
  }

  if (!kindConfig || !kindSupported) {
    notFound();
  }

  const providerKey = isCustomParam ? customNode.id : builtIn.id;
  const providerAlias = isCustomParam
    ? customNode.prefix || customNode.id
    : builtIn.alias || builtIn.id;
  const displayName = isCustomParam
    ? customNode.name || customNode.id
    : builtIn.name || builtIn.id;
  const providerConnections = state.connections
    .filter((conn) => conn.provider === providerKey)
    .sort((a, b) => (a.priority ?? 999) - (b.priority ?? 999));
  const serviceKinds = isCustomParam ? ["embedding"] : builtIn.serviceKinds ?? ["llm"];

  const isCookie = Boolean(WEB_COOKIE_PROVIDERS?.[providerKey]);
  const supportsApiKeyConnection = isCustomParam
    ? true
    : Boolean(APIKEY_PROVIDERS?.[providerKey]) ||
      Boolean(WEB_COOKIE_PROVIDERS?.[providerKey]) ||
      Boolean((builtIn.authModes || []).includes("apikey"));
  const apiKeyRequired = isCustomParam ? true : builtIn.noAuth !== true;
  const credentialLabel = isCookie ? "Cookie value" : "API Key";

  const hasExample =
    kind === "embedding" ||
    kind === "tts" ||
    kind === "stt" ||
    Boolean(KIND_EXAMPLE_CONFIG[kind]);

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
      setState((prev) => ({
        ...prev,
        connections: prev.connections.map((item) =>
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
    setConnectionEditorOpen(false);
    if (connection) {
      setState((prev) => ({ ...prev, connections: [...prev.connections, connection] }));
    }
    notify.success("Connection added.");
  };

  const handleNodeSaved = (node) => {
    setNodeEditorOpen(false);
    if (node) {
      setState((prev) => ({
        ...prev,
        nodes: prev.nodes.map((item) => (item.id === node.id ? { ...item, ...node } : item)),
      }));
    }
    notify.success("Endpoint saved.");
  };

  const handleDeleteNode = async () => {
    if (!customNode) return;
    setDeleteBusy(true);
    setActionError("");
    try {
      const res = await fetch(`/api/provider-nodes/${encodeURIComponent(customNode.id)}`, {
        method: "DELETE",
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload.error || "Could not delete the endpoint.");
      setConfirmDelete(false);
      notify.success(`Custom embedding "${displayName}" deleted.`);
      router.push(`/dashboard/media-providers/${kind}`);
    } catch (error) {
      setConfirmDelete(false);
      setActionError(error.message || "Could not delete the endpoint.");
      notify.error(error.message || "Could not delete the endpoint.");
    } finally {
      setDeleteBusy(false);
    }
  };

  const canRenderExample =
    hasExample &&
    (kind !== "stt" || !isCustomParam);

  return (
    <DashboardPage>
      <nav aria-label="Breadcrumb" className="mb-2">
        <Link
          href={`/dashboard/media-providers/${kind}`}
          className="hit-target inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-[var(--text-muted)] hover:text-[var(--accent)]"
        >
          <Icon name="arrow_back" size={18} />
          Back to {kindConfig.label}
        </Link>
      </nav>

      <PageHeader
        eyebrow={kindConfig.label}
        className="[overflow-wrap:anywhere]"
        title={displayName}
        description={
          isCustomParam
            ? `Custom embedding endpoint at prefix ${customNode.prefix || "N/A"}.`
            : `Connections and a live example request for this ${kindConfig.label.toLowerCase()} provider.`
        }
        actions={
          isCustomParam ? (
            <>
              <Button variant="secondary" icon="edit" onClick={() => setNodeEditorOpen(true)}>
                Edit endpoint
              </Button>
              <Button variant="danger-ghost" icon="delete" onClick={() => setConfirmDelete(true)}>
                Delete endpoint
              </Button>
            </>
          ) : (
            <LinkButton
              href={`/dashboard/providers/${encodeURIComponent(providerKey)}`}
              variant="secondary"
              icon="tune"
            >
              Provider settings
            </LinkButton>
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
                <ProviderIcon providerId={providerKey} name={displayName} size={22} />
                <span className="min-w-0 truncate">{displayName}</span>
              </span>
            }
          />
          <PanelBody>
            <dl className="m-0 grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
              <Definition label="Provider ID">
                <span className="data-text break-all text-[13px]">{providerKey}</span>
              </Definition>
              <Definition label="Media kind">
                <Badge tone="accent">{kindConfig.label}</Badge>
              </Definition>
              <Definition label={isCustomParam ? "Prefix" : "Model alias"}>
                <span className="data-text break-all text-[13px]">{providerAlias}</span>
              </Definition>
              <Definition label="Service kinds">
                <span className="flex flex-wrap gap-1.5">
                  {serviceKinds.map((serviceKind) => (
                    <Badge key={serviceKind} compact tone="neutral">{serviceKind}</Badge>
                  ))}
                </span>
              </Definition>
              {isCustomParam ? (
                <Definition label="Base URL">
                  <span className="data-text break-all text-[13px]">{customNode.baseUrl || "N/A"}</span>
                </Definition>
              ) : builtIn.noAuth ? (
                <Definition label="Authentication">
                  <Badge tone="info">No key required</Badge>
                </Definition>
              ) : null}
              {!isCustomParam && builtIn.notice?.apiKeyUrl ? (
                <Definition label="API key">
                  <a
                    href={builtIn.notice.apiKeyUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hit-target inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-[var(--accent)] hover:text-[var(--accent-hover)] hover:underline"
                  >
                    Get an API key
                    <Icon name="open_in_new" size={14} />
                  </a>
                </Definition>
              ) : null}
            </dl>
          </PanelBody>
        </Panel>

        <Panel className="min-w-0 overflow-hidden">
          <PanelHeader
            title="Connections"
            count={providerConnections.length}
            actions={
              supportsApiKeyConnection ? (
                <Button
                  size="sm"
                  variant="secondary"
                  icon="add"
                  onClick={() => setConnectionEditorOpen(true)}
                >
                  Add connection
                </Button>
              ) : null
            }
          />
          <PanelBody className="min-w-0">
            {providerConnections.length === 0 ? (
              <div className="flex flex-col items-start gap-3 py-2">
                <p className="m-0 text-sm leading-5 text-[var(--text-muted)]">
                  {supportsApiKeyConnection
                    ? "No connections yet. Add a credential so requests can route through this provider."
                    : "This provider needs no credential and has no stored connections."}
                </p>
                {supportsApiKeyConnection ? (
                  <Button variant="secondary" icon="add" onClick={() => setConnectionEditorOpen(true)}>
                    Add connection
                  </Button>
                ) : null}
              </div>
            ) : (
              <ul className="m-0 flex list-none flex-col divide-y divide-[var(--border-subtle)] p-0">
                {providerConnections.map((conn) => {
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
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </PanelBody>
        </Panel>

        {canRenderExample ? (
          <Panel className="min-w-0 overflow-hidden">
            <PanelHeader title="Example request" />
            <PanelBody className="flex min-w-0 flex-col">
              {kind === "embedding" ? (
                <EmbeddingExampleCard providerId={providerKey} providerAlias={providerAlias} isCustomNode={isCustomParam} />
              ) : null}
              {kind === "tts" ? (
                <TtsExampleCard providerId={providerKey} providerAlias={providerAlias} />
              ) : null}
              {kind === "stt" && !isCustomParam ? (
                <SttExampleCard providerId={providerKey} providerAlias={providerAlias} />
              ) : null}
              {kind !== "embedding" && kind !== "tts" && kind !== "stt" && KIND_EXAMPLE_CONFIG[kind] ? (
                <GenericExampleCard kind={kind} providerId={providerKey} providerAlias={providerAlias} />
              ) : null}
            </PanelBody>
          </Panel>
        ) : null}
      </div>

      {connectionEditorOpen ? (
        <ConnectionEditDrawer
          key="media-add-connection"
          open
          mode="add"
          connection={null}
          providerId={providerKey}
          providerName={displayName}
          credentialLabel={credentialLabel}
          apiKeyRequired={apiKeyRequired}
          onClose={() => setConnectionEditorOpen(false)}
          onSaved={handleConnectionSaved}
        />
      ) : null}

      {nodeEditorOpen && customNode ? (
        <NodeEditDrawer
          open
          node={customNode}
          onClose={() => setNodeEditorOpen(false)}
          onSaved={handleNodeSaved}
        />
      ) : null}

      <ConfirmModal
        open={confirmDelete}
        onClose={() => !deleteBusy && setConfirmDelete(false)}
        onConfirm={handleDeleteNode}
        title="Delete custom embedding"
        message={`Delete custom embedding "${displayName}"? Its connections are removed too and the prefix stops routing.`}
        confirmLabel="Delete endpoint"
        cancelLabel="Cancel"
        danger
        confirming={deleteBusy}
      />
    </DashboardPage>
  );
}
