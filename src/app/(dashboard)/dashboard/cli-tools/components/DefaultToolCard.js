"use client";

import Icon from "@/shared/components/Icon";
import { useState } from "react";
import { Card, ModelSelectModal } from "@/shared/components";
import { getProviderIconSrc, markProviderIconMissing } from "@/shared/utils/providerIcon";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";
import Image from "next/image";
import ApiKeySelect from "./ApiKeySelect";
import { useCliApiKey } from "./useCliApiKey";
import { getGatewayOrigin } from "@/shared/utils/gatewayOrigin";

export default function DefaultToolCard({ toolId, tool, isExpanded, onToggle, baseUrl, apiKeys, activeProviders = [], cloudEnabled = false, tunnelEnabled = false }) {
  const [copiedField, setCopiedField] = useState(null);
  const [showModelModal, setShowModelModal] = useState(false);
  const [modelValue, setModelValue] = useState("");

  // Key id only: snippets show the masked token; the raw key is revealed
  // lazily inside the Copy handler.
  const apiKey = useCliApiKey({ apiKeys });
  const fallbackKey = !cloudEnabled ? "sk_krouter9" : "your-api-key";

  const replaceVars = (text, keyToUse = apiKey.display(fallbackKey)) => {

    // Add /v1 suffix only if not already present (DRY - avoid duplicate)
    const normalizedBaseUrl = baseUrl || getGatewayOrigin();
    const baseUrlWithV1 = normalizedBaseUrl.endsWith("/v1")
      ? normalizedBaseUrl
      : `${normalizedBaseUrl}/v1`;

    return text
      .replace(/\{\{baseUrl\}\}/g, baseUrlWithV1)
      .replace(/\{\{apiKey\}\}/g, keyToUse)
      .replace(/\{\{model\}\}/g, modelValue || "provider/model-id");
  };

  const { copy: copyToClipboard } = useCopyToClipboard();

  const handleCopy = async (text, field) => {
    let keyToUse;
    if (String(text).includes("{{apiKey}}")) {
      const resolved = await apiKey.resolve({ fallback: fallbackKey, label: "copy", retry: () => handleCopy(text, field) });
      if (!resolved.ok) return;
      keyToUse = resolved.key;
    }
    await copyToClipboard(replaceVars(text, keyToUse), `toolcard-${field}`);
    setCopiedField(field);
    setTimeout(() => setCopiedField(null), 1600);
  };

  const handleSelectModel = (model) => {
    setModelValue(model.value);
  };

  const hasActiveProviders = activeProviders.length > 0;

  const renderApiKeySelector = () => (
    <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
      <ApiKeySelect {...apiKey.selectProps} apiKeys={apiKeys} cloudEnabled={cloudEnabled} className="flex-1" />
    </div>
  );

  const renderModelSelector = () => {
    return (
      <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
        <input
          type="text"
          value={modelValue}
          onChange={(e) => setModelValue(e.target.value)}
          placeholder="provider/model-id"
          aria-label="Model route"
          className="cli-field flex-1"
        />
        <button
          type="button"
          onClick={() => setShowModelModal(true)}
          disabled={!hasActiveProviders}
          className="btn-secondary min-h-11 shrink-0 whitespace-nowrap"
        >
          Select Model
        </button>
        {modelValue && (
          <>
            <button
              type="button"
              onClick={() => handleCopy(modelValue, "model")}
              aria-label={copiedField === "model" ? "Model copied" : "Copy model"}
              className="btn-secondary inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center"
            >
              <Icon name={copiedField === "model" ? "check" : "content_copy"} className="text-lg" />
            </button>
            <button
              type="button"
              onClick={() => setModelValue("")}
              className="grid size-11 shrink-0 place-items-center rounded-[var(--radius-control)] text-[var(--text-muted)] transition-colors hover:text-[var(--danger)]"
              title="Clear"
              aria-label="Clear model"
            >
              <Icon name="close" className="text-lg" />
            </button>
          </>
        )}
      </div>
    );
  };

  const renderNotes = () => {
    if (!tool.notes || tool.notes.length === 0) return null;

    return (
      <div className="mb-4 flex flex-col gap-2">
        {tool.notes.map((note, index) => {
          // Skip cloudCheck note if tunnel or cloud is enabled
          if (note.type === "cloudCheck" && (cloudEnabled || tunnelEnabled)) return null;

          const isWarning = note.type === "warning";
          const isError = note.type === "cloudCheck" && !cloudEnabled && !tunnelEnabled;

          let bgClass = "bg-[var(--info-wash)] border-[var(--info)]";
          let textClass = "text-[var(--info)]";
          let iconClass = "text-[var(--info)]";
          let icon = "info";

          if (isWarning) {
            bgClass = "bg-[var(--warning-wash)] border-[var(--warning)]";
            textClass = "text-[var(--warning)]";
            iconClass = "text-[var(--warning)]";
            icon = "warning";
          } else if (isError) {
            bgClass = "bg-[var(--danger-wash)] border-[var(--danger)]";
            textClass = "text-[var(--danger)]";
            iconClass = "text-[var(--danger)]";
            icon = "error";
          }

          return (
            <div key={index} className={`flex items-start gap-3 rounded-[var(--radius-control)] border p-3 ${bgClass}`}>
              <Icon name={icon} className={`text-lg ${iconClass}`} />
              <p className={`text-sm ${textClass}`}>{note.text}</p>
            </div>
          );
        })}
      </div>
    );
  };

  const canShowGuide = () => {
    if (tool.requiresExternalUrl && !cloudEnabled && !tunnelEnabled) return false;
    if (tool.requiresCloud && !cloudEnabled) return false;
    return true;
  };

  const renderGuideSteps = () => {
    if (!tool.guideSteps) return <p className="text-sm text-[var(--text-muted)]">Coming soon...</p>;

    return (
      <div className="flex flex-col gap-4">
        {renderNotes()}
        {canShowGuide() && tool.guideSteps.map((item) => (
          <div key={item.step} className="flex items-start gap-4">
            <div
              className="flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-pill)] bg-[var(--accent)] text-sm font-semibold text-[var(--on-accent)]"
            >
              {item.step}
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-medium text-[var(--text)]">{item.title}</p>
              {item.desc && <p className="mt-0.5 text-sm text-[var(--text-muted)]">{item.desc}</p>}
              {item.type === "apiKeySelector" && renderApiKeySelector()}
              {item.type === "modelSelector" && renderModelSelector()}
              {item.value && (
                <div className="mt-2 flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
                  <code className="cli-code-panel code-surface w-full min-w-0 flex-1 truncate font-mono text-[13px] leading-[18px] sm:w-auto">
                    {replaceVars(item.value)}
                  </code>
                  {item.copyable && (
                    <button
                      type="button"
                      onClick={() => handleCopy(item.value, `${item.step}-${item.title}`)}
                      aria-label={copiedField === `${item.step}-${item.title}` ? `${item.title} copied` : `Copy ${item.title}`}
                      className="btn-secondary inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center px-3"
                    >
                      <Icon name={copiedField === `${item.step}-${item.title}` ? "check" : "content_copy"} className="text-lg" />
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        ))}

        {canShowGuide() && tool.codeBlock && (
          <div className="mt-2">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-micro font-medium uppercase tracking-[0.04em] text-[var(--text-muted)]">{tool.codeBlock.language}</span>
              <button
                type="button"
                onClick={() => handleCopy(tool.codeBlock.code, "codeblock")}
                className="btn-secondary inline-flex min-h-11 items-center gap-1.5 px-3 text-xs font-semibold"
              >
                <Icon name={copiedField === "codeblock" ? "check" : "content_copy"} className="text-sm" />
                {copiedField === "codeblock" ? "Copied" : "Copy"}
              </button>
            </div>
            <pre className="code-surface overflow-x-auto rounded-[var(--radius-control)] border border-[var(--border)] p-4 font-mono text-[13px] leading-[18px]" tabIndex={0} role="group" aria-label="Command">
              <code className="whitespace-pre">{replaceVars(tool.codeBlock.code)}</code>
            </pre>
          </div>
        )}
      </div>
    );
  };

  const renderIcon = () => {
    if (tool.image) {
      return (
        <Image
          src={tool.image}
          alt={tool.name}
          width={32}
          height={32}
          className="size-8 rounded-[var(--radius-compact)] object-contain"
          sizes="32px"
          onError={(e) => { e.target.style.display = "none"; }}
          loading="lazy"
          decoding="async"
        />
      );
    }
    if (tool.icon) {
      return <Icon name={tool.icon} className="text-xl text-[var(--text-muted)]" />;
    }
    const iconSrc = getProviderIconSrc(toolId);
    if (!iconSrc) {
      return <span className="text-xs font-bold text-[var(--accent)]">{(toolId || "?").slice(0, 2).toUpperCase()}</span>;
    }
    return (
      <Image
        src={iconSrc}
        alt={tool.name}
        width={32}
        height={32}
        className="size-8 rounded-[var(--radius-compact)] object-contain"
        sizes="32px"
        onError={(e) => {
          markProviderIconMissing(toolId);
          e.target.style.display = "none";
        }}
        loading="lazy"
        decoding="async"
      />
    );
  };

  return (
    <Card padding="xs" className="overflow-hidden overflow-x-hidden">
      <div className="flex items-center justify-between hover:cursor-pointer" onClick={onToggle}>
        <div className="flex items-center gap-3">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-compact)]">
            {renderIcon()}
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-medium text-[var(--text)]">{tool.name}</h3>
            <p className="truncate text-xs text-[var(--text-muted)]">{tool.description}</p>
          </div>
        </div>
        <Icon name="expand_more" className={`text-[20px] text-[var(--text-muted)] transition-transform ${isExpanded ? "rotate-180" : ""}`} />
      </div>

      {isExpanded && (
        <div className="mt-6 border-t border-[var(--border)] pt-6">
          {renderGuideSteps()}
        </div>
      )}

      {showModelModal && (
        <ModelSelectModal
          isOpen={showModelModal}
          onClose={() => setShowModelModal(false)}
          onSelect={handleSelectModel}
          selectedModel={modelValue}
          activeProviders={activeProviders}
          title="Select Model"
        />
      )}
    </Card>
  );
}
