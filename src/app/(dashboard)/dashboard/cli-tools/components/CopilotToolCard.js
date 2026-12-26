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

export default function CopilotToolCard({ tool, isExpanded, onToggle, baseUrl, apiKeys, activeProviders, cloudEnabled, initialStatus, tunnelEnabled, tunnelPublicUrl, tailscaleEnabled, tailscaleUrl }) {
  const [status, setStatus] = useState(initialStatus || null);
  const [checking, setChecking] = useState(false);
  const [applying, setApplying] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [message, setMessage] = useState(null);
  // Key id only; the raw key is revealed inside Apply / Copy handlers.
  const apiKey = useCliApiKey({ apiKeys });
  const [customBaseUrl, setCustomBaseUrl] = useState("");
  const [modelAliases, setModelAliases] = useState({});
  const [showManualConfigModal, setShowManualConfigModal] = useState(false);
  const [selectedModels, setSelectedModels] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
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

  // Pre-fill from existing config
  useEffect(() => {
    if (status?.config && Array.isArray(status.config) && selectedModels.length === 0) {
      const entry = status.config.find((e) => e.name === "KRouter9");
      if (entry?.models?.length > 0) {
        setSelectedModels(entry.models.map((m) => m.id));
      }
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
      await fetch("/api/cli-tools/copilot-settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ baseUrl: getEffectiveBaseUrl(), apiKey: keyToUse, models }),
      });
    } catch (error) {
      console.log("Error saving models:", error);
    }
  };

  const currentBaseUrl = status?.currentUrl || "";

  const getConfigStatus = () => {
    if (!status) return null;
    if (!status.hasKRouter9) return "not_configured";
    const url = status.currentUrl || "";
    return matchKnownEndpoint(url, { tunnelPublicUrl, tailscaleUrl }) ? "configured" : "other";
  };

  const configStatus = getConfigStatus();

  const getEffectiveBaseUrl = () => {
    const url = customBaseUrl || baseUrl;
    return url.endsWith("/v1") ? url : `${url}/v1`;
  };

  const getDisplayUrl = () => customBaseUrl || `${baseUrl}/v1`;

  const removeModel = (id) => setSelectedModels((prev) => prev.filter((m) => m !== id));

  const checkStatus = async () => {
    setChecking(true);
    try {
      const res = await fetch("/api/cli-tools/copilot-settings");
      const data = await res.json();
      setStatus(data);
    } catch (error) {
      setStatus({ error: error.message });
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

      const res = await fetch("/api/cli-tools/copilot-settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ baseUrl: getEffectiveBaseUrl(), apiKey: keyToUse, models: selectedModels }),
      });
      const data = await res.json();
      if (res.ok) {
        // Remember the endpoint so it stays selectable next time
        rememberEndpoint(getEffectiveBaseUrl(), { tunnelPublicUrl, tailscaleUrl });
        setMessage({ type: "success", text: data.message || "Settings applied! Reload VS Code." });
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
      const res = await fetch("/api/cli-tools/copilot-settings", { method: "DELETE" });
      const data = await res.json();
      if (res.ok) {
        setMessage({ type: "success", text: "Settings reset successfully!" });
        setSelectedModels([]);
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
    const effectiveBaseUrl = getEffectiveBaseUrl();
    const modelsToShow = selectedModels.length > 0 ? selectedModels : ["provider/model-id"];

    return [{
      filename: "~/Library/Application Support/Code/User/chatLanguageModels.json",
      content: JSON.stringify([{
        name: "KRouter9",
        vendor: "azure",
        apiKey: keyToUse,
        models: modelsToShow.map((id) => ({
          id, name: id,
          url: `${effectiveBaseUrl}/chat/completions#models.ai.azure.com`,
          toolCalling: true, vision: false,
          maxInputTokens: 128000, maxOutputTokens: 16000,
        })),
      }], null, 2),
    }];
  };

  return (
    <Card padding="xs" className="overflow-hidden">
      <div className="flex items-start justify-between gap-3 hover:cursor-pointer sm:items-center" onClick={onToggle}>
        <div className="flex min-w-0 items-center gap-3">
          <div className="size-8 flex items-center justify-center shrink-0">
            <Image src="/providers/copilot.png" alt={tool.name} width={32} height={32} className="size-8 object-contain rounded-[var(--radius-control)]" sizes="32px" onError={(e) => { e.target.style.display = "none"; }} loading="lazy" decoding="async" />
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
              <span>Checking Copilot config...</span>
            </div>
          )}

          {!checking && (
            <>
              <div className="flex items-start gap-3 p-3 bg-[var(--info-wash)] border border-[var(--info)] rounded-[var(--radius-control)]">
                <Icon name="info" className="text-[var(--info)] text-lg" />
                <div className="text-xs text-[var(--info)] dark:text-[var(--info)]">
                  <p className="font-medium">Writes to <code className="px-1 bg-[var(--surface-muted)] dark:bg-[var(--surface-muted)] rounded-[var(--radius-control)]">chatLanguageModels.json</code></p>
                  <p className="mt-0.5 opacity-80">Reload VS Code after applying for changes to take effect.</p>
                </div>
              </div>

              <div className="flex flex-col gap-2">
                {/* Endpoint */}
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
                          <span key={model} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[var(--radius-control)] text-xs bg-[var(--surface-muted)] dark:bg-[var(--surface-muted)] text-[var(--text-muted)] border border-transparent hover:border-[var(--border)]">
                            {model}
                            <button type="button" aria-label={`Remove ${model}`} onClick={(e) => { e.stopPropagation(); removeModel(model); }} className="ml-0.5 hover:text-[var(--danger)]">
                              <Icon name="close" className="text-[12px]" />
                            </button>
                          </span>
                        ))
                      )}
                    </div>
                    <div>
                      <button onClick={() => setModalOpen(true)} disabled={!activeProviders?.length} className={`px-2 py-1 rounded-[var(--radius-control)] border text-xs transition-colors ${activeProviders?.length ? "bg-[var(--surface)] border-[var(--border)] text-[var(--text)] hover:border-[var(--accent)] cursor-pointer" : "opacity-50 cursor-not-allowed border-[var(--border)]"}`}>Add Model</button>
                    </div>
                  </div>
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
                <Button variant="outline" size="sm" onClick={handleReset} disabled={!status?.hasKRouter9} loading={restoring}>
                  <Icon name="restore" className="text-[14px] mr-1" />Reset
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setShowManualConfigModal(true)} disabled={selectedModels.length === 0}>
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
            }
          }}
          onDeselect={(model) => {
            setSelectedModels(selectedModels.filter(m => m !== model.value));
          }}
          onSelectBatch={(items) => {
            const vals = items.map((m) => m?.value || m?.name || m).filter(Boolean);
            setSelectedModels((prev) => [...new Set([...prev, ...vals])]);
          }}
          onDeselectBatch={(items) => {
            const vals = new Set(items.map((m) => m?.value || m?.name || m).filter(Boolean));
            setSelectedModels((prev) => prev.filter((m) => !vals.has(m)));
          }}
          selectedModel={null}
          activeProviders={activeProviders}
          modelAliases={modelAliases}
          addedModelValues={selectedModels}
          closeOnSelect={false}
          title="Add Model for GitHub Copilot"
        />
      )}

      <ManualConfigModal
        isOpen={showManualConfigModal}
        onClose={() => setShowManualConfigModal(false)}
        title="GitHub Copilot - Manual Configuration"
        configs={getManualConfigs()}
        resolveCopyContent={async (index) => {
          const resolved = await apiKey.resolve({ fallback: manualFallbackKey, label: "copy" });
          return resolved.ok ? getManualConfigs(resolved.key)[index]?.content : null;
        }}
      />
    </Card>
  );
}
