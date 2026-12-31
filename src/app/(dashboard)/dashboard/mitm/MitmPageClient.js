"use client";
/* eslint-disable react-hooks/immutability */

import { useState, useEffect } from "react";
import { AlertTriangle, Network, ShieldCheck } from "lucide-react";
import { MITM_TOOLS } from "@/shared/constants/cliTools";
import { getModelsByProviderId } from "@/shared/constants/models";
import { isOpenAICompatibleProvider, isAnthropicCompatibleProvider } from "@/shared/constants/providers";
import { MitmServerCard, MitmToolCard } from "@/app/(dashboard)/dashboard/cli-tools/components";
import LoadFailedState from "@/shared/components/LoadFailedState";

const SETUP_STEPS = [
  {
    title: "Start the interception server",
    body: "Start MITM Server and trust the local certificate when prompted. The server must be running before DNS can be enabled for a tool.",
  },
  {
    title: "Enable DNS for a tool",
    body: "Expand a tool route and turn on DNS. The first change can ask for your sudo password to edit the hosts file and flush the DNS cache.",
  },
  {
    title: "Map models and restart the tool",
    body: "Map each tool model to a KRouter9 model, then restart the tool to apply the change.",
  },
];

// Each loader throws on a non-2xx so a failed load never renders as "no data".
async function loadJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} failed (HTTP ${res.status})`);
  return res.json();
}

export default function MitmPageClient() {
  const [connections, setConnections] = useState([]);
  const [apiKeys, setApiKeys] = useState([]);
  const [modelAliases, setModelAliases] = useState({});
  const [cloudEnabled, setCloudEnabled] = useState(false);
  const [expandedTool, setExpandedTool] = useState(null);
  const [mitmStatus, setMitmStatus] = useState({ running: false, certExists: false, dnsStatus: {}, hasCachedPassword: false });
  const [loadError, setLoadError] = useState(false);
  // Aliases and settings are secondary: a failure warns inline, never hides the page.
  const [secondaryFailures, setSecondaryFailures] = useState([]);
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    loadAll();
  }, []);

  const loadAll = async () => {
    const [providers, keys, aliases, settings] = await Promise.allSettled([
      loadJson("/api/providers?mode=full").then((data) => setConnections(data.connections || [])),
      loadJson("/api/keys").then((data) => setApiKeys(data.keys || [])),
      loadJson("/api/models/alias").then((data) => setModelAliases(data.aliases || {})),
      loadJson("/api/settings").then((data) => setCloudEnabled(data.cloudEnabled || false)),
    ]);
    setLoadError([providers, keys].some((result) => result.status === "rejected"));
    setSecondaryFailures([
      aliases.status === "rejected" ? "model aliases" : null,
      settings.status === "rejected" ? "settings" : null,
    ].filter(Boolean));
  };

  const retryLoad = async () => {
    setRetrying(true);
    try {
      await loadAll();
    } finally {
      setRetrying(false);
    }
  };

  const getActiveProviders = () => connections.filter(c => c.isActive !== false);

  const hasActiveProviders = () => {
    const active = getActiveProviders();
    return active.some(conn =>
      getModelsByProviderId(conn.provider).length > 0 ||
      isOpenAICompatibleProvider(conn.provider) ||
      isAnthropicCompatibleProvider(conn.provider)
    );
  };

  const mitmTools = Object.entries(MITM_TOOLS);

  const dnsEnabledCount = Object.values(mitmStatus.dnsStatus || {}).filter(Boolean).length;

  return (
    <div className="mitm-page flex min-w-0 max-w-full flex-col gap-5 px-1 sm:px-0">
      <header className="mitm-header flex flex-col gap-3 border-b border-[var(--border)] pb-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <p className="text-micro font-semibold uppercase tracking-[0.04em] text-[var(--accent)]">System</p>
          <h1 className="page-title text-title font-semibold">MITM Proxy</h1>
          <p className="mt-1 max-w-[72ch] text-sm leading-relaxed text-[var(--text-muted)]">
            Local certificate interception for supported tools. Start the server, enable DNS per tool, then map models to KRouter9.
          </p>
        </div>
        {!loadError ? (
          <dl className="mitm-status-strip m-0 grid grid-cols-3 gap-px overflow-hidden rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--border-subtle)]">
            <div className="flex min-w-0 flex-col gap-0.5 bg-[var(--surface)] px-3 py-2">
              <dt className="text-micro text-[var(--text-muted)]">Server</dt>
              <dd className="m-0 text-sm font-semibold text-[var(--text)]">{mitmStatus.running ? "Running" : "Stopped"}</dd>
            </div>
            <div className="flex min-w-0 flex-col gap-0.5 bg-[var(--surface)] px-3 py-2">
              <dt className="text-micro text-[var(--text-muted)]">Certificate</dt>
              <dd className="m-0 text-sm font-semibold text-[var(--text)]">{mitmStatus.certExists ? "Present" : "Not found"}</dd>
            </div>
            <div className="flex min-w-0 flex-col gap-0.5 bg-[var(--surface)] px-3 py-2">
              <dt className="text-micro text-[var(--text-muted)]">DNS routes</dt>
              <dd className="data-text m-0 text-sm font-semibold text-[var(--text)]">{dnsEnabledCount} / {mitmTools.length}</dd>
            </div>
          </dl>
        ) : null}
      </header>

      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-2">
        <section
          className="mitm-warning-panel flex items-start gap-3 rounded-[var(--radius-surface)] border border-[var(--warning)] bg-[var(--warning-wash)] p-4 sm:p-5"
          aria-labelledby="mitm-traffic-warning-title"
        >
          <AlertTriangle size={20} strokeWidth={1.75} className="mt-0.5 shrink-0 text-[var(--warning)]" aria-hidden="true" />
          <div className="min-w-0">
            <h2 id="mitm-traffic-warning-title" className="m-0 text-sm font-semibold text-[var(--text)]">Traffic interception warning</h2>
            <p className="mt-1 text-sm leading-relaxed text-[var(--text-muted)]">
              MITM intercepts HTTPS traffic from IDE tools through a local certificate authority and redirects requests to your providers. Every intercepted request passes through this gateway while the server runs.
            </p>
          </div>
        </section>
        <section
          className="mitm-danger-panel flex items-start gap-3 rounded-[var(--radius-surface)] border border-[var(--danger)] bg-[var(--danger-wash)] p-4 sm:p-5"
          aria-labelledby="mitm-account-risk-title"
        >
          <AlertTriangle size={20} strokeWidth={1.75} className="mt-0.5 shrink-0 text-[var(--danger)]" aria-hidden="true" />
          <div className="min-w-0">
            <h2 id="mitm-account-risk-title" className="m-0 text-sm font-semibold text-[var(--text)]">Account risk</h2>
            <p className="mt-1 text-sm leading-relaxed text-[var(--text-muted)]">
              Interception may violate a tool provider&apos;s terms and can put the associated account at risk. Use only when you understand the impact.
            </p>
          </div>
        </section>
      </div>

      {loadError ? (
        <LoadFailedState
          title="Couldn't load MITM data"
          message="Providers or API keys could not be loaded, so server and tool routes are hidden instead of showing empty data. Retry to load them again."
          onRetry={retryLoad}
          retrying={retrying}
        />
      ) : (
        <>
          {secondaryFailures.length > 0 && (
            <div
              data-testid="secondary-load-warning"
              role="status"
              className="mitm-secondary-warning flex items-start gap-2 rounded-[var(--radius-control)] border border-[var(--warning)] bg-[var(--warning-wash)] px-4 py-3 text-sm text-[var(--text)]"
            >
              <AlertTriangle size={16} strokeWidth={1.75} className="mt-0.5 shrink-0 text-[var(--warning)]" aria-hidden="true" />
              <span>Couldn&apos;t load {secondaryFailures.join(" and ")}. Server and tool routes are shown; alias mapping and cloud options may use defaults until you reload.</span>
            </div>
          )}

          <SurfacePanel
            id="mitm-setup"
            title="Setup steps"
            summary="Server first, then DNS per tool, then model mappings."
          >
            <ol className="mitm-steps m-0 flex list-none flex-col p-0">
              {SETUP_STEPS.map((step, index) => (
                <li
                  key={step.title}
                  className={`flex min-w-0 items-start gap-3 px-4 py-3 sm:px-5${index > 0 ? " border-t border-[var(--border-subtle)]" : ""}`}
                >
                  <span
                    className="mitm-step-index data-text inline-flex size-7 shrink-0 items-center justify-center rounded-[var(--radius-compact)] border border-[var(--accent)] bg-[var(--accent-pill-bg)] text-xs font-semibold text-[var(--accent)]"
                    aria-hidden="true"
                  >
                    {index + 1}
                  </span>
                  <div className="min-w-0">
                    <h3 className="m-0 text-sm font-semibold text-[var(--text)]">{step.title}</h3>
                    <p className="mt-0.5 text-sm leading-relaxed text-[var(--text-muted)]">{step.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </SurfacePanel>

          <SurfacePanel
            id="mitm-server"
            title="Interception server"
            summary={mitmStatus.running ? "Server running" : "Server stopped"}
            icon={ShieldCheck}
          >
            <div className="p-4 sm:p-5">
              <MitmServerCard apiKeys={apiKeys} cloudEnabled={cloudEnabled} onStatusChange={setMitmStatus} />
            </div>
          </SurfacePanel>

          <SurfacePanel
            id="mitm-tools"
            title="Tool routes"
            summary={`${mitmTools.length} interception target${mitmTools.length === 1 ? "" : "s"}`}
            icon={Network}
          >
            {mitmTools.length === 0 ? (
              <div className="p-8 text-center text-sm text-[var(--text-muted)]">No MITM tools are available.</div>
            ) : (
              <ul className="m-0 list-none p-0">
                {mitmTools.map(([toolId, tool], index) => (
                  <li
                    key={toolId}
                    className={`min-w-0 p-3 sm:p-4${index > 0 ? " border-t border-[var(--border-subtle)]" : ""}`}
                  >
                    <MitmToolCard
                      tool={tool}
                      isExpanded={expandedTool === toolId}
                      onToggle={() => setExpandedTool(expandedTool === toolId ? null : toolId)}
                      serverRunning={mitmStatus.running}
                      dnsActive={mitmStatus.dnsStatus?.[toolId] || false}
                      hasCachedPassword={mitmStatus.hasCachedPassword || false}
                      needsSudoPassword={mitmStatus.needsSudoPassword !== false}
                      isWin={mitmStatus.isWin === true}
                      activeProviders={getActiveProviders()}
                      hasActiveProviders={hasActiveProviders()}
                      modelAliases={modelAliases}
                      cloudEnabled={cloudEnabled}
                      onDnsChange={(data) => setMitmStatus(prev => ({ ...prev, dnsStatus: data.dnsStatus ?? prev.dnsStatus }))}
                    />
                  </li>
                ))}
              </ul>
            )}
          </SurfacePanel>
        </>
      )}
    </div>
  );
}

function SurfacePanel({ id, title, summary, icon: Icon, children }) {
  return (
    <section
      id={id}
      className="mitm-surface-panel min-w-0 overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-panel)]"
      aria-labelledby={`${id}-title`}
    >
      <header className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 border-b border-[var(--border-subtle)] px-4 py-3 sm:px-5">
        {Icon ? <Icon size={18} strokeWidth={1.75} className="shrink-0 text-[var(--text-muted)]" aria-hidden="true" /> : null}
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <h2 id={`${id}-title`} className="text-sm font-semibold text-[var(--text)]">{title}</h2>
          <p className="text-xs text-[var(--text-muted)]">{summary}</p>
        </div>
      </header>
      {children}
    </section>
  );
}
