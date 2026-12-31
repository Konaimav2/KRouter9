"use client";

import Icon from "@/shared/components/Icon";
import { useState, useEffect } from "react";
import { Card, Button, ModelSelectModal, ManualConfigModal } from "@/shared/components";
import Image from "next/image";
import BaseUrlSelect from "./BaseUrlSelect";
import { rememberEndpoint } from "./cliEndpointPresets";
import ApiKeySelect from "./ApiKeySelect";
import { useCliApiKey } from "./useCliApiKey";
import { matchKnownEndpoint } from "./cliEndpointMatch";

export default function KiloToolCard({ tool, isExpanded, onToggle, baseUrl, apiKeys, activeProviders, cloudEnabled, initialStatus, tunnelEnabled, tunnelPublicUrl, tailscaleEnabled, tailscaleUrl }) {
  const [status, setStatus] = useState(initialStatus || null);
  const [checking, setChecking] = useState(false);
  const [applying, setApplying] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [message, setMessage] = useState(null);
  const [showInstallGuide, setShowInstallGuide] = useState(false);
  // Key id only; the raw key is revealed inside Apply / Copy handlers.
  const apiKey = useCliApiKey({ apiKeys });
  const [selectedModel, setSelectedModel] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [modelAliases, setModelAliases] = useState({});
  const [showManualConfigModal, setShowManualConfigModal] = useState(false);
  const [customBaseUrl, setCustomBaseUrl] = useState("");


  useEffect(() => {
    if (initialStatus) setStatus(initialStatus);
  }, [initialStatus]);

  useEffect(() => {
    if (isExpanded) {
      if (!status) checkStatus();
      fetchModelAliases();
    }
  }, [isExpanded]);

  const fetchModelAliases = async () => {
    try {
      const res = await fetch("/api/models/alias");
      const data = await res.json();
      if (res.ok) setModelAliases(data.aliases || {});
    } catch (error) {
      console.log("Error fetching model aliases:", error);
    }
  };

  const getConfigStatus = () => {
    if (!status?.installed) return null;
    return status.hasKRouter9 ? "configured" : "not_configured";
  };

  const configStatus = getConfigStatus();

  const getEffectiveBaseUrl = () => {
    const url = customBaseUrl || `${baseUrl}/v1`;
    return url.endsWith("/v1") ? url : `${url}/v1`;
  };

  const getDisplayUrl = () => customBaseUrl || `${baseUrl}/v1`;

  const checkStatus = async () => {
    setChecking(true);
    try {
      const res = await fetch("/api/cli-tools/kilo-settings");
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

      const res = await fetch("/api/cli-tools/kilo-settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ baseUrl: getEffectiveBaseUrl(), apiKey: keyToUse, model: selectedModel }),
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
      const res = await fetch("/api/cli-tools/kilo-settings", { method: "DELETE" });
      const data = await res.json();
      if (res.ok) {
        setMessage({ type: "success", text: "Settings reset successfully!" });
        setSelectedModel("");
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

    return [{
      filename: "~/.local/share/kilo/auth.json",
      content: JSON.stringify({
        "openai-compatible": {
          type: "api-key",
          apiKey: keyToUse,
          baseUrl: getEffectiveBaseUrl(),
          model: selectedModel || "provider/model-id",
        },
      }, null, 2),
    }];
  };

  return (
    <Card padding="xs" className="overflow-hidden">
      <div className="flex items-start justify-between gap-3 hover:cursor-pointer sm:items-center" onClick={onToggle}>
        <div className="flex min-w-0 items-center gap-3">
          <div className="size-8 flex items-center justify-center shrink-0">
            <Image src="/providers/kilocode.png" alt={tool.name} width={32} height={32} className="size-8 object-contain rounded-[var(--radius-control)]" sizes="32px" onError={(e) => { e.target.style.display = "none"; }} loading="lazy" decoding="async" />
          </div>
          <div className="min-w-0">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <h3 className="font-medium text-sm">{tool.name}</h3>
              {configStatus === "configured" && <span className="px-1.5 py-0.5 text-micro font-medium rounded-[var(--radius-pill)] border border-[var(--success)] bg-[var(--success-pill-bg)] text-[var(--success)]">Connected</span>}
              {configStatus === "not_configured" && <span className="px-1.5 py-0.5 text-micro font-medium rounded-[var(--radius-pill)] border border-[var(--warning)] bg-[var(--warning-pill-bg)] text-[var(--warning)]">Not configured</span>}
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
              <span>Checking Kilo Code...</span>
            </div>
          )}

          {!checking && status && !status.installed && (
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-3 p-4 bg-[var(--warning-wash)] border border-[var(--warning)] rounded-[var(--radius-control)]">
                <div className="flex items-start gap-3">
                  <Icon name="warning" className="text-[var(--warning)]" />
                  <div className="flex-1">
                    <p className="font-medium text-[var(--warning)] dark:text-[var(--warning)]">Kilo Code not detected locally</p>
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
                  <p className="text-sm text-[var(--text-muted)]">Install Kilo Code from <a className="text-[var(--accent)] underline" href="https://kilocode.ai" target="_blank" rel="noreferrer">kilocode.ai</a> or VS Code extension marketplace.</p>
                </div>
              )}
            </div>
          )}

          {!checking && status?.installed && (
            <>
              <div className="flex flex-col gap-2">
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
                  />
                </div>

                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[8rem_auto_1fr_auto] sm:items-center sm:gap-2">
                  <span className="text-xs font-semibold text-[var(--text)] sm:text-right sm:text-sm">API Key</span>
                  <Icon name="arrow_forward" className="hidden text-[var(--text-muted)] text-[14px] sm:inline" />
                  <ApiKeySelect {...apiKey.selectProps} apiKeys={apiKeys} cloudEnabled={cloudEnabled} />
                </div>

                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[8rem_auto_1fr_auto] sm:items-center sm:gap-2">
                  <span className="text-xs font-semibold text-[var(--text)] sm:text-right sm:text-sm">Model</span>
                  <Icon name="arrow_forward" className="hidden text-[var(--text-muted)] text-[14px] sm:inline" />
                  <div className="relative w-full min-w-0">
                    <input type="text" value={selectedModel} onChange={(e) => setSelectedModel(e.target.value)} placeholder="provider/model-id" className="w-full min-w-0 pl-2 pr-7 py-2 bg-[var(--surface)] rounded-[var(--radius-control)] border border-[var(--border-strong)] text-xs focus:border-[var(--accent)] sm:py-1.5" />
                    {selectedModel && <button type="button" aria-label="Clear model" onClick={() => setSelectedModel("")} className="hit-target absolute right-1 top-1/2 -translate-y-1/2 inline-flex size-6 items-center justify-center p-0.5 text-[var(--text-muted)] hover:text-[var(--danger)] rounded-[var(--radius-control)] transition-colors" title="Clear"><Icon name="close" className="text-[14px]" /></button>}
                  </div>
                  <button onClick={() => setModalOpen(true)} disabled={!activeProviders?.length} className={`w-full sm:w-auto rounded-[var(--radius-control)] border px-2 py-2 text-xs transition-colors sm:py-1.5 whitespace-nowrap sm:shrink-0 ${activeProviders?.length ? "bg-[var(--surface)] border-[var(--border)] text-[var(--text)] hover:border-[var(--accent)] cursor-pointer" : "opacity-50 cursor-not-allowed border-[var(--border)]"}`}>Select Model</button>
                </div>
              </div>

              {message && (
                <div className={`flex items-center gap-2 px-2 py-1.5 rounded-[var(--radius-control)] text-xs ${message.type === "success" ? "bg-[var(--success-wash)] text-[var(--success)]" : "bg-[var(--danger-wash)] text-[var(--danger)]"}`}>
                  <Icon name={message.type === "success" ? "check_circle" : "error"} className="text-[14px]" />
                  <span>{message.text}</span>
                </div>
              )}

              <div className="grid grid-cols-1 gap-2 sm:flex sm:items-center">
                <Button variant="primary" size="sm" onClick={handleApply} disabled={(!apiKey.hasKey && (cloudEnabled && apiKeys.length > 0)) || !selectedModel} loading={applying}>
                  <Icon name="save" className="text-[14px] mr-1" />Apply
                </Button>
                <Button variant="outline" size="sm" onClick={handleReset} disabled={restoring} loading={restoring}>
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
          onClose={() => setModalOpen(false)}
          onSelect={(model) => { setSelectedModel(model.value); setModalOpen(false); }}
          selectedModel={selectedModel}
          activeProviders={activeProviders}
          modelAliases={modelAliases}
          title="Select Model for Kilo Code"
        />
      )}

      <ManualConfigModal
        isOpen={showManualConfigModal}
        onClose={() => setShowManualConfigModal(false)}
        title="Kilo Code - Manual Configuration"
        configs={getManualConfigs()}
        resolveCopyContent={async (index) => {
          const resolved = await apiKey.resolve({ fallback: manualFallbackKey, label: "copy" });
          return resolved.ok ? getManualConfigs(resolved.key)[index]?.content : null;
        }}
      />
    </Card>
  );
}
