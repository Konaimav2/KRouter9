"use client";

import { useEffect, useState } from "react";
import { Button, CopyButton, Input, Select, Textarea, Toggle } from "@/shared/components";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";
import { getModelKind, getModelsByProviderId } from "@/shared/constants/models";
import { MEDIA_PROVIDER_KINDS } from "@/shared/constants/providers";
import { KeyEndpointControls, RevealErrorNotice, errorMessageFromPayload, useExampleEnv, KIND_EXAMPLE_CONFIG } from "./exampleShared";

function toImagePreviewSrc(resultData) {
  const first = resultData?.data?.[0] || resultData?.images?.[0] || resultData?.output?.[0];
  if (!first || typeof first !== "object") return "";
  const url = first.url || first.image_url;
  if (typeof url === "string" && /^(https?:|data:)/i.test(url)) return url;
  const b64 = first.b64_json || first.b64 || first.image;
  if (typeof b64 === "string" && b64) {
    return /^data:image\//i.test(b64) ? b64 : `data:image/png;base64,${b64}`;
  }
  return "";
}

function truncateLongValues(key, value) {
  if (typeof value === "string" && value.length > 220 && /b64|base64|audio|image|data/i.test(key)) {
    return `${value.slice(0, 80)}... (${value.length} chars)`;
  }
  return value;
}

/**
 * Generic example request card for media kinds that share a JSON prompt/URL
 * request shape: webSearch, webFetch, image, imageToText, video, music.
 */
export default function GenericExampleCard({ kind, providerId, providerAlias }) {
  const env = useExampleEnv();
  const { copied, copy } = useCopyToClipboard();

  const config = KIND_EXAMPLE_CONFIG[kind] || null;
  const kindConfig = MEDIA_PROVIDER_KINDS.find((item) => item.id === kind) || null;
  const needsModel = kind !== "webSearch" && kind !== "webFetch";

  const [input, setInput] = useState(() => config?.defaultInput || "");
  const [extraValues, setExtraValues] = useState(() => {
    const initial = {};
    for (const field of config?.extraFields || []) initial[field.key] = field.default;
    return initial;
  });

  const [modelOptions, setModelOptions] = useState([]);
  const [modelsLoading, setModelsLoading] = useState(needsModel);
  const [modelValue, setModelValue] = useState("");
  const [manualModel, setManualModel] = useState("");
  const [connectionId, setConnectionId] = useState("");
  const [connections, setConnections] = useState([]);

  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      let customModels = [];
      try {
        const res = await fetch("/api/models/custom", { cache: "no-store" });
        if (res.ok) {
          const data = await res.json().catch(() => ({}));
          customModels = Array.isArray(data.models) ? data.models : [];
        }
      } catch {
        customModels = [];
      }
      let connectionsList = [];
      try {
        const res = await fetch("/api/providers/client", { cache: "no-store" });
        if (res.ok) {
          const data = await res.json().catch(() => ({}));
          connectionsList = (Array.isArray(data.connections) ? data.connections : []).filter(
            (conn) => conn.provider === providerId && conn.isActive !== false
          );
        }
      } catch {
        connectionsList = [];
      }
      if (!alive) return;
      setConnections(connectionsList);

      if (!needsModel) {
        setModelsLoading(false);
        return;
      }
      const staticOptions = getModelsByProviderId(providerId)
        .filter((model) => getModelKind(model) === kind)
        .map((model) => ({
          value: `${providerAlias}/${model.id}`,
          label: model.name && model.name !== model.id ? `${model.name} (${model.id})` : model.id,
        }));
      const customOptions = customModels
        .filter((model) => {
          if (!model || !model.id) return false;
          if (model.providerAlias !== providerId && model.providerAlias !== providerAlias) return false;
          const modelKind = getModelKind(model);
          return modelKind === kind || model.type === kind;
        })
        .map((model) => ({
          value: `${providerAlias}/${model.id}`,
          label: model.name || model.id,
        }));
      const merged = [
        ...staticOptions,
        ...customOptions.filter((option) => !staticOptions.some((existing) => existing.value === option.value)),
      ];
      setModelOptions(merged);
      setModelValue((current) =>
        current && merged.some((option) => option.value === current) ? current : merged[0]?.value || ""
      );
      setModelsLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [providerId, providerAlias, kind, needsModel]);

  if (!config || !kindConfig) return null;

  const modelFull = !needsModel
    ? providerAlias
    : modelOptions.length > 0
      ? modelValue
      : manualModel.trim();

  const extraBody = {};
  for (const field of config.extraFields || []) {
    const value = extraValues[field.key];
    if (field.type === "boolean") {
      extraBody[field.key] = Boolean(value);
      continue;
    }
    if (field.type === "number") {
      if (value === "" || value === null || value === undefined) continue;
      const num = Number(value);
      if (Number.isFinite(num)) extraBody[field.key] = num;
      continue;
    }
    if (value !== "" && value !== null && value !== undefined) extraBody[field.key] = value;
  }

  const requestBody = {
    model: modelFull || `${providerAlias}/model-id`,
    [config.bodyKey]: input.trim() || "ping",
    ...(config.extraBody || {}),
    ...extraBody,
  };

  const buildCurl = (token) =>
    `curl -X ${kindConfig.endpoint.method} ${env.endpoint}${kindConfig.endpoint.path} \\\n` +
    `  -H "Content-Type: application/json" \\\n` +
    `  -H "Authorization: Bearer ${token}"` +
    (connectionId ? ` \\\n  -H "x-connection-id: ${connectionId}"` : "") +
    ` \\\n  -d '${JSON.stringify(requestBody)}'`;

  const curlPreview = buildCurl(env.keyToken);
  const hasCredential = !env.keyBlocked;

  const handleCopyCurl = () => {
    if (!hasCredential) return undefined;
    return env.withKey((key) => copy(buildCurl(key), "curl"), "copy");
  };

  const runWithKey = async (apiKey) => {
    setRunning(true);
    setError("");
    setResult(null);
    const start = Date.now();
    try {
      const headers = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      };
      if (connectionId) headers["x-connection-id"] = connectionId;
      const res = await fetch(`/api${kindConfig.endpoint.path}`, {
        method: kindConfig.endpoint.method,
        headers,
        body: JSON.stringify({ ...requestBody, model: modelFull }),
      });
      const contentType = res.headers.get("content-type") || "";
      let data = null;
      if (contentType.includes("text/event-stream")) {
        const raw = await res.text();
        let lastData = null;
        for (const line of raw.split("\n")) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data:")) continue;
          const payload = trimmed.slice(5).trim();
          if (!payload || payload === "[DONE]") continue;
          try {
            lastData = JSON.parse(payload);
          } catch {
            // Ignore non-JSON keepalive frames.
          }
        }
        data = lastData;
      } else {
        data = await res.json().catch(() => ({}));
      }
      const latencyMs = Date.now() - start;
      if (!res.ok) {
        setError(errorMessageFromPayload(data, `Request failed with status ${res.status}.`));
        return;
      }
      if (data === null || data === undefined) {
        setError("Response could not be parsed.");
        return;
      }
      setResult({
        data,
        latencyMs,
        displayText: JSON.stringify(data, truncateLongValues, 2),
        imageSrc: kind === "image" ? toImagePreviewSrc(data) : "",
      });
    } catch {
      setError("Request failed. Check the gateway and try again.");
    } finally {
      setRunning(false);
    }
  };

  const handleRun = () => {
    if (!modelFull || !input.trim() || !hasCredential) return undefined;
    return env.withKey(runWithKey, "run");
  };

  const busy = running || Boolean(env.pending);

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <KeyEndpointControls env={env} />
      <RevealErrorNotice env={env} />

      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        {needsModel ? (
          <div className="min-w-0">
            {modelsLoading ? (
              <Select label="Model" disabled>
                <option value="">Loading models</option>
              </Select>
            ) : modelOptions.length > 0 ? (
              <Select
                label="Model"
                value={modelValue}
                onChange={(event) => setModelValue(event.target.value)}
                disabled={busy}
              >
                {modelOptions.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </Select>
            ) : (
              <Input
                label="Model id"
                placeholder={`${providerAlias}/model-id`}
                value={manualModel}
                onChange={(event) => setManualModel(event.target.value)}
                helper="No catalog models found. Enter the full routed model id."
                disabled={busy}
              />
            )}
          </div>
        ) : (
          <div className="min-w-0">
            <p className="m-0 text-xs font-medium text-[var(--text-muted)]">Model</p>
            <p className="data-text m-0 mt-1.5 flex min-h-11 items-center truncate rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 text-[13px] text-[var(--text)]" title={providerAlias}>
              {providerAlias}
            </p>
          </div>
        )}
        {connections.length > 0 ? (
          <Select
            label="Connection"
            value={connectionId}
            onChange={(event) => setConnectionId(event.target.value)}
            helper="Optional. Sends requests through a specific account."
            disabled={busy}
          >
            <option value="">Automatic</option>
            {connections.map((conn) => (
              <option key={conn.id} value={conn.id}>
                {conn.name || conn.email || conn.id}
              </option>
            ))}
          </Select>
        ) : null}
      </div>

      {config.multiline ? (
        <Textarea
          label={config.inputLabel}
          placeholder={config.placeholder}
          value={input}
          onChange={(event) => setInput(event.target.value)}
          disabled={busy}
        />
      ) : (
        <Input
          label={config.inputLabel}
          placeholder={config.placeholder}
          value={input}
          onChange={(event) => setInput(event.target.value)}
          disabled={busy}
        />
      )}

      {(config.extraFields || []).length > 0 ? (
        <div className="grid min-w-0 gap-3 sm:grid-cols-2">
          {config.extraFields.map((field) => {
            const value = extraValues[field.key];
            const update = (next) =>
              setExtraValues((prev) => ({ ...prev, [field.key]: next }));
            if (field.type === "select") {
              return (
                <Select
                  key={field.key}
                  label={field.label}
                  value={String(value ?? "")}
                  onChange={(event) => update(event.target.value)}
                  disabled={busy}
                >
                  {field.options.map((option) => (
                    <option key={option} value={option}>
                      {option === "" ? "Default" : option}
                    </option>
                  ))}
                </Select>
              );
            }
            if (field.type === "boolean") {
              return (
                <div key={field.key} className="flex min-w-0 items-end pb-1">
                  <Toggle
                    checked={Boolean(value)}
                    onChange={update}
                    label={field.label}
                    disabled={busy}
                  />
                </div>
              );
            }
            return (
              <Input
                key={field.key}
                label={field.label}
                type={field.type === "number" ? "number" : "text"}
                min={field.min}
                max={field.max}
                value={String(value ?? "")}
                onChange={(event) => update(event.target.value)}
                disabled={busy}
              />
            );
          })}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <Button
          icon="play_arrow"
          onClick={handleRun}
          disabled={busy || !hasCredential || !modelFull || !input.trim()}
        >
          {running ? "Running..." : "Run request"}
        </Button>
        <Button
          variant="secondary"
          icon={copied === "curl" ? "check" : "content_copy"}
          onClick={handleCopyCurl}
          disabled={busy || !hasCredential}
        >
          {copied === "curl" ? "Copied" : "Copy curl"}
        </Button>
      </div>

      {error ? (
        <div role="alert" className="rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-wash)] px-3 py-2 text-sm text-[var(--text)]">
          {error}
        </div>
      ) : null}

      <div className="flex min-w-0 flex-col gap-1.5">
        <p className="m-0 text-xs font-medium text-[var(--text-muted)]">curl</p>
        <pre className="code-surface data-text m-0 max-h-56 overflow-auto whitespace-pre-wrap break-all rounded-[var(--radius-control)] p-3 text-[13px] leading-5">
          {curlPreview}
        </pre>
      </div>

      <div className="flex min-w-0 flex-col gap-1.5">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <p className="m-0 text-xs font-medium text-[var(--text-muted)]">Response</p>
          {result ? (
            <>
              <span className="data-text text-xs text-[var(--text-muted)]">{result.latencyMs} ms</span>
              <CopyButton value={result.displayText} label="Copy response" ariaLabel={`Copy ${kind} response`} className="ms-auto" />
            </>
          ) : null}
        </div>
        <pre className="code-surface data-text m-0 max-h-72 overflow-auto whitespace-pre-wrap break-all rounded-[var(--radius-control)] p-3 text-[13px] leading-5">
          {result ? result.displayText : config.defaultResponse}
        </pre>
        {kind === "image" && result?.imageSrc ? (
          <div className="mt-2 min-w-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={result.imageSrc}
              alt="Generated output"
              className="h-auto max-w-full rounded-[var(--radius-control)] border border-[var(--border)]"
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}
