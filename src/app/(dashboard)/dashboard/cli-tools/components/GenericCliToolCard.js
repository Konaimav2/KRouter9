"use client";

import { useState, useEffect } from "react";
import { Card, Button, ModelSelectModal, ManualConfigModal } from "@/shared/components";
import Image from "next/image";
import BaseUrlSelect from "./BaseUrlSelect";
import { rememberEndpoint } from "./cliEndpointPresets";
import ApiKeySelect from "./ApiKeySelect";
import { useCliApiKey } from "./useCliApiKey";
import { matchKnownEndpoint } from "./cliEndpointMatch";
import { buildModelGroups, collectModelValues, LIVE_CATALOG_PROVIDERS } from "@/shared/utils/selectableModels";

const PROVIDER_KEY = "krouter9";

const PI_CONTEXT_WINDOWS = [200000, 400000, 600000, 1000000];
const PI_MAX_TOKENS = [16000, 32000, 64000, 128000];
const PI_DEFAULT_CAPS = { contextWindow: 200000, maxTokens: 64000 };
const PI_CAP_LIMITS = { contextWindow: 2000000, maxTokens: 200000 };
const formatTokens = (n) =>
  n >= 1000000 ? `${+(n / 1000000).toFixed(2)}M` : `${Math.round(n / 1000)}k`;

const sanitizeCap = (v, fallback, max) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 && n <= max ? n : fallback;
};

const capOptions = (values, current) =>
  values.includes(current) ? values : [...values, current].sort((a, b) => a - b);

const readPiModels = (cfg) => {
  const list = cfg?.providers?.[PROVIDER_KEY]?.models;
  if (!Array.isArray(list) || list.length === 0) return null;
  const caps = {};
  const ids = list.map((m) => {
    const id = typeof m === "string" ? m : m.id;
    if (typeof m !== "string") {
      caps[id] = {
        contextWindow: sanitizeCap(m.contextWindow, PI_DEFAULT_CAPS.contextWindow, PI_CAP_LIMITS.contextWindow),
        maxTokens: sanitizeCap(m.maxTokens, PI_DEFAULT_CAPS.maxTokens, PI_CAP_LIMITS.maxTokens),
      };
    }
    return id;
  });
  return { ids, caps };
};

export default function GenericCliToolCard({
  tool,
  isExpanded,
  onToggle,
  baseUrl,
  apiKeys,
  activeProviders = [],
  cloudEnabled,
  initialStatus,
  tunnelEnabled,
  tunnelPublicUrl,
  tailscaleEnabled,
  tailscaleUrl,
}) {
  const [status, setStatus] = useState(() => initialStatus || null);
  const [checking, setChecking] = useState(false);
  const [applying, setApplying] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [message, setMessage] = useState(null);
  const [showInstallGuide, setShowInstallGuide] = useState(false);
  // Key id only; the raw key is revealed inside Apply / Copy handlers.
  const apiKey = useCliApiKey({ apiKeys });
  const [selectedModel, setSelectedModel] = useState(() => {
    const cfg = initialStatus?.config;
    return cfg?.model || cfg?.openai?.model || cfg?.providers?.[PROVIDER_KEY]?.models?.[0]?.id || "";
  });
  const initialPi = readPiModels(initialStatus?.config);
  const [selectedModels, setSelectedModels] = useState(() => initialPi?.ids || []);
  const [modelCaps, setModelCaps] = useState(() => initialPi?.caps || {});
  const [addingAll, setAddingAll] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [showManualConfigModal, setShowManualConfigModal] = useState(false);
  const [customBaseUrl, setCustomBaseUrl] = useState("");

  const endpointUrl = `/api/cli-tools/${tool.id}-settings`;

  useEffect(() => {
    let active = true;
    if (isExpanded && !initialStatus) {
      fetch(endpointUrl)
        .then((res) => res.json())
        .then((data) => {
          if (active) {
            setStatus(data);
            const cfg = data?.config;
            if (tool.id === "pi") {
              const pi = readPiModels(cfg);
              if (pi) {
                setSelectedModels(pi.ids);
                setModelCaps(pi.caps);
              }
            } else {
              const mod = cfg?.model || cfg?.openai?.model || cfg?.providers?.[PROVIDER_KEY]?.models?.[0]?.id;
              if (mod) setSelectedModel((prev) => prev || mod);
            }
          }
        })
        .catch((error) => {
          if (active) setStatus({ installed: false, error: error.message });
        });
    }
    return () => {
      active = false;
    };
  }, [isExpanded, initialStatus, endpointUrl, tool.id]);

  const checkStatus = async () => {
    setChecking(true);
    try {
      const res = await fetch(endpointUrl);
      const data = await res.json();
      setStatus(data);
      const cfg = data?.config;
      if (tool.id === "pi") {
        const pi = readPiModels(cfg);
        if (pi) {
          setSelectedModels(pi.ids);
          setModelCaps(pi.caps);
        }
      } else {
        const mod = cfg?.model || cfg?.openai?.model || cfg?.providers?.[PROVIDER_KEY]?.models?.[0]?.id;
        if (mod && !selectedModel) setSelectedModel(mod);
      }
    } catch (error) {
      setStatus({ installed: false, error: error.message });
    } finally {
      setChecking(false);
    }
  };

  const getEffectiveBaseUrl = () => {
    const url = customBaseUrl || `${baseUrl}/v1`;
    return url.endsWith("/v1") ? url : `${url}/v1`;
  };

  const getCurrentBaseUrl = () => {
    if (!status?.config) return "";
    const cfg = status.config;
    if (typeof cfg.baseUrl === "string") return cfg.baseUrl;
    if (typeof cfg.openai?.base_url === "string") return cfg.openai.base_url;
    if (typeof cfg.providers?.[PROVIDER_KEY]?.base_url === "string") return cfg.providers[PROVIDER_KEY].base_url;
    if (typeof cfg.providers?.[PROVIDER_KEY]?.baseUrl === "string") return cfg.providers[PROVIDER_KEY].baseUrl;
    return "";
  };

  const currentBaseUrl = getCurrentBaseUrl();

  const getConfigStatus = () => {
    if (!status?.installed) return null;
    if (!status.hasKRouter9) return "not_configured";
    if (currentBaseUrl && matchKnownEndpoint(currentBaseUrl, { tunnelPublicUrl, tailscaleUrl })) {
      return "configured";
    }
    return "configured";
  };

  const configStatus = getConfigStatus();

  const handleApply = async () => {
    setApplying(true);
    setMessage(null);
    try {
      const resolved = await apiKey.resolve({
        fallback: !cloudEnabled ? "sk_krouter9" : null,
        label: "apply",
        retry: handleApply,
      });
      if (!resolved.ok) return;
      const keyToUse = resolved.key;

      const payload = {
        baseUrl: getEffectiveBaseUrl(),
        apiKey: keyToUse,
      };

      if (tool.id === "pi") {
        payload.models = (selectedModels.length > 0 ? selectedModels : ["provider/model-id"]).map((id) => ({
          id,
          name: id,
          ...PI_DEFAULT_CAPS,
          ...modelCaps[id],
        }));
      } else {
        payload.model = selectedModel;
      }

      const res = await fetch(endpointUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok) {
        rememberEndpoint(getEffectiveBaseUrl(), { tunnelPublicUrl, tailscaleUrl });
        setMessage({ type: "success", text: data.message || "Settings applied successfully!" });
        await checkStatus();
      } else {
        setMessage({ type: "error", text: data.error?.message || "Failed to apply settings." });
      }
    } catch (error) {
      setMessage({ type: "error", text: error.message });
    } finally {
      setApplying(false);
    }
  };

  const handleRestore = async () => {
    setRestoring(true);
    setMessage(null);
    try {
      const res = await fetch(endpointUrl, { method: "DELETE" });
      const data = await res.json();
      if (res.ok) {
        setMessage({ type: "success", text: data.message || "Settings removed successfully." });
        await checkStatus();
      } else {
        setMessage({ type: "error", text: data.error?.message || "Failed to reset settings." });
      }
    } catch (error) {
      setMessage({ type: "error", text: error.message });
    } finally {
      setRestoring(false);
    }
  };

  const handleSelectModel = (model) => {
    if (tool.id === "pi") {
      if (!selectedModels.includes(model.value)) {
        setSelectedModels((prev) => [...prev, model.value]);
        setModelCaps((prev) => ({ ...prev, [model.value]: { ...PI_DEFAULT_CAPS, ...prev[model.value] } }));
      }
    } else {
      setSelectedModel(model.value);
    }
    setModalOpen(false);
  };

  // Resolve every model a user can currently route to, using the same rules as the
  // model picker (shared builder). Walking the static registry alone missed
  // anything the picker knows from other sources: no-auth free providers never own
  // a connection row (OpenCode Free), models registered through /api/models/custom
  // live outside PROVIDER_MODELS, user aliases and live per-account catalogs are
  // runtime data, and disabled models must not be re-added.
  const loadActiveModelValues = async () => {
    const readJson = async (url) => {
      try {
        const res = await fetch(url, { cache: "no-store" });
        return res.ok ? await res.json() : null;
      } catch {
        return null;
      }
    };

    const [providersData, aliasData, customData, disabledData] = await Promise.all([
      readJson("/api/providers"),
      readJson("/api/models/alias"),
      readJson("/api/models/custom"),
      readJson("/api/models/disabled"),
    ]);

    const allConnections = providersData?.connections ?? activeProviders ?? [];
    const connections = allConnections.filter((conn) => conn && conn.isActive !== false);

    // Live per-account catalogs (cursor/cline/clinepass/zed/claude/commandcode) are not in the registry.
    const liveModels = {};
    await Promise.all(
      LIVE_CATALOG_PROVIDERS.map(async (providerId) => {
        const connectionIds = connections.filter((conn) => conn.provider === providerId).map((conn) => conn.id);
        if (connectionIds.length === 0) return;
        const lists = await Promise.all(connectionIds.map((id) => readJson(`/api/providers/${id}/models`)));
        liveModels[providerId] = lists.flatMap((data) => (Array.isArray(data?.models) ? data.models : []));
      })
    );

    return collectModelValues(
      buildModelGroups({
        connections,
        allConnections,
        modelAliases: aliasData?.aliases || {},
        customModels: customData?.models || [],
        disabledModels: disabledData?.disabled || {},
        liveModels,
      })
    );
  };

  const handleAddAllActiveModels = async () => {
    setAddingAll(true);
    setMessage(null);
    try {
      const allModels = await loadActiveModelValues();
      if (allModels.length === 0) {
        setMessage({ type: "error", text: "No active models found to add." });
        return;
      }
      setSelectedModels((prev) => Array.from(new Set([...prev, ...allModels])));
      setModelCaps((prev) => {
        const next = { ...prev };
        allModels.forEach((id) => { next[id] ||= { ...PI_DEFAULT_CAPS }; });
        return next;
      });
    } catch (error) {
      setMessage({ type: "error", text: error.message });
    } finally {
      setAddingAll(false);
    }
  };

  const handleRemoveModel = (modelToRemove) => {
    setSelectedModels((prev) => prev.filter((m) => m !== modelToRemove));
    setModelCaps((prev) => {
      const next = { ...prev };
      delete next[modelToRemove];
      return next;
    });
  };

  const setModelCap = (modelId, key, value) => {
    setModelCaps((prev) => ({
      ...prev,
      [modelId]: {
        ...PI_DEFAULT_CAPS,
        ...prev[modelId],
        [key]: sanitizeCap(value, PI_DEFAULT_CAPS[key], PI_CAP_LIMITS[key]),
      },
    }));
  };

  const getInstallCommand = () => {
    switch (tool.id) {
      case "pi":
        return "curl -fsSL https://pi.dev/install.sh | sh  # or: npm install -g --ignore-scripts @earendil-works/pi-coding-agent";
      case "omp":
        return "npm install -g oh-my-pi";
      case "crush":
        return "brew install charmbracelet/tap/crush  # or go install github.com/charmbracelet/crush@latest";
      case "forge":
        return "cargo install forgecode";
      case "smelt":
        return "cargo install smelt";
      case "codewhale":
        return "cargo install codewhale";
      default:
        return `npm install -g ${tool.id}`;
    }
  };

  const manualFallbackKey = !cloudEnabled ? "sk_krouter9" : "<API_KEY_FROM_DASHBOARD>";

  const getManualConfigContent = (keyToUse = apiKey.display(manualFallbackKey)) => {
    const effectiveUrl = getEffectiveBaseUrl();
    const key = keyToUse;
    const mod = selectedModel || "provider/model-id";

    switch (tool.id) {
      case "pi": {
        const modelsList = selectedModels.length > 0 ? selectedModels : [mod];
        return [
          {
            filename: "~/.pi/agent/models.json",
            content: JSON.stringify(
              {
                providers: {
                  [PROVIDER_KEY]: {
                    baseUrl: effectiveUrl,
                    apiKey: key,
                    api: "openai-completions",
                    models: modelsList.map((id) => ({
                      id,
                      name: id,
                      ...PI_DEFAULT_CAPS,
                      ...modelCaps[id],
                    })),
                  },
                },
              },
              null,
              2
            ),
          },
        ];
      }
      case "omp":
        return [
          {
            filename: "~/.omp/agent/models.yml",
            content: `providers:\n  ${PROVIDER_KEY}:\n    baseUrl: ${effectiveUrl}\n    apiKey: ${key}\n    api: openai-completions\n    authHeader: true\n    disableStrictTools: true\n    discovery:\n      type: proxy`,
          },
        ];
      case "crush":
        return [
          {
            filename: "~/.config/crush/crush.json",
            content: JSON.stringify(
              {
                providers: {
                  [PROVIDER_KEY]: {
                    type: "openai-compat",
                    base_url: effectiveUrl,
                    api_key: key,
                    models: [{ id: mod, name: mod, context_window: 128000 }],
                  },
                },
              },
              null,
              2
            ),
          },
        ];
      case "forge":
        return [
          {
            filename: "~/.forge/config.toml",
            content: `# Forge config (managed by KRouter9)\n\n[openai]\napi_key = "${key}"\nbase_url = "${effectiveUrl}"\nmodel = "${mod}"`,
          },
        ];
      case "smelt":
        return [
          {
            filename: "~/.smelt/config.json",
            content: JSON.stringify({ baseUrl: effectiveUrl, apiKey: key, model: mod, _managedBy: PROVIDER_KEY }, null, 2),
          },
        ];
      case "codewhale":
        return [
          {
            filename: "~/.codewhale/config.toml",
            content: `# CodeWhale config (managed by KRouter9)\n\n[openai]\nbase_url = "${effectiveUrl}"\napi_key = "${key}"\nmodel = "${mod}"`,
          },
        ];
      default:
        return [];
    }
  };

  return (
    <Card padding="xs" className="overflow-hidden">
      {/* Header clickable */}
      <div className="flex items-start justify-between gap-3 hover:cursor-pointer sm:items-center" onClick={onToggle}>
        <div className="flex min-w-0 items-center gap-3">
          <div className="size-8 flex items-center justify-center shrink-0">
            {tool.image ? (
              <Image
                src={tool.image}
                alt={tool.name}
                width={32}
                height={32}
                className="size-8 object-contain rounded-[var(--radius-control)]"
                sizes="32px"
                onError={(e) => { e.target.style.display = "none"; }}
                loading="lazy"
                decoding="async"
              />
            ) : tool.icon ? (
              <span className="material-symbols-outlined text-[28px] text-[var(--accent)]">
                {tool.icon}
              </span>
            ) : (
              <span className="material-symbols-outlined text-[28px] text-[var(--accent)]">terminal</span>
            )}
          </div>
          <div className="min-w-0">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <h3 className="font-medium text-sm">{tool.name}</h3>
              {configStatus === "configured" && (
                <span className="px-1.5 py-0.5 text-micro font-medium rounded-[var(--radius-pill)] border border-[var(--success)] bg-[var(--success-pill-bg)] text-[var(--success)]">
                  Connected
                </span>
              )}
              {configStatus === "not_configured" && (
                <span className="px-1.5 py-0.5 text-micro font-medium rounded-[var(--radius-pill)] border border-[var(--warning)] bg-[var(--warning-pill-bg)] text-[var(--warning)]">
                  Not configured
                </span>
              )}
              {configStatus === "other" && (
                <span className="px-1.5 py-0.5 text-micro font-medium rounded-[var(--radius-pill)] border border-[var(--info)] bg-[var(--info-pill-bg)] text-[var(--info)]">
                  Other
                </span>
              )}
            </div>
            <p className="text-xs text-[var(--text-muted)] truncate">{tool.description}</p>
          </div>
        </div>
        <span className={`material-symbols-outlined text-[var(--text-muted)] text-[20px] transition-transform ${isExpanded ? "rotate-180" : ""}`}>
          expand_more
        </span>
      </div>

      {isExpanded && (
        <div className="mt-4 pt-4 border-t border-[var(--border)] flex flex-col gap-4">
          {checking && (
            <div className="flex items-center gap-2 text-[var(--text-muted)]">
              <span className="material-symbols-outlined animate-spin">progress_activity</span>
              <span>Checking {tool.name}...</span>
            </div>
          )}

          {!checking && status && !status.installed && (
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-3 p-4 bg-[var(--warning-wash)] border border-[var(--warning)] rounded-[var(--radius-control)]">
                <div className="flex items-start gap-3">
                  <span className="material-symbols-outlined text-[var(--warning)]">warning</span>
                  <div className="flex-1">
                    <p className="font-medium text-[var(--warning)] dark:text-[var(--warning)]">{tool.name} not detected locally</p>
                    <p className="text-sm text-[var(--text-muted)]">Manual configuration is still available if KRouter9 is deployed on a remote server.</p>
                  </div>
                </div>
                <div className="flex items-center gap-2 pl-9">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setShowManualConfigModal(true)}
                    className="border-[var(--warning)] bg-[var(--warning-pill-bg)] text-[var(--warning)] hover:bg-[var(--warning-wash)]"
                  >
                    <span className="material-symbols-outlined text-[18px] mr-1">content_copy</span>
                    Manual Config
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => setShowInstallGuide(!showInstallGuide)}>
                    <span className="material-symbols-outlined text-[18px] mr-1">{showInstallGuide ? "expand_less" : "help"}</span>
                    {showInstallGuide ? "Hide" : "How to Install"}
                  </Button>
                </div>
              </div>
              {showInstallGuide && (
                <div className="p-4 bg-[var(--surface)] border border-[var(--border)] rounded-[var(--radius-control)]">
                  <h4 className="font-medium mb-3">Installation Guide</h4>
                  <div className="space-y-3 text-sm">
                    <div>
                      <p className="text-[var(--text-muted)] mb-1">Install command:</p>
                      <code className="block px-3 py-2 bg-[var(--surface-muted)] dark:bg-[var(--surface-muted)] rounded-[var(--radius-control)] font-mono text-xs">{getInstallCommand()}</code>
                    </div>
                    {tool.docsUrl && (
                      <p className="text-xs text-[var(--text-muted)]">
                        Docs: <a href={tool.docsUrl} target="_blank" rel="noreferrer" className="text-[var(--accent)] hover:underline">{tool.docsUrl}</a>
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {!checking && status?.installed && (
            <>
              <div className="flex flex-col gap-2">
                {/* Endpoint (selector) */}
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[8rem_auto_1fr] sm:items-center sm:gap-2">
                  <span className="text-xs font-semibold text-[var(--text)] sm:text-right sm:text-sm">Select Endpoint</span>
                  <span className="material-symbols-outlined hidden text-[var(--text-muted)] text-[14px] sm:inline">arrow_forward</span>
                  <BaseUrlSelect
                    value={customBaseUrl || getEffectiveBaseUrl()}
                    onChange={setCustomBaseUrl}
                    requiresExternalUrl={tool.requiresExternalUrl}
                    tunnelEnabled={tunnelEnabled}
                    tunnelPublicUrl={tunnelPublicUrl}
                    tailscaleEnabled={tailscaleEnabled}
                    tailscaleUrl={tailscaleUrl}
                    currentUrl={currentBaseUrl}
                  />
                </div>

                {/* Current configured */}
                {currentBaseUrl ? (
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[8rem_auto_1fr_auto] sm:items-center sm:gap-2">
                    <span className="text-xs font-semibold text-[var(--text)] sm:text-right sm:text-sm">Current</span>
                    <span className="material-symbols-outlined hidden text-[var(--text-muted)] text-[14px] sm:inline">arrow_forward</span>
                    <span className="min-w-0 truncate rounded-[var(--radius-control)] bg-[var(--surface-muted)] px-2 py-2 text-xs text-[var(--text-muted)] sm:py-1.5">
                      {currentBaseUrl}
                    </span>
                  </div>
                ) : null}

                {/* API Key */}
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[8rem_auto_1fr_auto] sm:items-center sm:gap-2">
                  <span className="text-xs font-semibold text-[var(--text)] sm:text-right sm:text-sm">API Key</span>
                  <span className="material-symbols-outlined hidden text-[var(--text-muted)] text-[14px] sm:inline">arrow_forward</span>
                  <ApiKeySelect {...apiKey.selectProps} apiKeys={apiKeys} cloudEnabled={cloudEnabled} />
                </div>

                {/* Models selector cho Pi (multi-models) */}
                {tool.id === "pi" && (
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[8rem_auto_1fr] sm:items-start sm:gap-2">
                    <span className="text-xs font-semibold text-[var(--text)] sm:text-right sm:text-sm mt-1">Models</span>
                    <span className="material-symbols-outlined hidden text-[var(--text-muted)] text-[14px] sm:inline mt-1.5">arrow_forward</span>
                    <div className="flex-1 flex flex-col gap-2">
                      <div className="flex flex-wrap gap-1.5 min-h-[36px] p-2 bg-[var(--surface)] rounded-[var(--radius-control)] border border-[var(--border)]">
                        {selectedModels.length === 0 ? (
                          <span className="text-xs text-[var(--text-muted)] italic">No models selected. Add models to use in Pi.</span>
                        ) : (
                          selectedModels.map((modelId) => {
                            const caps = { ...PI_DEFAULT_CAPS, ...modelCaps[modelId] };
                            return (
                              <div
                                key={modelId}
                                className="flex w-full flex-wrap items-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-1 text-xs text-[var(--text)]"
                              >
                                <span className="min-w-0 flex-1 basis-40 truncate">{modelId}</span>
                                <select
                                  value={caps.contextWindow}
                                  onChange={(e) => setModelCap(modelId, "contextWindow", e.target.value)}
                                  aria-label={`Context window for ${modelId}`}
                                  title="Context window"
                                  className="shrink-0 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-1 py-0.5 text-[11px] focus:border-[var(--accent)]"
                                >
                                  {capOptions(PI_CONTEXT_WINDOWS, caps.contextWindow).map((n) => (
                                    <option key={n} value={n}>{formatTokens(n)} ctx</option>
                                  ))}
                                </select>
                                <select
                                  value={caps.maxTokens}
                                  onChange={(e) => setModelCap(modelId, "maxTokens", e.target.value)}
                                  aria-label={`Max output tokens for ${modelId}`}
                                  title="Max output tokens"
                                  className="rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-1 py-0.5 text-[11px] focus:border-[var(--accent)]"
                                >
                                  {capOptions(PI_MAX_TOKENS, caps.maxTokens).map((n) => (
                                    <option key={n} value={n}>{formatTokens(n)} out</option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  aria-label={`Remove ${modelId}`}
                                  onClick={() => handleRemoveModel(modelId)}
                                  className="hit-target text-[var(--text-muted)] hover:text-[var(--danger)] rounded-[var(--radius-control)] p-0.5"
                                >
                                  <span className="material-symbols-outlined text-[12px]">close</span>
                                </button>
                              </div>
                            );
                          })
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => setModalOpen(true)}
                          disabled={!activeProviders?.length}
                        >
                          <span className="material-symbols-outlined text-[14px] mr-1">add</span>
                          Add Model
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={handleAddAllActiveModels}
                          disabled={addingAll}
                          className="text-xs text-[var(--accent)] hover:text-[var(--accent-hover)]"
                        >
                          {addingAll ? "Adding..." : "+ Add All Active Models"}
                        </Button>
                        {selectedModels.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setSelectedModels([])}
                            className="text-xs text-[var(--text-muted)] hover:text-[var(--danger)] ml-auto"
                          >
                            Clear all
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Model (1 model cho các tool khác, trừ omp) */}
                {tool.id !== "omp" && tool.id !== "pi" && (
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[8rem_auto_1fr_auto] sm:items-center sm:gap-2">
                    <span className="text-xs font-semibold text-[var(--text)] sm:text-right sm:text-sm">Model</span>
                    <span className="material-symbols-outlined hidden text-[var(--text-muted)] text-[14px] sm:inline">arrow_forward</span>
                    <div className="relative w-full min-w-0">
                      <input
                        type="text"
                        value={selectedModel}
                        onChange={(e) => setSelectedModel(e.target.value)}
                        placeholder="provider/model-id"
                        className="w-full min-w-0 pl-2 pr-7 py-2 bg-[var(--surface)] rounded-[var(--radius-control)] border border-[var(--border-strong)] text-xs focus:border-[var(--accent)] sm:py-1.5"
                      />
                      {selectedModel && (
                        <button
                          type="button"
                          aria-label="Clear model"
                          onClick={() => setSelectedModel("")}
                          className="hit-target absolute right-1 top-1/2 -translate-y-1/2 inline-flex size-6 items-center justify-center p-0.5 text-[var(--text-muted)] hover:text-[var(--danger)] rounded-[var(--radius-control)] transition-colors"
                          title="Clear"
                        >
                          <span className="material-symbols-outlined text-[14px]">close</span>
                        </button>
                      )}
                    </div>
                    <button
                      onClick={() => setModalOpen(true)}
                      disabled={!activeProviders?.length}
                      className={`w-full sm:w-auto rounded-[var(--radius-control)] border px-2 py-2 text-xs transition-colors sm:py-1.5 whitespace-nowrap sm:shrink-0 ${
                        activeProviders?.length
                          ? "bg-[var(--surface)] border-[var(--border)] text-[var(--text)] hover:border-[var(--accent)] cursor-pointer"
                          : "opacity-50 cursor-not-allowed border-[var(--border)]"
                      }`}
                    >
                      Select Model
                    </button>
                  </div>
                )}
              </div>

              {/* Messages */}
              {message && (
                <div
                  className={`p-3 rounded-[var(--radius-control)] text-sm ${
                    message.type === "success"
                      ? "border border-[var(--success)] bg-[var(--success-wash)] text-[var(--success)]"
                      : "border border-[var(--danger)] bg-[var(--danger-wash)] text-[var(--danger)]"
                  }`}
                >
                  {message.text}
                </div>
              )}

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <div className="flex items-center gap-2">
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={handleApply}
                    disabled={applying || checking}
                  >
                    {applying ? "Applying..." : "Apply Settings"}
                  </Button>
                  {status?.hasKRouter9 && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleRestore}
                      disabled={restoring || checking}
                      className="text-[var(--danger)] hover:text-[var(--danger)] hover:border-[var(--danger)]"
                    >
                      {restoring ? "Removing..." : "Remove from Tool"}
                    </Button>
                  )}
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setShowManualConfigModal(true)}
                >
                  <span className="material-symbols-outlined text-[18px] mr-1">code</span>
                  Manual Config
                </Button>
              </div>
            </>
          )}
        </div>
      )}

      <ModelSelectModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        onSelect={handleSelectModel}
        activeProviders={activeProviders}
      />

      <ManualConfigModal
        isOpen={showManualConfigModal}
        onClose={() => setShowManualConfigModal(false)}
        title={`${tool.name} Configuration`}
        configs={getManualConfigContent()}
        resolveCopyContent={async (index) => {
          const resolved = await apiKey.resolve({ fallback: manualFallbackKey, label: "copy" });
          return resolved.ok ? getManualConfigContent(resolved.key)[index]?.content : null;
        }}
      />
    </Card>
  );
}
