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
import { getProvidersByKind } from "@/shared/constants/providers";
import { useNotificationStore } from "@/store/notificationStore";
import ProviderIcon from "@/app/(dashboard)/dashboard/providers/components/ProviderIcon";
import { comboBaseName, mediaProviderStatus, uniqueComboName } from "../components/mediaUtils";

function matchesQuery(values, query) {
  if (!query) return true;
  const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
  const haystack = values.join(" ").toLowerCase();
  return tokens.every((token) => haystack.includes(token));
}

function WebKindPanel({
  title,
  kind,
  providers,
  connections,
  combos,
  query,
  creating,
  onCreate,
}) {
  const visibleProviders = providers.filter((provider) =>
    matchesQuery([provider.id, provider.name, provider.alias], query)
  );
  const visibleCombos = combos.filter((combo) =>
    matchesQuery([combo.name, ...(combo.models || [])], query)
  );

  return (
    <Panel className="min-w-0 overflow-hidden">
      <PanelHeader
        title={title}
        count={providers.length}
        actions={
          <Button
            size="sm"
            variant="secondary"
            icon="add"
            onClick={onCreate}
            disabled={creating}
          >
            {creating ? "Creating..." : "New route chain"}
          </Button>
        }
      />
      <PanelBody className="flex min-w-0 flex-col gap-5">
        <section className="flex min-w-0 flex-col gap-2" aria-label={`${title} providers`}>
          <h3 className="m-0 text-xs font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
            Providers
          </h3>
          {visibleProviders.length === 0 ? (
            <p className="m-0 text-sm leading-5 text-[var(--text-muted)]">
              {providers.length === 0
                ? `No providers support ${title} yet.`
                : "No providers match this search."}
            </p>
          ) : (
            <ul className="m-0 flex list-none flex-col divide-y divide-[var(--border-subtle)] p-0">
              {visibleProviders.map((provider) => {
                const status = mediaProviderStatus(provider, connections);
                return (
                  <li key={provider.id}>
                    <Link
                      href={`/dashboard/media-providers/${kind}/${encodeURIComponent(provider.id)}`}
                      className="-mx-2 flex min-h-14 min-w-0 items-center gap-3 rounded-[var(--radius-control)] px-2 py-2 hover:bg-[var(--surface-hover)]"
                    >
                      <ProviderIcon providerId={provider.id} name={provider.name} size={22} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-[var(--text)]" title={provider.name}>
                          {provider.name}
                        </span>
                        <span className="data-text block truncate text-xs text-[var(--text-muted)]" title={provider.id}>
                          {provider.id}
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
        </section>

        <section className="flex min-w-0 flex-col gap-2 border-t border-[var(--border-subtle)] pt-4" aria-label={`${title} route chains`}>
          <h3 className="m-0 text-xs font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
            Route chains
          </h3>
          {visibleCombos.length === 0 ? (
            <p className="m-0 text-sm leading-5 text-[var(--text-muted)]">
              {combos.length === 0
                ? "No route chains yet for this kind. Create one to chain providers in order."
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
        </section>
      </PanelBody>
    </Panel>
  );
}

export default function MediaWebProvidersPage() {
  const router = useRouter();
  const notify = useNotificationStore.getState();

  const [connections, setConnections] = useState([]);
  const [combos, setCombos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retrying, setRetrying] = useState(false);
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState("");
  const [actionError, setActionError] = useState("");

  const loadData = useCallback(async () => {
    const [connectionsRes, combosRes] = await Promise.all([
      fetch("/api/providers?mode=full", { cache: "no-store" }),
      fetch("/api/combos", { cache: "no-store" }),
    ]);
    const [connectionsData, combosData] = await Promise.all([
      connectionsRes.json().catch(() => ({})),
      combosRes.json().catch(() => ({})),
    ]);
    if (!connectionsRes.ok) throw new Error(connectionsData.error || "Failed to load provider connections");
    if (!combosRes.ok) throw new Error(combosData.error || "Failed to load combos");
    return {
      connections: Array.isArray(connectionsData.connections) ? connectionsData.connections : [],
      combos: Array.isArray(combosData.combos) ? combosData.combos : [],
    };
  }, []);

  useEffect(() => {
    let alive = true;
    loadData()
      .then((data) => {
        if (!alive) return;
        setConnections(data.connections);
        setCombos(data.combos);
        setError("");
      })
      .catch((err) => {
        if (!alive) return;
        setError(err.message || "Failed to load web providers");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [loadData]);

  const retryLoad = async () => {
    setRetrying(true);
    setLoading(true);
    setError("");
    try {
      const data = await loadData();
      setConnections(data.connections);
      setCombos(data.combos);
    } catch (err) {
      setError(err.message || "Failed to load web providers");
    } finally {
      setLoading(false);
      setRetrying(false);
    }
  };

  const searchProviders = useMemo(() => getProvidersByKind("webSearch"), []);
  const fetchProviders = useMemo(() => getProvidersByKind("webFetch"), []);

  const searchCombos = combos.filter((combo) => combo.kind === "webSearch");
  const fetchCombos = combos.filter((combo) => combo.kind === "webFetch");

  const handleCreateCombo = async (kind) => {
    setCreating(kind);
    setActionError("");
    const name = uniqueComboName(
      combos.map((combo) => combo.name),
      comboBaseName(kind)
    );
    try {
      const res = await fetch("/api/combos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, models: [], kind }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not create the route chain.");
      notify.success(`Route chain "${name}" created.`);
      router.push(`/dashboard/media-providers/combo/${encodeURIComponent(data.id)}`);
    } catch (err) {
      setActionError(err.message || "Could not create the route chain.");
      notify.error(err.message || "Could not create the route chain.");
    } finally {
      setCreating("");
    }
  };

  const query = search.trim();

  return (
    <DashboardPage>
      <PageHeader
        eyebrow="Media"
        title="Web providers"
        description="Search and fetch providers grouped by media kind, with their route chains."
        actions={
          <Input
            label="Search web providers"
            placeholder="Provider or route chain"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            wrapperClassName="w-full sm:w-64"
          />
        }
      />

      {loading ? (
        <Panel className="min-w-0 overflow-hidden">
          <PanelBody>
            <Loading label="Loading web providers" rows={5} />
          </PanelBody>
        </Panel>
      ) : error ? (
        <LoadFailedState
          title="Could not load web providers"
          message={`${error} Providers and route chains stay hidden until this read succeeds.`}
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

          <WebKindPanel
            title="Web Search"
            kind="webSearch"
            providers={searchProviders}
            connections={connections}
            combos={searchCombos}
            query={query}
            creating={creating === "webSearch"}
            onCreate={() => handleCreateCombo("webSearch")}
          />
          <WebKindPanel
            title="Web Fetch"
            kind="webFetch"
            providers={fetchProviders}
            connections={connections}
            combos={fetchCombos}
            query={query}
            creating={creating === "webFetch"}
            onCreate={() => handleCreateCombo("webFetch")}
          />
        </div>
      )}
    </DashboardPage>
  );
}
