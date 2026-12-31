"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import Icon from "@/shared/components/Icon";
import { getGatewayOrigin } from "@/shared/utils/gatewayOrigin";
import { CLI_TOOLS } from "@/shared/constants/cliTools";
import LoadFailedState from "@/shared/components/LoadFailedState";
import { readKeyPresets } from "../components/cliEndpointPresets";
import BaseUrlSelect from "../components/BaseUrlSelect";
import ApiKeySelect from "../components/ApiKeySelect";
import {
  getModelsByProviderId,
  PROVIDER_ID_TO_ALIAS,
} from "@/shared/constants/models";
import {
  KRouter9ToolCard,
  ClaudeToolCard,
  CodexToolCard,
  DroidToolCard,
  OpenClawToolCard,
  HermesToolCard,
  DefaultToolCard,
  OpenCodeToolCard,
  CoworkToolCard,
  ClineToolCard,
  KiloToolCard,
  DeepSeekTuiToolCard,
  JcodeToolCard,
  GrokBuildToolCard,
  GenericCliToolCard,
} from "../components";

const CLOUD_URL = process.env.NEXT_PUBLIC_CLOUD_URL;

const TOOL_COMMANDS = {
  claude: { install: "npm install -g @anthropic-ai/claude-code", verify: "claude --version" },
  codex: { install: "npm install -g @openai/codex", verify: "codex --version" },
  opencode: { install: "npm install -g opencode-ai", verify: "opencode --version" },
  droid: { install: "curl -fsSL https://app.factory.ai/cli | sh", verify: "droid --version" },
  openclaw: { install: "npm install -g openclaw", verify: "openclaw --version" },
  hermes: { install: "pipx install hermes-agent", verify: "hermes --version" },
  cline: { install: "code --install-extension saoudrizwan.claude-dev", verify: "code --list-extensions | grep saoudrizwan.claude-dev" },
  kilo: { install: "code --install-extension kilocode.kilo-code", verify: "code --list-extensions | grep kilocode.kilo-code" },
  "deepseek-tui": { install: "npm install -g deepseek-tui", verify: "deepseek-tui --version" },
  jcode: { install: "npm install -g @jcode-ai/cli", verify: "jcode --version" },
  "grok-build": { install: "npm install -g @xai-org/grok-cli", verify: "grok --version" },
  cowork: { install: "# Install Claude Desktop from the official Anthropic download page", verify: "# Open Claude Desktop and confirm the chat window loads" },
  copilot: { install: "code --install-extension GitHub.copilot-chat", verify: "code --list-extensions | grep GitHub.copilot-chat" },
  antigravity: { install: "# Install Antigravity from its official release page", verify: "antigravity --version" },
  mitm: { install: "python3 -m pip install --user mitmproxy", verify: "mitmproxy --version" },
};

function CopySetupValue({ label, value }) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const copy = async () => {
    if (typeof navigator === "undefined" || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopied(false), 1600);
    } catch {
      // clipboard write failed
    }
  };

  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={copy}
        className="cli-copy-button inline-flex min-h-11 shrink-0 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface-raised)] px-3 text-xs font-semibold text-[var(--text)] transition-colors hover:bg-[var(--surface-hover)]"
        aria-label={`${label}: ${copied ? "copied" : "copy"}`}
      >
        {copied ? "Copied" : "Copy"}
      </button>
      <span className="sr-only" aria-live="polite">{copied ? "Copied to clipboard" : ""}</span>
    </span>
  );
}

export default function ToolDetailClient({ toolId, machineId }) {
  const tool = CLI_TOOLS[toolId];
  const [connections, setConnections] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modelMappings, setModelMappings] = useState({});
  const [cloudEnabled, setCloudEnabled] = useState(false);
  const [tunnelEnabled, setTunnelEnabled] = useState(false);
  const [tunnelPublicUrl, setTunnelPublicUrl] = useState("");
  const [tailscaleEnabled, setTailscaleEnabled] = useState(false);
  const [tailscaleUrl, setTailscaleUrl] = useState("");
  const [apiKeys, setApiKeys] = useState([]);
  const [keysLoadError, setKeysLoadError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [setupKeyId, setSetupKeyId] = useState("");
  const [setupCustomKey, setSetupCustomKey] = useState("");
  const [setupBaseUrl, setSetupBaseUrl] = useState("");
  // Resolved after mount so the visible base URL matches between SSR and the
  // first client render, then shows the port the dashboard is served on.
  const [gatewayOrigin, setGatewayOrigin] = useState("");

  useEffect(() => { readKeyPresets(); }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setGatewayOrigin(getGatewayOrigin());
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [provRes, settingsRes, tunnelRes, keysRes] = await Promise.all([
          fetch("/api/providers?mode=full"),
          fetch("/api/settings"),
          fetch("/api/tunnel/status"),
          fetch("/api/keys"),
        ]);
        if (!mounted) return;
        if (provRes.ok) {
          const data = await provRes.json();
          setConnections(data.connections || []);
        } else {
          setKeysLoadError(`Providers could not be loaded (HTTP ${provRes.status}).`);
        }
        if (settingsRes.ok) {
          const data = await settingsRes.json();
          setCloudEnabled(data.cloudEnabled || false);
        }
        if (tunnelRes.ok) {
          const data = await tunnelRes.json();
          setTunnelEnabled(
            !!(data.tunnel?.enabled || data.tunnel?.settingsEnabled),
          );
          setTunnelPublicUrl(data.tunnel?.publicUrl || "");
          setTailscaleEnabled(
            !!(data.tailscale?.enabled || data.tailscale?.settingsEnabled),
          );
          setTailscaleUrl(data.tailscale?.tunnelUrl || "");
        }
        if (keysRes.ok) {
          const data = await keysRes.json();
          setApiKeys(data.keys || []);
        } else {
          setKeysLoadError((prev) => prev || `API keys could not be loaded (HTTP ${keysRes.status}).`);
        }
      } catch (error) {
        console.log("Error loading tool data:", error);
        if (mounted) setKeysLoadError("Tool data could not be loaded. Check the gateway and try again.");
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [reloadKey]);

  const getActiveProviders = () =>
    connections.filter((c) => c.isActive !== false);

  const getAllAvailableModels = () => {
    const activeProviders = getActiveProviders();
    const models = [];
    const seenModels = new Set();
    activeProviders.forEach((conn) => {
      const alias = PROVIDER_ID_TO_ALIAS[conn.provider] || conn.provider;
      const providerModels = getModelsByProviderId(conn.provider);
      providerModels.forEach((m) => {
        const modelValue = `${alias}/${m.id}`;
        if (!seenModels.has(modelValue)) {
          seenModels.add(modelValue);
          models.push({
            value: modelValue,
            label: `${alias}/${m.id}`,
            provider: conn.provider,
            alias,
            connectionName: conn.name,
            modelId: m.id,
          });
        }
      });

      // openai/anthropic-compatible providers are registered with a random UUID (e.g.
      // "openai-compatible-chat-<uuid>") that has no entry in the static PROVIDER_MODELS
      // catalog, so `getModelsByProviderId` returns []. Routing still works because the
      // request path uses the connection's own model config, but `hasActiveProviders`
      // below would flip to false and disable the Apply button. Fall back to the
      // connection's own models so these providers are usable from CLI tool pages.
      if (providerModels.length === 0) {
        const prefix = conn.providerSpecificData?.prefix || alias;
        const fallbackModels = [];
        if (conn.defaultModel)
          fallbackModels.push({
            id: conn.defaultModel,
            name: conn.defaultModel,
          });
        (conn.providerSpecificData?.customModels || []).forEach((m) => {
          if (m?.id && !fallbackModels.some((f) => f.id === m.id))
            fallbackModels.push({ id: m.id, name: m.name || m.id });
        });
        if (fallbackModels.length === 0 && conn.testStatus === "active") {
          // Provider is confirmed reachable but exposes no model info anywhere;
          // still let the user apply so they aren't stuck on a permanently disabled button.
          fallbackModels.push({ id: "model-id", name: `${prefix}/model-id` });
        }
        fallbackModels.forEach((m) => {
          const modelValue = `${prefix}/${m.id}`;
          if (!seenModels.has(modelValue)) {
            seenModels.add(modelValue);
            models.push({
              value: modelValue,
              label: `${prefix}/${m.id}`,
              provider: conn.provider,
              alias: prefix,
              connectionName: conn.name,
              modelId: m.id,
            });
          }
        });
      }
    });
    return models;
  };

  const handleModelMappingChange = useCallback((tId, alias, target) => {
    setModelMappings((prev) => {
      if (prev[tId]?.[alias] === target) return prev;
      return { ...prev, [tId]: { ...prev[tId], [alias]: target } };
    });
  }, []);

  const getBaseUrl = () => {
    if (tunnelEnabled && tunnelPublicUrl) return tunnelPublicUrl;
    if (cloudEnabled && CLOUD_URL) return CLOUD_URL;
    return gatewayOrigin || getGatewayOrigin();
  };

  const renderSetupLedger = () => {
    const command = TOOL_COMMANDS[toolId] || {
      install: `# Install ${tool.name} from its official distribution`,
      verify: `${toolId} --version`,
    };
    const defaultBaseUrl = getBaseUrl();
    const baseUrl = setupBaseUrl || defaultBaseUrl;
    const availableModels = getAllAvailableModels();
    const selectedModel = availableModels[0]?.value || "provider/model-id";
    const selectedKey = apiKeys.find((key) => String(key.id) === setupKeyId);
    const steps = [
      {
        title: "Install the client",
        detail: "Run this command yourself in a terminal. KRouter9 never downloads or executes it.",
        value: command.install,
      },
      {
        title: "Set the base URL",
        detail: "Use this gateway origin in the client provider or environment settings.",
        control: (
          <BaseUrlSelect
            value={baseUrl}
            onChange={setSetupBaseUrl}
            requiresExternalUrl={tool.requiresExternalUrl}
            tunnelEnabled={tunnelEnabled}
            tunnelPublicUrl={tunnelPublicUrl}
            tailscaleEnabled={tailscaleEnabled}
            tailscaleUrl={tailscaleUrl}
            cloudEnabled={cloudEnabled}
            cloudUrl={CLOUD_URL}
            withV1={false}
            currentUrl={defaultBaseUrl}
            ariaLabel="Base URL for this client"
          />
        ),
        value: baseUrl,
      },
      {
        title: "Choose an API key",
        detail: "Select an existing KRouter9 key. The secret remains masked; paste the key from its secure source when the client asks for it.",
        control: (
          <div className="flex min-w-0 flex-col gap-1.5">
            <ApiKeySelect
              value={setupCustomKey}
              onChange={setSetupCustomKey}
              keyId={setupKeyId}
              onKeyIdChange={setSetupKeyId}
              apiKeys={apiKeys}
              cloudEnabled={cloudEnabled}
              ariaLabel="API key for this client"
            />
            <span className="text-xs text-[var(--text-muted)]">
              {apiKeys.length} keys available on this gateway.
            </span>
          </div>
        ),
        value: selectedKey
          ? selectedKey.name || selectedKey.label || "Selected API key"
          : setupCustomKey || "sk-your-krouter9-key",
      },
      {
        title: "Map a model",
        detail: "Use a slash-qualified route so KRouter9 can send the request to the intended provider.",
        value: selectedModel,
      },
      {
        title: "Verify the setup",
        detail: "Run the version or launch check yourself. Expected output: a version number or a successful client launch without an authentication error.",
        value: command.verify,
      },
    ];

    return (
      <section className="surface-panel min-w-0" aria-labelledby="tool-manual-setup-heading">
        <header className="surface-panel__header">
          <div className="min-w-0">
            <p className="text-micro font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">Manual sequence</p>
            <h2 id="tool-manual-setup-heading" className="text-lg font-semibold text-[var(--text)]">Manual setup ledger</h2>
          </div>
          <span className="data-text ms-auto text-xs text-[var(--text-muted)]">{steps.length} steps</span>
        </header>
        <ol className="cli-setup-ledger m-0 flex list-none flex-col gap-0 divide-y divide-[var(--border-subtle)] p-0">
          {steps.map((step, index) => (
            <li key={step.title} className="cli-setup-step grid min-w-0 gap-3 px-4 py-4 sm:grid-cols-[2.5rem_minmax(0,1fr)]">
              <span className="data-text inline-flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-compact)] border border-[var(--border)] bg-[var(--surface-muted)] text-xs font-semibold text-[var(--accent)]" aria-hidden="true">
                {String(index + 1).padStart(2, "0")}
              </span>
              <div className="flex min-w-0 flex-col gap-3">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <h3 className="m-0 text-sm font-semibold text-[var(--text)]">{step.title}</h3>
                  <p className="m-0 text-sm leading-6 text-[var(--text-muted)]">{step.detail}</p>
                </div>
                {step.control}
                <div className="cli-code-panel code-surface min-w-0">
                  <code tabIndex={0} aria-label={`${step.title} value`}>{step.value}</code>
                  <CopySetupValue label={step.title} value={step.value} />
                </div>
              </div>
            </li>
          ))}
        </ol>
      </section>
    );
  };

  const renderToolCard = () => {
    const availableModels = getAllAvailableModels();
    const hasActiveProviders = availableModels.length > 0;
    const commonProps = {
      tool,
      isExpanded: true,
      onToggle: () => {},
      baseUrl: getBaseUrl(),
      apiKeys,
      tunnelEnabled,
      tunnelPublicUrl,
      tailscaleEnabled,
      tailscaleUrl,
    };

    switch (toolId) {
      case "krouter9":
        return <KRouter9ToolCard />;
      case "claude":
        return (
          <ClaudeToolCard
            {...commonProps}
            activeProviders={getActiveProviders()}
            modelMappings={modelMappings[toolId] || {}}
            onModelMappingChange={(a, t) =>
              handleModelMappingChange(toolId, a, t)
            }
            hasActiveProviders={hasActiveProviders}
            cloudEnabled={cloudEnabled}
          />
        );
      case "codex":
        return (
          <CodexToolCard
            {...commonProps}
            activeProviders={getActiveProviders()}
            cloudEnabled={cloudEnabled}
          />
        );
      case "opencode":
        return (
          <OpenCodeToolCard
            {...commonProps}
            activeProviders={getActiveProviders()}
            cloudEnabled={cloudEnabled}
          />
        );
      case "cowork":
        return (
          <CoworkToolCard
            {...commonProps}
            activeProviders={getActiveProviders()}
            hasActiveProviders={hasActiveProviders}
            cloudEnabled={cloudEnabled}
            cloudUrl={CLOUD_URL}
            tunnelEnabled={tunnelEnabled}
            tunnelPublicUrl={tunnelPublicUrl}
            tailscaleEnabled={tailscaleEnabled}
            tailscaleUrl={tailscaleUrl}
          />
        );
      case "droid":
        return (
          <DroidToolCard
            {...commonProps}
            activeProviders={getActiveProviders()}
            hasActiveProviders={hasActiveProviders}
            cloudEnabled={cloudEnabled}
          />
        );
      case "openclaw":
        return (
          <OpenClawToolCard
            {...commonProps}
            activeProviders={getActiveProviders()}
            hasActiveProviders={hasActiveProviders}
            cloudEnabled={cloudEnabled}
          />
        );
      case "hermes":
        return (
          <HermesToolCard
            {...commonProps}
            activeProviders={getActiveProviders()}
            hasActiveProviders={hasActiveProviders}
            cloudEnabled={cloudEnabled}
          />
        );
      case "cline":
        return (
          <ClineToolCard
            {...commonProps}
            activeProviders={getActiveProviders()}
            cloudEnabled={cloudEnabled}
          />
        );
      case "kilo":
        return (
          <KiloToolCard
            {...commonProps}
            activeProviders={getActiveProviders()}
            cloudEnabled={cloudEnabled}
          />
        );
      case "deepseek-tui":
        return (
          <DeepSeekTuiToolCard
            {...commonProps}
            activeProviders={getActiveProviders()}
            hasActiveProviders={hasActiveProviders}
            cloudEnabled={cloudEnabled}
          />
        );
      case "jcode":
        return (
          <JcodeToolCard
            {...commonProps}
            activeProviders={getActiveProviders()}
            hasActiveProviders={hasActiveProviders}
            cloudEnabled={cloudEnabled}
          />
        );
      case "grok-build":
        return (
          <GrokBuildToolCard
            {...commonProps}
            activeProviders={getActiveProviders()}
            hasActiveProviders={hasActiveProviders}
            cloudEnabled={cloudEnabled}
          />
        );
      case "pi":
      case "omp":
      case "crush":
      case "forge":
      case "smelt":
      case "codewhale":
        return (
          <GenericCliToolCard
            {...commonProps}
            activeProviders={getActiveProviders()}
            cloudEnabled={cloudEnabled}
          />
        );
      default:
        return (
          <DefaultToolCard
            toolId={toolId}
            {...commonProps}
            activeProviders={getActiveProviders()}
            cloudEnabled={cloudEnabled}
            tunnelEnabled={tunnelEnabled}
          />
        );
    }
  };

  // Guard removed/unknown tools (e.g. disabled Cowork) to avoid crash on direct URL.
  if (!tool) {
    return (
      <div className="cli-tools-page mx-auto flex w-full max-w-[var(--layout-content-max)] flex-col gap-4 px-1 sm:px-0">
        <Link
          href="/dashboard/cli-tools"
          className="inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-medium text-[var(--text-muted)] hover:text-[var(--accent)]"
        >
          <Icon name="arrow_back" size={18} />
          Back to CLI Tools
        </Link>
        <p className="text-sm text-[var(--text-muted)]">Tool not found or disabled.</p>
      </div>
    );
  }

  return (
    <div className="cli-tools-page mx-auto flex w-full max-w-[var(--layout-content-max)] flex-col gap-4 px-1 sm:px-0">
      <nav aria-label="Breadcrumb" className="min-w-0">
        <Link
          href="/dashboard/cli-tools"
          className="inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-medium text-[var(--text-muted)] hover:text-[var(--accent)]"
        >
          <Icon name="arrow_back" size={18} />
          Client setup
        </Link>
      </nav>
      <header className="cli-tools-hero flex min-w-0 flex-col gap-2 border-b border-[var(--border)] pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="text-micro font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">Client setup</p>
          <h1 className="page-title text-title font-semibold text-[var(--text)]">
            {tool.name}
          </h1>
          <p className="mt-1 max-w-[var(--layout-reading-max)] text-sm leading-6 text-[var(--text-muted)]">{tool.description}</p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-3">
          <p className="data-text m-0 text-xs text-[var(--text-muted)]">
            {getActiveProviders().length} active connections
          </p>
          {tool.docsUrl ? (
            <a
              href={tool.docsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-secondary min-h-11 px-3 text-sm"
            >
              Setup guide
              <Icon name="open_in_new" size={15} />
              <span className="sr-only">(opens in a new tab)</span>
            </a>
          ) : null}
        </div>
      </header>
      {keysLoadError && !loading ? (
        <LoadFailedState
          title="Tool data unavailable"
          message={keysLoadError}
          onRetry={() => { setLoading(true); setKeysLoadError(""); setReloadKey((k) => k + 1); }}
          className="mb-4"
        />
      ) : null}
      {loading ? (
        <section className="surface-panel" aria-busy="true" role="status">
          <span className="sr-only">Loading configuration</span>
          <header className="surface-panel__header">
            <span className="h-5 w-40 rounded-[var(--radius-compact)] bg-[var(--surface-muted)]" />
          </header>
          <div className="grid gap-3 px-4 py-4 sm:grid-cols-[minmax(0,1fr)_6rem] sm:items-center">
            <span className="h-8 w-full max-w-md rounded-[var(--radius-compact)] bg-[var(--surface-muted)]" />
            <span className="h-10 w-24 rounded-[var(--radius-control)] bg-[var(--surface-muted)]" />
          </div>
        </section>
      ) : (
        <>
          {renderSetupLedger()}
          <section className="surface-panel min-w-0" aria-labelledby="tool-client-config-heading">
            <header className="surface-panel__header">
              <div className="min-w-0">
                <p className="text-micro font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">Client configuration</p>
                <h2 id="tool-client-config-heading" className="text-lg font-semibold text-[var(--text)]">Client-specific configuration</h2>
              </div>
            </header>
            <div className="min-w-0 p-4 sm:p-5">{renderToolCard()}</div>
          </section>
        </>
      )}
    </div>
  );
}
