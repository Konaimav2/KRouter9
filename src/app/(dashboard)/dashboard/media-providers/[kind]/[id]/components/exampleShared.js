"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Button, SegmentedControl, Select, Skeleton } from "@/shared/components";
import { useOnDemandKey } from "@/shared/hooks/useOnDemandKey";
import { pickDefaultKeyId, isRunBlocked, maskedKeyToken, labelForMaskedKey } from "@/lib/maskedKeyClient";
import { getGatewayOrigin } from "@/shared/utils/gatewayOrigin";

export const KIND_EXAMPLE_CONFIG = {
  webSearch: {
    inputLabel: "Query",
    placeholder: "What changed in the latest release?",
    defaultInput: "What changed in the latest release?",
    bodyKey: "query",
    multiline: false,
    defaultResponse: '{\n  "results": [\n    { "title": "...", "url": "...", "snippet": "..." }\n  ]\n}',
    extraFields: [
      { key: "max_results", label: "Max results", type: "number", default: 5, min: 1, max: 100 },
    ],
  },
  webFetch: {
    inputLabel: "URL",
    placeholder: "https://example.com",
    defaultInput: "https://example.com",
    bodyKey: "url",
    multiline: false,
    defaultResponse: '{\n  "content": "...",\n  "title": "...",\n  "url": "..."\n}',
    extraFields: [
      { key: "format", label: "Format", type: "select", default: "markdown", options: ["markdown", "text", "html"] },
    ],
  },
  image: {
    inputLabel: "Prompt",
    placeholder: "A quiet harbor at sunrise",
    defaultInput: "A quiet harbor at sunrise",
    bodyKey: "prompt",
    multiline: true,
    defaultResponse: '{\n  "data": [\n    { "url": "..." }\n  ]\n}',
    extraFields: [
      { key: "n", label: "Count", type: "number", default: 1, min: 1, max: 4 },
      { key: "size", label: "Size", type: "select", default: "auto", options: ["auto", "1024x1024", "1024x1536", "1536x1024"] },
      { key: "response_format", label: "Response format", type: "select", default: "", options: ["", "url", "b64_json"] },
    ],
  },
  imageToText: {
    inputLabel: "Image URL",
    placeholder: "https://example.com/image.png",
    defaultInput: "https://example.com/image.png",
    bodyKey: "url",
    multiline: false,
    extraBody: { prompt: "Describe this image in detail" },
    defaultResponse: '{\n  "text": "A cat sitting on a windowsill...",\n  "model": "..."\n}',
    extraFields: [],
  },
  video: {
    inputLabel: "Prompt",
    placeholder: "A calm lake at sunset",
    defaultInput: "A calm lake at sunset",
    bodyKey: "prompt",
    multiline: true,
    defaultResponse: '{\n  "data": [\n    { "url": "..." }\n  ]\n}',
    extraFields: [],
  },
  music: {
    inputLabel: "Prompt",
    placeholder: "A calm piano melody",
    defaultInput: "A calm piano melody",
    bodyKey: "prompt",
    multiline: true,
    defaultResponse: '{\n  "data": [\n    { "url": "...", "format": "mp3" }\n  ]\n}',
    extraFields: [],
  },
};

export function errorMessageFromPayload(payload, fallback) {
  if (!payload) return fallback;
  const err = payload.error;
  if (typeof err === "string" && err.trim()) return err;
  if (err && typeof err === "object") {
    if (typeof err.message === "string" && err.message.trim()) return err.message;
    if (typeof err.error === "string" && err.error.trim()) return err.error;
  }
  if (typeof payload.message === "string" && payload.message.trim()) return payload.message;
  return fallback;
}

/**
 * Shared state for media example cards: masked API key list, on-demand reveal
 * at action click time, local/tunnel endpoint toggle, and reveal error state.
 */
export function useExampleEnv() {
  const [maskedKeys, setMaskedKeys] = useState([]);
  const [keysLoading, setKeysLoading] = useState(true);
  const [keysError, setKeysError] = useState("");
  const [selectedKeyId, setSelectedKeyId] = useState("");
  const [localEndpoint, setLocalEndpoint] = useState("");
  const [tunnelEndpoint, setTunnelEndpoint] = useState("");
  const [useTunnel, setUseTunnel] = useState(false);
  const onDemand = useOnDemandKey();

  const fetchKeys = useCallback(async () => {
    try {
      const res = await fetch("/api/keys", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Request failed with status ${res.status}`);
      const keys = Array.isArray(data.keys) ? data.keys : [];
      setMaskedKeys(keys);
      setKeysError("");
      setKeysLoading(false);
      setSelectedKeyId((current) =>
        current && keys.some((key) => key.id === current && key.isActive !== false)
          ? current
          : pickDefaultKeyId(keys) || ""
      );
    } catch (error) {
      setKeysLoading(false);
      setKeysError(error.message || "Failed to load API keys");
    }
  }, []);

  const retryKeys = useCallback(() => {
    setKeysLoading(true);
    setKeysError("");
    return fetchKeys();
  }, [fetchKeys]);

  useEffect(() => {
    let alive = true;
    const timer = setTimeout(() => {
      if (!alive) return;
      setLocalEndpoint(getGatewayOrigin());
      fetchKeys();
    }, 0);
    fetch("/api/tunnel/status", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!alive || !data) return;
        const tunnel = data.tunnel || {};
        const url = tunnel.publicUrl || tunnel.tunnelUrl || "";
        if (url) setTunnelEndpoint(url);
      })
      .catch(() => {});
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [fetchKeys]);

  const selectKey = (id) => {
    setSelectedKeyId(id);
    onDemand.reset();
  };

  const selectedKey = maskedKeys.find((key) => key.id === selectedKeyId) || null;
  const endpoint = useTunnel && tunnelEndpoint ? tunnelEndpoint : localEndpoint;
  const keyBlocked =
    maskedKeys.length === 0 ||
    isRunBlocked({ keys: maskedKeys, selectedId: selectedKeyId, loading: keysLoading, keysError });

  return {
    maskedKeys,
    keysLoading,
    keysError,
    retryKeys,
    selectedKeyId,
    selectKey,
    selectedKey,
    keyBlocked,
    keyToken: maskedKeyToken(selectedKey),
    endpoint,
    tunnelAvailable: Boolean(tunnelEndpoint),
    useTunnel,
    setUseTunnel,
    withKey: (action, label) => onDemand.withKey(selectedKeyId, action, label),
    pending: onDemand.pending,
    revealError: onDemand.error,
    retryReveal: onDemand.retry,
    revealedKey: onDemand.revealedFor(selectedKeyId),
    reveal: () => onDemand.reveal(selectedKeyId),
    hideReveal: onDemand.hide,
  };
}

export function KeyEndpointControls({ env }) {
  return (
    <div className="grid min-w-0 gap-3 sm:grid-cols-2">
      <div className="min-w-0">
        {env.keysLoading ? (
          <div role="status" aria-busy="true">
            <span className="sr-only">Loading API keys</span>
            <Skeleton className="h-11 w-full" />
          </div>
        ) : env.keysError ? (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-2 rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-wash)] px-3 py-2 text-xs text-[var(--text)]"
          >
            <span className="min-w-0 flex-1 break-words">Could not load API keys: {env.keysError}</span>
            <Button size="sm" variant="secondary" onClick={env.retryKeys}>Retry</Button>
          </div>
        ) : env.maskedKeys.length === 0 ? (
          <p className="m-0 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2.5 text-xs leading-5 text-[var(--text-muted)]">
            No API keys yet.{" "}
            <Link href="/dashboard" className="font-medium text-[var(--accent)] underline hover:text-[var(--accent-hover)]">
              Create a key on the Endpoint page
            </Link>{" "}
            to run this example.
          </p>
        ) : (
          <Select
            label="API key"
            value={env.selectedKeyId}
            onChange={(event) => env.selectKey(event.target.value)}
            disabled={Boolean(env.pending)}
          >
            {env.maskedKeys.map((key) => (
              <option key={key.id} value={key.id} disabled={key.isActive === false}>
                {labelForMaskedKey(key)}
                {key.isActive === false ? " (paused)" : ""}
              </option>
            ))}
          </Select>
        )}
      </div>
      <div className="flex min-w-0 flex-col gap-1.5">
        <span className="text-xs font-medium text-[var(--text-muted)]">Endpoint</span>
        {env.tunnelAvailable ? (
          <SegmentedControl
            aria-label="Gateway endpoint"
            options={[
              { value: "local", label: "Local" },
              { value: "tunnel", label: "Tunnel" },
            ]}
            value={env.useTunnel ? "tunnel" : "local"}
            onChange={(value) => env.setUseTunnel(value === "tunnel")}
          />
        ) : (
          <code
            className="data-text flex min-h-11 min-w-0 items-center truncate rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-xs text-[var(--text-muted)]"
            title={env.endpoint || undefined}
          >
            {env.endpoint || "Resolving gateway URL"}
          </code>
        )}
      </div>
    </div>
  );
}

export function RevealErrorNotice({ env }) {
  if (!env.revealError) return null;
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-2 rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-wash)] px-3 py-2 text-sm text-[var(--text)]"
    >
      <span className="min-w-0 flex-1 break-words">{env.revealError}</span>
      <Button size="sm" variant="secondary" onClick={env.retryReveal}>Retry</Button>
    </div>
  );
}
