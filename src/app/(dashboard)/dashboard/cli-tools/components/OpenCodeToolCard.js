"use client";
/* eslint-disable react-hooks/immutability, react-hooks/set-state-in-effect */

import Icon from "@/shared/components/Icon";
import { useState, useEffect, useRef } from "react";
import { Card, Button, ModelSelectModal, ManualConfigModal } from "@/shared/components";
import Image from "next/image";
import BaseUrlSelect from "./BaseUrlSelect";
import { rememberEndpoint } from "./cliEndpointPresets";
import ApiKeySelect from "./ApiKeySelect";
import { useCliApiKey } from "./useCliApiKey";
import { matchKnownEndpoint } from "./cliEndpointMatch";

export default function OpenCodeToolCard({ tool, isExpanded, onToggle, baseUrl, apiKeys, activeProviders, cloudEnabled, initialStatus, tunnelEnabled, tunnelPublicUrl, tailscaleEnabled, tailscaleUrl }) {
  const [status, setStatus] = useState(initialStatus || null);
  const [checking, setChecking] = useState(false);
  const [applying, setApplying] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [message, setMessage] = useState(null);
  const [showInstallGuide, setShowInstallGuide] = useState(false);
  // Key id only; the raw key is revealed inside Apply / Copy handlers.
  const apiKey = useCliApiKey({ apiKeys });
  const [selectedModel, setSelectedModel] = useState("");
  const [subagentModel, setSubagentModel] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [subagentModalOpen, setSubagentModalOpen] = useState(false);
  const [modelAliases, setModelAliases] = useState({});
  const [showManualConfigModal, setShowManualConfigModal] = useState(false);
  const [customBaseUrl, setCustomBaseUrl] = useState("");
  const [selectedModels, setSelectedModels] = useState([]);
  const [activeModel, setActiveModel] = useState("");
  const selectedModelsRef = useRef([]);

  useEffect(() => {
    selectedModelsRef.current = selectedModels;
  }, [selectedModels]);


  useEffect(() => {
    if (initialStatus) setStatus(initialStatus);
  }, [initialStatus]);

  useEffect(() => {
    if (isExpanded) {
      if (!status) checkStatus();
      fetchModelAliases();
    }
  }, [isExpanded]);

  // Sync models from existing config
  useEffect(() => {
    if (status?.opencode?.models) {
      setSelectedModels(status.opencode.models);
    }
    if (status?.opencode?.activeModel) {
      setActiveModel(status.opencode.activeModel);
    }

    // Parse subagent settings from agent.explorer if exists
    if (status?.config?.agent?.explorer?.model?.startsWith("krouter9/")) {
      setSubagentModel(status.config.agent.explorer.model.replace("krouter9/", ""));
    }
  }, [status]);

  const fetchModelAliases = async () => {
    try {
      const res = await fetch("/api/models/alias");
      const data = await res.json();
      if (res.ok) setModelAliases(data.aliases || {});
    } catch (error) {
      console.log("Error fetching model aliases:", error);
    }
  };

  const saveModels = async (models) => {
    try {
      const resolved = await apiKey.resolve({ fallback: !cloudEnabled ? "sk_krouter9" : null, label: "apply", retry: () => saveModels(models) });
      if (!resolved.ok) return;
      const keyToUse = resolved.key;
      const validActiveModel = models.includes(activeModel) ? activeModel : (models[0] || "");
      await fetch("/api/cli-tools/opencode-settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          baseUrl: getEffectiveBaseUrl(),
          apiKey: keyToUse,
          models,
          activeModel: validActiveModel,
          subagentModel,
        }),
      });
    } catch (error) {
      console.log("Error saving models:", error);
    }
  };

  const currentBaseUrl = status?.config?.provider?.["krouter9"]?.options?.baseURL || "";

  const getConfigStatus = () => {
    if (!status?.installed) return null;
    if (!status.config) return "not_configured";
    if (!status.hasKRouter9) return "not_configured";
    const url = status.config?.provider?.["krouter9"]?.options?.baseURL || "";
    return matchKnownEndpoint(url, { tunnelPublicUrl, tailscaleUrl }) ? "configured" : "other";
  };

  const configStatus = getConfigStatus();

  const getEffectiveBaseUrl = () => {
    const url = customBaseUrl || baseUrl;
    return url.endsWith("/v1") ? url : `${url}/v1`;
  };

  const getDisplayUrl = () => customBaseUrl || `${baseUrl}/v1`;

  const checkStatus = async () => {
    setChecking(true);
    try {
      const res = await fetch("/api/cli-tools/opencode-settings");
      const data = await res.json();
      setStatus(data);
    } catch (error) {
      setStatus({ installed: false, error: error.message });
    } finally {
      setChecking(false);
    }
  };

  const handleApply = async () => {
    setApplying(true);
    setMessage(null);
    try {
      const resolved = await apiKey.resolve({ fallback: !cloudEnabled ? "sk_krouter9" : null, label: "apply", retry: handleApply });
      if (!resolved.ok) return;
      const keyToUse = resolved.key;

      const res = await fetch("/api/cli-tools/opencode-settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          baseUrl: getEffectiveBaseUrl(),
          apiKey: keyToUse,
          models: selectedModels,
          activeModel: activeModel === "" ? "" : (activeModel || selectedModels[0]),
          subagentModel: subagentModel
        }),
      });
      const data = await res.json();
      if (res.ok) {
        // Remember the endpoint so it stays selectable next time
        rememberEndpoint(getEffectiveBaseUrl(), { tunnelPublicUrl, tailscaleUrl });
        setMessage({ type: "success", text: "Settings applied successfully!" });
        checkStatus();
      } else {
        setMessage({ type: "error", text: data.error || "Failed to apply settings" });
      }
    } catch (error) {
      setMessage({ type: "error", text: error.message });
    } finally {
      setApplying(false);
    }
  };

  const handleReset = async () => {
    setRestoring(true);
    setMessage(null);
    try {
      const res = await fetch("/api/cli-tools/opencode-settings", { method: "DELETE" });
      const data = await res.json();
      if (res.ok) {
        setMessage({ type: "success", text: "Settings reset successfully!" });
        setSelectedModel("");
        setSubagentModel("");
        setSelectedModels([]);
        setActiveModel("");
        checkStatus();
      } else {
        setMessage({ type: "error", text: data.error || "Failed to reset settings" });
      }
    } catch (error) {
      setMessage({ type: "error", text: error.message });
    } finally {
      setRestoring(false);
    }
  };

  const manualFallbackKey = (!cloudEnabled ? "sk_krouter9" : "<API_KEY_FROM_DASHBOARD>");
  // Preview shows the masked token; Copy passes the revealed key.
  const getManualConfigs = (keyToUse = apiKey.display(manualFallbackKey)) => {

    const modelsToShow = selectedModels.length > 0 ? selectedModels : ["provider/model-id"];
    const activeModelToShow = activeModel || selectedModels[0] || modelsToShow[0];
    const effectiveSubagentModel = subagentModel || activeModelToShow;

    const modelsObj = {};
    modelsToShow.forEach(m => {
      modelsObj[m] = { name: m, modalities: { input: ["text", "image"], output: ["text"] } };
    });

    return [{
      filename: "~/.config/opencode/opencode.json",
      content: JSON.stringify({
        provider: {
          "krouter9": {
            npm: "@ai-sdk/openai-compatible",
            options: { baseURL: getEffectiveBaseUrl(), apiKey: keyToUse },
            models: modelsObj,
          },
        },
        model: `krouter9/${activeModelToShow}`,
        agent: {
          explorer: {
            description: "Fast explorer subagent for codebase exploration",
            mode: "subagent",
            model: `krouter9/${effectiveSubagentModel}`
          }
        }
      }, null, 2),
    }];
  };

  return (
    <Card padding="xs" className="overflow-hidden">
      <div className="flex items-start justify-between gap-3 hover:cursor-pointer sm:items-center" onClick={onToggle}>
        <div className="flex min-w-0 items-center gap-3">
          <div className="size-8 flex items-center justify-center shrink-0">
            <Image src="/providers/opencode.png" alt={tool.name} width={32} height={32} className="size-8 object-contain rounded-[var(--radius-control)]" sizes="32px" onError={(e) => { e.target.style.display = "none"; }} loading="lazy" decoding="async" />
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
          {checking && (
            <div className="flex items-center gap-2 text-[var(--text-muted)]">
              <Icon name="progress_activity" className="animate-spin" />
              <span>Checking OpenCode CLI...</span>
            </div>
          )}

          {!checking && status && !status.installed && (
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-3 p-4 bg-[var(--warning-wash)] border border-[var(--warning)] rounded-[var(--radius-control)]">
                <div className="flex items-start gap-3">
                  <Icon name="warning" className="text-[var(--warning)]" />
                  <div className="flex-1">
                    <p className="font-medium text-[var(--warning)] dark:text-[var(--warning)]">OpenCode CLI not detected locally</p>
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
                      <p className="text-[var(--text-muted)] mb-1">macOS / Linux:</p>
                      <code className="block px-3 py-2 bg-[var(--surface-muted)] dark:bg-[var(--surface-muted)] rounded-[var(--radius-control)] font-mono text-xs">npm install -g opencode-ai</code>
                    </div>
                    <p className="text-[var(--text-muted)]">After installation, run <code className="px-1 bg-[var(--surface-muted)] dark:bg-[var(--surface-muted)] rounded-[var(--radius-control)]">opencode</code> to verify.</p>
                  </div>
                </div>
              )}
            </div>
          )}

          {!checking && status?.installed && (
            <>
              <div className="flex flex-col gap-2">
                {/* Current base URL */}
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
                {status?.config?.provider?.["krouter9"]?.options?.baseURL && (
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[8rem_auto_1fr_auto] sm:items-center sm:gap-2">
                    <span className="text-xs font-semibold text-[var(--text)] sm:text-right sm:text-sm">Current</span>
                    <Icon name="arrow_forward" className="hidden text-[var(--text-muted)] text-[14px] sm:inline" />
                    <span className="min-w-0 truncate rounded-[var(--radius-control)] bg-[var(--surface-muted)] px-2 py-2 text-xs text-[var(--text-muted)] sm:py-1.5">
                      {status.config.provider["krouter9"].options.baseURL}
                    </span>
                  </div>
                )}

                {/* API Key */}
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[8rem_auto_1fr_auto] sm:items-center sm:gap-2">
                  <span className="text-xs font-semibold text-[var(--text)] sm:text-right sm:text-sm">API Key</span>
                  <Icon name="arrow_forward" className="hidden text-[var(--text-muted)] text-[14px] sm:inline" />
                  <ApiKeySelect {...apiKey.selectProps} apiKeys={apiKeys} cloudEnabled={cloudEnabled} />
                </div>

                {/* Models */}
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[8rem_auto_1fr] sm:items-start sm:gap-2">
                  <span className="w-32 shrink-0 text-sm font-semibold text-[var(--text)] text-right pt-1">Models</span>
                  <Icon name="arrow_forward" className="text-[var(--text-muted)] text-[14px] mt-1.5" />
                  <div className="flex-1 flex flex-col gap-2">
                    <div className="flex flex-wrap gap-1.5 min-h-[28px] px-2 py-1.5 bg-[var(--surface)] rounded-[var(--radius-control)] border border-[var(--border)]">
                      {selectedModels.length === 0 ? (
                        <span className="text-xs text-[var(--text-muted)]">No models selected</span>
                      ) : (
                        selectedModels.map((model) => (
                          <span
                            key={model}
                            onClick={async () => {
                              if (model === activeModel) {
                                try {
                                  const res = await fetch("/api/cli-tools/opencode-settings", {
                                    method: "PATCH",
                                    headers: { "Content-Type": "application/json" },
                                    body: JSON.stringify({ clearActiveModel: true }),
                                  });
                                  if (res.ok) {
                                    setActiveModel("");
                                    checkStatus();
                                  }
                                } catch (error) {
                                  console.log("Error clearing active model:", error);
                                }
                              } else {
                                setActiveModel(model);
                              }
                            }}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-[var(--radius-control)] text-xs cursor-pointer transition-colors ${
                              model === activeModel
                                ? "bg-[var(--accent-wash)] text-[var(--accent)] border border-[var(--accent)]"
                                : "bg-[var(--surface-muted)] dark:bg-[var(--surface-muted)] text-[var(--text-muted)] border border-transparent hover:border-[var(--border)]"
                            }`}
                            title={model === activeModel ? "Click to clear active model" : "Click to set as active"}
                          >
                            {model === activeModel && <Icon name="star" className="text-micro" />}
                            {model}
                            <button
                              onClick={async (e) => {
                                e.stopPropagation();
                                try {
                                  const res = await fetch(`/api/cli-tools/opencode-settings?model=${encodeURIComponent(model)}`, { method: "DELETE" });
                                  if (res.ok) {
                                    const newModels = selectedModels.filter((m) => m !== model);
                                    setSelectedModels(newModels);
                                    if (activeModel === model) {
                                      setActiveModel("");
                                    }
                                    checkStatus();
                                  }
                                } catch (error) {
                                  console.log("Error removing model:", error);
                                }
                              }}
                              aria-label={`Remove ${model}`}
                              className="ml-0.5 hover:text-[var(--danger)]"
                            >
                              <Icon name="close" className="text-[12px]" />
                            </button>
                          </span>
                        ))
                      )}
                    </div>
                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[8rem_auto_1fr_auto] sm:items-center sm:gap-2">
                      <button onClick={() => setModalOpen(true)} disabled={!activeProviders?.length} className={`px-2 py-1 rounded-[var(--radius-control)] border text-xs transition-colors ${activeProviders?.length ? "bg-[var(--surface)] border-[var(--border)] text-[var(--text)] hover:border-[var(--accent)] cursor-pointer" : "opacity-50 cursor-not-allowed border-[var(--border)]"}`}>Add Model</button>
                      <span className="text-xs text-[var(--text-muted)]">
                        {selectedModels.length > 0 && activeModel ? (
                          <>Active: <span className="text-[var(--accent)]">{activeModel}</span></>
                        ) : selectedModels.length > 0 ? (
                          <span className="text-[var(--warning)]">Click a model to set/clear active</span>
                        ) : (
                          "Select models to add"
                        )}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Subagent Model */}
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[8rem_auto_1fr_auto] sm:items-center sm:gap-2">
                  <span className="text-xs font-semibold text-[var(--text)] sm:text-right sm:text-sm">Subagent Model</span>
                  <Icon name="arrow_forward" className="hidden text-[var(--text-muted)] text-[14px] sm:inline" />
                  <input
                    type="text"
                    value={subagentModel}
                    onChange={(e) => setSubagentModel(e.target.value)}
                    placeholder={selectedModel || "provider/model-id (defaults to main model)"}
                    className="w-full min-w-0 px-2 py-2 bg-[var(--surface)] rounded-[var(--radius-control)] border border-[var(--border-strong)] text-xs focus:border-[var(--accent)] sm:py-1.5"
                  />
                  <button
                    onClick={() => setSubagentModalOpen(true)}
                    disabled={!activeProviders?.length}
                    className={`w-full sm:w-auto rounded-[var(--radius-control)] border px-2 py-2 text-xs transition-colors sm:py-1.5 whitespace-nowrap sm:shrink-0 ${activeProviders?.length ? "bg-[var(--surface)] border-[var(--border)] text-[var(--text)] hover:border-[var(--accent)] cursor-pointer" : "opacity-50 cursor-not-allowed border-[var(--border)]"}`}
                  >
                    Select Model
                  </button>
                  {subagentModel && (
                    <button
                      onClick={() => setSubagentModel("")}
                      type="button"
                      aria-label="Clear subagent model"
                      className="hit-target p-1 text-[var(--text-muted)] hover:text-[var(--danger)] rounded-[var(--radius-control)] transition-colors"
                      title="Clear (will use main model)"
                    >
                      <Icon name="close" className="text-[14px]" />
                    </button>
                  )}
                </div>
              </div>

              {message && (
                <div className={`flex items-center gap-2 px-2 py-1.5 rounded-[var(--radius-control)] text-xs ${message.type === "success" ? "bg-[var(--success-wash)] text-[var(--success)]" : "bg-[var(--danger-wash)] text-[var(--danger)]"}`}>
                  <Icon name={message.type === "success" ? "check_circle" : "error"} className="text-[14px]" />
                  <span>{message.text}</span>
                </div>
              )}

              <div className="grid grid-cols-1 gap-2 sm:flex sm:items-center">
                <Button variant="primary" size="sm" onClick={handleApply} disabled={selectedModels.length === 0} loading={applying}>
                  <Icon name="save" className="text-[14px] mr-1" />Apply
                </Button>
                <Button variant="outline" size="sm" onClick={handleReset} disabled={!status.hasKRouter9} loading={restoring}>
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
        <ModelSelectModal
          isOpen={modalOpen}
          onClose={() => {
            setModalOpen(false);
            saveModels(selectedModelsRef.current);
          }}
          onSelect={(model) => {
            if (!selectedModels.includes(model.value)) {
              setSelectedModels([...selectedModels, model.value]);
              if (!activeModel) setActiveModel(model.value);
            }
          }}
          onDeselect={(model) => {
            const remaining = selectedModels.filter(m => m !== model.value);
            setSelectedModels(remaining);
            if (activeModel === model.value) {
              setActiveModel(remaining[0] || "");
            }
          }}
          onSelectBatch={(items) => {
            const vals = items.map((m) => m?.value || m?.name || m).filter(Boolean);
            setSelectedModels((prev) => [...new Set([...prev, ...vals])]);
            if (!activeModel && vals[0]) setActiveModel(vals[0]);
          }}
          onDeselectBatch={(items) => {
            const vals = new Set(items.map((m) => m?.value || m?.name || m).filter(Boolean));
            const remaining = selectedModels.filter(m => !vals.has(m));
            setSelectedModels(remaining);
            if (activeModel && vals.has(activeModel)) {
              setActiveModel(remaining[0] || "");
            }
          }}
          selectedModel={null}
          activeProviders={activeProviders}
          modelAliases={modelAliases}
          addedModelValues={selectedModels}
          closeOnSelect={false}
          title="Add Model for OpenCode"
        />
      )}

      {subagentModalOpen && (
        <ModelSelectModal
          isOpen={subagentModalOpen}
          onClose={() => setSubagentModalOpen(false)}
          onSelect={(model) => { setSubagentModel(model.value); setSubagentModalOpen(false); }}
          selectedModel={subagentModel}
          activeProviders={activeProviders}
          modelAliases={modelAliases}
          title="Select Subagent Model for OpenCode"
        />
      )}

      <ManualConfigModal
        isOpen={showManualConfigModal}
        onClose={() => setShowManualConfigModal(false)}
        title="OpenCode - Manual Configuration"
        configs={getManualConfigs()}
        resolveCopyContent={async (index) => {
          const resolved = await apiKey.resolve({ fallback: manualFallbackKey, label: "copy" });
          return resolved.ok ? getManualConfigs(resolved.key)[index]?.content : null;
        }}
      />
    </Card>
  );
}
