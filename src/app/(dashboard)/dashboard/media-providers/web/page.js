"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/shared/components";
import Icon from "@/shared/components/Icon";
import ProviderIcon from "@/shared/components/ProviderIcon";
import LoadFailedState from "@/shared/components/LoadFailedState";
import { AI_PROVIDERS, getProvidersByKind } from "@/shared/constants/providers";

function getEffectiveStatus(conn) {
  const isCooldown = Object.entries(conn).some(
    ([k, v]) => k.startsWith("modelLock_") && v && new Date(v).getTime() > Date.now()
  );
  return conn.testStatus === "unavailable" && !isCooldown ? "active" : conn.testStatus;
}

function connectionCounts(providerId, connections) {
  const rows = connections.filter((c) => c.provider === providerId);
  const connected = rows.filter((c) => ["active", "success"].includes(getEffectiveStatus(c))).length;
  const error = rows.filter((c) => ["error", "expired", "unavailable"].includes(getEffectiveStatus(c))).length;
  const allDisabled = rows.length > 0 && rows.every((c) => c.isActive === false);
  return { total: rows.length, connected, error, allDisabled };
}

function ProviderLane({ provider, kind, connections }) {
  const isNoAuth = AI_PROVIDERS[provider.id]?.noAuth === true;
  const { total, connected, error, allDisabled } = connectionCounts(provider.id, connections);
  const statusLabel = isNoAuth
    ? "Ready"
    : allDisabled
      ? "Disabled"
      : error > 0
        ? `${error} ${error === 1 ? "error" : "errors"}`
        : connected > 0
          ? `${connected} connected`
          : total > 0
            ? `${total} added`
            : "No connections";
  const tone = isNoAuth || connected > 0
    ? "border-[var(--success)] bg-[var(--success-pill-bg)] text-[var(--success)]"
    : error > 0
      ? "border-[var(--danger)] bg-[var(--danger-pill-bg)] text-[var(--danger)]"
      : "border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]";

  return (
    <Link
      href={`/dashboard/media-providers/${kind}/${provider.id}`}
      className="media-list-row media-lane group grid min-h-14 grid-cols-[2rem_minmax(0,1fr)_auto_1.25rem] items-center gap-3 no-underline"
    >
      <ProviderIcon
        src={`/providers/${provider.id}.png`}
        alt={provider.name}
        size={30}
        className="size-[30px] shrink-0 object-contain"
        fallbackText={provider.textIcon || provider.id.slice(0, 2).toUpperCase()}
      />
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium text-[var(--text)] group-hover:text-[var(--accent)]">{provider.name}</span>
        <span className="block text-xs text-[var(--text-muted)]">
          {isNoAuth ? "No key required" : `${total} ${total === 1 ? "connection" : "connections"}`}
        </span>
      </span>
      <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-[var(--radius-pill)] border px-2.5 py-0.5 text-micro font-medium ${tone}`}>
        <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
        {statusLabel}
      </span>
      <Icon name="chevron_right" size={18} className="shrink-0 text-[var(--text-muted)] group-hover:text-[var(--accent)]" />
    </Link>
  );
}

function ComboLane({ combo }) {
  return (
    <Link key={combo.id} href={`/dashboard/media-providers/combo/${combo.id}`} className="media-list-row media-lane group grid min-h-14 grid-cols-[1.25rem_minmax(0,1fr)_auto_1rem] items-center gap-3 no-underline">
      <Icon name="layers" size={18} className="shrink-0 text-[var(--accent)]" />
      <code className="min-w-0 truncate text-sm font-medium text-[var(--text)] group-hover:text-[var(--accent)]">{combo.name}</code>
      <span className="data-text shrink-0 rounded-[var(--radius-compact)] border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-0.5 text-xs text-[var(--text-muted)]">
        {(combo.models || []).length} routes
      </span>
      <Icon name="chevron_right" size={18} className="shrink-0 text-[var(--text-muted)]" />
    </Link>
  );
}

function KindPanel({ title, kind, providers, connections, combos, onCreateCombo, query }) {
  const noAuth = providers.filter((p) => AI_PROVIDERS[p.id]?.noAuth === true);
  const requiresConnections = providers.filter((p) => AI_PROVIDERS[p.id]?.noAuth !== true);
  const emptyMessage = query ? `No providers match "${query}".` : "No providers.";

  return (
    <section className="media-panel" aria-labelledby={`media-kind-${kind}`}>
      <header className="media-panel__header">
        <div className="min-w-0">
          <h2 id={`media-kind-${kind}`} className="media-panel__title">{title}</h2>
          <p className="m-0 text-xs text-[var(--text-muted)]">
            <span className="data-text">{providers.length} providers</span>
            <span aria-hidden="true"> · </span>
            <span className="data-text">{combos.length} combos</span>
          </p>
        </div>
        <Button size="sm" icon="add" onClick={onCreateCombo}>Create Combo</Button>
      </header>

      {combos.length > 0 && (
        <div>
          <div className="media-subhead">Route chains</div>
          {combos.map((combo) => <ComboLane key={combo.id} combo={combo} />)}
        </div>
      )}

      {noAuth.length > 0 && (
        <div>
          <div className="media-subhead">Ready without credentials</div>
          {noAuth.map((p) => <ProviderLane key={p.id} provider={p} kind={kind} connections={connections} />)}
        </div>
      )}

      <div>
        <div className="media-subhead">Connections required</div>
        {requiresConnections.length > 0
          ? requiresConnections.map((p) => <ProviderLane key={p.id} provider={p} kind={kind} connections={connections} />)
          : <div className="bg-[var(--surface)] px-4 py-4 text-sm text-[var(--text-muted)]">{emptyMessage}</div>}
      </div>
    </section>
  );
}

export default function WebProvidersPage() {
  const router = useRouter();
  const [connections, setConnections] = useState([]);
  const [combos, setCombos] = useState([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  // A failed load must not render every provider as "No connections".
  const [loadError, setLoadError] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const fetchAll = async () => {
    try {
      const [connsRes, combosRes] = await Promise.all([fetch("/api/providers?mode=full", { cache: "no-store" }), fetch("/api/combos", { cache: "no-store" })]);
      if (!connsRes.ok || !combosRes.ok) throw new Error(`Web providers load failed (HTTP ${connsRes.ok ? combosRes.status : connsRes.status})`);
      setConnections((await connsRes.json()).connections || []);
      setCombos((await combosRes.json()).combos || []);
      setLoadError(false);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  };
  const retryLoad = async () => {
    setRetrying(true);
    try { await fetchAll(); } finally { setRetrying(false); }
  };
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { fetchAll(); }, []);
  const searchProviders = getProvidersByKind("webSearch");
  const fetchProviders = getProvidersByKind("webFetch");
  const handleCreateCombo = async (kind) => {
    const base = kind === "webSearch" ? "search-combo" : "fetch-combo";
    let name = base; let i = 1; const existing = new Set(combos.map((c) => c.name));
    while (existing.has(name)) name = `${base}-${i++}`;
    const res = await fetch("/api/combos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, models: [], kind }) });
    if (res.ok) { const created = await res.json(); router.push(`/dashboard/media-providers/combo/${created.id}`); }
    else { const err = await res.json(); alert(err.error || "Failed to create combo"); }
  };
  const normalizedQuery = query.trim().toLowerCase();
  const matchesQuery = (text) => !normalizedQuery || String(text).toLowerCase().includes(normalizedQuery);
  const visibleSearchProviders = searchProviders.filter((p) => matchesQuery(p.name) || matchesQuery(p.id));
  const visibleFetchProviders = fetchProviders.filter((p) => matchesQuery(p.name) || matchesQuery(p.id));
  const searchCombos = combos.filter((c) => c.kind === "webSearch" && (matchesQuery(c.name) || (c.models || []).some((m) => matchesQuery(m))));
  const fetchCombos = combos.filter((c) => c.kind === "webFetch" && (matchesQuery(c.name) || (c.models || []).some((m) => matchesQuery(m))));
  const webCombos = combos.filter((c) => c.kind === "webSearch" || c.kind === "webFetch");
  const connectedWebCount = connections.filter((c) => {
    const owner = [...searchProviders, ...fetchProviders].some((p) => p.id === c.provider);
    return owner && ["active", "success"].includes(getEffectiveStatus(c));
  }).length;

  const hero = (
    <header className="media-page-head media-page-head--hub flex flex-col gap-4 border-b border-[var(--border)] pb-3 lg:flex-row lg:items-end lg:justify-between">
      <div className="media-page-head__main min-w-0">
        <p className="text-micro font-semibold uppercase tracking-[0.04em] text-[var(--accent)]">Media hub</p>
        <h1 className="page-title text-title font-semibold tracking-[-0.02em]">Web providers</h1>
        <p className="media-page-head__desc">Search and fetch providers grouped by media kind, with their route chains.</p>
      </div>
      <dl className="m-0 grid w-full grid-cols-3 gap-px overflow-hidden rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--border-subtle)] sm:w-auto">
        <div className="flex min-w-0 flex-col gap-0.5 bg-[var(--surface)] px-3 py-2">
          <dt className="text-micro text-[var(--text-muted)]">Providers</dt>
          <dd className="data-text m-0 text-base font-semibold text-[var(--text)]">{loading ? "N/A" : searchProviders.length + fetchProviders.length}</dd>
        </div>
        <div className="flex min-w-0 flex-col gap-0.5 bg-[var(--surface)] px-3 py-2">
          <dt className="text-micro text-[var(--text-muted)]">Route chains</dt>
          <dd className="data-text m-0 text-base font-semibold text-[var(--text)]">{loading || loadError ? "N/A" : webCombos.length}</dd>
        </div>
        <div className="flex min-w-0 flex-col gap-0.5 bg-[var(--surface)] px-3 py-2">
          <dt className="text-micro text-[var(--text-muted)]">Connected</dt>
          <dd className="data-text m-0 text-base font-semibold text-[var(--text)]">{loading || loadError ? "N/A" : connectedWebCount}</dd>
        </div>
      </dl>
    </header>
  );

  if (loadError) {
    return (
      <div className="flex flex-col gap-6">
        {hero}
        <LoadFailedState title="Couldn't load web providers" message="Connections or combos could not be loaded, so provider status is hidden rather than shown as empty. Retry to load them again." onRetry={retryLoad} retrying={retrying} />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-5">
      {hero}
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
      {loading ? (
        <div role="status" aria-busy="true" className="media-panel p-6 text-sm text-[var(--text-muted)]">Loading web providers...</div>
      ) : (
        <div className="grid items-start gap-5 xl:grid-cols-2">
          <KindPanel title="Web Search" kind="webSearch" providers={visibleSearchProviders} connections={connections} combos={searchCombos} onCreateCombo={() => handleCreateCombo("webSearch")} query={query.trim()} />
          <KindPanel title="Web Fetch" kind="webFetch" providers={visibleFetchProviders} connections={connections} combos={fetchCombos} onCreateCombo={() => handleCreateCombo("webFetch")} query={query.trim()} />
        </div>
      )}
    </div>
  );
}
