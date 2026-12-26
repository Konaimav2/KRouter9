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

function MediaProviderCard({ provider, kind, connections, isCustom, onToggle }) {
  const providerInfo = AI_PROVIDERS[provider.id];
  const isNoAuth = !!providerInfo?.noAuth;

  const providerConns = connections.filter((c) => c.provider === provider.id);
  const connected = providerConns.filter((c) => { const s = getEffectiveStatus(c); return s === "active" || s === "success"; }).length;
  const error = providerConns.filter((c) => { const s = getEffectiveStatus(c); return s === "error" || s === "expired" || s === "unavailable"; }).length;
  const total = providerConns.length;
  const allDisabled = total > 0 && providerConns.every((c) => c.isActive === false);

  const handleToggleClick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (onToggle) onToggle(provider.id, allDisabled);
  };

  const renderStatus = () => {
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
    <Link
      href={`/dashboard/media-providers/${kind}/${provider.id}`}
      className={`media-panel group flex h-full min-h-[72px] cursor-pointer items-center justify-between gap-3 p-3 transition-colors hover:bg-[var(--surface-hover)] ${allDisabled ? "border-dashed bg-[var(--surface-muted)]" : ""}`}
    >
      <div className="flex min-w-0 items-center gap-3">
        <span className="media-icon-tile">
          <ProviderIcon
            src={isCustom ? null : `/providers/${provider.id}.png`}
            alt={provider.name}
            size={28}
            className="max-h-7 max-w-7 object-contain"
            fallbackText={provider.textIcon || provider.id.slice(0, 2).toUpperCase()}
          />
        </span>
        <div className="min-w-0">
          <h3 className="truncate text-sm font-semibold text-[var(--text)]">{provider.name}</h3>
          <div className="mt-0.5 flex flex-wrap items-center gap-2">
            {isCustom && <Badge variant="default" size="sm">Custom</Badge>}
            {renderStatus()}
          </div>
        </div>
      </div>
      {total > 0 && (
        <div
          className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center opacity-100 transition-opacity sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100"
          onClick={handleToggleClick}
        >
          <Toggle
            size="sm"
            checked={!allDisabled}
            onChange={() => {}}
            title={allDisabled ? "Enable provider" : "Disable provider"}
          />
        </div>
      )}
    </Link>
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
    <section className="media-panel" aria-label="Route chains">
      <header className="media-panel__header">
        <h2 className="media-panel__title">Route chains</h2>
        <span className="data-text text-xs text-[var(--text-muted)]">{combos.length} {combos.length === 1 ? "chain" : "chains"}</span>
      </header>
      <div className="flex flex-col">
        {combos.map((combo) => (
          <Link key={combo.id} href={`/dashboard/media-providers/combo/${combo.id}`} className="media-list-row">
            <Icon name="layers" size={18} className="shrink-0 text-[var(--accent)]" />
            <code className="min-w-0 flex-1 truncate text-sm font-medium text-[var(--text)]">{combo.name}</code>
            <div className="flex flex-wrap items-center gap-1 sm:shrink-0">
              {combo.models.slice(0, 6).map((entry, i) => {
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
              {combo.models.length > 6 && (
                <span className="ms-1 text-micro text-[var(--text-muted)]">+{combo.models.length - 6}</span>
              )}
            </div>
            <span className="sr-only">{combo.models.length} routes</span>
            <span className="data-text shrink-0 text-[11px] text-[var(--text-muted)]" aria-hidden="true">{combo.models.length}</span>
            <Icon name="chevron_right" size={16} className="shrink-0 text-[var(--text-muted)]" />
          </Link>
        ))}
      </div>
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
    <div className="flex flex-col gap-6">
      <header className="media-page-head border-b border-[var(--border)] pb-3">
        <div className="media-page-head__main">
          <h1 className="page-title text-title font-semibold tracking-[-0.02em]">{kindConfig.label}</h1>
          <p className="media-page-head__desc">Providers and route chains for {kindConfig.label}.</p>
        </div>
        {(isEmbedding || supportsCombo) && (
          <div className="media-page-head__actions w-full sm:w-auto">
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
      ) : <>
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
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {visibleProviders.map((provider) => (
            <MediaProviderCard
              key={provider.id}
              provider={provider}
              kind={kind}
              connections={connections}
              onToggle={handleToggleProvider}
            />
          ))}
          {visibleCustomProviders.map((provider) => (
            <MediaProviderCard
              key={provider.id}
              provider={provider}
              kind={kind}
              connections={connections}
              isCustom
              onToggle={handleToggleProvider}
            />
          ))}
        </div>
      )}
      </>}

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
