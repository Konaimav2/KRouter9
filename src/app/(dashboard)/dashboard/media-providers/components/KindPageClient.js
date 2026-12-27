"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Badge,
  Button,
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
import { MEDIA_PROVIDER_KINDS, getProvidersByKind } from "@/shared/constants/providers";
import { useNotificationStore } from "@/store/notificationStore";
import ProviderIcon from "@/app/(dashboard)/dashboard/providers/components/ProviderIcon";
import AddCustomEmbeddingModal from "./AddCustomEmbeddingModal";
import { MEDIA_COMBO_KINDS, comboBaseName, mediaProviderStatus, uniqueComboName } from "./mediaUtils";

function matchesQuery(values, query) {
  if (!query) return true;
  const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
  const haystack = values.filter(Boolean).join(" ").toLowerCase();
  return tokens.every((token) => haystack.includes(token));
}

export default function KindPageClient({ kind }) {
  const router = useRouter();
  const notify = useNotificationStore.getState();

  const kindConfig = MEDIA_PROVIDER_KINDS.find((item) => item.id === kind) || {
    id: kind,
    label: kind,
    icon: "perm_media",
  };
  const supportsCombo = MEDIA_COMBO_KINDS.has(kind);
  const isEmbedding = kind === "embedding";

  const [data, setData] = useState({ loading: true, error: "", connections: [], combos: [], nodes: [] });
  const [retrying, setRetrying] = useState(false);
  const [search, setSearch] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [actionError, setActionError] = useState("");

  const loadData = useCallback(async () => {
    const [connectionsRes, combosRes, nodesRes] = await Promise.all([
      fetch("/api/providers?mode=full", { cache: "no-store" }),
      supportsCombo ? fetch("/api/combos", { cache: "no-store" }) : Promise.resolve(null),
      isEmbedding ? fetch("/api/provider-nodes", { cache: "no-store" }) : Promise.resolve(null),
    ]);
    const connectionsData = await connectionsRes.json().catch(() => ({}));
    if (!connectionsRes.ok) throw new Error(connectionsData.error || "Failed to load provider connections");

    let combos = [];
    if (combosRes) {
      const combosData = await combosRes.json().catch(() => ({}));
      if (!combosRes.ok) throw new Error(combosData.error || "Failed to load route chains");
      combos = Array.isArray(combosData.combos) ? combosData.combos : [];
    }

    let nodes = [];
    if (nodesRes) {
      const nodesData = await nodesRes.json().catch(() => ({}));
      if (!nodesRes.ok) throw new Error(nodesData.error || "Failed to load custom embedding endpoints");
      nodes = Array.isArray(nodesData.nodes) ? nodesData.nodes : [];
    }

    return {
      connections: Array.isArray(connectionsData.connections) ? connectionsData.connections : [],
      combos,
      nodes,
    };
  }, [supportsCombo, isEmbedding]);

  useEffect(() => {
    let alive = true;
    loadData()
      .then((loaded) => {
        if (!alive) return;
        setData({ loading: false, error: "", ...loaded });
      })
      .catch((error) => {
        if (!alive) return;
        setData((prev) => ({ ...prev, loading: false, error: error.message || "Failed to load media providers" }));
      });
    return () => {
      alive = false;
    };
  }, [loadData]);

  const retryLoad = async () => {
    setRetrying(true);
    setData((prev) => ({ ...prev, loading: true, error: "" }));
    try {
      const loaded = await loadData();
      setData({ loading: false, error: "", ...loaded });
    } catch (error) {
      setData((prev) => ({ ...prev, loading: false, error: error.message || "Failed to load media providers" }));
    } finally {
      setRetrying(false);
    }
  };

  const refresh = async () => {
    const loaded = await loadData();
    setData({ loading: false, error: "", ...loaded });
  };

  const builtInProviders = useMemo(() => getProvidersByKind(kind), [kind]);

  const customNodes = useMemo(
    () => data.nodes.filter((node) => node.type === "custom-embedding"),
    [data.nodes]
  );

  const providerRows = useMemo(() => {
    const rows = builtInProviders.map((provider) => ({
      id: provider.id,
      name: provider.name || provider.id,
      noAuth: Boolean(provider.noAuth),
      custom: false,
      prefix: "",
      iconId: provider.id,
    }));
    if (isEmbedding) {
      for (const node of customNodes) {
        rows.push({
          id: node.id,
          name: node.name || "Custom embedding",
          noAuth: false,
          custom: true,
          prefix: node.prefix || "",
          iconId: node.id,
        });
      }
    }
    return rows;
  }, [builtInProviders, customNodes, isEmbedding]);

  const query = search.trim();
  const visibleProviders = providerRows.filter((row) =>
    matchesQuery([row.id, row.name, row.prefix], query)
  );
  const kindCombos = useMemo(
    () => data.combos.filter((combo) => combo.kind === kind),
    [data.combos, kind]
  );
  const visibleCombos = kindCombos.filter((combo) =>
    matchesQuery([combo.name, ...(combo.models || [])], query)
  );

  const handleCreateCombo = async () => {
    setCreating(true);
    setActionError("");
    const name = uniqueComboName(
      data.combos.map((combo) => combo.name),
      comboBaseName(kind)
    );
    try {
      const res = await fetch("/api/combos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, models: [], kind }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload.error || "Could not create the route chain.");
      notify.success(`Route chain "${name}" created.`);
      router.push(`/dashboard/media-providers/combo/${encodeURIComponent(payload.id)}`);
    } catch (error) {
      setActionError(error.message || "Could not create the route chain.");
      notify.error(error.message || "Could not create the route chain.");
    } finally {
      setCreating(false);
    }
  };

  const handleCustomCreated = async (node) => {
    setAddOpen(false);
    notify.success(`Custom embedding "${node?.name || "endpoint"}" added.`);
    try {
      await refresh();
    } catch (error) {
      setActionError(error.message || "The endpoint was added, but the list could not be refreshed.");
    }
  };

  return (
    <DashboardPage>
      <PageHeader
        eyebrow="Media"
        title={kindConfig.label}
        description={`Providers and route chains for ${kindConfig.label}.`}
        actions={
          <>
            <Input
              label={`Search ${kindConfig.label} providers`}
              placeholder="Provider or route chain"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              wrapperClassName="w-full sm:w-56"
            />
            {isEmbedding ? (
              <Button variant="secondary" icon="add" onClick={() => setAddOpen(true)}>
                Add custom embedding
              </Button>
            ) : null}
            {supportsCombo ? (
              <Button icon="add" onClick={handleCreateCombo} disabled={creating}>
                {creating ? "Creating..." : "New route chain"}
              </Button>
            ) : null}
          </>
        }
      />

      {data.loading ? (
        <Panel className="min-w-0 overflow-hidden">
          <PanelBody>
            <Loading label={`Loading ${kindConfig.label} providers`} rows={5} />
          </PanelBody>
        </Panel>
      ) : data.error ? (
        <LoadFailedState
          title={`Could not load ${kindConfig.label} providers`}
          message={`${data.error} Providers and route chains stay hidden until this read succeeds.`}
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
            <PanelHeader title="Providers" count={providerRows.length} />
            <PanelBody className="min-w-0">
              {visibleProviders.length === 0 ? (
                <p className="m-0 text-sm leading-5 text-[var(--text-muted)]">
                  {providerRows.length === 0
                    ? `No providers support ${kindConfig.label} yet.`
                    : "No providers match this search."}
                </p>
              ) : (
                <ul className="m-0 flex list-none flex-col divide-y divide-[var(--border-subtle)] p-0">
                  {visibleProviders.map((row) => {
                    const status = mediaProviderStatus({ id: row.id, noAuth: row.noAuth }, data.connections);
                    return (
                      <li key={row.id}>
                        <Link
                          href={`/dashboard/media-providers/${kind}/${encodeURIComponent(row.id)}`}
                          className="-mx-2 flex min-h-14 min-w-0 items-center gap-3 rounded-[var(--radius-control)] px-2 py-2 hover:bg-[var(--surface-hover)]"
                        >
                          <ProviderIcon providerId={row.iconId} name={row.name} size={22} />
                          <span className="min-w-0 flex-1">
                            <span className="flex min-w-0 items-center gap-2">
                              <span className="min-w-0 truncate text-sm font-medium text-[var(--text)]" title={row.name}>
                                {row.name}
                              </span>
                              {row.custom ? <Badge tone="info" compact>Custom</Badge> : null}
                            </span>
                            <span className="data-text block truncate text-xs text-[var(--text-muted)]" title={row.prefix || row.id}>
                              {row.prefix ? `${row.prefix} · ${row.id}` : row.id}
                            </span>
                          </span>
                          <Badge tone={status.tone} dot>{status.label}</Badge>
                          <Icon name="chevron_right" className="shrink-0 text-[var(--text-muted)] rtl:-scale-x-100" />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </PanelBody>
          </Panel>

          {supportsCombo ? (
            <Panel className="min-w-0 overflow-hidden">
              <PanelHeader title="Route chains" count={kindCombos.length} />
              <PanelBody className="min-w-0">
                {visibleCombos.length === 0 ? (
                  <p className="m-0 text-sm leading-5 text-[var(--text-muted)]">
                    {kindCombos.length === 0
                      ? "No route chains for this kind yet. Create one to order providers for failover."
                      : "No route chains match this search."}
                  </p>
                ) : (
                  <ul className="m-0 flex list-none flex-col divide-y divide-[var(--border-subtle)] p-0">
                    {visibleCombos.map((combo) => (
                      <li key={combo.id}>
                        <Link
                          href={`/dashboard/media-providers/combo/${encodeURIComponent(combo.id)}`}
                          className="-mx-2 flex min-h-14 min-w-0 items-center gap-3 rounded-[var(--radius-control)] px-2 py-2 hover:bg-[var(--surface-hover)]"
                        >
                          <span className="grid size-8 shrink-0 place-items-center rounded-[var(--radius-compact)] bg-[var(--surface-muted)] text-[var(--accent)]">
                            <Icon name="account_tree" size={18} />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium text-[var(--text)]" title={combo.name}>
                              {combo.name}
                            </span>
                            <span className="block truncate text-xs text-[var(--text-muted)]">
                              {(combo.models || []).length} member{(combo.models || []).length === 1 ? "" : "s"}
                              {(combo.models || []).length > 0 ? ` · ${(combo.models || []).join(", ")}` : ""}
                            </span>
                          </span>
                          <Icon name="chevron_right" className="shrink-0 text-[var(--text-muted)] rtl:-scale-x-100" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </PanelBody>
            </Panel>
          ) : null}
        </div>
      )}

      {addOpen ? (
        <AddCustomEmbeddingModal
          onClose={() => setAddOpen(false)}
          onCreated={handleCustomCreated}
        />
      ) : null}
    </DashboardPage>
  );
}
