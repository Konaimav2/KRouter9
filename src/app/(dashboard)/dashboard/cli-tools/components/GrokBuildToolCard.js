"use client";

import Icon from "@/shared/components/Icon";
import { useState, useEffect, useRef, useCallback } from "react";
import { Card, Button, ModelSelectModal, ManualConfigModal } from "@/shared/components";
import { useModelCaps } from "@/shared/hooks/useModelCaps";
import Image from "next/image";
import BaseUrlSelect from "./BaseUrlSelect";
import { rememberEndpoint } from "./cliEndpointPresets";
import ApiKeySelect from "./ApiKeySelect";
import { useCliApiKey } from "./useCliApiKey";
import { matchKnownEndpoint } from "./cliEndpointMatch";
import { getGatewayOrigin } from "@/shared/utils/gatewayOrigin";

const ENDPOINT = "/api/cli-tools/grok-build-settings";
const MODEL_SLOT = "krouter9";
const SUBAGENT_TYPES = [
  { id: "general-purpose", label: "General-purpose", help: "Implementation, testing, and full-capability delegated tasks" },
  { id: "explore", label: "Explore", help: "Read-only codebase research and investigation" },
  { id: "plan", label: "Plan", help: "Architecture and implementation planning" },
];

function ModelField({ label, value, placeholder, onChange, onSelect, disabled, help }) {
  return (
    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[8rem_auto_1fr_auto] sm:items-center sm:gap-2">
      <div className="sm:text-right">
        <span className="text-xs font-semibold text-[var(--text)] sm:text-sm">{label}</span>
        {help && <p className="mt-0.5 text-micro leading-tight text-[var(--text-muted)]">{help}</p>}
      </div>
      <Icon name="arrow_forward" className="hidden text-[var(--text-muted)] text-[14px] sm:inline" />
      <div className="relative w-full min-w-0">
        <input
          type="text"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          className="w-full min-w-0 pl-2 pr-7 py-2 bg-[var(--surface)] rounded-[var(--radius-control)] border border-[var(--border-strong)] text-xs focus:border-[var(--accent)] sm:py-1.5"
        />
        {value && (
          <button
            type="button"
            onClick={() => onChange("")}
            aria-label="Clear subagent model"
            className="hit-target absolute right-1 top-1/2 -translate-y-1/2 inline-flex size-6 items-center justify-center p-0.5 text-[var(--text-muted)] hover:text-[var(--danger)] rounded-[var(--radius-control)] transition-colors"
            title="Clear (inherit main model for subagents)"
          >
            <Icon name="close" className="text-[14px]" />
          </button>
        )}
      </div>
      <button
        type="button"
        onClick={onSelect}
        disabled={disabled}
        className={`w-full sm:w-auto rounded-[var(--radius-control)] border px-2 py-2 text-xs transition-colors sm:py-1.5 whitespace-nowrap sm:shrink-0 ${
          !disabled
            ? "bg-[var(--surface)] border-[var(--border-strong)] text-[var(--text)] hover:border-[var(--accent)] cursor-pointer"
            : "opacity-50 cursor-not-allowed border-[var(--border-strong)]"
        }`}
      >
        Select
      </button>
    </div>
  );
}

export default function GrokBuildToolCard({
  tool,
  isExpanded,
  onToggle,
  hasActiveProviders,
  apiKeys,
  activeProviders,
  cloudEnabled,
  initialStatus,
  tunnelEnabled,
  tunnelPublicUrl,
  tailscaleEnabled,
  tailscaleUrl,
}) {
  const { getCaps } = useModelCaps();
  const getContextWindow = (model) => getCaps(model)?.contextWindow || null;
  const initialModel = initialStatus?.settings?.model?.model || "";
  const initialSubagents = Object.fromEntries(
    SUBAGENT_TYPES
      .map((type) => [type.id, initialStatus?.settings?.subagentModels?.[type.id]?.model])
      .filter(([, model]) => Boolean(model)),
  );
  const [grokStatus, setGrokStatus] = useState(initialStatus || null);
  const [checking, setChecking] = useState(false);
  const [applying, setApplying] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [message, setMessage] = useState(null);
  // Key id only; the raw key is revealed inside Apply / Copy handlers.
  const apiKey = useCliApiKey({ apiKeys });
  const [selectedModel, setSelectedModel] = useState(initialModel);
  const [subagentModels, setSubagentModels] = useState(initialSubagents);
  const [modelTarget, setModelTarget] = useState(null); // "main" or subagent type
  const [modelAliases, setModelAliases] = useState({});
  const [showManualConfigModal, setShowManualConfigModal] = useState(false);
  const [customBaseUrl, setCustomBaseUrl] = useState("");
  const hasFetchedStatus = useRef(Boolean(initialStatus));

  const configuredModel = grokStatus?.settings?.model;
  const currentBaseUrl = configuredModel?.base_url || "";
  const configStatus = !grokStatus?.installed
    ? null
    : !configuredModel?.base_url
      ? "not_configured"
      : matchKnownEndpoint(configuredModel.base_url, { tunnelPublicUrl, tailscaleUrl })
        ? "configured"
        : "other";

  const hydrateForm = useCallback((status) => {
    const mainModel = status?.settings?.model?.model || "";
    const configuredSubagents = Object.fromEntries(
      SUBAGENT_TYPES
        .map((type) => [type.id, status?.settings?.subagentModels?.[type.id]?.model])
        .filter(([, model]) => Boolean(model)),
    );
    setSelectedModel(mainModel);
    setSubagentModels(configuredSubagents);
  }, []);

  const fetchModelAliases = useCallback(async () => {
    try {
      const res = await fetch("/api/models/alias");
      const data = await res.json();
      if (res.ok) setModelAliases(data.aliases || {});
    } catch (error) {
      console.log("Error fetching model aliases:", error);
    }
  }, []);

  const checkStatus = useCallback(async ({ hydrate = false } = {}) => {
    setChecking(true);
    try {
      const res = await fetch(ENDPOINT);
      const status = await res.json();
      setGrokStatus(status);
      hasFetchedStatus.current = true;
      if (hydrate) hydrateForm(status);
    } catch (error) {
      setGrokStatus({ installed: false, error: error.message });
    } finally {
      setChecking(false);
    }
  }, [hydrateForm]);

  useEffect(() => {
    if (!isExpanded) return;
    let cancelled = false;
    const synchronize = async () => {
      if (!hasFetchedStatus.current) await checkStatus({ hydrate: true });
      if (!cancelled) await fetchModelAliases();
    };
    synchronize();
    return () => { cancelled = true; };
  }, [isExpanded, checkStatus, fetchModelAliases]);

  const getEffectiveBaseUrl = () => {
    const url = customBaseUrl || getGatewayOrigin({ loopback: true });
    return url.endsWith("/v1") ? url : `${url}/v1`;
  };

  const handleApply = async () => {
    setApplying(true);
    setMessage(null);
    try {
      const resolved = await apiKey.resolve({ fallback: !cloudEnabled ? "sk_krouter9" : null, label: "apply", retry: handleApply });
      if (!resolved.ok) return;
      const keyToUse = resolved.key;
      const mappedSubagents = {};
      for (const type of SUBAGENT_TYPES) {
        const model = subagentModels[type.id]?.trim();
        if (model) mappedSubagents[type.id] = { model, contextWindow: getContextWindow(model) };
      }

      const res = await fetch(ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          baseUrl: getEffectiveBaseUrl(),
          apiKey: keyToUse,
          model: selectedModel,
          contextWindow: getContextWindow(selectedModel),
          subagentModels: mappedSubagents,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        // Remember the endpoint so it stays selectable next time
        rememberEndpoint(getEffectiveBaseUrl(), { tunnelPublicUrl, tailscaleUrl });
        setMessage({ type: "success", text: "Main and subagent models applied successfully!" });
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
      const res = await fetch(ENDPOINT, { method: "DELETE" });
      const data = await res.json();
      if (res.ok) {
        setMessage({ type: "success", text: "Settings reset successfully!" });
        setSelectedModel("");
        setSubagentModels({});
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

  const handleModelSelect = (model) => {
    if (modelTarget === "main") {
      setSelectedModel(model.value);
    } else if (modelTarget) {
      setSubagentModels((current) => ({ ...current, [modelTarget]: model.value }));
    }
    setModelTarget(null);
  };

  const manualFallbackKey = !cloudEnabled ? "sk_krouter9" : "<API_KEY_FROM_DASHBOARD>";
  // Preview shows the masked token; Copy passes the revealed key.
  const getManualConfigs = (keyToUse = apiKey.display(manualFallbackKey)) => {
    const baseUrl = getEffectiveBaseUrl();
    const mainModel = selectedModel || "provider/model-id";
    const blocks = [
      `[models]\ndefault = "${MODEL_SLOT}"`,
      `[model.${MODEL_SLOT}]\nmodel = "${mainModel}"\nbase_url = "${baseUrl}"\nname = "KRouter9"\ndescription = "Routed via KRouter9 gateway"\napi_backend = "chat_completions"\napi_key = "${keyToUse}"\ncontext_window = ${getContextWindow(mainModel) || 200000}`,
    ];
    const mappings = [];
    for (const type of SUBAGENT_TYPES) {
      const model = subagentModels[type.id]?.trim();
      if (!model) continue;
      const slot = `${MODEL_SLOT}-${type.id}`;
      mappings.push(`${type.id} = "${slot}"`);
      blocks.push(`[model.${slot}]\nmodel = "${model}"\nbase_url = "${baseUrl}"\nname = "KRouter9 ${type.id}"\ndescription = "Routed via KRouter9 gateway"\napi_backend = "chat_completions"\napi_key = "${keyToUse}"\ncontext_window = ${getContextWindow(model) || 200000}`);
    }
    if (mappings.length) blocks.splice(1, 0, `[subagents.models]\n${mappings.join("\n")}`);
    return [{ filename: "~/.grok/config.toml", content: `${blocks.join("\n\n")}\n` }];
  };

  return (
    <Card padding="xs" className="overflow-hidden">
      <div className="flex items-start justify-between gap-3 hover:cursor-pointer sm:items-center" onClick={onToggle}>
        <div className="flex min-w-0 items-center gap-3">
          <div className="size-8 flex items-center justify-center shrink-0">
            <Image
              src={tool.image || "/providers/grok-cli.png"}
              alt={tool.name}
              width={32}
              height={32}
              className="size-8 object-contain rounded-[var(--radius-control)]"
              sizes="32px"
              onError={(e) => { e.target.style.display = "none"; }}
              loading="lazy"
              decoding="async"
            />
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
          {checking && <div className="flex items-center gap-2 text-[var(--text-muted)]"><Icon name="progress_activity" className="animate-spin" /><span>Checking Grok Build...</span></div>}

          {!checking && grokStatus && !grokStatus.installed && (
            <div className="flex flex-col gap-3 p-4 bg-[var(--warning-wash)] border border-[var(--warning)] rounded-[var(--radius-control)]">
              <div className="flex items-start gap-3">
                <Icon name="warning" className="text-[var(--warning)]" />
                <div className="flex-1">
                  <p className="font-medium text-[var(--warning)] dark:text-[var(--warning)]">Grok Build not detected locally</p>
                  <code className="block mt-2 p-2 bg-[var(--surface-muted)] rounded-[var(--radius-control)] text-xs font-mono">curl -fsSL https://x.ai/cli/install.sh | bash</code>
                </div>
              </div>
              <Button variant="secondary" size="sm" onClick={() => setShowManualConfigModal(true)} className="w-full sm:w-auto"><Icon name="content_copy" className="text-[18px] mr-1" />Manual Config</Button>
            </div>
          )}

          {!checking && grokStatus?.installed && (
            <>
              <div className="flex flex-col gap-2">
                {tool.notes?.length > 0 && (
                  <div className="mb-2 flex flex-col gap-2">
                    {tool.notes.map((note, index) => (
                      <div key={index} className={`flex items-start gap-2 rounded-[var(--radius-control)] p-2 text-xs ${note.type === "warning" ? "bg-[var(--warning-wash)] text-[var(--warning)] dark:text-[var(--warning)]" : "bg-[var(--info-wash)] text-[var(--info)] dark:text-[var(--info)]"}`}>
                        <Icon name={note.type === "warning" ? "warning" : "info"} className="mt-0.5 text-[14px]" />
                        <span>{note.text}</span>
                      </div>
                    ))}
                  </div>
                )}
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[8rem_auto_1fr] sm:items-center sm:gap-2">
                  <span className="text-xs font-semibold text-[var(--text)] sm:text-right sm:text-sm">Select Endpoint</span>
                  <Icon name="arrow_forward" className="hidden text-[var(--text-muted)] text-[14px] sm:inline" />
                  <BaseUrlSelect value={customBaseUrl || getEffectiveBaseUrl()} onChange={setCustomBaseUrl} requiresExternalUrl={tool.requiresExternalUrl} tunnelEnabled={tunnelEnabled} tunnelPublicUrl={tunnelPublicUrl} tailscaleEnabled={tailscaleEnabled} tailscaleUrl={tailscaleUrl} currentUrl={currentBaseUrl} />
                </div>

                {configuredModel?.base_url && (
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[8rem_auto_1fr] sm:items-center sm:gap-2">
                    <span className="text-xs font-semibold text-[var(--text)] sm:text-right sm:text-sm">Current</span>
                    <Icon name="arrow_forward" className="hidden text-[var(--text-muted)] text-[14px] sm:inline" />
                    <span className="min-w-0 truncate rounded-[var(--radius-control)] bg-[var(--surface-muted)] px-2 py-2 text-xs text-[var(--text-muted)] sm:py-1.5">{configuredModel.base_url} · {configuredModel.model}{configuredModel.context_window ? ` · ${(configuredModel.context_window / 1000).toLocaleString()}K ctx` : ""}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[8rem_auto_1fr] sm:items-center sm:gap-2">
                  <span className="text-xs font-semibold text-[var(--text)] sm:text-right sm:text-sm">API Key</span>
                  <Icon name="arrow_forward" className="hidden text-[var(--text-muted)] text-[14px] sm:inline" />
                  <ApiKeySelect {...apiKey.selectProps} apiKeys={apiKeys} cloudEnabled={cloudEnabled} />
                </div>

                <ModelField label="Main Model" value={selectedModel} onChange={setSelectedModel} placeholder="provider/model-id" onSelect={() => setModelTarget("main")} disabled={!hasActiveProviders} />

                <div className="my-1 border-t border-[var(--border)] pt-3">
                  <div className="mb-2 flex items-start gap-2">
                    <Icon name="account_tree" className="text-[var(--accent)] text-[16px]" />
                    <div>
                      <p className="text-xs font-semibold text-[var(--text)]">Subagent model overrides</p>
                      <p className="text-micro text-[var(--text-muted)]">Leave blank to inherit Main Model. Each override keeps its own context window.</p>
                    </div>
                  </div>
                </div>

                {SUBAGENT_TYPES.map((type) => (
                  <ModelField
                    key={type.id}
                    label={type.label}
                    help={type.help}
                    value={subagentModels[type.id] || ""}
                    onChange={(value) => setSubagentModels((current) => ({ ...current, [type.id]: value }))}
                    placeholder={`${selectedModel || "Main Model"} (inherit)`}
                    onSelect={() => setModelTarget(type.id)}
                    disabled={!hasActiveProviders}
                  />
                ))}
              </div>

              {message && <div className={`flex items-center gap-2 px-2 py-1.5 rounded-[var(--radius-control)] text-xs ${message.type === "success" ? "bg-[var(--success-wash)] text-[var(--success)]" : "bg-[var(--danger-wash)] text-[var(--danger)]"}`}><Icon name={message.type === "success" ? "check_circle" : "error"} className="text-[14px]" /><span>{message.text}</span></div>}

              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <Button variant="primary" size="sm" onClick={handleApply} disabled={!selectedModel} loading={applying} className="w-full sm:w-auto"><Icon name="save" className="text-[14px] mr-1" />Apply</Button>
                <Button variant="outline" size="sm" onClick={handleReset} disabled={!grokStatus?.hasKRouter9} loading={restoring} className="w-full sm:w-auto"><Icon name="restore" className="text-[14px] mr-1" />Reset</Button>
                <Button variant="ghost" size="sm" onClick={() => setShowManualConfigModal(true)} className="w-full sm:w-auto"><Icon name="content_copy" className="text-[14px] mr-1" />Manual Config</Button>
              </div>
            </>
          )}
        </div>
      )}

      {modelTarget && (
        <ModelSelectModal
          isOpen={Boolean(modelTarget)}
          onClose={() => setModelTarget(null)}
          onSelect={handleModelSelect}
          selectedModel={modelTarget === "main" ? selectedModel : subagentModels[modelTarget] || ""}
          activeProviders={activeProviders}
          modelAliases={modelAliases}
          title={modelTarget === "main" ? "Select Main Model for Grok Build" : `Select ${SUBAGENT_TYPES.find((type) => type.id === modelTarget)?.label || "Subagent"} Model`}
        />
      )}

      <ManualConfigModal isOpen={showManualConfigModal} onClose={() => setShowManualConfigModal(false)} title="Grok Build - Manual Configuration" configs={getManualConfigs()}
        resolveCopyContent={async (index) => {
          const resolved = await apiKey.resolve({ fallback: manualFallbackKey, label: "copy" });
          return resolved.ok ? getManualConfigs(resolved.key)[index]?.content : null;
        }} />
    </Card>
  );
}
