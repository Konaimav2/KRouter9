"use client";
/* eslint-disable react-hooks/purity */

import Icon from "@/shared/components/Icon";
import { useParams, notFound, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Button, Input, Toggle, ModelSelectModal } from "@/shared/components";
import ProviderIcon from "@/shared/components/ProviderIcon";
import { AI_PROVIDERS, MEDIA_PROVIDER_KINDS, resolveProviderId } from "@/shared/constants/providers";
import LoadFailedState from "@/shared/components/LoadFailedState";
import { pickDefaultKeyId, labelForMaskedKey, isRunBlocked, maskedKeyToken } from "@/lib/maskedKeyClient";
import { useOnDemandKey } from "@/shared/hooks/useOnDemandKey";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";
import { getGatewayOrigin } from "@/shared/utils/gatewayOrigin";

// Parse "providerId/model" or just "providerId" → { providerId, model }
function parseModelEntry(entry) {
  if (typeof entry !== "string") return { providerId: "", model: "" };
  const idx = entry.indexOf("/");
  if (idx < 0) return { providerId: entry, model: "" };
  return { providerId: entry.slice(0, idx), model: entry.slice(idx + 1) };
}

// Resolve combos that reference LLM aliases or custom-node prefixes before
// requesting a packaged icon; unknown prefixes fall back without a request.
function resolveComboIconId(providerId, connections) {
  if (!providerId) return "";
  const resolvedId = resolveProviderId(providerId);
  if (AI_PROVIDERS[resolvedId]) return resolvedId;
  const connection = (connections || []).find(
    (c) => c?.providerSpecificData?.prefix === providerId || c?.provider === providerId
  );
  return connection?.provider || "";
}

const VALID_NAME_REGEX = /^[a-zA-Z0-9_.\-]+$/;

const KIND_LABELS = {
  webSearch: "Web Search",
  webFetch: "Web Fetch",
  image: "Text to Image",
  tts: "Text To Speech",
};

const EXAMPLE_PATHS = {
  webSearch: "/v1/search",
  webFetch: "/v1/web/fetch",
  image: "/v1/images/generations",
  tts: "/v1/audio/speech",
};

const EXAMPLE_BODIES = {
  webSearch: (n) => ({ model: n, query: "What is the latest news about AI?", search_type: "web", max_results: 5 }),
  webFetch: (n) => ({ model: n, url: "https://example.com", format: "markdown" }),
  image: (n) => ({ model: n, prompt: "A cute cat playing piano", n: 1, size: "1024x1024" }),
  tts: (n) => ({ model: n, input: "Hello, this is a test.", voice: "alloy" }),
};

// Map combo.kind → listing route to go back to
function getListingHref(kind) {
  if (kind === "webSearch" || kind === "webFetch") return "/dashboard/media-providers/web";
  return `/dashboard/media-providers/${kind}`;
}

export default function ComboDetailPage() {
  const { id } = useParams();
  const router = useRouter();
  const [combo, setCombo] = useState(null);
  const [loading, setLoading] = useState(true);
  // "not-found" (404) is distinct from "failed" (5xx / network): only the
  // former routes to notFound().
  const [loadState, setLoadState] = useState("loading");
  const [name, setName] = useState("");
  const [nameError, setNameError] = useState("");
  const [providers, setProviders] = useState([]);
  const [roundRobin, setRoundRobin] = useState(false);
  const [showPicker, setShowPicker] = useState(false);
  const [logs, setLogs] = useState([]);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [testError, setTestError] = useState("");
  const [maskedKeys, setMaskedKeys] = useState([]);
  const [selectedKeyId, setSelectedKeyId] = useState("");
  const [keyError, setKeyError] = useState("");
  const [keysLoading, setKeysLoading] = useState(true);
  const [keysError, setKeysError] = useState("");
  const [connections, setConnections] = useState([]);
  const [modelAliases, setModelAliases] = useState({});
  const [gatewayOrigin, setGatewayOrigin] = useState("");
  // Stored keys stay masked: nothing is revealed on mount. The raw key is
  // fetched at Run/Copy click time, or shown after an explicit Reveal.
  const onDemand = useOnDemandKey();
  const { copied: copiedCurl, copy: copyCurl } = useCopyToClipboard();

  const fetchAll = async () => {
    try {
      const [comboRes, settingsRes, logsRes, keysRes, connsRes, aliasesRes] = await Promise.all([
        fetch(`/api/combos/${id}`, { cache: "no-store" }),
        fetch("/api/settings", { cache: "no-store" }),
        fetch("/api/usage/logs", { cache: "no-store" }),
        fetch("/api/keys", { cache: "no-store" }),
        fetch("/api/providers?mode=full", { cache: "no-store" }),
        fetch("/api/models/alias", { cache: "no-store" }),
      ]);
      if (aliasesRes.ok) setModelAliases((await aliasesRes.json()).aliases || {});
      if (keysRes.ok) {
        const k = await keysRes.json();
        const keys = k.keys || [];
        setMaskedKeys(keys);
        setKeysError("");
        setKeysLoading(false);
        setKeyError("");
        setSelectedKeyId((current) => (current && keys.some((k) => k.id === current) ? current : (pickDefaultKeyId(keys) || "")));
      } else {
        setKeysLoading(false);
        setKeysError("Failed to load API keys");
        setKeyError("Failed to load API keys");
      }
      if (connsRes.ok) setConnections(((await connsRes.json()).connections || []).filter((x) => x.isActive !== false));
      if (!comboRes.ok) {
        setCombo(null);
        setLoadState(comboRes.status === 404 ? "not-found" : "failed");
        setLoading(false);
        return;
      }
      const c = await comboRes.json();
      setCombo(c);
      setName(c.name);
      setProviders(c.models || []);
      const s = settingsRes.ok ? await settingsRes.json() : {};
      setRoundRobin(s.comboStrategies?.[c.name]?.fallbackStrategy === "round-robin");
      const allLogs = logsRes.ok ? await logsRes.json() : [];
      setLogs(allLogs.filter((l) => typeof l === "string" && l.includes(c.name)).slice(0, 50));
      setLoadState("ready");
    } catch {
      // Network failure: a retryable error state, never "not found".
      setLoadState((state) => (state === "ready" ? state : "failed"));
    }
    setLoading(false);
  };

  const retryLoad = () => {
    setLoading(true);
    setLoadState("loading");
    return fetchAll();
  };

  // Keys-only reload for the "Failed to load API keys" Retry.
  const fetchKeys = useCallback(() => fetch("/api/keys", { cache: "no-store" })
    .then((r) => { if (!r.ok) throw new Error("Failed to load API keys"); return r.json(); })
    .then((k) => {
      const keys = k.keys || [];
      setMaskedKeys(keys);
      setKeysError("");
      setKeysLoading(false);
      setKeyError("");
      setSelectedKeyId((current) => (current && keys.some((item) => item.id === current) ? current : (pickDefaultKeyId(keys) || "")));
    })
    .catch((e) => { setKeysLoading(false); setKeysError(e.message || "Failed to load API keys"); setKeyError(e.message || "Failed to load API keys"); }), []);
  const retryKeys = () => { setKeysLoading(true); setKeysError(""); setKeyError(""); fetchKeys(); };

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { fetchAll(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  // Visible snippet origin resolves after mount (no hydration mismatch).
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setGatewayOrigin(getGatewayOrigin()); }, []);

  const validateName = (v) => {
    if (!v.trim()) { setNameError("Name is required"); return false; }
    if (!VALID_NAME_REGEX.test(v)) { setNameError("Only letters, numbers, -, _ and ."); return false; }
    setNameError("");
    return true;
  };

  const saveCombo = async (patch) => {
    const res = await fetch(`/api/combos/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (!res.ok) { const err = await res.json(); alert(err.error || "Failed to save"); return false; }
    return true;
  };

  const handleSaveName = async () => {
    if (!validateName(name)) return;
    if (name === combo.name) return;
    const ok = await saveCombo({ name });
    if (ok) await fetchAll();
  };

  const handleAddModel = async (model) => {
    const value = model?.value || model;
    if (!value || providers.includes(value)) return;
    const next = [...providers, value];
    setProviders(next);
    await saveCombo({ models: next });
  };

  const handleDeselectModel = async (model) => {
    const value = model?.value || model;
    if (!value || !providers.includes(value)) return;
    const next = providers.filter((p) => p !== value);
    setProviders(next);
    await saveCombo({ models: next });
  };

  const handleAddModels = async (items) => {
    const vals = items.map((m) => m?.value || m?.name || m).filter(Boolean);
    const next = [...new Set([...providers, ...vals])];
    if (next.length === providers.length) return;
    setProviders(next);
    await saveCombo({ models: next });
  };

  const handleDeselectModels = async (items) => {
    const vals = new Set(items.map((m) => m?.value || m?.name || m).filter(Boolean));
    const next = providers.filter((value) => !vals.has(value));
    if (next.length === providers.length) return;
    setProviders(next);
    await saveCombo({ models: next });
  };

  const handleRemoveProvider = async (idx) => {
    const next = providers.filter((_, i) => i !== idx);
    setProviders(next);
    await saveCombo({ models: next });
  };

  const handleMove = async (idx, dir) => {
    const next = [...providers];
    const swap = idx + dir;
    if (swap < 0 || swap >= next.length) return;
    [next[idx], next[swap]] = [next[swap], next[idx]];
    setProviders(next);
    await saveCombo({ models: next });
  };

  const handleToggleRoundRobin = async (enabled) => {
    setRoundRobin(enabled);
    const settingsRes = await fetch("/api/settings", { cache: "no-store" });
    const s = settingsRes.ok ? await settingsRes.json() : {};
    const updated = { ...(s.comboStrategies || {}) };
    if (enabled) updated[combo.name] = { fallbackStrategy: "round-robin" };
    else delete updated[combo.name];
    await fetch("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ comboStrategies: updated }),
    });
  };

  const handleDelete = async () => {
    if (!confirm(`Delete combo "${combo.name}"?`)) return;
    const res = await fetch(`/api/combos/${id}`, { method: "DELETE" });
    if (res.ok) router.push(getListingHref(combo.kind));
  };

  const handleTest = () => {
    if (!selectedKeyId) return undefined;
    return onDemand.withKey(selectedKeyId, runTestWithKey, "run");
  };

  const runTestWithKey = async (apiKey) => {
    setTesting(true);
    setTestResult(null);
    setTestError("");
    if (testResult?.audioUrl) { try { URL.revokeObjectURL(testResult.audioUrl); } catch {} }
    if (testResult?.imageUrl?.startsWith("blob:")) { try { URL.revokeObjectURL(testResult.imageUrl); } catch {} }
    const start = Date.now();
    try {
      const path = EXAMPLE_PATHS[combo.kind];
      const body = EXAMPLE_BODIES[combo.kind](combo.name);
      const headers = { "Content-Type": "application/json" };
      if (apiKey) headers["Authorization"] = `Bearer ${apiKey}`;
      const res = await fetch(`/api${path}`, { method: "POST", headers, body: JSON.stringify(body) });
      const latencyMs = Date.now() - start;
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setTestError(d?.error?.message || d?.error || `HTTP ${res.status}`);
        setTestResult({ json: JSON.stringify(d, null, 2), latencyMs });
        setTesting(false);
        return;
      }
      const ctype = res.headers.get("content-type") || "";
      // Binary image
      if (ctype.startsWith("image/")) {
        const blob = await res.blob();
        setTestResult({ imageUrl: URL.createObjectURL(blob), latencyMs });
        setTesting(false);
        return;
      }
      // Binary audio
      if (ctype.startsWith("audio/") || ctype === "application/octet-stream") {
        const blob = await res.blob();
        setTestResult({ audioUrl: URL.createObjectURL(blob), latencyMs });
        setTesting(false);
        return;
      }
      // JSON — could be image (data[0].b64_json/url) or generic
      const data = await res.json();
      const first = data?.data?.[0];
      const imageUrl = first?.b64_json
        ? `data:image/png;base64,${first.b64_json}`
        : (first?.url || "");
      setTestResult({ json: JSON.stringify(maskB64(data), null, 2), imageUrl, latencyMs });
    } catch (e) {
      setTestError(e.message || "Network error");
    }
    setTesting(false);
  };

  // Mask large b64_json strings to keep JSON view readable
  function maskB64(obj) {
    if (!obj || typeof obj !== "object") return obj;
    if (Array.isArray(obj)) return obj.map(maskB64);
    const out = {};
    for (const [k, v] of Object.entries(obj)) {
      out[k] = (k === "b64_json" && typeof v === "string" && v.length > 100)
        ? `<${v.length} chars base64>`
        : maskB64(v);
    }
    return out;
  }

  if (loading) return <div role="status" aria-busy="true" className="media-panel p-6 text-sm text-[var(--text-muted)]">Loading...</div>;
  if (!combo && loadState === "failed") {
    return (
      <LoadFailedState
        title="Couldn't load this combo"
        message="The combo request failed. Check the gateway and try again."
        onRetry={retryLoad}
      />
    );
  }
  if (!combo) return notFound();

  const kindLabel = KIND_LABELS[combo.kind] || MEDIA_PROVIDER_KINDS.find((k) => k.id === combo.kind)?.label || "Combo";
  const examplePath = EXAMPLE_PATHS[combo.kind];
  const exampleBody = combo.kind && EXAMPLE_BODIES[combo.kind] ? EXAMPLE_BODIES[combo.kind](combo.name) : null;
  // Settled-empty is not a manual-entry state here (no manual input): without
  // a stored key to resolve at click time the action stays blocked. The
  // reveal limiter never blocks Run (isRunBlocked ignores reveal state).
  const listEmptyOk = maskedKeys.length > 0;
  const keyBlocked = isRunBlocked({ keys: maskedKeys, selectedId: selectedKeyId, loading: keysLoading, keysError }) || !listEmptyOk;
  const selectedKey = maskedKeys.find((k) => k.id === selectedKeyId);
  const revealedKey = onDemand.revealedFor(selectedKeyId);
  const buildCurl = (token) => (examplePath
    ? `curl -X POST ${gatewayOrigin || getGatewayOrigin()}${examplePath} \\\n  -H "Content-Type: application/json" \\\n  -H "Authorization: Bearer ${token}" \\\n  -d '${JSON.stringify(exampleBody)}'`
    : "");
  // Displayed text only ever carries the masked token.
  const curlExample = buildCurl(maskedKeyToken(selectedKey));
  const handleCopyCurl = () => {
    if (!selectedKeyId) return undefined;
    return onDemand.withKey(selectedKeyId, (key) => copyCurl(buildCurl(key)), "copy");
  };
  const backHref = getListingHref(combo.kind);

  return (
    <div className="flex flex-col gap-5">
      <nav aria-label="Breadcrumb" className="min-w-0">
        <Link href={backHref} aria-label={`Back to ${kindLabel}`} className="inline-flex min-h-11 min-w-11 items-center gap-1.5 text-sm font-medium text-[var(--text-muted)] hover:text-[var(--accent)]">
          <Icon name="arrow_back" size={18} />
          {kindLabel}
        </Link>
      </nav>

      {/* Header */}
      <header className="media-page-head flex flex-col gap-4 border-b border-[var(--border)] pb-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <div className="media-icon-tile bg-[var(--accent-wash)]">
            <Icon name="layers" className="text-[var(--accent)]" />
          </div>
          <div className="min-w-0">
            <p className="text-micro font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">{kindLabel} combo</p>
            <h1 className="page-title text-title truncate font-semibold tracking-[-0.02em]">{combo.name}</h1>
          </div>
        </div>
        <div className="media-page-head__actions flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <span className={`inline-flex items-center gap-1.5 rounded-[var(--radius-pill)] border px-2.5 py-1 text-micro font-medium ${roundRobin ? "border-[var(--accent)] bg-[var(--accent-pill-bg)] text-[var(--accent)]" : "border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]"}`}>
            <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
            {roundRobin ? "Round robin" : "Ordered fallback"}
          </span>
          <Button variant="danger" icon="delete" onClick={handleDelete} className="ms-auto w-full sm:ms-0 sm:w-auto">
            Delete
          </Button>
        </div>
      </header>

      {/* Providers: reuses the Combos route grammar */}
      <section className="media-panel" aria-labelledby="media-combo-providers-title">
        <header className="media-panel__header">
          <div className="min-w-0">
            <h2 id="media-combo-providers-title" className="media-panel__title">Providers</h2>
            <p className="m-0 text-xs text-[var(--text-muted)]">
              Tried in order (top-down) or rotated when round robin is on.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="data-text text-xs text-[var(--text-muted)]">{providers.length} {providers.length === 1 ? "route" : "routes"}</span>
            <Button size="sm" icon="add" onClick={() => setShowPicker(true)}>Add Provider</Button>
          </div>
        </header>
        <div className="media-panel__body">
        {providers.length === 0 ? (
          <div className="media-empty">
            <p className="m-0">No providers yet.</p>
            <Button size="sm" variant="secondary" icon="add" onClick={() => setShowPicker(true)}>Add Provider</Button>
          </div>
        ) : (
          <ol className="combo-members m-0 flex list-none flex-col gap-2 p-0">
            {providers.map((entry, idx) => {
              const { providerId, model } = parseModelEntry(entry);
              const p = AI_PROVIDERS[providerId];
              const iconId = resolveComboIconId(providerId, connections);
              return (
                <li key={`${entry}-${idx}`} className="combo-member flex flex-wrap items-center gap-3 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-muted)] p-2.5">
                  <span className="data-text inline-flex size-7 shrink-0 items-center justify-center rounded-[var(--radius-compact)] border border-[var(--border)] bg-[var(--surface)] text-xs font-semibold text-[var(--accent)]" aria-hidden="true">
                    {String(idx + 1).padStart(2, "0")}
                  </span>
                  <span className="media-icon-tile media-icon-tile--sm">
                    <ProviderIcon
                      providerId={iconId || undefined}
                      alt={p?.name || providerId}
                      size={18}
                      className="max-h-[18px] max-w-[18px] object-contain"
                      fallbackText={p?.textIcon || providerId.slice(0, 2).toUpperCase()}
                    />
                  </span>
                  <div className="min-w-0 flex-1 basis-40">
                    <div className="truncate text-sm font-medium text-[var(--text)]">{p?.name || providerId}</div>
                    {model && <code className="data-text block truncate text-xs text-[var(--text-muted)]">{model}</code>}
                  </div>
                  <span className="hidden rounded-[var(--radius-pill)] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-0.5 text-micro font-medium text-[var(--text-muted)] sm:inline-flex">
                    Route
                  </span>
                  <div className="flex w-full shrink-0 items-center justify-end gap-1 sm:w-auto">
                    <button type="button" onClick={() => handleMove(idx, -1)} disabled={idx === 0} aria-label={`Move ${p?.name || providerId} up`} className="media-icon-btn media-icon-btn--accent" title="Move up">
                      <Icon name="arrow_upward" size={16} />
                    </button>
                    <button type="button" onClick={() => handleMove(idx, 1)} disabled={idx === providers.length - 1} aria-label={`Move ${p?.name || providerId} down`} className="media-icon-btn media-icon-btn--accent" title="Move down">
                      <Icon name="arrow_downward" size={16} />
                    </button>
                    <button type="button" onClick={() => handleRemoveProvider(idx)} aria-label={`Remove ${p?.name || providerId}`} className="media-icon-btn media-icon-btn--danger" title="Remove">
                      <Icon name="close" size={16} />
                    </button>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
        </div>
      </section>

      <div className="grid min-w-0 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        {/* Settings */}
        <section className="media-panel" aria-labelledby="media-combo-settings-title">
          <header className="media-panel__header">
            <h2 id="media-combo-settings-title" className="media-panel__title">Settings</h2>
          </header>
          <div className="media-panel__body flex flex-col gap-4">
            <div>
              <Input label="Combo Name" value={name} onChange={(e) => { setName(e.target.value); validateName(e.target.value); }} onBlur={handleSaveName} error={nameError} />
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">Only letters, numbers, -, _ and .</p>
            </div>
            <div className="flex items-center justify-between gap-4 border-t border-[var(--border-subtle)] pt-4">
              <div className="min-w-0">
                <p className="m-0 text-sm font-medium text-[var(--text)]">Round Robin</p>
                <p className="m-0 mt-0.5 text-xs text-[var(--text-muted)]">Rotate providers across requests instead of strict fallback order.</p>
              </div>
              <Toggle checked={roundRobin} onChange={handleToggleRoundRobin} ariaLabel="Round-robin media providers" />
            </div>
          </div>
        </section>

        {/* Usage Logs */}
        <section className="media-panel" aria-labelledby="media-combo-logs-title">
          <header className="media-panel__header">
            <h2 id="media-combo-logs-title" className="media-panel__title">Usage Logs</h2>
            <span className="data-text ms-auto text-xs text-[var(--text-muted)]">{logs.length} lines</span>
          </header>
          <div className="media-panel__body">
            {logs.length === 0 ? (
              <p className="m-0 text-xs italic text-[var(--text-muted)]">No usage yet.</p>
            ) : (
              <pre tabIndex={0} role="group" aria-label="Usage logs" className="code-surface media-code max-h-[400px] overflow-auto whitespace-pre-wrap text-[var(--code-fg)]">
                {logs.join("\n")}
              </pre>
            )}
          </div>
        </section>
      </div>

      {/* Test Example */}
      {combo.kind && examplePath && (
        <section className="media-panel" aria-labelledby="media-combo-example-title">
          <header className="media-panel__header">
            <div className="min-w-0">
              <h2 id="media-combo-example-title" className="media-panel__title">Test Example</h2>
              <p className="m-0 text-xs text-[var(--text-muted)]">Runs one request through the first usable route.</p>
            </div>
            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
              <Button size="sm" variant="secondary" icon={copiedCurl ? "check" : "content_copy"} onClick={handleCopyCurl} disabled={keyBlocked}>
                {copiedCurl ? "Copied" : "Copy"}
              </Button>
              <Button size="sm" icon="play_arrow" onClick={handleTest} disabled={testing || providers.length === 0 || keyBlocked}>
                {testing ? "Running..." : "Run"}
              </Button>
            </div>
          </header>
          <div className="media-panel__body flex flex-col gap-3">
          {maskedKeys.length > 0 && (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <span className="text-xs font-medium text-[var(--text-muted)] sm:w-24 sm:shrink-0">API Key</span>
              {maskedKeys.length > 1 ? (
                <select
                  aria-label="Stored API key"
                  value={selectedKeyId}
                  onChange={(e) => { onDemand.reset(); setSelectedKeyId(e.target.value); }}
                  className="media-field media-field--mono min-w-0 flex-1"
                >
                  {maskedKeys.map((k) => (
                    <option key={k.id} value={k.id}>{labelForMaskedKey(k)}</option>
                  ))}
                </select>
              ) : (
                <span className="media-field media-field--mono flex min-w-0 flex-1 items-center truncate">{labelForMaskedKey(selectedKey || { id: selectedKeyId })}</span>
              )}
              {selectedKeyId && (
                <button
                  type="button"
                  onClick={() => (revealedKey ? onDemand.hide() : onDemand.reveal(selectedKeyId))}
                  aria-pressed={!!revealedKey}
                  disabled={onDemand.pending === "reveal"}
                  className="media-control shrink-0"
                >
                  <Icon name={revealedKey ? "visibility_off" : "visibility"} size={14} />
                  {revealedKey ? "Hide" : "Reveal"}
                </button>
              )}
            </div>
          )}
          {revealedKey && (
            <code className="code-surface media-code media-code--inline block break-all">{revealedKey}</code>
          )}
          <pre tabIndex={0} role="group" aria-label="Example request" className="code-surface media-code overflow-x-auto whitespace-pre-wrap break-all text-[var(--code-fg)]">
            {curlExample}
          </pre>
          {keyError && (
            <div role="alert" className="flex flex-wrap items-center gap-2 text-xs text-[var(--danger)]">
              <span className="break-words">{keyError}</span>
              {keysError && <button type="button" onClick={retryKeys} className="inline-flex min-h-11 items-center px-2 font-semibold text-[var(--accent)] underline hover:text-[var(--accent-hover)]">Retry</button>}
            </div>
          )}
          {onDemand.error && (
            <div role="alert" className="flex flex-wrap items-center gap-2 text-xs text-[var(--danger)]">
              <span className="break-words">{onDemand.error}</span>
              <button type="button" onClick={onDemand.retry} className="inline-flex min-h-11 items-center px-2 font-semibold text-[var(--accent)] underline hover:text-[var(--accent-hover)]">Retry</button>
            </div>
          )}
          {testError && (
            <p role="alert" className="text-xs text-[var(--danger)] break-words">{testError}</p>
          )}
          {testResult && (
            <div className="flex flex-col gap-3">
              {testResult.latencyMs != null && (
                <span className="data-text text-[11px] text-[var(--text-muted)]">{testResult.latencyMs} ms</span>
              )}
              {testResult.imageUrl && (
                <div>
                  <div className="mb-1.5 flex items-center justify-end">
                    <a href={testResult.imageUrl} download="image.png" className="media-control media-control--ghost">
                      <Icon name="download" size={14} />
                      Download
                    </a>
                  </div>
                  <img src={testResult.imageUrl} alt="Generated" className="max-w-full rounded-[var(--radius-control)] border border-[var(--border)]" loading="lazy" decoding="async" />
                </div>
              )}
              {testResult.audioUrl && (
                <div>
                  <div className="mb-1.5 flex items-center justify-end">
                    <a href={testResult.audioUrl} download="speech.mp3" className="media-control media-control--ghost">
                      <Icon name="download" size={14} />
                      Download
                    </a>
                  </div>
                  <audio controls src={testResult.audioUrl} className="w-full" />
                </div>
              )}
              {testResult.json && (
                <pre tabIndex={0} role="group" aria-label="Test response" className="code-surface media-code overflow-auto max-h-[300px] whitespace-pre-wrap break-all text-[var(--code-fg)]">
                  {testResult.json}
                </pre>
              )}
            </div>
          )}
          </div>
        </section>
      )}

      {showPicker && (
        <ModelSelectModal
          isOpen={showPicker}
          onClose={() => setShowPicker(false)}
          onSelect={handleAddModel}
          onDeselect={handleDeselectModel}
          onSelectBatch={handleAddModels}
          onDeselectBatch={handleDeselectModels}
          activeProviders={connections}
          modelAliases={modelAliases}
          title={`Add ${kindLabel} Model`}
          kindFilter={combo.kind}
          addedModelValues={providers}
          closeOnSelect={false}
        />
      )}
    </div>
  );
}
