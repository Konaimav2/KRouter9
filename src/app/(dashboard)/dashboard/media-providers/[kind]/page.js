"use client";

import Icon from "@/shared/components/Icon";
import { useParams, notFound, useRouter } from "next/navigation";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Badge, Button, Toggle, AddCustomEmbeddingModal } from "@/shared/components";
import ProviderIcon from "@/shared/components/ProviderIcon";
import LoadFailedState from "@/shared/components/LoadFailedState";
import { MEDIA_PROVIDER_KINDS, AI_PROVIDERS, getProvidersByKind, resolveProviderId } from "@/shared/constants/providers";

// Kinds that support combos (currently disabled for image/tts — temporarily hidden).
// webSearch/webFetch handled by /web page.
// Kinds that support combos on their media page. Every kind with a page must
// be listed here, otherwise combos with that kind vanish from the dashboard
// (hidden from /dashboard/combos by its llm-only filter and never fetched
// here). webSearch/webFetch are handled by the /web page instead.
const COMBO_KINDS = new Set(["embedding", "image", "imageToText", "tts", "stt", "video", "music"]);
const COMBO_BASE_NAMES = { image: "image-combo", tts: "tts-combo" };

function getEffectiveStatus(conn) {
  const isCooldown = Object.entries(conn).some(
    ([k, v]) => k.startsWith("modelLock_") && v && new Date(v).getTime() > Date.now()
  );
  return conn.testStatus === "unavailable" && !isCooldown ? "active" : conn.testStatus;
}

function providerCounts(providerId, connections) {
  const rows = connections.filter((c) => c.provider === providerId);
  const connected = rows.filter((c) => { const s = getEffectiveStatus(c); return s === "active" || s === "success"; }).length;
  const error = rows.filter((c) => { const s = getEffectiveStatus(c); return s === "error" || s === "expired" || s === "unavailable"; }).length;
  return { total: rows.length, connected, error, allDisabled: rows.length > 0 && rows.every((c) => c.isActive === false) };
}

function MediaProviderRow({ provider, kind, connections, isCustom, onToggle }) {
  const providerInfo = AI_PROVIDERS[provider.id];
  const isNoAuth = !!providerInfo?.noAuth;
  const { total, connected, error, allDisabled } = providerCounts(provider.id, connections);

  const handleToggleClick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (onToggle) onToggle(provider.id, allDisabled);
  };

  const statusPills = () => {
    if (isNoAuth) return <Badge variant="success" size="sm">Ready</Badge>;
    if (allDisabled) return <Badge variant="default" size="sm">Disabled</Badge>;
    if (total === 0) return <span className="text-xs text-[var(--text-muted)]">No connections</span>;
    return (
      <>
        {connected > 0 && <Badge variant="success" size="sm" dot>{connected} Connected</Badge>}
        {error > 0 && <Badge variant="error" size="sm" dot>{error} Error</Badge>}
        {connected === 0 && error === 0 && <Badge variant="default" size="sm">{total} Added</Badge>}
      </>
    );
  };

  return (
    <div className={`media-provider-lane group relative flex min-h-[64px] min-w-0 items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--surface)] p-3 transition-colors last:border-b-0 hover:bg-[var(--surface-hover)] ${allDisabled ? "bg-[var(--surface-muted)]" : ""}`}>
      <Link
        href={`/dashboard/media-providers/${kind}/${provider.id}`}
        className="flex min-w-0 flex-1 items-center gap-3 no-underline"
      >
        <span className="media-icon-tile">
          <ProviderIcon
            src={isCustom ? null : `/providers/${provider.id}.png`}
            alt={provider.name}
            size={28}
            className="max-h-7 max-w-7 object-contain"
            fallbackText={provider.textIcon || provider.id.slice(0, 2).toUpperCase()}
          />
        </span>
        <span className="min-w-0">
          <span className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="truncate text-sm font-semibold text-[var(--text)] group-hover:text-[var(--accent)]">{provider.name}</span>
            {isCustom && <Badge variant="default" size="sm">Custom</Badge>}
          </span>
          <span className="mt-0.5 flex flex-wrap items-center gap-2">{statusPills()}</span>
        </span>
      </Link>
      <span className="flex shrink-0 items-center gap-2">
        {total > 0 && (
          <span
            className="inline-flex min-h-11 min-w-11 items-center justify-center"
            onClick={handleToggleClick}
          >
            <Toggle
              size="sm"
              checked={!allDisabled}
              onChange={() => {}}
              title={allDisabled ? "Enable provider" : "Disable provider"}
            />
          </span>
        )}
        <Link
          href={`/dashboard/media-providers/${kind}/${provider.id}`}
          aria-label={`Open ${provider.name}`}
          className="inline-flex size-11 items-center justify-center rounded-[var(--radius-control)] text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--accent)]"
        >
          <Icon name="chevron_right" size={18} />
        </Link>
      </span>
    </div>
  );
}

function resolveComboEntryIcon(entry, connections) {
  const pid = typeof entry === "string" ? entry.split("/")[0] : "";
  if (!pid) return { provider: null, iconId: "", pid: "" };
  const resolvedId = resolveProviderId(pid);
  if (AI_PROVIDERS[resolvedId]) return { provider: AI_PROVIDERS[resolvedId], iconId: resolvedId, pid };
  const connection = (connections || []).find(
    (c) => c?.providerSpecificData?.prefix === pid || c?.provider === pid
  );
  const iconId = connection?.provider || "";
  return { provider: AI_PROVIDERS[iconId], iconId, pid };
}

function ComboList({ combos, connections }) {
  if (combos.length === 0) return null;
  return (
    <section className="media-panel" aria-labelledby="media-kind-combos-title">
      <header className="media-panel__header">
        <div className="min-w-0">
          <h2 id="media-kind-combos-title" className="media-panel__title">Route chains</h2>
          <p className="m-0 text-xs text-[var(--text-muted)]">Combos that route this kind across providers in order.</p>
        </div>
        <span className="data-text text-xs text-[var(--text-muted)]">{combos.length} {combos.length === 1 ? "chain" : "chains"}</span>
      </header>
      <ol className="m-0 flex list-none flex-col p-0">
        {combos.map((combo, index) => (
          <li key={combo.id} className="border-b border-[var(--border-subtle)] last:border-b-0">
            <Link
              href={`/dashboard/media-providers/combo/${combo.id}`}
              className="media-list-row media-lane group grid min-h-14 grid-cols-[1.5rem_minmax(0,1fr)_auto_auto_1rem] items-center gap-3 no-underline"
            >
              <span className="data-text text-center text-xs font-semibold text-[var(--accent)]" aria-hidden="true">
                {String(index + 1).padStart(2, "0")}
              </span>
              <code className="min-w-0 truncate text-sm font-medium text-[var(--text)] group-hover:text-[var(--accent)]">{combo.name}</code>
              <span className="hidden min-w-0 items-center gap-1 sm:flex">
                {(combo.models || []).slice(0, 6).map((entry, i) => {
                  const { provider: p, iconId, pid } = resolveComboEntryIcon(entry, connections);
                  const fallbackText = p?.textIcon || (pid ? pid.slice(0, 2).toUpperCase() : "?");
                  return (
                    <span key={`${entry}-${i}`} title={p?.name || entry} className="media-icon-tile media-icon-tile--sm">
                      <ProviderIcon
                        src={iconId ? `/providers/${iconId}.png` : null}
                        alt={p?.name || pid || "Provider"}
                        size={18}
                        className="max-h-[18px] max-w-[18px] object-contain"
                        fallbackText={fallbackText}
                      />
                    </span>
                  );
                })}
                {(combo.models || []).length > 6 && (
                  <span className="ms-1 text-micro text-[var(--text-muted)]">+{(combo.models || []).length - 6}</span>
                )}
              </span>
              <span className="rounded-[var(--radius-pill)] border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-0.5 text-micro font-medium text-[var(--text-muted)]">
                Route chain
              </span>
              <span className="sr-only">{(combo.models || []).length} routes</span>
              <span className="data-text shrink-0 text-[11px] text-[var(--text-muted)]" aria-hidden="true">{(combo.models || []).length}</span>
              <Icon name="chevron_right" size={16} className="shrink-0 text-[var(--text-muted)]" />
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}

export default function MediaProviderKindPage() {
  const { kind } = useParams();
  const router = useRouter();
  const [connections, setConnections] = useState([]);
  const [customNodes, setCustomNodes] = useState([]);
  const [combos, setCombos] = useState([]);
  const [showAddCustomEmbedding, setShowAddCustomEmbedding] = useState(false);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  // A failed load must not render every provider as "No connections".
  const [loadError, setLoadError] = useState(false);
  const [retrying, setRetrying] = useState(false);

  // webSearch/webFetch listing pages are merged into /web
  useEffect(() => {
    if (kind === "webSearch" || kind === "webFetch") {
      router.replace("/dashboard/media-providers/web");
    }
  }, [kind, router]);

  const kindConfig = MEDIA_PROVIDER_KINDS.find((k) => k.id === kind);
  const isEmbedding = kind === "embedding";
  const supportsCombo = COMBO_KINDS.has(kind);

  const loadAll = async () => {
    if (!kindConfig) return;
    setLoading(true);
    const loadJson = async (url) => {
      const r = await fetch(url, { cache: "no-store" });
      if (!r.ok) throw new Error(`${url} failed (HTTP ${r.status})`);
      return r.json();
    };
    try {
      const results = await Promise.allSettled([
        loadJson("/api/providers?mode=full").then((d) => setConnections(d.connections || [])),
        isEmbedding
          ? loadJson("/api/provider-nodes").then((d) => setCustomNodes((d.nodes || []).filter((n) => n.type === "custom-embedding")))
          : null,
        supportsCombo ? loadJson("/api/combos").then((d) => setCombos(d.combos || [])) : null,
      ]);
      setLoadError(results.some((result) => result.status === "rejected"));
    } finally {
      setLoading(false);
    }
  };

  const retryLoad = async () => {
    setRetrying(true);
    try {
      await loadAll();
    } finally {
      setRetrying(false);
    }
  };

  useEffect(() => {
    // Initial API synchronization intentionally updates local view state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEmbedding, supportsCombo, kindConfig]);

  if (!kindConfig) return notFound();

  const providers = getProvidersByKind(kind);
  const kindCombos = combos.filter((c) => c.kind === kind);

  // Map custom nodes to MediaProviderCard shape
  const customProviders = customNodes.map((n) => ({
    id: n.id,
    name: n.name || "Custom Embedding",
    textIcon: "CE",
  }));

  const normalizedQuery = query.trim().toLowerCase();
  const matchesQuery = (text) => !normalizedQuery || String(text).toLowerCase().includes(normalizedQuery);
  const visibleProviders = providers.filter((p) => matchesQuery(p.name) || matchesQuery(p.id));
  const visibleCustomProviders = customProviders.filter((p) => matchesQuery(p.name) || matchesQuery(p.id));
  const visibleCombos = kindCombos.filter(
    (c) => matchesQuery(c.name) || (c.models || []).some((entry) => matchesQuery(entry))
  );
  const connectedProviders = providers.filter((p) => providerCounts(p.id, connections).connected > 0).length;

  const handleToggleProvider = async (providerId, newActive) => {
    const providerConns = connections.filter((c) => c.provider === providerId);
    setConnections((prev) =>
      prev.map((c) => (c.provider === providerId ? { ...c, isActive: newActive } : c))
    );
    await Promise.allSettled(
      providerConns.map((c) =>
        fetch(`/api/providers/${c.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isActive: newActive }),
        })
      )
    );
  };

  const handleCreateCombo = async () => {
    const base = COMBO_BASE_NAMES[kind] || `${kind}-combo`;
    let name = base;
    let i = 1;
    const existing = new Set(combos.map((c) => c.name));
    while (existing.has(name)) { name = `${base}-${i++}`; }
    const res = await fetch("/api/combos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, models: [], kind }),
    });
    if (res.ok) {
      const created = await res.json();
      router.push(`/dashboard/media-providers/combo/${created.id}`);
    } else {
      const err = await res.json();
      alert(err.error || "Failed to create combo");
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <header className="media-page-head flex flex-col gap-4 border-b border-[var(--border)] pb-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="media-page-head__main min-w-0">
          <p className="text-micro font-semibold uppercase tracking-[0.04em] text-[var(--accent)]">Media kind</p>
          <h1 className="page-title text-title font-semibold tracking-[-0.02em]">{kindConfig.label}</h1>
          <p className="media-page-head__desc">Providers and route chains for {kindConfig.label}.</p>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 lg:w-auto">
          <dl className="m-0 flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2">
            <div className="flex min-w-0 items-baseline gap-2">
              <dt className="text-micro text-[var(--text-muted)]">Providers</dt>
              <dd className="data-text m-0 text-sm font-semibold text-[var(--text)]">{loading ? "N/A" : providers.length + customProviders.length}</dd>
            </div>
            <div className="flex min-w-0 items-baseline gap-2">
              <dt className="text-micro text-[var(--text-muted)]">Connected</dt>
              <dd className="data-text m-0 text-sm font-semibold text-[var(--text)]">{loading || loadError ? "N/A" : connectedProviders}</dd>
            </div>
            <div className="flex min-w-0 items-baseline gap-2">
              <dt className="text-micro text-[var(--text-muted)]">Chains</dt>
              <dd className="data-text m-0 text-sm font-semibold text-[var(--text)]">{loading || loadError ? "N/A" : kindCombos.length}</dd>
            </div>
          </dl>
          {(isEmbedding || supportsCombo) && (
            <div className="media-page-head__actions flex flex-wrap items-center gap-2">
              {supportsCombo && (
                <Button size="sm" icon="add" onClick={handleCreateCombo}>Create Combo</Button>
              )}
              {isEmbedding && (
                <Button size="sm" icon="add" onClick={() => setShowAddCustomEmbedding(true)}>
                  Add Custom Embedding
                </Button>
              )}
            </div>
          )}
        </div>
      </header>

      <div className="flex flex-col gap-2 sm:max-w-sm">
        <label className="flex min-w-0 flex-col gap-1.5">
          <span className="text-xs font-medium text-[var(--text-muted)]">Search</span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search providers and combos"
            className="media-field"
          />
        </label>
      </div>

      {loadError ? (
        <LoadFailedState
          title={`Couldn't load ${kindConfig.label} providers`}
          message="Connections or combos could not be loaded, so provider status is hidden rather than shown as empty. Retry to load them again."
          onRetry={retryLoad}
          retrying={retrying}
        />
      ) : loading ? (
        <div role="status" aria-busy="true" className="media-panel p-6 text-sm text-[var(--text-muted)]">
          Loading {kindConfig.label} providers...
        </div>
      ) : (
        <>
          {supportsCombo && visibleCombos.length > 0 && (
            <ComboList combos={visibleCombos} connections={connections} />
          )}

          {(visibleProviders.length + visibleCustomProviders.length) === 0 ? (
            <div className="media-empty">
              {normalizedQuery
                ? <>No providers match &ldquo;{query.trim()}&rdquo;.</>
                : <>No providers support <strong className="text-[var(--text)]">{kindConfig.label}</strong> yet.</>}
            </div>
          ) : (
            <section className="media-panel" aria-labelledby="media-kind-providers-title">
              <header className="media-panel__header">
                <div className="min-w-0">
                  <h2 id="media-kind-providers-title" className="media-panel__title">Providers</h2>
                  <p className="m-0 text-xs text-[var(--text-muted)]">Select a provider to open its connections, models, and example request.</p>
                </div>
                <span className="data-text text-xs text-[var(--text-muted)]">
                  {visibleProviders.length + visibleCustomProviders.length} shown
                </span>
              </header>
              {visibleProviders.map((provider) => (
                <MediaProviderRow
                  key={provider.id}
                  provider={provider}
                  kind={kind}
                  connections={connections}
                  onToggle={handleToggleProvider}
                />
              ))}
              {visibleCustomProviders.map((provider) => (
                <MediaProviderRow
                  key={provider.id}
                  provider={provider}
                  kind={kind}
                  connections={connections}
                  isCustom
                  onToggle={handleToggleProvider}
                />
              ))}
            </section>
          )}
        </>
      )}

      {isEmbedding && (
        <AddCustomEmbeddingModal
          isOpen={showAddCustomEmbedding}
          onClose={() => setShowAddCustomEmbedding(false)}
          onCreated={(node) => {
            setCustomNodes((prev) => [...prev, node]);
            setShowAddCustomEmbedding(false);
          }}
        />
      )}
    </div>
  );
}
