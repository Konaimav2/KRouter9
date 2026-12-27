"use client";

import { useEffect, useState } from "react";
import { Button, CopyButton, Input, Select } from "@/shared/components";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";
import { getModelKind, getModelsByProviderId } from "@/shared/constants/models";
import { KeyEndpointControls, RevealErrorNotice, errorMessageFromPayload, useExampleEnv } from "./exampleShared";

export default function EmbeddingExampleCard({ providerId, providerAlias }) {
  const env = useExampleEnv();
  const { copied, copy } = useCopyToClipboard();

  const [modelOptions, setModelOptions] = useState([]);
  const [modelsLoading, setModelsLoading] = useState(true);
  const [modelValue, setModelValue] = useState("");
  const [manualModel, setManualModel] = useState("");
  const [input, setInput] = useState("The quick brown fox jumps over the lazy dog.");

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
      if (!alive) return;

      const staticOptions = getModelsByProviderId(providerId)
        .filter((model) => getModelKind(model) === "embedding")
        .map((model) => ({
          value: `${providerAlias}/${model.id}`,
          label: model.name && model.name !== model.id ? `${model.name} (${model.id})` : model.id,
        }));
      const customOptions = customModels
        .filter((model) => {
          if (!model || !model.id) return false;
          if (model.providerAlias !== providerId && model.providerAlias !== providerAlias) return false;
          const kind = getModelKind(model);
          return !kind || kind === "embedding" || model.type === "embedding";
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
        current && merged.some((option) => option.value === current)
          ? current
          : merged[0]?.value || ""
      );
      setModelsLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [providerId, providerAlias]);

  const modelFull = modelOptions.length > 0 ? modelValue : manualModel.trim();
  const hasCredential = !env.keyBlocked;

  const buildCurl = (token) =>
    `curl -X POST ${env.endpoint}/v1/embeddings \\\n` +
    `  -H "Content-Type: application/json" \\\n` +
    `  -H "Authorization: Bearer ${token}" \\\n` +
    `  -d '${JSON.stringify({ model: modelFull || `${providerAlias}/model-id`, input: input.trim() || "hello" })}'`;

  const curlPreview = buildCurl(env.keyToken);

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
      const res = await fetch("/api/v1/embeddings", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({ model: modelFull, input: input.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      const latencyMs = Date.now() - start;
      if (!res.ok) {
        setError(errorMessageFromPayload(data, `Request failed with status ${res.status}.`));
        return;
      }
      const first = data?.data?.[0];
      if (!first || !Array.isArray(first.embedding)) {
        setError("Response contained no embedding data.");
        return;
      }
      const dims = first.embedding.length;
      const preview = {
        ...data,
        data: data.data.map((row, index) => {
          const length = Array.isArray(row?.embedding) ? row.embedding.length : 0;
          if (index === 0) {
            return { ...row, embedding: [...row.embedding.slice(0, 8), `... ${length} values total`] };
          }
          return { ...row, embedding: `[... ${length} values]` };
        }),
      };
      setResult({ displayText: JSON.stringify(preview, null, 2), latencyMs, dims });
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
        <Input
          label="Input text"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          disabled={busy}
        />
      </div>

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
              <span className="data-text text-xs text-[var(--text-muted)]">
                {result.latencyMs} ms · {result.dims} dimensions
              </span>
              <CopyButton value={result.displayText} label="Copy response" ariaLabel="Copy embedding response" className="ms-auto" />
            </>
          ) : null}
        </div>
        <pre className="code-surface data-text m-0 max-h-72 overflow-auto whitespace-pre-wrap break-all rounded-[var(--radius-control)] p-3 text-[13px] leading-5">
          {result
            ? result.displayText
            : '{\n  "data": [\n    { "embedding": [0.0123, "..."] , "index": 0 }\n  ]\n}'}
        </pre>
      </div>
    </div>
  );
}
