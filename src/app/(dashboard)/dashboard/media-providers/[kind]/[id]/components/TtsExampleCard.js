"use client";

import { useEffect, useState } from "react";
import { Button, Icon, Input, Select, Textarea } from "@/shared/components";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";
import { getModelKind, getModelsByProviderId } from "@/shared/constants/models";
import { KeyEndpointControls, RevealErrorNotice, errorMessageFromPayload, useExampleEnv } from "./exampleShared";

export default function TtsExampleCard({ providerId, providerAlias }) {
  const env = useExampleEnv();
  const { copied, copy } = useCopyToClipboard();

  const [modelOptions, setModelOptions] = useState([]);
  const [modelValue, setModelValue] = useState(providerAlias);
  const [voice, setVoice] = useState("");
  const [text, setText] = useState("Hello from KRouter9.");

  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const [audio, setAudio] = useState(null);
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
        .filter((model) => getModelKind(model) === "tts")
        .map((model) => ({
          value: `${providerAlias}/${model.id}`,
          label: model.name && model.name !== model.id ? `${model.name} (${model.id})` : model.id,
        }));
      const customOptions = customModels
        .filter((model) => {
          if (!model || !model.id) return false;
          if (model.providerAlias !== providerId && model.providerAlias !== providerAlias) return false;
          const kind = getModelKind(model);
          return kind === "tts" || model.type === "tts";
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

  const buildBody = () => ({
    model: modelValue,
    input: text.trim() || "Hello",
    ...(voice.trim() ? { voice: voice.trim() } : {}),
  });

  const buildCurl = (token) =>
    `curl -X POST ${env.endpoint}/v1/audio/speech?response_format=json \\\n` +
    `  -H "Content-Type: application/json" \\\n` +
    `  -H "Authorization: Bearer ${token}" \\\n` +
    `  -d '${JSON.stringify(buildBody())}'`;

  const curlPreview = buildCurl(env.keyToken);
  const hasCredential = !env.keyBlocked;

  const handleCopyCurl = () => {
    if (!hasCredential) return undefined;
    return env.withKey((key) => copy(buildCurl(key), "curl"), "copy");
  };

  const runWithKey = async (apiKey) => {
    setRunning(true);
    setError("");
    setAudio(null);
    setLatency(null);
    const start = Date.now();
    try {
      const res = await fetch("/api/v1/audio/speech?response_format=json", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({ ...buildBody(), input: text.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      const elapsed = Date.now() - start;
      if (!res.ok) {
        setError(errorMessageFromPayload(data, `Request failed with status ${res.status}.`));
        return;
      }
      if (typeof data.audio !== "string" || !data.audio) {
        setError("Response contained no audio data.");
        return;
      }
      const format = typeof data.format === "string" && data.format ? data.format : "mp3";
      setAudio({
        src: `data:audio/${format};base64,${data.audio}`,
        format,
      });
      setLatency(elapsed);
    } catch {
      setError("Request failed. Check the gateway and try again.");
    } finally {
      setRunning(false);
    }
  };

  const handleRun = () => {
    if (!modelValue || !text.trim() || !hasCredential) return undefined;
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
          label="Voice"
          placeholder="Provider default"
          value={voice}
          onChange={(event) => setVoice(event.target.value)}
          helper="Optional. Leave blank to use the provider default."
          disabled={busy}
        />
      </div>

      <Textarea
        label="Text to speak"
        value={text}
        onChange={(event) => setText(event.target.value)}
        disabled={busy}
      />

      <div className="flex flex-wrap items-center gap-2">
        <Button
          icon="play_arrow"
          onClick={handleRun}
          disabled={busy || !hasCredential || !text.trim()}
        >
          {running ? "Generating..." : "Generate audio"}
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

      <div className="flex min-w-0 flex-col gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <p className="m-0 text-xs font-medium text-[var(--text-muted)]">Audio</p>
          {latency != null ? (
            <span className="data-text text-xs text-[var(--text-muted)]">{latency} ms</span>
          ) : null}
        </div>
        {audio ? (
          <div className="flex min-w-0 flex-col gap-2">
            <audio controls src={audio.src} className="w-full" />
            <div>
              <a
                href={audio.src}
                download={`speech.${audio.format}`}
                className="hit-target inline-flex min-h-11 items-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-hover)]"
              >
                <Icon name="download" size={18} />
                Download {audio.format.toUpperCase()}
              </a>
            </div>
          </div>
        ) : (
          <p className="m-0 rounded-[var(--radius-control)] border border-dashed border-[var(--border-strong)] px-3 py-4 text-sm text-[var(--text-muted)]">
            Generated audio appears here after a request completes.
          </p>
        )}
      </div>
    </div>
  );
}
