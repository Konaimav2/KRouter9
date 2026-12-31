"use client";

import Icon from "@/shared/components/Icon";
import { useState, useEffect, useCallback } from "react";
import { AI_PROVIDERS, getProviderAlias } from "@/shared/constants/providers";
import { getModelsByProviderId, getModelKind } from "@/shared/constants/models";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";
import { pickDefaultKeyId, labelForMaskedKey, isRunBlocked, maskedKeyToken } from "@/lib/maskedKeyClient";
import { useOnDemandKey } from "@/shared/hooks/useOnDemandKey";
import { TTS_PROVIDER_CONFIG } from "@/shared/constants/ttsProviders";
import { translate } from "@/i18n/runtime";
import { getTtsVoicesForModel } from "open-sse/config/ttsModels.js";
import { GOOGLE_TTS_LANGUAGES } from "open-sse/config/googleTtsLanguages.js";
import { Row } from "./exampleShared";

const DEFAULT_TTS_RESPONSE_EXAMPLE = `// Audio will appear here after running.
// Example JSON response (response_format=json):
{
  "format": "mp3",
  "audio": "//NExAANaAIIAUAAANNNNNNNN..." // base64 encoded MP3
}`;

export function TtsExampleCard({ providerId }) {
  const providerAlias = getProviderAlias(providerId);
  const config = TTS_PROVIDER_CONFIG[providerId] || TTS_PROVIDER_CONFIG["edge-tts"];

  // Voice state
  const [selectedVoice, setSelectedVoice]     = useState(config.defaultVoiceId || "");
  const [selectedVoiceName, setSelectedVoiceName] = useState("");
  const [voiceId, setVoiceId]               = useState(config.defaultVoiceId || ""); // editable voice id (elevenlabs/config providers)
  // Voices shown below Voice row after language selected
  const [countryVoices, setCountryVoices]     = useState([]);
  const [selectedLang, setSelectedLang]       = useState("");
  const [selectedModel, setSelectedModel]     = useState(() => {
    const cfgModels = AI_PROVIDERS[providerId]?.ttsConfig?.models;
    if (cfgModels?.length) return cfgModels[0].id;
    if (config.hasModelSelector && config.modelKey) {
      const models = getModelsByProviderId(config.modelKey);
      return models?.[0]?.id || "";
    }
    return "";
  });

  // Form state
  const [input, setInput]               = useState("Hello, this is a text to speech test.");
  const [style, setStyle]               = useState(""); // style/voice instructions (e.g. MiMo voicedesign)
  const [maskedKeys, setMaskedKeys]   = useState([]);
  const [selectedKeyId, setSelectedKeyId] = useState("");
  const [keyError, setKeyError]       = useState("");
  const [keysLoading, setKeysLoading] = useState(true);
  const [keysError, setKeysError] = useState("");
  const [useTunnel, setUseTunnel]       = useState(false);
  const [localEndpoint, setLocalEndpoint]   = useState("");
  const [tunnelEndpoint, setTunnelEndpoint] = useState("");
  const [responseFormat, setResponseFormat] = useState("mp3"); // mp3 | json
  const [audioUrl, setAudioUrl]         = useState("");
  const [jsonResponse, setJsonResponse] = useState(null); // Store JSON response
  const [running, setRunning]           = useState(false);
  const [error, setError]               = useState("");
  const [latency, setLatency]           = useState(null);
  const { copied: copiedCurl, copy: copyCurl } = useCopyToClipboard();

  // Country picker modal state
  const [modalOpen, setModalOpen]           = useState(false);
  const [languages, setLanguages]           = useState([]);
  const [modalLoading, setModalLoading]     = useState(false);
  const [modalSearch, setModalSearch]       = useState("");
  const [modalError, setModalError]         = useState("");
  const [byLang, setByLang]                 = useState({});
  // Language hint (e.g. Gemini/MiMo): guides the spoken language without affecting voice selection
  const [languageHint, setLanguageHint]     = useState("");
  // Number of stored provider connections (shown when no dashboard API key)
  const [connectionCount, setConnectionCount] = useState(0);
  // Stored keys stay masked: nothing is revealed on mount or selection. The
  // raw key is fetched at Run/Copy click time, or shown after Reveal.
  const onDemand = useOnDemandKey();

  // API-key list load; Retry re-runs it after a failure (setState only in callbacks).
  const fetchKeys = useCallback(() => {
    return fetch("/api/keys")
      .then((r) => { if (!r.ok) throw new Error("Failed to load API keys"); return r.json(); })
      .then((d) => {
        const keys = d.keys || [];
        setMaskedKeys(keys);
        setKeysError("");
        setKeysLoading(false);
        const id = pickDefaultKeyId(keys);
        if (!id) return;
        setSelectedKeyId(id);
      })
      .catch((e) => { setKeysLoading(false); setKeysError(e.message || "Failed to load API keys"); setKeyError(e.message || "Failed to load API keys"); });
  }, []);
  const retryKeys = () => { setKeysLoading(true); setKeysError(""); setKeyError(""); fetchKeys(); };

  useEffect(() => {
    setLocalEndpoint(window.location.origin);
    fetchKeys();
    fetch("/api/providers?mode=full", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => { setConnectionCount((d.connections || []).filter((c) => c.provider === providerId && c.isActive !== false).length); })
      .catch(() => { setConnectionCount(0); });
    fetch("/api/tunnel/status")
      .then((r) => r.json())
      .then((d) => { if (d.publicUrl) setTunnelEndpoint(d.publicUrl); })
      .catch(() => { setTunnelEndpoint(""); });

    // Pre-select default voice based on provider config
    if (config.voiceSource === "hardcoded") {
      const defaultModel = config.hasModelSelector && config.modelKey
        ? (getModelsByProviderId(config.modelKey)?.[0]?.id || "")
        : "";
      // Use per-model voices if available, else flat list
      const voices = (config.voicesPerModel && defaultModel)
        ? (getTtsVoicesForModel(providerId, defaultModel) || [])
        : getModelsByProviderId(config.voiceKey || providerId).filter((m) => getModelKind(m) === "tts");
      if (voices.length) {
        if (config.hasBrowseButton) {
          // Google TTS: pre-select "en" (English) as default, show as single voice chip
          const defaultVoice = voices.find((v) => v.id === "en") || voices[0];
          setSelectedLang(defaultVoice.id);
          setSelectedVoice(defaultVoice.id);
          setSelectedVoiceName(defaultVoice.name);
          setCountryVoices([{ id: defaultVoice.id, name: defaultVoice.name }]);
        } else {
          // OpenAI/OpenRouter: set voice chips directly (no language picker)
          setCountryVoices(voices);
          setSelectedVoice(voices[0].id);
          setSelectedVoiceName(voices[0].name || voices[0].id);
        }
      }
    }
    // api-language (edge-tts, local-device, elevenlabs): NO default load, wait for user to pick language
    // config (nvidia, hyperbolic, deepgram, huggingface, cartesia, playht, coqui, tortoise, inworld, qwen):
    // use ttsConfig.models for model selector; voice is empty by default (backend uses provider default)
  }, [providerId, fetchKeys]);

  // Update voices when model changes (voicesPerModel providers)
  useEffect(() => {
    if (!config.voicesPerModel || !selectedModel) return;
    const voices = getTtsVoicesForModel(providerId, selectedModel) || [];
    setCountryVoices(voices);
    if (voices.length) {
      setSelectedVoice(voices[0].id);
      setSelectedVoiceName(voices[0].name || voices[0].id);
    } else {
      // Model has no preset voices (voicedesign/voiceclone) — drop stale voice
      setSelectedVoice("");
      setSelectedVoiceName("");
    }
  }, [selectedModel]);

  // Open modal — load language list
  const openModal = async () => {
    setModalOpen(true);
    setModalSearch("");
    setModalError("");
    if (languages.length) return; // already loaded
    setModalLoading(true);
    try {
      if (config.voiceSource === "hardcoded") {
        // Build languages/byLang from static providerModels data
        const voiceKey = config.voiceKey || providerId;
        const voices = getModelsByProviderId(voiceKey).filter((m) => getModelKind(m) === "tts");
        const byLangMap = {};
        for (const v of voices) {
          if (!byLangMap[v.id]) byLangMap[v.id] = { code: v.id, name: v.name, voices: [{ id: v.id, name: v.name }] };
        }
        setByLang(byLangMap);
        setLanguages(Object.values(byLangMap).sort((a, b) => a.name.localeCompare(b.name)));
      } else {
        // Use provider-specific apiEndpoint if available, else default to edge-tts voices API
        const url = config.apiEndpoint
          ? config.apiEndpoint
          : `/api/media-providers/tts/voices?provider=${providerId === "local-device" ? "local-device" : "edge-tts"}`;
        const r = await fetch(url);
        const d = await r.json();
        if (d.error) { setModalError(d.error); return; }
        setLanguages(d.languages || []);
        setByLang(d.byLang || {});
      }
    } catch (e) {
      setModalError(e.message);
    } finally {
      setModalLoading(false);
    }
  };

  // Click language → close modal → show voices below
  const handlePickLanguage = (lang) => {
    setModalOpen(false);
    setSelectedLang(lang.code);
    const voices = byLang[lang.code]?.voices || [];
    setCountryVoices(voices);
    // Auto-select first voice
    if (voices.length) {
      setSelectedVoice(voices[0].id);
      setSelectedVoiceName(voices[0].name);
      if (config.hasVoiceIdInput) setVoiceId(voices[0].id);
    }
  };

  const filteredLanguages = modalSearch
    ? languages.filter((c) =>
        c.name.toLowerCase().includes(modalSearch.toLowerCase()) ||
        c.code.toLowerCase().includes(modalSearch.toLowerCase())
      )
    : languages;

  const endpoint = useTunnel ? tunnelEndpoint : localEndpoint;
  // Explicit keyless mode: stored server-side connections satisfy auth without
  // a dashboard key, so settled-empty is usable in that mode only.
  const keyless = connectionCount > 0;
  // The reveal limiter never blocks Run (isRunBlocked ignores reveal state).
  const keyBlocked = isRunBlocked({ keys: maskedKeys, selectedId: selectedKeyId, loading: keysLoading, keysError }) || (maskedKeys.length === 0 && !keyless);
  const selectedKey = maskedKeys.find((k) => k.id === selectedKeyId);
  const revealedKey = onDemand.revealedFor(selectedKeyId);
  // Resolve the stored key at click time; keyless mode sends no Authorization.
  const withCredential = (action, label) => {
    if (!selectedKeyId) return keyless ? action("") : undefined;
    return onDemand.withKey(selectedKeyId, action, label);
  };
  // For ElevenLabs/config-driven: prefer manual voiceId (if any), else fall back to selectedVoice
  const activeVoiceId = config.hasVoiceIdInput ? (voiceId || selectedVoice) : selectedVoice;
  const modelFull = (() => {
    if (config.hasModelSelector && selectedModel && activeVoiceId) return `${providerAlias}/${selectedModel}/${activeVoiceId}`;
    if (config.hasModelSelector && selectedModel) return `${providerAlias}/${selectedModel}`;
    if (activeVoiceId) return `${providerAlias}/${activeVoiceId}`;
    return "";
  })();

  const ttsBody = (() => {
    const b = { model: modelFull, input };
    if (config.hasLanguageHint && languageHint) b.language = languageHint;
    if (config.hasStyleInput && style.trim()) b.style = style.trim();
    return b;
  })();
  const buildCurl = (token) => `curl -X POST ${endpoint}/v1/audio/speech${responseFormat === "json" ? "?response_format=json" : ""} \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer ${token}" \\
  -d '${JSON.stringify(ttsBody)}' \\
  ${responseFormat === "json" ? "" : "--output speech.mp3"}`;

  // Displayed text only ever carries the masked token.
  const curlSnippet = buildCurl(maskedKeyToken(selectedKey));

  const handleCopyCurl = () => withCredential((key) => copyCurl(buildCurl(key || "YOUR_KEY")), "copy");

  const handleRun = () => {
    if (!input.trim() || !modelFull) return undefined;
    return withCredential(runWithKey, "run");
  };

  const runWithKey = async (apiKey) => {
    setRunning(true);
    setError("");
    setAudioUrl("");
    setJsonResponse(null);
    const start = Date.now();
    try {
      const headers = { "Content-Type": "application/json" };
      if (apiKey) headers["Authorization"] = `Bearer ${apiKey}`;
      const url = `/api/v1/audio/speech${responseFormat === "json" ? "?response_format=json" : ""}`;
      const res = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify({ ...ttsBody, input: input.trim() }),
      });
      setLatency(Date.now() - start);
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setError(d?.error?.message || d?.error || `HTTP ${res.status}`);
        return;
      }
      
      if (responseFormat === "json") {
        const data = await res.json();
        setJsonResponse(data); // Store full JSON response
        const format = data.format || "mp3";
        const audioBlob = await fetch(`data:audio/${format};base64,${data.audio}`).then(r => r.blob());
        setAudioUrl(URL.createObjectURL(audioBlob));
      } else {
        const blob = await res.blob();
        setAudioUrl(URL.createObjectURL(blob));
      }
    } catch (e) {
      setError(e.message || "Network error");
    } finally {
      setRunning(false);
    }
  };

  return (
    <>
      <section className="media-panel" aria-label="Speech example">
        <header className="media-panel__header">
          <h2 className="media-panel__title">Example</h2>
        </header>
        <div className="media-panel__body">
          {/* Endpoint + API Key as read-only text */}
          <Row label="Endpoint">
            <div className="flex w-full min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
              <span className="media-field media-field--mono flex min-w-0 flex-1 items-center truncate">
                {endpoint}/v1/audio/speech
              </span>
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
          {/* API Key (masked; raw only on explicit Reveal or at Run/Copy time) */}
          <Row label="API Key">
            <div className="flex min-w-0 items-center gap-2">
              <span className="media-field media-field--mono flex min-w-0 flex-1 items-center truncate">
                {selectedKeyId
                  ? (revealedKey || labelForMaskedKey(selectedKey || { id: selectedKeyId }))
                  : (connectionCount > 0
                    ? <span className="text-[var(--text-muted)] italic">Using stored key(s) · {connectionCount} connection{connectionCount > 1 ? "s" : ""}</span>
                    : <span className="text-[var(--text-muted)] italic">No key configured</span>)}
              </span>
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
          </Row>
          {maskedKeys.length > 1 && (
            <Row label="Key">
              <select
                aria-label="Stored API key"
                value={selectedKeyId}
                onChange={(e) => {
                  onDemand.reset();
                  setSelectedKeyId(e.target.value);
                }}
                className="media-field media-field--mono"
              >
                {maskedKeys.map((k) => (
                  <option key={k.id} value={k.id}>{labelForMaskedKey(k)}</option>
                ))}
              </select>
            </Row>
          )}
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

          {/* Model selector — prefer PROVIDER_MODELS[kind=tts], else providerModels via modelKey */}
          {config.hasModelSelector && (config.modelKey || getModelsByProviderId(providerId).some(m => getModelKind(m) === "tts")) && (
            <Row label="Model">
              <select
                aria-label="Model"
                value={selectedModel}
                onChange={(e) => setSelectedModel(e.target.value)}
                className="media-field"
              >
                {(() => {
                  const ttsModels = getModelsByProviderId(providerId).filter(m => getModelKind(m) === "tts");
                  return (ttsModels.length ? ttsModels : getModelsByProviderId(config.modelKey) || []).map((m) => (
                    <option key={m.id} value={m.id}>{m.name || m.id}</option>
                  ));
                })()}
              </select>
            </Row>
          )}

          {/* Language hint dropdown (Gemini, Xiaomi MiMo) — sends body.language to guide pronunciation */}
          {config.hasLanguageHint && (
            <Row label="Language">
              <select
                aria-label="Language hint"
                value={languageHint}
                onChange={(e) => setLanguageHint(e.target.value)}
                className="media-field"
              >
                <option value="">Auto-detect</option>
                {(config.languageOptions || GOOGLE_TTS_LANGUAGES).map((l) =>
                  typeof l === "string"
                    ? <option key={l} value={l}>{l}</option>
                    : <option key={l.id} value={l.name}>{l.name}</option>
                )}
              </select>
            </Row>
          )}

          {/* Language row + Browse button (edge-tts, local-device, elevenlabs) */}
          {config.hasBrowseButton && (
            <Row label="Language">
              <div className="flex w-full min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
                <button
                  type="button"
                  onClick={openModal}
                  className="media-field media-field--mono flex min-w-0 flex-1 items-center truncate text-start"
                >
                  {selectedLang
                    ? <span className="text-[var(--text)]">{languages.find((l) => l.code === selectedLang)?.name || selectedLang}</span>
                    : <span className="text-[var(--text-muted)]">No language selected</span>}
                </button>
                <button
                  type="button"
                  onClick={openModal}
                  className="media-control w-full sm:w-auto sm:shrink-0"
                >
                  <Icon name="language" size={14} />
                  Select language
                </button>
              </div>
            </Row>
          )}

          {/* Voice chips — shown after language picked (edge-tts, local-device) or always (OpenAI/ElevenLabs/MiMo) */}
          {countryVoices.length > 0 && (
            <Row label="Voice">
              <div className="flex flex-wrap gap-2">
                {countryVoices.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    aria-pressed={selectedVoice === v.id}
                    onClick={() => {
                      setSelectedVoice(v.id);
                      setSelectedVoiceName(v.name);
                      if (config.hasVoiceIdInput) setVoiceId(v.id);
                    }}
                    className="media-chip"
                  >
                    {v.name}
                    {v.language ? ` · ${v.language}` : ""}
                    {v.gender ? ` · ${v.gender[0].toUpperCase()}` : ""}
                    {v.free_users_allowed === true && (
                      <span className="ms-1 inline-flex items-center rounded-[var(--radius-pill)] border border-[var(--success)] bg-[var(--success-pill-bg)] px-1.5 py-0.5 text-micro font-semibold text-[var(--success)]">Free</span>
                    )}
                    {v.free_users_allowed === false && (
                      <span className="ms-1 inline-flex items-center rounded-[var(--radius-pill)] border border-[var(--warning)] bg-[var(--warning-pill-bg)] px-1.5 py-0.5 text-micro font-semibold text-[var(--warning)]">Paid</span>
                    )}
                  </button>
                ))}
              </div>
            </Row>
          )}

          {/* Voice ID input (ElevenLabs) — manual entry or auto-fill from chip */}
          {config.hasVoiceIdInput && (
            <Row label="Voice ID">
              <div className="flex flex-col gap-1">
                <div className="relative">
                  <input
                    aria-label="Voice ID"
                    value={voiceId}
                    onChange={(e) => {
                      setVoiceId(e.target.value);
                      setSelectedVoice(e.target.value);
                    }}
                    placeholder="e.g. CwhRBWXzGAHq8TQ4Fs17"
                    className="media-field media-field--mono pe-12"
                  />
                  {voiceId && (
                    <button
                      type="button"
                      aria-label="Clear voice ID"
                      onClick={() => { setVoiceId(""); setSelectedVoice(""); }}
                      className="media-icon-btn absolute end-0 top-1/2 -translate-y-1/2"
                    >
                      <Icon name="close" size={14} />
                    </button>
                  )}
                </div>
              </div>
            </Row>
          )}

          {/* Google TTS: Language dropdown */}
          {config.hasLanguageDropdown && (
            <Row label="Language">
              <select
                aria-label="Language"
                value={selectedVoice}
                onChange={(e) => {
                  const m = getModelsByProviderId(providerId).filter((m) => getModelKind(m) === "tts").find((m) => m.id === e.target.value);
                  setSelectedVoice(e.target.value);
                  setSelectedVoiceName(m?.name || e.target.value);
                }}
                className="media-field"
              >
                {getModelsByProviderId(providerId).filter((m) => getModelKind(m) === "tts").map((m) => (
                  <option key={m.id} value={m.id}>{m.name || m.id}</option>
                ))}
              </select>
            </Row>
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

          {/* Style / voice instructions (Xiaomi MiMo) */}
          {config.hasStyleInput && (
            <Row label={translate("Style")}>
              <div className="relative">
                <textarea
                  aria-label={translate("Style")}
                  value={style}
                  onChange={(e) => setStyle(e.target.value)}
                  placeholder={translate("e.g. a warm, gentle voice, speaking slowly with a British accent")}
                  rows={2}
                  className="media-field pe-12 resize-none"
                />
                {style && (
                  <button
                    type="button"
                    aria-label={translate("Clear style")}
                    onClick={() => setStyle("")}
                    className="media-icon-btn absolute end-0 top-1/2 -translate-y-1/2"
                  >
                    <Icon name="close" size={14} />
                  </button>
                )}
              </div>
            </Row>
          )}

          {/* Output Format */}
          <Row label="Output Format">
            <select
              aria-label="Output format"
              value={responseFormat}
              onChange={(e) => setResponseFormat(e.target.value)}
              className="media-field"
            >
              <option value="mp3">MP3 (Binary)</option>
              <option value="json">JSON (Base64)</option>
            </select>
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
                  {running ? "Generating..." : "Run"}
                </button>
              </div>
            </div>
            <pre tabIndex={0} role="group" aria-label="Example request" className="code-surface media-code overflow-x-auto whitespace-pre-wrap break-all text-[var(--code-fg)]">{curlSnippet}</pre>
          </div>

          {error && <p role="alert" className="text-xs text-[var(--danger)] break-words">{error}</p>}

          {/* Audio player */}
          {audioUrl ? (
            <div className="flex flex-col gap-2">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <span className="text-micro font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                  Response {latency && <span className="font-normal normal-case data-text">{latency} ms</span>}
                </span>
                <a href={audioUrl} download="speech.mp3" className="media-control media-control--ghost w-full sm:w-auto">
                  <Icon name="download" size={14} />
                  Download
                </a>
              </div>
              <audio controls src={audioUrl} className="w-full" />
              
              {/* JSON Response (if format is json) */}
              {jsonResponse && (
                <div className="mt-3 flex flex-col gap-2">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <span className="text-micro font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">JSON Response</span>
                  </div>
                  <pre tabIndex={0} role="group" aria-label="JSON response" className="code-surface media-code overflow-x-auto whitespace-pre-wrap break-all text-[var(--code-fg)]">
                    {JSON.stringify({
                      format: jsonResponse.format,
                      audio: jsonResponse.audio ? `${jsonResponse.audio.substring(0, 100)}...` : ""
                    }, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-2">
            <span className="text-micro font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">Response</span>
            <pre tabIndex={0} role="group" aria-label="Example response" className="code-surface media-code overflow-x-auto whitespace-pre-wrap break-all text-[var(--code-muted)]">{DEFAULT_TTS_RESPONSE_EXAMPLE}</pre>
          </div>
          )}
        </div>
      </section>

      {/* Country Picker Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-[var(--z-modal)] flex items-end justify-center bg-[var(--overlay)] sm:items-center"
          onClick={() => setModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Select language"
            className="mx-4 flex max-h-[80vh] w-full max-w-md flex-col overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border-strong)] bg-[var(--surface-raised)] shadow-[var(--shadow-modal)] isolate"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex min-h-14 shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
              <h3 className="text-sm font-semibold text-[var(--text)]">Select Language</h3>
              <button type="button" aria-label="Close language picker" onClick={() => setModalOpen(false)} className="media-icon-btn">
                <Icon name="close" size={20} />
              </button>
            </div>

            {/* Search */}
            <div className="shrink-0 border-b border-[var(--border-subtle)] px-4 py-3">
              <input
                autoFocus
                aria-label="Search language"
                value={modalSearch}
                onChange={(e) => setModalSearch(e.target.value)}
                placeholder="Search language..."
                className="media-field"
              />
            </div>

            {/* Language list */}
            <div className="flex-1 overflow-y-auto p-2">
              {modalError && <p role="alert" className="px-2 py-1 text-xs text-[var(--danger)]">{modalError}</p>}
              {modalLoading ? (
                <p role="status" className="px-2 py-3 text-xs text-[var(--text-muted)]">Loading...</p>
              ) : (
                <div className="flex flex-col gap-0.5">
                  {filteredLanguages.map((c) => (
                    <button
                      key={c.code}
                      type="button"
                      onClick={() => handlePickLanguage(c)}
                      aria-pressed={selectedLang === c.code}
                      className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-[var(--radius-compact)] px-3 py-2 text-start transition-colors hover:bg-[var(--surface-hover)] ${
                        selectedLang === c.code ? "bg-[var(--accent-pill-bg)] text-[var(--accent)]" : "text-[var(--text)]"
                      }`}
                    >
                      <span className="text-sm">{c.name}</span>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="text-xs text-[var(--text-muted)]">{c.voices.length} voices</span>
                        {selectedLang === c.code && (
                          <Icon name="check" size={16} className="text-[var(--accent)]" />
                        )}
                      </div>
                    </button>
                  ))}
                  {filteredLanguages.length === 0 && (
                    <p className="px-2 py-3 text-xs text-[var(--text-muted)]">No languages found.</p>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
