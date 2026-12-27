"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Badge,
  Button,
  DashboardPage,
  Icon,
  Input,
  LoadFailedState,
  Loading,
  Modal,
  PageHeader,
  Panel,
  PanelBody,
  PanelHeader,
  Select,
} from "@/shared/components";
import { MITM_TOOLS } from "@/shared/constants/cliTools";
import { TOOL_HOSTS } from "@/shared/constants/mitmToolHosts";
import { pickDefaultKeyId, labelForMaskedKey, isRunBlocked } from "@/lib/maskedKeyClient";
import { useOnDemandKey } from "@/shared/hooks/useOnDemandKey";
import { getGatewayOrigin, isDefaultGatewayOrigin } from "@/shared/utils/gatewayOrigin";
import { buildModelGroups } from "@/shared/utils/selectableModels";
import { useNotificationStore } from "@/store/notificationStore";

const SETUP_STEPS = [
  {
    title: "Start the interception server",
    body: "Start the MITM server and trust the local certificate when prompted. The server must be running before DNS can be enabled for a tool.",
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

const EMPTY_TOOL_STATE = {
  mappings: {},
  mappingsLoading: false,
  mappingsLoaded: false,
  mappingsError: "",
  actionBusy: false,
  actionError: "",
  warning: "",
  savingAlias: "",
  mappingError: "",
};

function errorFromResponse(data, fallback) {
  return data?.error || fallback;
}

export default function MitmPageClient() {
  const successToast = useNotificationStore((s) => s.success);

  const [connections, setConnections] = useState(null);
  const [apiKeys, setApiKeys] = useState(null);
  const [modelAliases, setModelAliases] = useState({});
  const [cloudEnabled, setCloudEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [retrying, setRetrying] = useState(false);
  const [hardError, setHardError] = useState("");
  const [secondaryFailures, setSecondaryFailures] = useState([]);

  const [mitmStatus, setMitmStatus] = useState(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [statusError, setStatusError] = useState("");
  const [statusRetrying, setStatusRetrying] = useState(false);

  const [selectedKeyId, setSelectedKeyId] = useState("");
  const [manualApiKey, setManualApiKey] = useState("");
  const [routerBaseUrl, setRouterBaseUrl] = useState("");
  const [serverBusy, setServerBusy] = useState("");
  const [serverError, setServerError] = useState("");

  const [sudoRequest, setSudoRequest] = useState(null);
  const [sudoInput, setSudoInput] = useState("");
  const [sudoError, setSudoError] = useState("");
  const [sudoBusy, setSudoBusy] = useState("");

  const [portConflict, setPortConflict] = useState(null);
  const [portConflictError, setPortConflictError] = useState("");
  const conflictPasswordRef = useRef("");

  const [expandedTool, setExpandedTool] = useState(null);
  const [toolStates, setToolStates] = useState({});
  const [picker, setPicker] = useState(null);

  const onDemand = useOnDemandKey();

  const loadAll = useCallback(async () => {
    const loadJson = async (url) => {
      const res = await fetch(url, { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(errorFromResponse(data, `HTTP ${res.status}`));
      return data;
    };
    const [providersRes, keysRes, aliasesRes, settingsRes] = await Promise.allSettled([
      loadJson("/api/providers?mode=full"),
      loadJson("/api/keys"),
      loadJson("/api/models/alias"),
      loadJson("/api/settings"),
    ]);

    const hardFailures = [];
    if (providersRes.status === "fulfilled") {
      setConnections(
        Array.isArray(providersRes.value?.connections) ? providersRes.value.connections : []
      );
    } else {
      hardFailures.push("provider connections");
    }
    if (keysRes.status === "fulfilled") {
      setApiKeys(Array.isArray(keysRes.value?.keys) ? keysRes.value.keys : []);
    } else {
      hardFailures.push("API keys");
    }
    const softFailures = [];
    if (aliasesRes.status === "fulfilled") {
      const aliases = aliasesRes.value?.aliases;
      setModelAliases(aliases && typeof aliases === "object" && !Array.isArray(aliases) ? aliases : {});
    } else {
      softFailures.push("model aliases");
    }
    if (settingsRes.status === "fulfilled") {
      setCloudEnabled(settingsRes.value?.cloudEnabled === true);
    } else {
      softFailures.push("settings");
    }
    setHardError(
      hardFailures.length ? `Could not load ${hardFailures.join(" and ")}.` : ""
    );
    setSecondaryFailures(softFailures);
    setLoading(false);
    setRetrying(false);
  }, []);

  const fetchStatus = useCallback(async () => {
    setStatusError("");
    try {
      const res = await fetch("/api/cli-tools/antigravity-mitm", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(errorFromResponse(data, `HTTP ${res.status}`));
      setMitmStatus({
        running: data.running === true,
        pid: data.pid ?? null,
        certExists: data.certExists === true,
        certTrusted: data.certTrusted === true,
        dnsStatus: data.dnsStatus || {},
        hasCachedPassword: data.hasCachedPassword === true,
        isWin: data.isWin === true,
        needsSudoPassword: data.needsSudoPassword !== false,
        isAdmin: data.isAdmin !== false,
        mitmRouterBaseUrl: data.mitmRouterBaseUrl || "",
      });
      if (data.mitmRouterBaseUrl) {
        setRouterBaseUrl(
          isDefaultGatewayOrigin(data.mitmRouterBaseUrl)
            ? getGatewayOrigin({ loopback: true })
            : data.mitmRouterBaseUrl
        );
      }
    } catch (error) {
      setMitmStatus(null);
      setStatusError(error?.message || "network error");
    } finally {
      setStatusLoading(false);
      setStatusRetrying(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadAll();
     
    fetchStatus();
  }, [loadAll, fetchStatus]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRouterBaseUrl((current) => current || getGatewayOrigin({ loopback: true }));
  }, []);

  useEffect(() => {
    const keys = apiKeys || [];
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSelectedKeyId(pickDefaultKeyId(keys) || "");
    onDemand.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiKeys]);

  useEffect(
    () => () => {
      conflictPasswordRef.current = "";
    },
    []
  );

  const patchToolState = (toolId, patchOrFn) => {
    setToolStates((prev) => {
      const current = { ...EMPTY_TOOL_STATE, ...(prev[toolId] || {}) };
      const patch = typeof patchOrFn === "function" ? patchOrFn(current) : patchOrFn;
      return { ...prev, [toolId]: { ...current, ...patch } };
    });
  };

  const maskedKeys = apiKeys || [];
  const mitmTools = useMemo(() => Object.entries(MITM_TOOLS), []);
  const activeConnections = useMemo(
    () => (connections || []).filter((conn) => conn.isActive !== false),
    [connections]
  );
  const modelGroups = useMemo(() => {
    try {
      return buildModelGroups({
        connections: activeConnections,
        allConnections: connections || [],
        modelAliases,
      });
    } catch {
      return {};
    }
  }, [activeConnections, connections, modelAliases]);
  const hasSelectableModels = useMemo(
    () =>
      Object.values(modelGroups).some((group) =>
        (group.models || []).some((model) => !model.isPlaceholder)
      ),
    [modelGroups]
  );

  const keyBlocked = isRunBlocked({
    keys: maskedKeys,
    selectedId: selectedKeyId,
    loading: false,
    keysError: "",
  });

  const canSkipSudo =
    mitmStatus?.isWin === true ||
    mitmStatus?.hasCachedPassword === true ||
    mitmStatus?.needsSudoPassword === false;

  const executePrivileged = async (description, run, onError) => {
    if (!mitmStatus) return;
    if (canSkipSudo) {
      const result = await run("");
      if (result && result.ok === false) onError?.(result.error || "Action failed.");
      return;
    }
    setSudoError("");
    setSudoInput("");
    setSudoRequest({ description, run, onError });
  };

  const confirmSudo = async () => {
    if (!sudoRequest || sudoBusy) return;
    if (!sudoInput.trim()) {
      setSudoError("Sudo password is required.");
      return;
    }
    setSudoBusy(true);
    setSudoError("");
    try {
      const result = await sudoRequest.run(sudoInput);
      if (result && result.ok === false) {
        setSudoError(result.error || "Action failed.");
        return;
      }
      setSudoRequest(null);
      setSudoInput("");
    } finally {
      setSudoBusy("");
    }
  };

  const closeSudo = () => {
    if (sudoBusy) return;
    setSudoRequest(null);
    setSudoInput("");
    setSudoError("");
  };

  const runStart = async (password, forceKillPort443 = false) => {
    setServerBusy(forceKillPort443 ? "kill-start" : "start");
    setServerError("");
    try {
      let apiKey = "";
      if (maskedKeys.length > 0) {
        if (!selectedKeyId) throw new Error("Select an API key before starting the server.");
        let resolved = "";
        await onDemand.withKey(
          selectedKeyId,
          (raw) => {
            resolved = raw;
          },
          "start"
        );
        apiKey = resolved;
        if (!apiKey) {
          throw new Error(
            "The selected API key could not be revealed. Close this dialog, retry the reveal, or pick another key."
          );
        }
      } else {
        apiKey = manualApiKey.trim();
        if (!apiKey) throw new Error("Enter an API key before starting the server.");
      }

      const res = await fetch("/api/cli-tools/antigravity-mitm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          apiKey,
          sudoPassword: password || "",
          mitmRouterBaseUrl: routerBaseUrl.trim() || getGatewayOrigin({ loopback: true }),
          forceKillPort443,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const error = new Error(
          errorFromResponse(data, `Starting the MITM server failed (HTTP ${res.status}).`)
        );
        if (data.code === "PORT_443_BUSY" && data.portOwner) {
          error.portOwner = data.portOwner;
          error.portPassword = password || "";
        }
        throw error;
      }
      await fetchStatus();
      successToast("MITM server started.", "MITM");
      return { ok: true };
    } catch (error) {
      if (error?.portOwner) {
        conflictPasswordRef.current = error.portPassword || "";
        setPortConflict({ owner: error.portOwner });
        setPortConflictError("");
        return { ok: true };
      }
      return { ok: false, error: error?.message || "Starting the MITM server failed." };
    } finally {
      setServerBusy("");
    }
  };

  const runStop = async (password) => {
    setServerBusy("stop");
    setServerError("");
    try {
      const res = await fetch("/api/cli-tools/antigravity-mitm", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sudoPassword: password || "" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          errorFromResponse(data, `Stopping the MITM server failed (HTTP ${res.status}).`)
        );
      }
      await fetchStatus();
      successToast("MITM server stopped.", "MITM");
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error?.message || "Stopping the MITM server failed." };
    } finally {
      setServerBusy("");
    }
  };

  const runTrust = async (password) => {
    setServerBusy("trust-cert");
    setServerError("");
    try {
      const res = await fetch("/api/cli-tools/antigravity-mitm", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "trust-cert", sudoPassword: password || "" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          errorFromResponse(data, `Trusting the certificate failed (HTTP ${res.status}).`)
        );
      }
      await fetchStatus();
      successToast("MITM certificate trusted.", "MITM");
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error?.message || "Trusting the certificate failed." };
    } finally {
      setServerBusy("");
    }
  };

  const handleStartClick = () => {
    if (serverBusy || !mitmStatus) return;
    if (mitmStatus.isWin && mitmStatus.isAdmin === false) {
      setServerError(
        "Administrator required: restart KRouter9 as Administrator to start the MITM server."
      );
      return;
    }
    executePrivileged(
      "Enter your sudo password to start the MITM server.",
      (password) => runStart(password, false),
      (message) => setServerError(message)
    );
  };

  const handleStopClick = () => {
    if (serverBusy || !mitmStatus) return;
    executePrivileged(
      "Enter your sudo password to stop the MITM server.",
      (password) => runStop(password),
      (message) => setServerError(message)
    );
  };

  const handleTrustClick = () => {
    if (serverBusy || !mitmStatus) return;
    executePrivileged(
      "Enter your sudo password to trust the local MITM certificate.",
      (password) => runTrust(password),
      (message) => setServerError(message)
    );
  };

  const handleKillAndStart = async () => {
    if (serverBusy) return;
    setPortConflictError("");
    const result = await runStart(conflictPasswordRef.current, true);
    if (result.ok === false) {
      setPortConflictError(result.error || "Starting the MITM server failed.");
      return;
    }
    conflictPasswordRef.current = "";
    setPortConflict(null);
  };

  const cancelPortConflict = () => {
    if (serverBusy) return;
    conflictPasswordRef.current = "";
    setPortConflictError("");
    setPortConflict(null);
  };

  const runDnsAction = async (toolId, action, password) => {
    patchToolState(toolId, { actionBusy: true, actionError: "", warning: "" });
    try {
      const res = await fetch("/api/cli-tools/antigravity-mitm", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tool: toolId, action, sudoPassword: password || "" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(errorFromResponse(data, `DNS ${action} failed (HTTP ${res.status}).`));
      }
      if (data.dnsStatus) {
        setMitmStatus((prev) => (prev ? { ...prev, dnsStatus: data.dnsStatus } : prev));
      } else {
        await fetchStatus();
      }
      const toolName = MITM_TOOLS[toolId]?.name || toolId;
      patchToolState(toolId, {
        actionBusy: false,
        warning: action === "enable" ? `Restart ${toolName} to apply the DNS change.` : "",
      });
      successToast(
        action === "enable" ? `DNS enabled for ${toolName}.` : `DNS disabled for ${toolName}.`,
        "MITM"
      );
      return { ok: true };
    } catch (error) {
      patchToolState(toolId, { actionBusy: false });
      return { ok: false, error: error?.message || `DNS ${action} failed.` };
    }
  };

  const handleDnsToggle = (toolId, action) => {
    if (toolStates[toolId]?.actionBusy) return;
    const toolName = MITM_TOOLS[toolId]?.name || toolId;
    executePrivileged(
      `Enter your sudo password to ${action === "enable" ? "enable" : "disable"} DNS for ${toolName}.`,
      (password) => runDnsAction(toolId, action, password),
      (message) => patchToolState(toolId, { actionError: message })
    );
  };

  const loadToolAliases = async (toolId) => {
    patchToolState(toolId, { mappingsLoading: true, mappingsError: "" });
    try {
      const res = await fetch(
        `/api/cli-tools/antigravity-mitm/alias?tool=${encodeURIComponent(toolId)}`,
        { cache: "no-store" }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(errorFromResponse(data, `HTTP ${res.status}`));
      const aliases =
        data.aliases && typeof data.aliases === "object" && !Array.isArray(data.aliases)
          ? data.aliases
          : {};
      patchToolState(toolId, {
        mappings: aliases,
        mappingsLoaded: true,
        mappingsLoading: false,
        mappingsError: "",
      });
    } catch (error) {
      patchToolState(toolId, {
        mappingsLoading: false,
        mappingsError: error?.message || "network error",
      });
    }
  };

  const toggleTool = (toolId) => {
    if (expandedTool === toolId) {
      setExpandedTool(null);
      return;
    }
    setExpandedTool(toolId);
    const state = toolStates[toolId] || EMPTY_TOOL_STATE;
    if (!state.mappingsLoaded && !state.mappingsLoading) {
      loadToolAliases(toolId);
    }
  };

  const saveMapping = async (toolId, alias, nextMappings) => {
    patchToolState(toolId, { savingAlias: alias, mappingError: "" });
    try {
      const res = await fetch("/api/cli-tools/antigravity-mitm/alias", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tool: toolId, mappings: nextMappings }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(errorFromResponse(data, `Save failed (HTTP ${res.status}).`));
      const saved =
        data.aliases && typeof data.aliases === "object" && !Array.isArray(data.aliases)
          ? data.aliases
          : nextMappings;
      patchToolState(toolId, {
        mappings: { ...saved },
        savingAlias: "",
        mappingError: "",
      });
      return true;
    } catch (error) {
      patchToolState(toolId, {
        savingAlias: "",
        mappingError: `Mapping for ${alias} was not saved: ${error?.message || "network error"}.`,
      });
      return false;
    }
  };

  const handleMappingChange = (toolId, alias, value) => {
    patchToolState(toolId, (cur) => ({
      mappings: { ...cur.mappings, [alias]: value },
      mappingError: "",
    }));
  };

  const handleMappingBlur = (toolId, alias, value) => {
    const current = toolStates[toolId] || EMPTY_TOOL_STATE;
    saveMapping(toolId, alias, { ...current.mappings, [alias]: value });
  };

  const handleClearMapping = (toolId, alias) => {
    const current = toolStates[toolId] || EMPTY_TOOL_STATE;
    const next = { ...current.mappings, [alias]: "" };
    patchToolState(toolId, { mappings: next, mappingError: "" });
    saveMapping(toolId, alias, next);
  };

  const handlePickModel = (model) => {
    if (!picker || !model?.value) return;
    const { toolId, alias } = picker;
    const current = toolStates[toolId] || EMPTY_TOOL_STATE;
    const next = { ...current.mappings, [alias]: model.value };
    patchToolState(toolId, { mappings: next, mappingError: "" });
    setPicker(null);
    saveMapping(toolId, alias, next);
  };

  const retryPrimary = () => {
    setRetrying(true);
    loadAll();
  };

  const retryStatus = () => {
    setStatusRetrying(true);
    fetchStatus();
  };

  const dnsEnabledCount = Object.values(mitmStatus?.dnsStatus || {}).filter(Boolean).length;
  const serverStatusText = statusLoading && !mitmStatus
    ? "Checking"
    : statusError
      ? "Unavailable"
      : mitmStatus?.running
        ? "Running"
        : "Stopped";
  const certStatusText = statusError
    ? "Unavailable"
    : !mitmStatus
      ? "Checking"
      : mitmStatus.certTrusted
        ? "Trusted"
        : mitmStatus.certExists
          ? "Present"
          : "Not found";
  const dnsStatusText = statusError
    ? "Unavailable"
    : !mitmStatus
      ? "Checking"
      : `${dnsEnabledCount} / ${mitmTools.length}`;

  return (
    <DashboardPage>
      <PageHeader
        eyebrow="System"
        title="MITM Proxy"
        description="Local certificate interception for supported tools. Start the server, enable DNS per tool, then map models to KRouter9."
      />

      <div className="flex min-w-0 flex-col gap-5">
        {!hardError ? (
          <dl className="m-0 grid min-w-0 grid-cols-3 gap-px overflow-hidden rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--border-subtle)]">
            <div className="flex min-w-0 flex-col gap-0.5 bg-[var(--surface)] px-2 py-2 sm:px-3">
              <dt className="m-0 text-micro font-medium uppercase tracking-[0.04em] text-[var(--text-muted)]">
                Server
              </dt>
              <dd className="m-0 break-words text-xs font-semibold text-[var(--text)] sm:text-sm">
                {serverStatusText}
              </dd>
            </div>
            <div className="flex min-w-0 flex-col gap-0.5 bg-[var(--surface)] px-2 py-2 sm:px-3">
              <dt className="m-0 text-micro font-medium uppercase tracking-[0.04em] text-[var(--text-muted)]">
                Certificate
              </dt>
              <dd className="m-0 break-words text-xs font-semibold text-[var(--text)] sm:text-sm">
                {certStatusText}
              </dd>
            </div>
            <div className="flex min-w-0 flex-col gap-0.5 bg-[var(--surface)] px-2 py-2 sm:px-3">
              <dt className="m-0 text-micro font-medium uppercase tracking-[0.04em] text-[var(--text-muted)]">
                DNS routes
              </dt>
              <dd className="data-text m-0 break-words text-xs font-semibold text-[var(--text)] sm:text-sm">
                {dnsStatusText}
              </dd>
            </div>
          </dl>
        ) : null}

        <div className="grid min-w-0 items-start gap-4 lg:grid-cols-2">
          <section
            aria-labelledby="mitm-traffic-warning-title"
            className="flex items-start gap-3 rounded-[var(--radius-surface)] border border-[var(--warning)] bg-[var(--warning-wash)] p-4 sm:p-5"
          >
            <Icon name="warning" size={20} className="mt-0.5 shrink-0 text-[var(--warning)]" />
            <div className="min-w-0">
              <h2
                id="mitm-traffic-warning-title"
                className="m-0 text-sm font-semibold text-[var(--text)]"
              >
                Traffic interception warning
              </h2>
              <p className="mt-1 text-sm leading-5 text-[var(--text-muted)]">
                MITM intercepts HTTPS traffic from IDE tools through a local certificate authority
                and redirects requests to your providers. Every intercepted request passes through
                this gateway while the server runs.
              </p>
            </div>
          </section>
          <section
            aria-labelledby="mitm-account-risk-title"
            className="flex items-start gap-3 rounded-[var(--radius-surface)] border border-[var(--danger)] bg-[var(--danger-wash)] p-4 sm:p-5"
          >
            <Icon name="error" size={20} className="mt-0.5 shrink-0 text-[var(--danger)]" />
            <div className="min-w-0">
              <h2
                id="mitm-account-risk-title"
                className="m-0 text-sm font-semibold text-[var(--text)]"
              >
                Account risk
              </h2>
              <p className="mt-1 text-sm leading-5 text-[var(--text-muted)]">
                Interception may violate a tool provider&apos;s terms and can put the associated
                account at risk. Use only when you understand the impact.
              </p>
            </div>
          </section>
        </div>

        {loading ? <Loading label="Loading MITM data" rows={4} /> : null}

        {!loading && hardError ? (
          <LoadFailedState
            title="Couldn't load MITM data"
            message={`${hardError} Providers and API keys are required, so server and tool routes are hidden instead of showing empty data. Retry to load them again.`}
            onRetry={retryPrimary}
            retrying={retrying}
          />
        ) : null}

        {!loading && !hardError ? (
          <>
            {secondaryFailures.length > 0 ? (
              <div
                role="status"
                className="flex items-start gap-2 rounded-[var(--radius-control)] border border-[var(--warning)] bg-[var(--warning-wash)] px-4 py-3 text-sm text-[var(--text)]"
              >
                <Icon name="warning" size={18} className="mt-0.5 shrink-0 text-[var(--warning)]" />
                <span className="min-w-0 break-words">
                  Couldn&apos;t load {secondaryFailures.join(" and ")}. Server and tool routes are
                  shown; model alias suggestions and cloud defaults may be incomplete until you
                  reload.
                </span>
              </div>
            ) : null}

            <Panel className="min-w-0">
              <PanelHeader title="Setup steps" />
              <PanelBody className="p-0">
                <ol className="m-0 flex list-none flex-col divide-y divide-[var(--border-subtle)] p-0">
                  {SETUP_STEPS.map((step, index) => (
                    <li
                      key={step.title}
                      className="flex min-w-0 items-start gap-3 px-4 py-4 sm:px-5"
                    >
                      <span
                        aria-hidden="true"
                        className="data-text inline-flex size-7 shrink-0 items-center justify-center rounded-[var(--radius-compact)] border border-[var(--accent)] bg-[var(--accent-pill-bg)] text-xs font-semibold text-[var(--accent)]"
                      >
                        {index + 1}
                      </span>
                      <div className="min-w-0">
                        <h3 className="m-0 text-sm font-semibold text-[var(--text)]">
                          {step.title}
                        </h3>
                        <p className="mt-0.5 text-sm leading-5 text-[var(--text-muted)]">
                          {step.body}
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>
              </PanelBody>
            </Panel>

            <Panel className="min-w-0">
              <PanelHeader
                title="Interception server"
                actions={
                  <Button
                    variant="secondary"
                    size="sm"
                    icon="refresh"
                    onClick={retryStatus}
                    disabled={statusLoading || statusRetrying || Boolean(serverBusy)}
                  >
                    {statusRetrying || statusLoading ? "Checking..." : "Refresh"}
                  </Button>
                }
              />
              <PanelBody className="flex flex-col gap-4">
                {statusLoading && !mitmStatus && !statusError ? (
                  <Loading label="Checking the MITM server" rows={2} />
                ) : null}

                {statusError ? (
                  <LoadFailedState
                    title="MITM server status could not be loaded"
                    message={`${statusError} Server and DNS controls stay hidden until this read succeeds.`}
                    onRetry={retryStatus}
                    retrying={statusRetrying}
                  />
                ) : null}

                {mitmStatus ? (
                  <>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={mitmStatus.running ? "success" : "neutral"} dot>
                        {mitmStatus.running ? "Server running" : "Server stopped"}
                      </Badge>
                      <Badge
                        tone={
                          mitmStatus.certExists
                            ? mitmStatus.certTrusted
                              ? "success"
                              : "warning"
                            : "neutral"
                        }
                        dot
                      >
                        {!mitmStatus.certExists
                          ? "Certificate missing"
                          : mitmStatus.certTrusted
                            ? "Certificate trusted"
                            : "Certificate present, not trusted"}
                      </Badge>
                      <Badge tone={mitmStatus.isAdmin ? "neutral" : "warning"} dot>
                        {mitmStatus.isAdmin ? "Admin privileges" : "Limited privileges"}
                      </Badge>
                    </div>

                    {mitmStatus.isWin && mitmStatus.isAdmin === false ? (
                      <div
                        role="alert"
                        className="flex items-start gap-2 rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-wash)] p-3 text-sm text-[var(--text)]"
                      >
                        <Icon name="warning" size={18} className="mt-0.5 shrink-0 text-[var(--danger)]" />
                        <span>
                          Administrator required: restart KRouter9 as Administrator to use MITM.
                        </span>
                      </div>
                    ) : null}

                    <div className="grid gap-3 sm:grid-cols-2">
                      <Input
                        label="KRouter9 base URL"
                        value={routerBaseUrl}
                        onChange={(event) => setRouterBaseUrl(event.target.value)}
                        placeholder="http://127.0.0.1:<port>"
                        helper="The MITM server sends intercepted traffic to this gateway address."
                        disabled={mitmStatus.running || Boolean(serverBusy)}
                      />
                      {!mitmStatus.running ? (
                        maskedKeys.length > 0 ? (
                          <Select
                            label="API key for the MITM server"
                            value={selectedKeyId}
                            onChange={(event) => {
                              onDemand.reset();
                              setSelectedKeyId(event.target.value);
                            }}
                            disabled={Boolean(serverBusy)}
                          >
                            <option value="">Select API key</option>
                            {maskedKeys.map((key) => (
                              <option key={key.id} value={key.id}>
                                {labelForMaskedKey(key)}
                              </option>
                            ))}
                          </Select>
                        ) : (
                          <Input
                            label="API key"
                            type="password"
                            value={manualApiKey}
                            onChange={(event) => setManualApiKey(event.target.value)}
                            placeholder={cloudEnabled ? "Enter API key" : "Enter API key manually"}
                            helper="No stored keys were found, so enter a key manually."
                            disabled={Boolean(serverBusy)}
                            autoComplete="off"
                          />
                        )
                      ) : null}
                    </div>

                    {onDemand.error ? (
                      <div
                        role="alert"
                        className="flex flex-wrap items-center gap-2 text-sm text-[var(--danger)]"
                      >
                        <span className="min-w-0 break-words">{onDemand.error}</span>
                        <button
                          type="button"
                          onClick={handleStartClick}
                          className="hit-target inline-flex min-h-11 items-center font-medium underline underline-offset-4"
                        >
                          Retry
                        </button>
                      </div>
                    ) : null}

                    {!mitmStatus.running && keyBlocked ? (
                      <p className="m-0 text-xs text-[var(--text-muted)]">
                        Select an API key to enable Start.
                      </p>
                    ) : null}

                    <div className="flex flex-wrap items-center gap-2">
                      {mitmStatus.certExists && !mitmStatus.certTrusted ? (
                        <Button
                          variant="secondary"
                          icon="verified_user"
                          onClick={handleTrustClick}
                          disabled={Boolean(serverBusy)}
                        >
                          {serverBusy === "trust-cert" ? "Working..." : "Trust certificate"}
                        </Button>
                      ) : null}
                      {mitmStatus.running ? (
                        <Button
                          variant="danger-ghost"
                          icon="stop_circle"
                          onClick={handleStopClick}
                          disabled={Boolean(serverBusy)}
                        >
                          {serverBusy === "stop" ? "Stopping..." : "Stop server"}
                        </Button>
                      ) : (
                        <Button
                          icon="play_circle"
                          onClick={handleStartClick}
                          disabled={
                            Boolean(serverBusy) ||
                            keyBlocked ||
                            (mitmStatus.isWin && mitmStatus.isAdmin === false)
                          }
                        >
                          {serverBusy === "start" || serverBusy === "kill-start"
                            ? "Starting..."
                            : "Start server"}
                        </Button>
                      )}
                    </div>

                    {mitmStatus.running ? (
                      <p className="m-0 text-xs text-[var(--text-muted)]">
                        Enable DNS for a tool below to activate interception.
                      </p>
                    ) : null}

                    {serverError ? (
                      <p
                        role="alert"
                        className="m-0 flex items-start gap-2 text-sm leading-5 text-[var(--danger)]"
                      >
                        <Icon name="error" size={18} className="mt-0.5 shrink-0" />
                        <span className="min-w-0 break-words">{serverError}</span>
                      </p>
                    ) : null}
                  </>
                ) : null}
              </PanelBody>
            </Panel>

            <Panel className="min-w-0">
              <PanelHeader title="Tool routes" count={mitmTools.length} />
              <PanelBody className="p-0">
                {statusError ? (
                  <p className="m-0 px-4 py-4 text-sm leading-5 text-[var(--text-muted)] sm:px-5">
                    DNS controls need the MITM server status. Retry the status read above first.
                  </p>
                ) : statusLoading && !mitmStatus ? (
                  <div className="px-4 py-4 sm:px-5">
                    <Loading label="Loading tool routes" rows={2} />
                  </div>
                ) : mitmTools.length === 0 ? (
                  <p className="m-0 px-4 py-4 text-sm leading-5 text-[var(--text-muted)] sm:px-5">
                    No MITM tools are available.
                  </p>
                ) : (
                  <ul className="m-0 flex list-none flex-col divide-y divide-[var(--border-subtle)] p-0">
                    {mitmTools.map(([toolId, tool]) => {
                      const isExpanded = expandedTool === toolId;
                      const dnsActive = mitmStatus?.dnsStatus?.[toolId] === true;
                      const serverRunning = mitmStatus?.running === true;
                      const state = toolStates[toolId] || EMPTY_TOOL_STATE;
                      const panelId = `mitm-tool-${toolId}-panel`;
                      const hosts = TOOL_HOSTS[toolId] || [];
                      return (
                        <li key={toolId} className="min-w-0">
                          <div className="flex min-w-0 items-center gap-2 px-3 py-2 sm:px-4">
                            <button
                              type="button"
                              onClick={() => toggleTool(toolId)}
                              aria-expanded={isExpanded}
                              aria-controls={panelId}
                              className="hit-target flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-[var(--radius-control)] px-1 text-start hover:bg-[var(--surface-hover)]"
                            >
                              <span className="grid size-9 shrink-0 place-items-center rounded-[var(--radius-compact)] border border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
                                <Icon name="security" size={18} />
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="flex flex-wrap items-center gap-2">
                                  <span className="text-sm font-semibold text-[var(--text)]">
                                    {tool.name}
                                  </span>
                                  {!serverRunning ? (
                                    <Badge tone="neutral" dot>
                                      Server off
                                    </Badge>
                                  ) : dnsActive ? (
                                    <Badge tone="success" dot>
                                      DNS active
                                    </Badge>
                                  ) : (
                                    <Badge tone="warning" dot>
                                      DNS off
                                    </Badge>
                                  )}
                                </span>
                                <span className="mt-0.5 block text-xs text-[var(--text-muted)]">
                                  {tool.description || "Intercept requests through the local MITM proxy."}
                                </span>
                              </span>
                              <Icon
                                name="expand_more"
                                size={20}
                                className={`shrink-0 text-[var(--text-muted)] transition-transform duration-[var(--duration-fast)] ${isExpanded ? "rotate-180" : ""}`}
                              />
                            </button>
                          </div>

                          {isExpanded ? (
                            <div
                              id={panelId}
                              className="flex min-w-0 flex-col gap-4 border-t border-[var(--border-subtle)] px-4 py-4 sm:px-5"
                            >
                              {hosts.length > 0 ? (
                                <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-muted)] p-3">
                                  <p className="m-0 text-micro font-medium uppercase tracking-[0.04em] text-[var(--text-muted)]">
                                    Hosts entries
                                  </p>
                                  <ul className="m-0 mt-1 flex list-none flex-col gap-0.5 p-0">
                                    {hosts.map((host) => (
                                      <li
                                        key={host}
                                        className="data-text break-all text-xs text-[var(--text-muted)]"
                                      >
                                        127.0.0.1 {host}
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              ) : null}

                              <p className="m-0 text-sm leading-5 text-[var(--text-muted)]">
                                Toggle DNS to redirect {tool.name} traffic through KRouter9. Enabling
                                writes the hosts entries above and flushes the DNS cache.
                              </p>

                              {!serverRunning ? (
                                <p className="m-0 flex items-start gap-2 text-xs text-[var(--warning)]">
                                  <Icon name="warning" size={16} className="mt-0.5 shrink-0" />
                                  <span>Start the MITM server before enabling DNS.</span>
                                </p>
                              ) : null}

                              <div className="flex flex-wrap items-center gap-2">
                                {dnsActive ? (
                                  <Button
                                    variant="danger-ghost"
                                    icon="stop_circle"
                                    onClick={() => handleDnsToggle(toolId, "disable")}
                                    disabled={!serverRunning || state.actionBusy}
                                  >
                                    {state.actionBusy ? "Working..." : "Disable DNS"}
                                  </Button>
                                ) : (
                                  <Button
                                    icon="play_circle"
                                    onClick={() => handleDnsToggle(toolId, "enable")}
                                    disabled={!serverRunning || state.actionBusy}
                                  >
                                    {state.actionBusy ? "Working..." : "Enable DNS"}
                                  </Button>
                                )}
                              </div>

                              {state.warning ? (
                                <p
                                  role="status"
                                  className="m-0 flex items-start gap-2 text-xs text-[var(--warning)]"
                                >
                                  <Icon name="warning" size={16} className="mt-0.5 shrink-0" />
                                  <span>{state.warning}</span>
                                </p>
                              ) : null}

                              {state.actionError ? (
                                <p
                                  role="alert"
                                  className="m-0 flex items-start gap-2 text-sm text-[var(--danger)]"
                                >
                                  <Icon name="error" size={18} className="mt-0.5 shrink-0" />
                                  <span className="min-w-0 break-words">{state.actionError}</span>
                                </p>
                              ) : null}

                              <div className="flex flex-col gap-3 border-t border-[var(--border-subtle)] pt-4">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <h3 className="m-0 text-sm font-semibold text-[var(--text)]">
                                    Model mappings
                                  </h3>
                                  <div className="flex items-center gap-2">
                                    {state.savingAlias ? (
                                      <span className="text-xs text-[var(--text-muted)]">
                                        Saving...
                                      </span>
                                    ) : null}
                                    {!dnsActive ? (
                                      <span className="text-xs text-[var(--warning)]">
                                        Enable DNS to edit model mappings
                                      </span>
                                    ) : null}
                                  </div>
                                </div>

                                {state.mappingsLoading ? (
                                  <Loading label="Loading model mappings" rows={2} />
                                ) : null}

                                {state.mappingsError ? (
                                  <LoadFailedState
                                    title="Model mappings could not be loaded"
                                    message={`${state.mappingsError} Retry to load the saved mappings.`}
                                    onRetry={() => loadToolAliases(toolId)}
                                    retrying={state.mappingsLoading}
                                  />
                                ) : null}

                                {state.mappingsLoaded && !state.mappingsError ? (
                                  (tool.defaultModels || []).length > 0 ? (
                                    <ul className="m-0 flex list-none flex-col divide-y divide-[var(--border-subtle)] border-y border-[var(--border-subtle)] p-0">
                                      {(tool.defaultModels || []).map((model) => {
                                        const value = state.mappings?.[model.alias] || "";
                                        const savingAlias = state.savingAlias === model.alias;
                                        return (
                                          <li
                                            key={model.alias}
                                            className="grid min-w-0 gap-2 py-2 sm:grid-cols-[minmax(0,9.5rem)_minmax(0,1fr)_auto] sm:items-center"
                                          >
                                            <span className="min-w-0 break-words text-xs font-medium text-[var(--text-muted)] sm:text-end">
                                              {model.name}
                                            </span>
                                            <div className="relative min-w-0">
                                              <input
                                                type="text"
                                                value={value}
                                                onChange={(event) =>
                                                  handleMappingChange(
                                                    toolId,
                                                    model.alias,
                                                    event.target.value
                                                  )
                                                }
                                                onBlur={(event) =>
                                                  handleMappingBlur(
                                                    toolId,
                                                    model.alias,
                                                    event.target.value
                                                  )
                                                }
                                                placeholder="provider/model-id"
                                                disabled={!dnsActive || savingAlias}
                                                aria-label={`Mapping for ${model.name}`}
                                                className="h-11 w-full min-w-0 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] pe-10 ps-3 text-xs text-[var(--text)] placeholder:text-[var(--input-placeholder)] disabled:cursor-not-allowed disabled:opacity-50"
                                              />
                                              {value ? (
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    handleClearMapping(toolId, model.alias)
                                                  }
                                                  disabled={!dnsActive || savingAlias}
                                                  aria-label={`Clear mapping for ${model.name}`}
                                                  title="Clear mapping"
                                                  className="hit-target absolute end-0 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-[var(--radius-control)] text-[var(--text-muted)] hover:text-[var(--danger)] disabled:cursor-not-allowed disabled:opacity-50"
                                                >
                                                  <Icon name="close" size={16} />
                                                </button>
                                              ) : null}
                                            </div>
                                            <Button
                                              variant="secondary"
                                              size="sm"
                                              icon="search"
                                              onClick={() =>
                                                setPicker({ toolId, alias: model.alias })
                                              }
                                              disabled={!dnsActive || !hasSelectableModels}
                                              aria-label={`Select model for ${model.name}`}
                                            >
                                              Select
                                            </Button>
                                          </li>
                                        );
                                      })}
                                    </ul>
                                  ) : (
                                    <p className="m-0 text-sm leading-5 text-[var(--text-muted)]">
                                      Model mappings are not defined for this tool yet.
                                    </p>
                                  )
                                ) : null}

                                {state.mappingError ? (
                                  <p
                                    role="alert"
                                    className="m-0 flex items-start gap-2 text-sm text-[var(--danger)]"
                                  >
                                    <Icon name="error" size={18} className="mt-0.5 shrink-0" />
                                    <span className="min-w-0 break-words">
                                      {state.mappingError}
                                    </span>
                                  </p>
                                ) : null}
                              </div>
                            </div>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </PanelBody>
            </Panel>
          </>
        ) : null}
      </div>

      <Modal
        open={Boolean(sudoRequest)}
        onClose={closeSudo}
        title="Sudo password required"
        width="sm"
        footer={
          <>
            <Button variant="secondary" onClick={closeSudo} disabled={Boolean(sudoBusy)}>
              Cancel
            </Button>
            <Button onClick={confirmSudo} disabled={Boolean(sudoBusy)}>
              {sudoBusy ? "Working..." : "Confirm"}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <p className="m-0 text-sm leading-5 text-[var(--text-muted)]">
            {sudoRequest?.description || "Enter your sudo password to continue."}
          </p>
          <Input
            label="Sudo password"
            type="password"
            value={sudoInput}
            onChange={(event) => setSudoInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !sudoBusy) confirmSudo();
            }}
            autoComplete="off"
            autoFocus
            disabled={Boolean(sudoBusy)}
          />
          {sudoError ? (
            <p role="alert" className="m-0 flex items-start gap-2 text-sm text-[var(--danger)]">
              <Icon name="error" size={18} className="mt-0.5 shrink-0" />
              <span className="min-w-0 break-words">{sudoError}</span>
            </p>
          ) : null}
        </div>
      </Modal>

      <Modal
        open={Boolean(portConflict)}
        onClose={cancelPortConflict}
        title="Port 443 already in use"
        width="sm"
        footer={
          <>
            <Button variant="secondary" onClick={cancelPortConflict} disabled={Boolean(serverBusy)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={handleKillAndStart} disabled={Boolean(serverBusy)}>
              {serverBusy === "kill-start" ? "Working..." : "Kill process and start"}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <p className="m-0 text-sm leading-5 text-[var(--text-muted)]">
            Port 443 is currently used by another process. Stop that process and start the MITM
            server?
          </p>
          <p className="data-text m-0 break-words rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-xs text-[var(--text)]">
            {portConflict?.owner?.name || "Unknown process"} (PID{" "}
            {portConflict?.owner?.pid ?? "N/A"})
          </p>
          {portConflictError ? (
            <p role="alert" className="m-0 flex items-start gap-2 text-sm text-[var(--danger)]">
              <Icon name="error" size={18} className="mt-0.5 shrink-0" />
              <span className="min-w-0 break-words">{portConflictError}</span>
            </p>
          ) : null}
        </div>
      </Modal>

      <Modal
        open={Boolean(picker)}
        onClose={() => setPicker(null)}
        title={`Select model for ${picker?.alias || ""}`}
        width="md"
      >
        {!hasSelectableModels ? (
          <p className="m-0 text-sm leading-5 text-[var(--text-muted)]">
            No selectable models found. Add a provider connection first.
          </p>
        ) : (
          <div className="flex min-w-0 flex-col gap-4">
            {Object.entries(modelGroups).map(([providerId, group]) => {
              const models = (group.models || []).filter((model) => !model.isPlaceholder);
              if (models.length === 0) return null;
              return (
                <div key={providerId} className="min-w-0">
                  <p className="m-0 mb-1 text-micro font-medium uppercase tracking-[0.04em] text-[var(--text-muted)]">
                    {group.name || providerId}
                  </p>
                  <ul className="m-0 flex list-none flex-col p-0">
                    {models.map((model) => (
                      <li key={model.value}>
                        <button
                          type="button"
                          onClick={() => handlePickModel(model)}
                          className="hit-target flex min-h-11 w-full min-w-0 items-center justify-between gap-3 rounded-[var(--radius-control)] px-3 text-start hover:bg-[var(--surface-hover)]"
                        >
                          <span className="min-w-0 truncate text-sm text-[var(--text)]">
                            {model.name}
                          </span>
                          <span className="data-text min-w-0 max-w-[55%] truncate text-xs text-[var(--text-muted)]">
                            {model.value}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        )}
      </Modal>
    </DashboardPage>
  );
}
