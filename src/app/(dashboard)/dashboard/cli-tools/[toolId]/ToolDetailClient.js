"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import PropTypes from "prop-types";
import {
  PageHeader,
  DashboardPage,
  Panel,
  PanelHeader,
  PanelBody,
  Button,
  Badge,
  Input,
  Select,
  CopyButton,
  Disclosure,
  LoadFailedState,
  Loading,
  Icon,
} from "@/shared/components";
import { useOnDemandKey } from "@/shared/hooks/useOnDemandKey";
import { getGatewayOrigin } from "@/shared/utils/gatewayOrigin";
import { CLI_TOOL_BY_ID } from "../toolConfig";
import ToolSettingsForm from "../components/ToolSettingsForm";

function configTextOf(data) {
  if (!data || typeof data !== "object") return "";
  if (data.config !== undefined) {
    if (typeof data.config === "string") return data.config || "(empty)";
    return JSON.stringify(data.config, null, 2);
  }
  if (data.settings !== undefined) return JSON.stringify(data.settings ?? null, null, 2);
  return JSON.stringify(data, null, 2);
}

function buildSnippet(tool, base, apiBase, modelAlias, keyValue) {
  const key = keyValue || "<YOUR_API_KEY>";
  const model = modelAlias || "<MODEL_ALIAS>";
  if (tool.snippetKind === "claude") {
    return [
      `export ANTHROPIC_BASE_URL="${base}"`,
      `export ANTHROPIC_AUTH_TOKEN="${key}"`,
      `export ANTHROPIC_MODEL="${model}"`,
    ].join("\n");
  }
  if (tool.id === "copilot") {
    return [`Server URL: ${apiBase}`, `API key: ${key}`].join("\n");
  }
  return [`export OPENAI_BASE_URL="${apiBase}"`, `export OPENAI_API_KEY="${key}"`].join("\n");
}

export default function ToolDetailClient({ toolId }) {
  const tool = CLI_TOOL_BY_ID[toolId];
  const [origin, setOrigin] = useState("");
  const [settings, setSettings] = useState({ loading: true, data: null, error: "" });
  const [context, setContext] = useState({
    loading: true,
    providers: null,
    appSettings: null,
    tunnel: null,
    keys: null,
  });
  const [keyId, setKeyId] = useState("");
  const [customKey, setCustomKey] = useState("");
  const [modelAlias, setModelAlias] = useState("");
  const reveal = useOnDemandKey();

  useEffect(() => {
    // Resolve the page origin after mount so the visible URL matches between
    // the server render and the first client render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOrigin(getGatewayOrigin());
  }, []);

  const loadSettings = useCallback(async () => {
    if (!tool) return;
    setSettings((prev) => ({ ...prev, loading: true, error: "" }));
    try {
      const res = await fetch(tool.settingsEndpoint, { cache: "no-store" });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const message = data?.error || `HTTP ${res.status}`;
        setSettings({ loading: false, data: null, error: message });
        return;
      }
      setSettings({ loading: false, data: data || {}, error: "" });
    } catch (error) {
      setSettings({ loading: false, data: null, error: error?.message || "network error" });
    }
  }, [tool]);

  const loadContext = useCallback(async () => {
    setContext((prev) => ({ ...prev, loading: true }));
    const endpoints = [
      ["providers", "/api/providers?mode=full"],
      ["appSettings", "/api/settings"],
      ["tunnel", "/api/tunnel/status"],
      ["keys", "/api/keys"],
    ];
    const results = await Promise.all(
      endpoints.map(async ([key, url]) => {
        try {
          const res = await fetch(url, { cache: "no-store" });
          const data = await res.json().catch(() => null);
          if (!res.ok) return [key, { ok: false, error: `HTTP ${res.status}`, data: null }];
          return [key, { ok: true, data, error: "" }];
        } catch (error) {
          return [key, { ok: false, error: error?.message || "network error", data: null }];
        }
      })
    );
    const next = { loading: false };
    for (const [key, value] of results) next[key] = value;
    setContext(next);
  }, []);

  useEffect(() => {
    // Initial reads for the detail page.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadSettings();
  }, [loadSettings]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadContext();
  }, [loadContext]);

  if (!tool) return null;

  const keys = context.keys?.ok && Array.isArray(context.keys.data?.keys) ? context.keys.data.keys : [];
  const selectedKey = keyId ? keys.find((key) => key.id === keyId) : null;
  const revealedKey = keyId ? reveal.revealedFor(keyId) : "";

  const providersOk = context.providers?.ok;
  const connections = providersOk && Array.isArray(context.providers.data?.connections) ? context.providers.data.connections : [];
  const activeConnections = connections.filter((conn) => conn.isActive !== false).length;

  const tunnelInfo = context.tunnel?.ok ? context.tunnel.data : null;
  const cfTunnel = tunnelInfo?.tunnel || {};
  const tsInfo = tunnelInfo?.tailscale || {};
  const cfEnabled = Boolean(cfTunnel.enabled || cfTunnel.settingsEnabled);
  const cfUrl = cfTunnel.publicUrl || cfTunnel.tunnelUrl || "";
  const tsEnabled = Boolean(tsInfo.enabled || tsInfo.settingsEnabled);
  const tsUrl = tsInfo.tunnelUrl || tsInfo.publicUrl || "";

  let base = origin || "";
  let urlSource = "This dashboard origin";
  if (cfEnabled && cfUrl) {
    base = cfUrl;
    urlSource = "Cloudflare tunnel";
  } else if (tsEnabled && tsUrl) {
    base = tsUrl;
    urlSource = "Tailscale tunnel";
  }
  base = base.replace(/\/+$/, "");
  const apiBase = base ? (tool.snippetKind === "claude" ? base : `${base}/v1`) : "";
  const snippetKey = revealedKey || customKey.trim();
  const snippet = origin
    ? buildSnippet(tool, base, base ? `${base}/v1` : "", modelAlias, snippetKey)
    : "";
  const currentConfig = configTextOf(settings.data);
  const configPath =
    settings.data?.settingsPath ||
    settings.data?.configPath ||
    settings.data?.globalStatePath ||
    settings.data?.authPath ||
    "";

  const snippetDisplay = snippet || "Loading gateway URL...";

  return (
    <DashboardPage>
      <PageHeader
        eyebrow="CLI Tools"
        title={tool.name}
        description={tool.description}
        actions={
          <a
            href={tool.guideUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="hit-target inline-flex min-h-11 items-center justify-center gap-2 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-4 text-sm font-medium text-[var(--text)] transition-colors hover:bg-[var(--surface-hover)]"
          >
            <Icon name="open_in_new" size={18} />
            {tool.guideLabel}
          </a>
        }
      />

      <div className="flex min-w-0 flex-col gap-5">
        <Panel>
          <PanelHeader
            title="Connection"
            actions={
              <Link href="/dashboard/cli-tools" className="hit-target inline-flex min-h-11 items-center gap-1 text-sm font-medium text-[var(--accent)]">
                <Icon name="chevron_left" size={18} className="rtl:-scale-x-100" />
                All CLI tools
              </Link>
            }
          />
          <PanelBody className="flex flex-col gap-4">
            {context.loading ? <Loading label="Loading gateway details" rows={2} /> : null}

            <dl className="m-0 grid gap-4 sm:grid-cols-2">
              <div className="min-w-0">
                <dt className="text-xs font-medium text-[var(--text-muted)]">Gateway URL</dt>
                <dd className="m-0 mt-1 flex flex-wrap items-center gap-2">
                  <code className="data-text min-w-0 break-all rounded-[var(--radius-compact)] bg-[var(--surface-muted)] px-2 py-1 text-[13px] text-[var(--text)]">
                    {base || "N/A"}
                  </code>
                  <CopyButton value={base} label="Copy" ariaLabel="Copy gateway URL" />
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs font-medium text-[var(--text-muted)]">
                  {tool.snippetKind === "claude" ? "Anthropic base URL" : "OpenAI compatible base URL"}
                </dt>
                <dd className="m-0 mt-1 flex flex-wrap items-center gap-2">
                  <code className="data-text min-w-0 break-all rounded-[var(--radius-compact)] bg-[var(--surface-muted)] px-2 py-1 text-[13px] text-[var(--text)]">
                    {apiBase || "N/A"}
                  </code>
                  <CopyButton value={apiBase} label="Copy" ariaLabel="Copy client base URL" />
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs font-medium text-[var(--text-muted)]">URL source</dt>
                <dd className="m-0 mt-1 text-sm text-[var(--text)]">{urlSource}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs font-medium text-[var(--text-muted)]">Active provider connections</dt>
                <dd className="m-0 mt-1 text-sm text-[var(--text)]">
                  {context.loading ? "Loading" : providersOk ? String(activeConnections) : "N/A"}
                </dd>
              </div>
            </dl>

            {context.tunnel && !context.tunnel.ok ? (
              <p className="m-0 rounded-[var(--radius-control)] border border-[var(--warning)] bg-[var(--warning-wash)] px-3 py-2 text-sm leading-5 text-[var(--text)]">
                Tunnel status could not be loaded ({context.tunnel.error}). Showing the dashboard origin; it may not be reachable from other machines.
              </p>
            ) : null}
            {context.providers && !context.providers.ok ? (
              <p className="m-0 rounded-[var(--radius-control)] border border-[var(--warning)] bg-[var(--warning-wash)] px-3 py-2 text-sm leading-5 text-[var(--text)]">
                Provider connections could not be loaded ({context.providers.error}). The active connection count is N/A.
              </p>
            ) : null}
            {providersOk && activeConnections === 0 ? (
              <p className="m-0 rounded-[var(--radius-control)] border border-[var(--warning)] bg-[var(--warning-wash)] px-3 py-2 text-sm leading-5 text-[var(--text)]">
                No active provider connections yet. Add one on the Providers page before sending requests.
              </p>
            ) : null}

            <div className="flex min-w-0 flex-col gap-3 border-t border-[var(--border-subtle)] pt-4">
              <h3 className="m-0 text-sm font-semibold text-[var(--text)]">API key</h3>
              {context.keys && !context.keys.ok ? (
                <LoadFailedState
                  title="API keys could not be loaded"
                  message={`${context.keys.error}. You can still paste a key below.`}
                  onRetry={loadContext}
                  retrying={context.loading}
                />
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  <Select
                    label="Stored gateway key"
                    value={keyId}
                    onChange={(event) => {
                      setKeyId(event.target.value);
                      if (event.target.value) setCustomKey("");
                    }}
                    helper={
                      context.loading
                        ? "Loading keys..."
                        : keys.length === 0
                          ? "No gateway keys stored. Create one on Endpoint & keys."
                          : "Stored keys are masked until you reveal one."
                    }
                    disabled={context.loading}
                  >
                    <option value="">None selected</option>
                    {keys.map((key) => (
                      <option key={key.id} value={key.id}>
                        {key.name || key.id} ({key.maskedKey || "masked"})
                      </option>
                    ))}
                  </Select>
                  <Input
                    label="Custom key"
                    type="password"
                    autoComplete="off"
                    value={customKey}
                    onChange={(event) => {
                      setCustomKey(event.target.value);
                      if (event.target.value) {
                        setKeyId("");
                        reveal.reset();
                      }
                    }}
                    placeholder="Paste a gateway key to use in the snippet"
                  />
                </div>
              )}

              {selectedKey ? (
                <div className="flex min-w-0 flex-col gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="data-text min-w-0 break-all rounded-[var(--radius-compact)] bg-[var(--surface-muted)] px-2 py-1 text-[13px] text-[var(--text)]">
                      {selectedKey.maskedKey || "N/A"}
                    </span>
                    {revealedKey ? (
                      <>
                        <CopyButton value={revealedKey} label="Copy key" ariaLabel="Copy revealed API key" />
                        <Button variant="ghost" size="sm" onClick={() => reveal.hide()}>
                          Hide key
                        </Button>
                      </>
                    ) : (
                      <Button
                        variant="secondary"
                        size="sm"
                        icon="visibility"
                        onClick={() => reveal.reveal(keyId)}
                        disabled={Boolean(reveal.pending)}
                      >
                        {reveal.pending === "reveal" ? "Revealing..." : "Reveal key"}
                      </Button>
                    )}
                  </div>
                  {revealedKey ? (
                    <pre className="code-surface data-text m-0 max-h-32 overflow-auto whitespace-pre-wrap break-all rounded-[var(--radius-control)] border border-[var(--border)] p-3 text-[13px]">
                      {revealedKey}
                    </pre>
                  ) : null}
                  {reveal.error ? (
                    <p role="alert" className="m-0 text-sm text-[var(--danger)]">
                      {reveal.error}{" "}
                      <button
                        type="button"
                        onClick={() => reveal.retry()}
                        className="hit-target inline-flex min-h-11 items-center font-medium text-[var(--accent)] underline"
                      >
                        Retry
                      </button>
                    </p>
                  ) : null}
                  <p className="m-0 text-xs leading-5 text-[var(--text-muted)]">
                    Reveal shows one key for 30 seconds and is recorded in the audit log.
                  </p>
                </div>
              ) : null}
              {!selectedKey && keys.length === 0 && !customKey ? (
                <Link href="/dashboard" className="hit-target inline-flex min-h-11 w-fit items-center gap-1 text-sm font-medium text-[var(--accent)]">
                  Open Endpoint &amp; keys
                  <Icon name="arrow_forward" size={16} className="rtl:-scale-x-100" />
                </Link>
              ) : null}
            </div>
          </PanelBody>
        </Panel>

        <Panel>
          <PanelHeader title="Setup snippet" />
          <PanelBody className="flex flex-col gap-3">
            <div className="flex min-w-0 flex-wrap items-end gap-2">
              <Input
                label="Model alias for the snippet (optional)"
                placeholder="cc/claude-sonnet-5"
                value={modelAlias}
                onChange={(event) => setModelAlias(event.target.value)}
                wrapperClassName="w-full sm:w-56"
                className="h-11"
              />
              <CopyButton value={snippet} label="Copy snippet" ariaLabel="Copy setup snippet" />
            </div>
            <pre className="code-surface data-text m-0 max-w-full overflow-x-auto whitespace-pre-wrap break-all rounded-[var(--radius-control)] border border-[var(--border)] p-4 text-[13px] leading-[18px]">
              {snippetDisplay}
            </pre>
            <p className="m-0 text-xs leading-5 text-[var(--text-muted)]">
              {snippetKey
                ? "The snippet includes the selected key. Treat copied commands as secret."
                : "The snippet uses a placeholder key. Select or paste a key above to include it."}
            </p>
          </PanelBody>
        </Panel>

        <Panel>
          <PanelHeader
            title="Settings"
            actions={
              settings.data ? (
                <Badge tone={settings.data.installed === false ? "neutral" : "success"} dot>
                  {settings.data.installed === false ? "Not detected" : "Detected"}
                </Badge>
              ) : null
            }
          />
          <PanelBody className="flex flex-col gap-4">
            {settings.loading ? <Loading label="Loading tool settings" rows={3} /> : null}
            {!settings.loading && settings.error ? (
              <LoadFailedState
                title="Could not load tool settings"
                message={`${settings.error}. Retry before editing so existing values are not overwritten.`}
                onRetry={loadSettings}
                retrying={settings.loading}
              />
            ) : null}
            {!settings.loading && !settings.error && settings.data ? (
              <>
                <dl className="m-0 grid gap-3 sm:grid-cols-2">
                  <div className="min-w-0">
                    <dt className="text-xs font-medium text-[var(--text-muted)]">KRouter9 configuration</dt>
                    <dd className="m-0 mt-1">
                      <Badge tone={settings.data.hasKRouter9 ? "success" : "neutral"} dot>
                        {settings.data.hasKRouter9 ? "Configured" : "Not configured"}
                      </Badge>
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-xs font-medium text-[var(--text-muted)]">Config path</dt>
                    <dd className="data-text m-0 mt-1 break-all text-[13px] text-[var(--text)]">{configPath || "N/A"}</dd>
                  </div>
                </dl>

                <ToolSettingsForm
                  tool={tool}
                  statusData={settings.data}
                  apiKeys={keys}
                  onSaved={loadSettings}
                />

                <Disclosure summary="View current configuration (masked)">
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-[var(--text-muted)]">Secrets are masked by the gateway.</span>
                      <CopyButton value={currentConfig} label="Copy config" ariaLabel="Copy current configuration" />
                    </div>
                    <pre className="code-surface data-text m-0 max-h-80 max-w-full overflow-auto whitespace-pre-wrap break-all rounded-[var(--radius-control)] border border-[var(--border)] p-3 text-[13px] leading-[18px]">
                      {currentConfig || "No configuration file found."}
                    </pre>
                  </div>
                </Disclosure>
              </>
            ) : null}
          </PanelBody>
        </Panel>
      </div>
    </DashboardPage>
  );
}

ToolDetailClient.propTypes = {
  toolId: PropTypes.string.isRequired,
};
