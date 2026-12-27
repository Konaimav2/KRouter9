"use client";

import { useEffect, useRef, useState } from "react";
import { Button, CopyButton, Input, Select } from "@/shared/components";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";
import { getModelKind, getModelsByProviderId } from "@/shared/constants/models";
import { KeyEndpointControls, RevealErrorNotice, errorMessageFromPayload, useExampleEnv } from "./exampleShared";

export default function SttExampleCard({ providerId, providerAlias }) {
  const env = useExampleEnv();
  const { copied, copy } = useCopyToClipboard();
  const fileInputRef = useRef(null);

  const [modelOptions, setModelOptions] = useState([]);
  const [modelValue, setModelValue] = useState(providerAlias);
  const [audioFile, setAudioFile] = useState(null);
  const [language, setLanguage] = useState("");

  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const [latency, setLatency] = useState(null);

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
        .filter((model) => getModelKind(model) === "stt")
        .map((model) => ({
          value: `${providerAlias}/${model.id}`,
          label: model.name && model.name !== model.id ? `${model.name} (${model.id})` : model.id,
        }));
      const customOptions = customModels
        .filter((model) => {
          if (!model || !model.id) return false;
          if (model.providerAlias !== providerId && model.providerAlias !== providerAlias) return false;
          const kind = getModelKind(model);
          return kind === "stt" || model.type === "stt";
        })
        .map((model) => ({
          value: `${providerAlias}/${model.id}`,
          label: model.name || model.id,
        }));
      const merged = [
        ...staticOptions,
        ...customOptions.filter((option) => !staticOptions.some((existing) => existing.value === option.value)),
      ];
      const options = merged.length > 0 ? merged : [{ value: providerAlias, label: providerAlias }];
      setModelOptions(options);
      setModelValue((current) =>
        current && options.some((option) => option.value === current) ? current : options[0].value
      );
    })();
    return () => {
      alive = false;
    };
  }, [providerId, providerAlias]);

  const buildCurl = (token) =>
    `curl -X POST ${env.endpoint}/v1/audio/transcriptions \\\n` +
    `  -H "Authorization: Bearer ${token}" \\\n` +
    `  -F "file=@${audioFile?.name || "audio.mp3"}" \\\n` +
    `  -F "model=${modelValue}"${language.trim() ? ` \\\n  -F "language=${language.trim()}"` : ""}`;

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
    setLatency(null);
    const start = Date.now();
    try {
      const form = new FormData();
      form.append("file", audioFile);
      form.append("model", modelValue);
      if (language.trim()) form.append("language", language.trim());
      const res = await fetch("/api/v1/audio/transcriptions", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}` },
        body: form,
      });
      const rawText = await res.text();
      let parsed = null;
      try {
        parsed = rawText ? JSON.parse(rawText) : null;
      } catch {
        parsed = null;
      }
      const elapsed = Date.now() - start;
      if (!res.ok) {
        setError(errorMessageFromPayload(parsed, rawText || `Request failed with status ${res.status}.`));
        return;
      }
      const text = parsed === null ? rawText : JSON.stringify(parsed, null, 2);
      setResult(text || "(empty response)");
      setLatency(elapsed);
    } catch {
      setError("Request failed. Check the gateway and try again.");
    } finally {
      setRunning(false);
    }
  };

  const handleRun = () => {
    if (!audioFile || !modelValue || !hasCredential) return undefined;
    return env.withKey(runWithKey, "run");
  };

  const busy = running || Boolean(env.pending);

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <KeyEndpointControls env={env} />
      <RevealErrorNotice env={env} />

      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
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
        <Input
          label="Language (optional)"
          placeholder="en"
          value={language}
          onChange={(event) => setLanguage(event.target.value)}
          helper="ISO language hint when the model supports it."
          disabled={busy}
        />
      </div>

      <div className="flex min-w-0 flex-col gap-1.5">
        <label htmlFor="stt-audio-file" className="text-xs font-medium text-[var(--text-muted)]">
          Audio file
        </label>
        <input
          ref={fileInputRef}
          id="stt-audio-file"
          type="file"
          accept="audio/*,video/mp4,.m4a,.mp3,.wav,.ogg,.flac,.webm,.opus"
          onChange={(event) => setAudioFile(event.target.files?.[0] || null)}
          disabled={busy}
          className="block min-h-11 w-full min-w-0 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] text-sm text-[var(--text-muted)] outline-none file:me-3 file:min-h-11 file:cursor-pointer file:rounded-[var(--radius-control)] file:border-0 file:border-e file:border-[var(--border-strong)] file:bg-[var(--surface-muted)] file:px-3 file:text-sm file:font-medium file:text-[var(--text)] focus:border-[var(--accent)]"
        />
        {audioFile ? (
          <p className="m-0 truncate text-xs text-[var(--text-muted)]" title={audioFile.name}>
            {audioFile.name} · {(audioFile.size / 1024).toFixed(1)} KB
          </p>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          icon="play_arrow"
          onClick={handleRun}
          disabled={busy || !hasCredential || !audioFile}
        >
          {running ? "Transcribing..." : "Transcribe audio"}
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
              {latency != null ? (
                <span className="data-text text-xs text-[var(--text-muted)]">{latency} ms</span>
              ) : null}
              <CopyButton value={result} label="Copy response" ariaLabel="Copy transcription response" className="ms-auto" />
            </>
          ) : null}
        </div>
        <pre className="code-surface data-text m-0 max-h-72 overflow-auto whitespace-pre-wrap break-all rounded-[var(--radius-control)] p-3 text-[13px] leading-5">
          {result || '{\n  "text": "Transcribed text appears here."\n}'}
        </pre>
      </div>
    </div>
  );
}
