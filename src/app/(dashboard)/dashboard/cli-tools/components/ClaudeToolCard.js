"use client";
/* eslint-disable react-hooks/immutability, react-hooks/set-state-in-effect */

import Icon from "@/shared/components/Icon";
import { useState, useEffect, useRef } from "react";
import { Card, Button, ModelSelectModal, ManualConfigModal, Tooltip } from "@/shared/components";
import Image from "next/image";
import BaseUrlSelect from "./BaseUrlSelect";
import { rememberEndpoint } from "./cliEndpointPresets";
import ApiKeySelect from "./ApiKeySelect";
import { useCliApiKey } from "./useCliApiKey";
import { matchKnownEndpoint } from "./cliEndpointMatch";
import { stripModelContextMarker } from "open-sse/utils/modelMarkers.js";

const CLOUD_URL = process.env.NEXT_PUBLIC_CLOUD_URL;

// Auto-compact window presets (CLAUDE_CODE_AUTO_COMPACT_WINDOW, valid 100K-1M).
// UI shows the round number; the value written is nudged down 2K to stay safely
// under the upstream hard cap.
const CONTEXT_OPTIONS = [
  { label: "Default", value: "" },
  { label: "200K", value: "198000" },
  { label: "300K", value: "298000" },
  { label: "500K", value: "498000" },
  { label: "700K", value: "698000" },
];

// Claude Code assumes a model's window is 200K unless the name carries the `[1m]`
// marker, which is why the 1M window only takes effect once the marker is applied.

export default function ClaudeToolCard({
  tool,
  isExpanded,
  onToggle,
  activeProviders,
  modelMappings,
  onModelMappingChange,
  baseUrl,
  hasActiveProviders,
  apiKeys,
  cloudEnabled,
  initialStatus,
  tunnelEnabled,
  tunnelPublicUrl,
  tailscaleEnabled,
  tailscaleUrl,
}) {
  const [claudeStatus, setClaudeStatus] = useState(initialStatus || null);
  const [checkingClaude, setCheckingClaude] = useState(false);
  const [applying, setApplying] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [message, setMessage] = useState(null);
  const [showInstallGuide, setShowInstallGuide] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [currentEditingAlias, setCurrentEditingAlias] = useState(null);
  // Key id only; the raw key is revealed inside Apply / manual-config Copy.
  const apiKey = useCliApiKey({ apiKeys });
  const [modelAliases, setModelAliases] = useState({});
  const [showManualConfigModal, setShowManualConfigModal] = useState(false);
  const [customBaseUrl, setCustomBaseUrl] = useState("");
  const [ccFilterNaming, setCcFilterNaming] = useState(false);
  const [exaMcpEnabled, setExaMcpEnabled] = useState(false);
  const [autoCompactWindow, setAutoCompactWindow] = useState("");
  // null = derive from what is on disk; a boolean records the user's toggle until Apply.
  const [oneMContextOverride, setOneMContextOverride] = useState(null);
  const hasInitializedModels = useRef(false);

  // Claude Code only string-matches the marker against the model name, so it applies to
  // any id — the user decides which models are worth declaring as 1M. Stripping first
  // keeps repeated toggles from stacking `[1m][1m]`.
  const withContextMarker = (value, enabled) => {
    const { model } = stripModelContextMarker(value);
    return enabled ? `${model}[1m]` : model;
  };

  // Rewrite the mappings in place on toggle, so the inputs show what will be written
  // without waiting for Apply.
  const handleOneMContextToggle = (enabled) => {
    setOneMContextOverride(enabled);
    tool.defaultModels.forEach((model) => {
      const current = modelMappings[model.alias];
      if (current) onModelMappingChange(model.alias, withContextMarker(current, enabled));
    });
  };

  // Derived from the file (any mapped model already carries the marker) unless the user
  // flipped the toggle this session. Avoids a setState-in-effect round trip.
  const oneMContext = oneMContextOverride ?? tool.defaultModels.some(
    (model) => claudeStatus?.settings?.env?.[model.envKey]?.endsWith("[1m]")
  );

  const currentBaseUrl = claudeStatus?.settings?.env?.ANTHROPIC_BASE_URL || "";

  const getConfigStatus = () => {
    if (!claudeStatus?.installed) return null;
    const currentUrl = claudeStatus.settings?.env?.ANTHROPIC_BASE_URL;
    if (!currentUrl) return "not_configured";
    if (matchKnownEndpoint(currentUrl, { tunnelPublicUrl, tailscaleUrl, cloudUrl: cloudEnabled ? CLOUD_URL : null })) return "configured";
    return "other";
  };

  const configStatus = getConfigStatus();

  useEffect(() => {
    if (initialStatus) {
      setClaudeStatus(initialStatus);
      setExaMcpEnabled(!!initialStatus.exaMcpEnabled);
    }
  }, [initialStatus]);

  useEffect(() => {
    const v = claudeStatus?.settings?.env?.CLAUDE_CODE_AUTO_COMPACT_WINDOW;
    setAutoCompactWindow(v || "");
  }, [claudeStatus?.settings?.env?.CLAUDE_CODE_AUTO_COMPACT_WINDOW]);


  useEffect(() => {
    if (isExpanded) {
      if (!claudeStatus) checkClaudeStatus();
      fetchModelAliases();
    }
  }, [isExpanded]);

  useEffect(() => {
    fetch("/api/settings").then(r => r.json()).then(data => {
      setCcFilterNaming(!!data.ccFilterNaming);
    }).catch(() => {});
  }, []);

  const handleCcFilterNamingToggle = async (e) => {
    const value = e.target.checked;
    setCcFilterNaming(value);
    await fetch("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ccFilterNaming: value }),
    }).catch(() => {});
  };

  const fetchModelAliases = async () => {
    try {
      const res = await fetch("/api/models/alias");
      const data = await res.json();
      if (res.ok) setModelAliases(data.aliases || {});
    } catch (error) {
      console.log("Error fetching model aliases:", error);
    }
  };

  useEffect(() => {
    if (claudeStatus?.installed && !hasInitializedModels.current) {
      hasInitializedModels.current = true;
      const env = claudeStatus.settings?.env || {};

      tool.defaultModels.forEach((model) => {
        if (model.envKey) {
          const value = env[model.envKey] || model.defaultValue || "";
          // Only sync initial values from file once
          if (value) {
            onModelMappingChange(model.alias, value);
          }
        }
      });
      // The token already in settings.json is not copied into the picker; with
      // no selection, Apply keeps it (see handleApplySettings).
    }
  }, [claudeStatus, apiKeys, tool.defaultModels, onModelMappingChange]);

  const checkClaudeStatus = async () => {
    setCheckingClaude(true);
    try {
      const res = await fetch("/api/cli-tools/claude-settings");
      const data = await res.json();
      setClaudeStatus(data);
      setExaMcpEnabled(!!data.exaMcpEnabled);
    } catch (error) {
      setClaudeStatus({ installed: false, error: error.message });
    } finally {
      setCheckingClaude(false);
    }
  };

  const getEffectiveBaseUrl = () => {
    const url = customBaseUrl || baseUrl;
    return url.endsWith("/v1") ? url : `${url}/v1`;
  };

  const getDisplayUrl = () => {
    const url = customBaseUrl || baseUrl;
    return url.endsWith("/v1") ? url : `${url}/v1`;
  };

  const handleApplySettings = async () => {
    setApplying(true);
    setMessage(null);
    try {
      const env = { ANTHROPIC_BASE_URL: getEffectiveBaseUrl() };

      // Selected key (revealed now). With no selection, a token already in
      // settings.json is kept (the route merges env, so it is simply not
      // sent); otherwise sk_krouter9 for localhost.
      const hasFileToken = !!claudeStatus?.settings?.env?.ANTHROPIC_AUTH_TOKEN;
      const resolved = await apiKey.resolve({
        fallback: hasFileToken ? null : (!cloudEnabled ? "sk_krouter9" : null),
        label: "apply",
        retry: handleApplySettings,
      });
      if (!resolved.ok) return;
      const keyToUse = resolved.key;

      if (keyToUse) {
        env.ANTHROPIC_AUTH_TOKEN = keyToUse;
      }

      tool.defaultModels.forEach((model) => {
        const targetModel = modelMappings[model.alias];
        if (targetModel && model.envKey) env[model.envKey] = targetModel;
      });
      if (autoCompactWindow) {
        env.CLAUDE_CODE_AUTO_COMPACT_WINDOW = autoCompactWindow;
      }
      const res = await fetch("/api/cli-tools/claude-settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ env, exaMcpEnabled, autoCompactWindow }),
      });
      const data = await res.json();
      if (res.ok) {
        // Remember the endpoint so it stays selectable next time
        rememberEndpoint(getEffectiveBaseUrl(), { tunnelPublicUrl, tailscaleUrl });
        setMessage({ type: "success", text: "Settings applied successfully!" });
        // Local copy keeps the masked token only, never the revealed key.
        const shownEnv = { ...env };
        if (keyToUse) shownEnv.ANTHROPIC_AUTH_TOKEN = apiKey.display(keyToUse);
        setClaudeStatus(prev => ({ ...prev, hasBackup: true, settings: { ...prev?.settings, env: shownEnv }, exaMcpEnabled }));
      } else {
        setMessage({ type: "error", text: data.error || "Failed to apply settings" });
      }
    } catch (error) {
      setMessage({ type: "error", text: error.message });
    } finally {
      setApplying(false);
    }
  };

  const handleResetSettings = async () => {
    setRestoring(true);
    setMessage(null);
    try {
      const res = await fetch("/api/cli-tools/claude-settings", { method: "DELETE" });
      const data = await res.json();
      if (res.ok) {
        setMessage({ type: "success", text: "Settings reset successfully!" });
        tool.defaultModels.forEach((model) => onModelMappingChange(model.alias, model.defaultValue || ""));
        apiKey.clear();
        setExaMcpEnabled(false);
        setAutoCompactWindow("");
        setOneMContextOverride(null);
      } else {
        setMessage({ type: "error", text: data.error || "Failed to reset settings" });
      }
    } catch (error) {
      setMessage({ type: "error", text: error.message });
    } finally {
      setRestoring(false);
    }
  };

  const openModelSelector = (alias) => {
    setCurrentEditingAlias(alias);
    setModalOpen(true);
  };

  const handleModelSelect = (model) => {
    if (currentEditingAlias) onModelMappingChange(currentEditingAlias, model.value);
  };

  // Generate settings.json content for manual copy
  const manualFallbackKey = !cloudEnabled ? "sk_krouter9" : "<API_KEY_FROM_DASHBOARD>";
  // Preview shows the masked token; Copy passes the revealed key.
  const getManualConfigs = (keyToUse = apiKey.display(manualFallbackKey)) => {
    const env = { ANTHROPIC_BASE_URL: getEffectiveBaseUrl(), ANTHROPIC_AUTH_TOKEN: keyToUse };
    tool.defaultModels.forEach((model) => {
      const targetModel = modelMappings[model.alias];
      if (targetModel && model.envKey) env[model.envKey] = targetModel;
    });
    if (autoCompactWindow) {
      env.CLAUDE_CODE_AUTO_COMPACT_WINDOW = autoCompactWindow;
    }

    return [
      {
        filename: "~/.claude/settings.json",
        content: JSON.stringify({ hasCompletedOnboarding: true, env }, null, 2),
      },
    ];
  };

  return (
    <Card padding="xs" className="overflow-hidden">
      <div className="flex items-start justify-between gap-3 hover:cursor-pointer sm:items-center" onClick={onToggle}>
        <div className="flex min-w-0 items-center gap-3">
          <div className="size-8 flex items-center justify-center shrink-0">
            <Image src="/providers/claude.png" alt={tool.name} width={32} height={32} className="size-8 object-contain rounded-[var(--radius-control)]" sizes="32px" onError={(e) => { e.target.style.display = "none"; }} loading="lazy" decoding="async" />
          </div>
          <div className="min-w-0">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <h3 className="font-medium text-sm">{tool.name}</h3>
              {configStatus === "configured" && <span className="px-1.5 py-0.5 text-micro font-medium rounded-[var(--radius-pill)] border border-[var(--success)] bg-[var(--success-pill-bg)] text-[var(--success)]">Connected</span>}
              {configStatus === "not_configured" && <span className="px-1.5 py-0.5 text-micro font-medium rounded-[var(--radius-pill)] border border-[var(--warning)] bg-[var(--warning-pill-bg)] text-[var(--warning)]">Not configured</span>}
              {configStatus === "other" && <span className="px-1.5 py-0.5 text-micro font-medium rounded-[var(--radius-pill)] border border-[var(--info)] bg-[var(--info-pill-bg)] text-[var(--info)]">Other</span>}
            </div>
            <p className="text-xs text-[var(--text-muted)] truncate">{tool.description}</p>
          </div>
        </div>
        <Icon name="expand_more" className={`text-[var(--text-muted)] text-[20px] transition-transform ${isExpanded ? "rotate-180" : ""}`} />
      </div>

      {isExpanded && (
        <div className="mt-4 pt-4 border-t border-[var(--border)] flex flex-col gap-4">
          {checkingClaude && (
            <div className="flex items-center gap-2 text-[var(--text-muted)]">
              <Icon name="progress_activity" className="animate-spin" />
              <span>Checking Claude CLI...</span>
            </div>
          )}

          {!checkingClaude && claudeStatus && !claudeStatus.installed && (
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-3 p-4 bg-[var(--warning-wash)] border border-[var(--warning)] rounded-[var(--radius-control)]">
                <div className="flex items-start gap-3">
                  <Icon name="warning" className="text-[var(--warning)]" />
                  <div className="flex-1">
                    <p className="font-medium text-[var(--warning)] dark:text-[var(--warning)]">Claude CLI not detected locally</p>
                    <p className="text-sm text-[var(--text-muted)]">Manual configuration is still available if krouter9 is deployed on a remote server.</p>
                  </div>
                </div>
                <div className="flex items-center gap-2 pl-9">
                  <Button variant="secondary" size="sm" onClick={() => setShowManualConfigModal(true)} className="border-[var(--warning)] bg-[var(--warning-pill-bg)] text-[var(--warning)] hover:bg-[var(--warning-wash)]">
                    <Icon name="content_copy" className="text-[18px] mr-1" />
                    Manual Config
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => setShowInstallGuide(!showInstallGuide)}>
                    <Icon name={showInstallGuide ? "expand_less" : "help"} className="text-[18px] mr-1" />
                    {showInstallGuide ? "Hide" : "How to Install"}
                  </Button>
                </div>
              </div>
              {showInstallGuide && (
                <div className="p-4 bg-[var(--surface)] border border-[var(--border)] rounded-[var(--radius-control)]">
                  <h4 className="font-medium mb-3">Installation Guide</h4>
                  <div className="space-y-3 text-sm">
                    <div>
                      <p className="text-[var(--text-muted)] mb-1">macOS / Linux / Windows:</p>
                      <code className="block px-3 py-2 bg-[var(--surface-muted)] dark:bg-[var(--surface-muted)] rounded-[var(--radius-control)] font-mono text-xs">npm install -g @anthropic-ai/claude-code</code>
                    </div>
                    <p className="text-[var(--text-muted)]">After installation, run <code className="px-1 bg-[var(--surface-muted)] dark:bg-[var(--surface-muted)] rounded-[var(--radius-control)]">claude</code> to verify.</p>
                  </div>
                </div>
              )}
            </div>
          )}

          {!checkingClaude && claudeStatus?.installed && (
            <>
              <div className="flex flex-col gap-2">
                {/* Endpoint (selector) */}
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[8rem_auto_1fr] sm:items-center sm:gap-2">
                  <span className="text-xs font-semibold text-[var(--text)] sm:text-right sm:text-sm">Select Endpoint</span>
                  <Icon name="arrow_forward" className="hidden text-[var(--text-muted)] text-[14px] sm:inline" />
                  <BaseUrlSelect
                    value={customBaseUrl || getDisplayUrl()}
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
                {claudeStatus?.settings?.env?.ANTHROPIC_BASE_URL && (
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[8rem_auto_1fr_auto] sm:items-center sm:gap-2">
                    <span className="text-xs font-semibold text-[var(--text)] sm:text-right sm:text-sm">Current</span>
                    <Icon name="arrow_forward" className="hidden text-[var(--text-muted)] text-[14px] sm:inline" />
                    <span className="min-w-0 truncate rounded-[var(--radius-control)] bg-[var(--surface-muted)] px-2 py-2 text-xs text-[var(--text-muted)] sm:py-1.5">
                      {claudeStatus.settings.env.ANTHROPIC_BASE_URL}
                    </span>
                  </div>
                )}

                {/* API Key */}
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[8rem_auto_1fr_auto] sm:items-center sm:gap-2">
                  <span className="text-xs font-semibold text-[var(--text)] sm:text-right sm:text-sm">API Key</span>
                  <Icon name="arrow_forward" className="hidden text-[var(--text-muted)] text-[14px] sm:inline" />
                  <ApiKeySelect {...apiKey.selectProps} apiKeys={apiKeys} cloudEnabled={cloudEnabled} />
                </div>

                {/* Model Mappings */}
                {tool.defaultModels.map((model) => (
                  <div key={model.alias} className="grid grid-cols-1 gap-1.5 sm:grid-cols-[8rem_auto_1fr] sm:items-center sm:gap-2">
                    <span className="text-xs font-semibold text-[var(--text)] sm:text-right sm:text-sm">{model.name}</span>
                    <Icon name="arrow_forward" className="hidden text-[var(--text-muted)] text-[14px] sm:inline" />
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="relative flex-1 min-w-0">
                        <input
                          type="text"
                          value={modelMappings[model.alias] || ""}
                          onChange={(e) => onModelMappingChange(model.alias, e.target.value)}
                          placeholder="provider/model-id"
                          className="w-full min-w-0 pl-2 pr-7 py-2 bg-[var(--surface)] rounded-[var(--radius-control)] border border-[var(--border-strong)] text-xs focus:border-[var(--accent)] sm:py-1.5"
                        />
                        {modelMappings[model.alias] && (
                          <button
                            onClick={() => onModelMappingChange(model.alias, "")}
                            className="hit-target absolute right-1 top-1/2 -translate-y-1/2 inline-flex size-6 items-center justify-center p-0.5 text-[var(--text-muted)] hover:text-[var(--danger)] rounded-[var(--radius-control)] transition-colors"
                            title="Clear"
                          >
                            <Icon name="close" className="text-[14px]" />
                          </button>
                        )}
                      </div>
                      <button
                        onClick={() => openModelSelector(model.alias)}
                        disabled={!hasActiveProviders}
                        className={`rounded-[var(--radius-control)] border px-2.5 py-2 text-xs transition-colors sm:py-1.5 whitespace-nowrap shrink-0 ${
                          hasActiveProviders
                            ? "bg-[var(--surface)] border-[var(--border)] text-[var(--text)] hover:border-[var(--accent)] cursor-pointer"
                            : "opacity-50 cursor-not-allowed border-[var(--border)]"
                        }`}
                      >
                        Select
                      </button>
                    </div>
                  </div>
                ))}

                {/* Auto-compact window */}
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[8rem_auto_1fr] sm:items-center sm:gap-2">
                  <span className="text-xs font-semibold text-[var(--text)] sm:text-right sm:text-sm">Auto-compact</span>
                  <Icon name="arrow_forward" className="hidden text-[var(--text-muted)] text-[14px] sm:inline" />
                  <select aria-label="Auto-compact window" value={autoCompactWindow} onChange={(e) => setAutoCompactWindow(e.target.value)} className="w-full min-w-0 px-2 py-2 bg-[var(--surface)] rounded-[var(--radius-control)] border border-[var(--border-strong)] text-xs focus:border-[var(--accent)] sm:py-1.5">
                    {CONTEXT_OPTIONS.map((opt) => (
                      <option key={opt.label} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                </div>

                {/* 1M context */}
                <div className="flex flex-wrap items-center justify-between gap-1.5 sm:grid sm:grid-cols-[8rem_auto_1fr] sm:items-center sm:gap-2">
                  <span className="text-xs font-semibold text-[var(--text)] sm:text-right sm:text-sm">1M context</span>
                  <Icon name="arrow_forward" className="hidden text-[var(--text-muted)] text-[14px] sm:inline" />
                  <label className="flex min-h-11 items-center gap-1.5 cursor-pointer select-none">
                    <input type="checkbox" checked={oneMContext} onChange={(e) => handleOneMContextToggle(e.target.checked)} className="size-4 accent-[var(--accent)] cursor-pointer shrink-0" />
                    <span className="text-xs text-[var(--text-muted)]">Append [1m] to the model name</span>
                    <Tooltip text="Claude Code otherwise assumes a 200K window, which clamps the auto-compact window above. Applied to every mapped model. Only enable it for models that really accept 1M.">
                      <span className="material-symbols-outlined text-[var(--text-muted)] text-[14px] cursor-help">info</span>
                    </Tooltip>
                  </label>
                </div>

                {/* CC Filter Naming */}
                <div className="flex flex-wrap items-center justify-between gap-1.5 sm:grid sm:grid-cols-[8rem_auto_1fr] sm:items-center sm:gap-2">
                  <span className="text-xs font-semibold text-[var(--text)] sm:text-right sm:text-sm">Filter naming</span>
                  <Icon name="arrow_forward" className="hidden text-[var(--text-muted)] text-[14px] sm:inline" />
                  <label className="flex min-h-11 items-center gap-1.5 cursor-pointer select-none">
                    <input type="checkbox" checked={ccFilterNaming} onChange={handleCcFilterNamingToggle} className="size-4 accent-[var(--accent)] cursor-pointer shrink-0" />
                    <span className="text-xs text-[var(--text-muted)]">Filter naming requests</span>
                    <Tooltip text="Intercepts Claude Code's topic-naming requests and returns a fake response locally, saving API tokens.">
                      <Icon name="info" className="text-[var(--text-muted)] text-[14px] cursor-help" />
                    </Tooltip>
                  </label>
                </div>

                {/* Exa MCP — ~/.claude.json mcpServers (not settings.json) */}
                <div className="flex flex-wrap items-center justify-between gap-1.5 sm:grid sm:grid-cols-[8rem_auto_1fr] sm:items-center sm:gap-2">
                  <span className="text-xs font-semibold text-[var(--text)] sm:text-right sm:text-sm">Web Search</span>
                  <Icon name="arrow_forward" className="hidden text-[var(--text-muted)] text-[14px] sm:inline" />
                  <label className="flex min-h-11 items-center gap-1.5 cursor-pointer select-none">
                    <input type="checkbox" checked={exaMcpEnabled} onChange={(e) => setExaMcpEnabled(e.target.checked)} className="size-4 accent-[var(--accent)] cursor-pointer shrink-0" />
                    <span className="text-xs text-[var(--text-muted)]">Exa MCP</span>
                    <Tooltip text="Injects Exa MCP into ~/.claude.json so non-Claude models gain web search. Restart Claude Code after Apply.">
                      <Icon name="info" className="text-[var(--text-muted)] text-[14px] cursor-help" />
                    </Tooltip>
                  </label>
                </div>
              </div>

              {message && (
                <div className={`flex items-center gap-2 px-2 py-1.5 rounded-[var(--radius-control)] text-xs ${message.type === "success" ? "bg-[var(--success-wash)] text-[var(--success)]" : "bg-[var(--danger-wash)] text-[var(--danger)]"}`}>
                  <Icon name={message.type === "success" ? "check_circle" : "error"} className="text-[14px]" />
                  <span>{message.text}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <Button variant="primary" size="sm" onClick={handleApplySettings} disabled={!hasActiveProviders} loading={applying}>
                  <Icon name="save" className="text-[14px] mr-1" />Apply
                </Button>
                <Button variant="outline" size="sm" onClick={handleResetSettings} disabled={!claudeStatus?.hasKRouter9} loading={restoring}>
                  <Icon name="restore" className="text-[14px] mr-1" />Reset
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setShowManualConfigModal(true)}>
                  <Icon name="content_copy" className="text-[14px] mr-1" />Manual Config
                </Button>
              </div>
            </>
          )}
        </div>
      )}

      {modalOpen && (
        <ModelSelectModal isOpen={modalOpen} onClose={() => setModalOpen(false)} onSelect={handleModelSelect} selectedModel={currentEditingAlias ? modelMappings[currentEditingAlias] : null} activeProviders={activeProviders} modelAliases={modelAliases} title={`Select model for ${currentEditingAlias}`} />
      )}

      <ManualConfigModal
        isOpen={showManualConfigModal}
        onClose={() => setShowManualConfigModal(false)}
        title="Claude CLI - Manual Configuration"
        configs={getManualConfigs()}
        resolveCopyContent={async (index) => {
          const resolved = await apiKey.resolve({ fallback: manualFallbackKey, label: "copy" });
          return resolved.ok ? getManualConfigs(resolved.key)[index]?.content : null;
        }}
      />
    </Card>
  );
}
