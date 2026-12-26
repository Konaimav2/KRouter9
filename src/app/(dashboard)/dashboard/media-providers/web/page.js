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

function ProviderRow({ provider, kind, connections }) {
  const isNoAuth = AI_PROVIDERS[provider.id]?.noAuth === true;
  const providerConns = connections.filter((c) => c.provider === provider.id);
  const connected = providerConns.filter((c) => ["active", "success"].includes(getEffectiveStatus(c))).length;
  const error = providerConns.filter((c) => ["error", "expired", "unavailable"].includes(getEffectiveStatus(c))).length;
  const allDisabled = providerConns.length > 0 && providerConns.every((c) => c.isActive === false);
  let marker = "◇";
  let label = "No connections";
  let tone = "text-[var(--text-muted)]";
  if (isNoAuth) { marker = "●"; label = "Ready"; tone = "text-[var(--success)]"; }
  else if (allDisabled) { marker = "Ⅱ"; label = "Disabled"; }
  else if (error > 0) { marker = "■"; label = `${error} Error${error === 1 ? "" : "s"}`; tone = "text-[var(--danger)]"; }
  else if (connected > 0) { marker = "●"; label = `${connected} Connected`; tone = "text-[var(--success)]"; }
  else if (providerConns.length > 0) label = `${providerConns.length} Added`;

  return (
    <Link href={`/dashboard/media-providers/${kind}/${provider.id}`} className="media-list-row group flex-wrap">
      <ProviderIcon
        src={`/providers/${provider.id}.png`}
        alt={provider.name}
        size={30}
        className="size-[30px] shrink-0 object-contain"
        fallbackText={provider.textIcon || provider.id.slice(0, 2).toUpperCase()}
      />
      <span className="min-w-0 flex-1 truncate font-medium text-[var(--text)]">{provider.name}</span>
      {isNoAuth && (
        <span className="shrink-0 rounded-[var(--radius-compact)] border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-0.5 text-micro font-medium text-[var(--text-muted)]">
          No key required
        </span>
      )}
      <span className={`inline-flex shrink-0 items-center gap-2 text-sm ${tone}`}>
        <span aria-hidden="true">{marker}</span>
        {label}
      </span>
      <Icon name="chevron_right" size={18} className="shrink-0 text-[var(--text-muted)]" />
    </Link>
  );
}

function ComboRows({ combos }) {
  return combos.map((combo) => (
    <Link key={combo.id} href={`/dashboard/media-providers/combo/${combo.id}`} className="media-list-row">
      <Icon name="layers" size={18} className="shrink-0 text-[var(--accent)]" />
      <code className="min-w-0 flex-1 truncate text-sm font-medium text-[var(--text)]">{combo.name}</code>
      <span className="data-text shrink-0 text-xs text-[var(--text-muted)]">{combo.models.length} routes</span>
      <Icon name="chevron_right" size={18} className="shrink-0 text-[var(--text-muted)]" />
    </Link>
  ));
}

function Section({ title, kind, providers, connections, combos, onCreateCombo, query }) {
  const noAuth = providers.filter((p) => AI_PROVIDERS[p.id]?.noAuth === true);
  const requiresConnections = providers.filter((p) => AI_PROVIDERS[p.id]?.noAuth !== true);
  const emptyMessage = query
    ? `No providers match "${query}".`
    : "No providers.";
  return (
    <section className="media-panel" aria-label={title}>
      <header className="media-panel__header">
        <h2 className="media-panel__title">{title}</h2>
        <div className="flex flex-wrap items-center gap-3">
          <span className="data-text text-xs text-[var(--text-muted)]">{providers.length} providers · {combos.length} combos</span>
          <Button size="sm" icon="add" onClick={onCreateCombo}>Create Combo</Button>
        </div>
      </header>
      {combos.length > 0 && (
        <div>
          <div className="media-subhead">Route chains</div>
          <ComboRows combos={combos} />
        </div>
      )}
      {noAuth.length > 0 && (
        <div>
          <div className="media-subhead">Ready without credentials</div>
          {noAuth.map((p) => <ProviderRow key={p.id} provider={p} kind={kind} connections={connections} />)}
        </div>
      )}
      <div>
        <div className="media-subhead">Connections required</div>
        {requiresConnections.length > 0 ? requiresConnections.map((p) => <ProviderRow key={p.id} provider={p} kind={kind} connections={connections} />) : <div className="bg-[var(--surface)] px-4 py-4 text-sm text-[var(--text-muted)]">{emptyMessage}</div>}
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
  if (loadError) {
    return (
      <div className="flex flex-col gap-6">
        <header className="media-page-head border-b border-[var(--border)] pb-3">
          <div className="media-page-head__main">
            <h1 className="page-title text-title font-semibold tracking-[-0.02em]">Web providers</h1>
            <p className="media-page-head__desc">Search and fetch providers grouped by media kind.</p>
          </div>
        </header>
        <LoadFailedState title="Couldn't load web providers" message="Connections or combos could not be loaded, so provider status is hidden rather than shown as empty. Retry to load them again." onRetry={retryLoad} retrying={retrying} />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-6">
      <header className="media-page-head border-b border-[var(--border)] pb-3">
        <div className="media-page-head__main">
          <h1 className="page-title text-title font-semibold tracking-[-0.02em]">Web providers</h1>
          <p className="media-page-head__desc">Search and fetch providers grouped by media kind.</p>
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
      {loading ? (
        <div role="status" aria-busy="true" className="media-panel p-6 text-sm text-[var(--text-muted)]">Loading web providers...</div>
      ) : (
        <div className="flex flex-col gap-6">
          <Section title="Web Search" kind="webSearch" providers={visibleSearchProviders} connections={connections} combos={searchCombos} onCreateCombo={() => handleCreateCombo("webSearch")} query={query.trim()} />
          <Section title="Web Fetch" kind="webFetch" providers={visibleFetchProviders} connections={connections} combos={fetchCombos} onCreateCombo={() => handleCreateCombo("webFetch")} query={query.trim()} />
        </div>
      )}
    </div>
  );
}
