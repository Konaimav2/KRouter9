"use client";

import Icon from "@/shared/components/Icon";
import { useState, useEffect, useCallback } from "react";
import { getProviderAlias, isCustomEmbeddingProvider } from "@/shared/constants/providers";
import { getModelsByProviderId, getModelKind } from "@/shared/constants/models";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";
import { pickDefaultKeyId, labelForMaskedKey, isRunBlocked, maskedKeyToken } from "@/lib/maskedKeyClient";
import { useOnDemandKey } from "@/shared/hooks/useOnDemandKey";
import { Row } from "./exampleShared";

const DEFAULT_RESPONSE_EXAMPLE = `{
  "object": "list",
  "data": [{
    "object": "embedding",
    "index": 0,
    "embedding": [0.002301, -0.019212, 0.004815, -0.031249, ...]
  }],
  "model": "...",
  "usage": { "prompt_tokens": 9, "total_tokens": 9 }
}`;

// Typed keys are shown like stored ones: never in full in the snippet.
function maskTypedKey(value) {
  if (value.length <= 8) return "••••";
  return `${value.slice(0, 3)}...${value.slice(-4)}`;
}

export function EmbeddingExampleCard({ providerId, customAlias }) {
  const isCustom = isCustomEmbeddingProvider(providerId);
  const providerAlias = isCustom ? (customAlias || providerId) : getProviderAlias(providerId);
  const embeddingModels = isCustom ? [] : getModelsByProviderId(providerId).filter((m) => getModelKind(m) === "embedding");

  const [selectedModel, setSelectedModel] = useState(embeddingModels[0]?.id ?? "");
  const [input, setInput] = useState("The quick brown fox jumps over the lazy dog");
  const [dimensions, setDimensions] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [maskedKeys, setMaskedKeys] = useState([]);
  const [selectedKeyId, setSelectedKeyId] = useState("");
  const [keyError, setKeyError] = useState("");
  const [keysLoading, setKeysLoading] = useState(true);
  const [keysError, setKeysError] = useState("");
  const [useTunnel, setUseTunnel] = useState(false);
  const [localEndpoint, setLocalEndpoint] = useState("");
  const [tunnelEndpoint, setTunnelEndpoint] = useState("");
  const [result, setResult] = useState(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const [gatewayHint, setGatewayHint] = useState("");
  const { copied: copiedCurl, copy: copyCurl } = useCopyToClipboard();
  const { copied: copiedRes, copy: copyRes } = useCopyToClipboard();

  // API-key list load; Retry re-runs it after a failure (setState only in callbacks).
  const fetchKeys = useCallback(() => {
    return fetch("/api/keys")
      .then((r) => { if (!r.ok) throw new Error("Failed to load API keys"); return r.json(); })
      .then((d) => {
        const keys = d.keys || [];
        setMaskedKeys(keys);
        setKeysError("");
        setKeysLoading(false);
        setSelectedKeyId(pickDefaultKeyId(keys) || "");
      })
      .catch((e) => { setKeysLoading(false); setKeysError(e.message || "Failed to load API keys"); setKeyError(e.message || "Failed to load API keys"); });
  }, [setKeyError]);
  const retryKeys = () => { setKeysLoading(true); setKeysError(""); setKeyError(""); fetchKeys(); };

  useEffect(() => {
    // Page origin after mount (what getGatewayOrigin() returns on the client);
    // it also serves as the placeholder once the field is cleared.
    const origin = window.location.origin;
    setLocalEndpoint(origin);
    setGatewayHint(origin);
    fetchKeys();
    fetch("/api/tunnel/status")
      .then((r) => r.json())
      .then((d) => { if (d.publicUrl) setTunnelEndpoint(d.publicUrl); })
      .catch(() => { setTunnelEndpoint(""); });
  }, [fetchKeys]);

  // Stored keys stay masked: nothing is revealed on mount or selection. The
  // raw key is fetched at Run/Copy click time, or shown after Reveal.
  const onDemand = useOnDemandKey();

  const endpoint = useTunnel ? tunnelEndpoint : localEndpoint;
  const modelFull = selectedModel ? `${providerAlias}/${selectedModel}` : "";
  // A typed key wins over the stored selection. Settled-empty with an empty
  // manual field is NOT usable: require an explicit credential. The reveal
  // limiter never blocks Run (isRunBlocked ignores reveal state).
  const manualKey = apiKey.trim();
  const selectedKey = maskedKeys.find((k) => k.id === selectedKeyId);
  const hasCredential = manualKey.length > 0 || (!!selectedKeyId && maskedKeys.length > 0);
  const keyBlocked = (!manualKey && isRunBlocked({ keys: maskedKeys, selectedId: selectedKeyId, loading: keysLoading, keysError })) || !hasCredential;
  const revealedKey = onDemand.revealedFor(selectedKeyId);
  const keyToken = manualKey ? maskTypedKey(manualKey) : maskedKeyToken(selectedKey);
  const withCredential = (action, label) => {
    if (manualKey) return action(manualKey);
    if (!selectedKeyId) return undefined;
    return onDemand.withKey(selectedKeyId, action, label);
  };

  // Build request body — include dimensions only if user provided a positive number
  const buildBody = () => {
    const body = { model: modelFull, input: input.trim() };
    const dim = Number(dimensions);
    if (dimensions && Number.isFinite(dim) && dim > 0) body.dimensions = dim;
    return body;
  };

  const buildCurl = (token) => `curl -X POST ${endpoint}/v1/embeddings \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer ${token}" \\
  -d '${JSON.stringify(buildBody())}'`;
  // Displayed text only ever carries the masked token.
  const curlSnippet = buildCurl(keyToken);

  const handleCopyCurl = () => {
    if (!hasCredential) return undefined;
    return withCredential((key) => copyCurl(buildCurl(key)), "copy");
  };

  const handleRun = () => {
    if (!input.trim() || !modelFull || !hasCredential) return undefined;
    return withCredential(runWithKey, "run");
  };

  const runWithKey = async (key) => {
    setRunning(true);
    setError("");
    setResult(null);
    const start = Date.now();
    try {
      const headers = { "Content-Type": "application/json" };
      if (key) headers["Authorization"] = `Bearer ${key}`;
      const res = await fetch("/api/v1/embeddings", {
        method: "POST",
        headers,
        body: JSON.stringify(buildBody()),
      });
      const latencyMs = Date.now() - start;
      const data = await res.json();
      if (!res.ok) { setError(data?.error?.message || data?.error || `HTTP ${res.status}`); return; }
      setResult({ data, latencyMs });
    } catch (e) {
      setError(e.message || "Network error");
    } finally {
      setRunning(false);
    }
  };

  // Compact embedding array: first 4 values + count
  const formatResultJson = (data) => {
    if (!data) return DEFAULT_RESPONSE_EXAMPLE;
    const clone = JSON.parse(JSON.stringify(data));
    (clone.data || []).forEach((item) => {
      if (Array.isArray(item.embedding) && item.embedding.length > 4) {
        item.embedding = [...item.embedding.slice(0, 4).map((v) => parseFloat(v.toFixed(6))), `... (${item.embedding.length} dims)`];
      }
    });
    return JSON.stringify(clone, null, 2);
  };

  const resultJson = result ? JSON.stringify(result.data, null, 2) : "";

  return (
    <section className="media-panel" aria-label="Embedding example">
      <header className="media-panel__header">
        <h2 className="media-panel__title">Example</h2>
      </header>
      <div className="media-panel__body">
        {/* Model — text input for custom node, dropdown otherwise */}
        <Row label="Model">
          {isCustom ? (
            <input
              aria-label="Model"
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value)}
              placeholder="e.g. voyage-3, embed-english-v3.0, text-embedding-3-small"
              className="media-field media-field--mono"
            />
          ) : (
            <select
              aria-label="Embedding model"
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value)}
              className="media-field"
            >
              {embeddingModels.map((m) => (
                <option key={m.id} value={m.id}>{m.name || m.id}</option>
              ))}
            </select>
          )}
        </Row>

        {/* Endpoint */}
        <Row label="Endpoint">
          <div className="flex w-full min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
            <input
              aria-label="Endpoint"
              value={endpoint}
              onChange={(e) => useTunnel ? setTunnelEndpoint(e.target.value) : setLocalEndpoint(e.target.value)}
              className="media-field media-field--mono min-w-0 flex-1"
              placeholder={gatewayHint || "Gateway URL"}
            />
            {/* Tunnel toggle — only show if tunnel URL is available */}
            {tunnelEndpoint && (
              <button
                type="button"
                onClick={() => setUseTunnel((v) => !v)}
                title={useTunnel ? "Using tunnel" : "Using local"}
                aria-pressed={useTunnel}
                className={`media-control shrink-0 ${useTunnel ? "is-selected" : ""}`}
              >
                <Icon name="wifi_tethering" size={14} />
                Tunnel
              </button>
            )}
          </div>
        </Row>

        {/* Stored key (masked; raw only on explicit Reveal or at Run/Copy time) */}
        {maskedKeys.length > 0 && (
          <Row label="Key">
            <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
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
                <span className="media-field media-field--mono flex min-w-0 flex-1 items-center truncate">{labelForMaskedKey(selectedKey)}</span>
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
            {revealedKey && (
              <code className="code-surface media-code media-code--inline mt-1.5 block break-all">{revealedKey}</code>
            )}
          </Row>
        )}

        {/* Manual API key (optional; wins over the stored key) */}
        <Row label="API Key">
          <input
            type="password"
            value={apiKey}
            aria-label="API key (optional, overrides the stored key)"
            onChange={(e) => { setKeyError(""); setApiKey(e.target.value); }}
            placeholder={maskedKeys.length > 0 ? "optional, overrides the stored key" : "sk-..."}
            className="media-field media-field--mono"
          />
        </Row>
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
        {maskedKeys.length === 0 && !hasCredential && !keysLoading && !keysError && (
          <p className="text-xs text-[var(--text-muted)]">Enter an API key to run this example.</p>
        )}

        {/* Input */}
        <Row label="Input">
          <div className="relative">
            <input
              aria-label="Input text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              className="media-field pe-12"
            />
            {input && (
              <button
                type="button"
                aria-label="Clear input text"
                onClick={() => setInput("")}
                className="media-icon-btn absolute end-0 top-1/2 -translate-y-1/2"
              >
                <Icon name="close" size={14} />
              </button>
            )}
          </div>
        </Row>

        {/* Dimensions (optional) — truncate embedding vector length */}
        <Row label="Dimensions">
          <input
            type="number"
            aria-label="Dimensions (optional)"
            min="1"
            value={dimensions}
            onChange={(e) => setDimensions(e.target.value)}
            placeholder="optional, e.g. 512, 1024 (leave empty for default)"
            className="media-field"
          />
        </Row>

        {/* Curl + Run */}
        <div className="flex flex-col gap-2">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-micro font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">Request</span>
            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
              <button
                type="button"
                onClick={handleCopyCurl}
                disabled={keyBlocked}
                className="media-control media-control--ghost w-full sm:w-auto"
              >
                <Icon name={copiedCurl ? "check" : "content_copy"} size={14} />
                {copiedCurl ? "Copied" : "Copy"}
              </button>
              <button
                type="button"
                onClick={handleRun}
                disabled={running || !input.trim() || !modelFull || keyBlocked}
                className="media-control w-full bg-[var(--accent)] text-[var(--on-accent)] border-[var(--accent)] hover:bg-[var(--accent-hover)] active:bg-[var(--accent-active)] sm:w-auto"
              >
                <Icon name="play_arrow" size={14} className={running ? "media-spin" : undefined} />
                {running ? "Running..." : "Run"}
              </button>
            </div>
          </div>
          <pre tabIndex={0} role="group" aria-label="Example request" className="code-surface media-code overflow-x-auto whitespace-pre-wrap break-all text-[var(--code-fg)]">{curlSnippet}</pre>
        </div>

        {/* Error */}
        {error && <p role="alert" className="text-xs text-[var(--danger)] break-words">{error}</p>}

        {/* Response — default example or real result */}
        <div className="flex flex-col gap-2">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-micro font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
              Response {result && <span className="font-normal normal-case data-text">{result.latencyMs} ms</span>}
            </span>
            {result && (
              <button
                type="button"
                onClick={() => copyRes(resultJson)}
                className="media-control media-control--ghost w-full sm:w-auto"
              >
                <Icon name={copiedRes ? "check" : "content_copy"} size={14} />
                {copiedRes ? "Copied" : "Copy"}
              </button>
            )}
          </div>
          <pre tabIndex={0} role="group" aria-label="Example response" className="code-surface media-code overflow-x-auto whitespace-pre-wrap break-all text-[var(--code-muted)]">
            {formatResultJson(result?.data)}
          </pre>
        </div>
      </div>
    </section>
  );
}
