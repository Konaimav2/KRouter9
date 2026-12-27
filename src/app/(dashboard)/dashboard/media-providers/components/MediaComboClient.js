"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { notFound, useRouter } from "next/navigation";
import {
  Badge,
  Button,
  ConfirmModal,
  CopyButton,
  DashboardPage,
  Icon,
  LoadFailedState,
  Loading,
  PageHeader,
  Panel,
  PanelBody,
  PanelHeader,
  Select,
  Toggle,
} from "@/shared/components";
import { MEDIA_PROVIDER_KINDS } from "@/shared/constants/providers";
import { buildModelGroups } from "@/shared/utils/selectableModels";
import { DEFAULT_GATEWAY_ORIGIN, getGatewayOrigin } from "@/shared/utils/gatewayOrigin";
import { useOnDemandKey } from "@/shared/hooks/useOnDemandKey";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";
import {
  isRunBlocked,
  labelForMaskedKey,
  maskedKeyToken,
  pickDefaultKeyId,
} from "@/lib/maskedKeyClient";
import { useNotificationStore } from "@/store/notificationStore";
import ComboMemberList from "@/app/(dashboard)/dashboard/combos/components/ComboMemberList";
import { mediaComboListingHref } from "./mediaUtils";

const REQUEST_BODIES = {
  embedding: (model) => ({ model, input: "hello world" }),
  tts: (model) => ({ model, input: "Hello from KRouter9." }),
  image: (model) => ({ model, prompt: "A quiet harbor at sunrise" }),
  video: (model) => ({ model, prompt: "A calm lake at sunset" }),
  music: (model) => ({ model, prompt: "A calm piano melody" }),
  imageToText: (model) => ({ model, url: "https://example.com/image.png", prompt: "Describe this image" }),
  webSearch: (model) => ({ model, query: "What changed in the latest release?" }),
  webFetch: (model) => ({ model, url: "https://example.com" }),
};

export default function MediaComboClient({ id }) {
  const router = useRouter();
  const notify = useNotificationStore.getState();
  const onDemand = useOnDemandKey();
  const { copied, copy } = useCopyToClipboard();

  const [loadState, setLoadState] = useState("loading");
  const [loadError, setLoadError] = useState("");
  const [retrying, setRetrying] = useState(false);

  const [combo, setCombo] = useState(null);
  const [members, setMembers] = useState([]);
  const [comboStrategies, setComboStrategies] = useState({});
  const [settingsError, setSettingsError] = useState("");
  const [connections, setConnections] = useState([]);
  const [aliases, setAliases] = useState({});
  const [optionsError, setOptionsError] = useState("");

  const [logs, setLogs] = useState([]);
  const [logsError, setLogsError] = useState("");
  const [logsRetrying, setLogsRetrying] = useState(false);

  const [maskedKeys, setMaskedKeys] = useState([]);
  const [keysLoading, setKeysLoading] = useState(true);
  const [keysError, setKeysError] = useState("");
  const [selectedKeyId, setSelectedKeyId] = useState("");

  const [origin, setOrigin] = useState(DEFAULT_GATEWAY_ORIGIN);

  const [savingMembers, setSavingMembers] = useState(false);
  const [membersError, setMembersError] = useState("");
  const [savingStrategy, setSavingStrategy] = useState(false);
  const [strategyError, setStrategyError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const fetchKeys = useCallback(async () => {
    const res = await fetch("/api/keys", { cache: "no-store" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Failed to load API keys");
    return Array.isArray(data.keys) ? data.keys : [];
  }, []);

  const fetchLogs = useCallback(async () => {
    const res = await fetch("/api/usage/logs", { cache: "no-store" });
    const data = await res.json().catch(() => []);
    if (!res.ok) throw new Error("Failed to load usage logs");
    return Array.isArray(data) ? data : [];
  }, []);

  const loadAll = useCallback(async () => {
    const [comboRes, settingsRes, logsRes, keysRes, connectionsRes, aliasesRes] = await Promise.all([
      fetch(`/api/combos/${encodeURIComponent(id)}`, { cache: "no-store" }),
      fetch("/api/settings", { cache: "no-store" }),
      fetch("/api/usage/logs", { cache: "no-store" }),
      fetch("/api/keys", { cache: "no-store" }),
      fetch("/api/providers?mode=full", { cache: "no-store" }),
      fetch("/api/models/alias", { cache: "no-store" }),
    ]);

    if (comboRes.status === 404) {
      return { notFound: true };
    }
    const comboData = await comboRes.json().catch(() => ({}));
    if (!comboRes.ok) {
      throw new Error(comboData.error || `Combo could not be loaded (status ${comboRes.status}).`);
    }

    const settingsData = settingsRes.ok ? await settingsRes.json().catch(() => ({})) : null;
    const logsData = logsRes.ok ? await logsRes.json().catch(() => []) : null;
    const keysData = keysRes.ok ? await keysRes.json().catch(() => ({})) : null;
    const connectionsData = connectionsRes.ok ? await connectionsRes.json().catch(() => ({})) : null;
    const aliasesData = aliasesRes.ok ? await aliasesRes.json().catch(() => ({})) : null;

    return {
      notFound: false,
      combo: comboData,
      settings: settingsData,
      settingsError: settingsData ? "" : "Settings could not be loaded, so the strategy state is unknown.",
      logs: Array.isArray(logsData) ? logsData : [],
      logsError: logsData ? "" : "Usage logs could not be loaded.",
      keys: keysData && Array.isArray(keysData.keys) ? keysData.keys : [],
      keysError: keysData ? "" : "API keys could not be loaded.",
      connections: connectionsData && Array.isArray(connectionsData.connections) ? connectionsData.connections : [],
      aliases: aliasesData && aliasesData.aliases && typeof aliasesData.aliases === "object" ? aliasesData.aliases : {},
      optionsError:
        connectionsData && aliasesData
          ? ""
          : "Provider model options could not be loaded. Member pickers may be incomplete until retry.",
    };
  }, [id]);

  const applyLoaded = (data) => {
    setCombo(data.combo);
    setMembers(Array.isArray(data.combo.models) ? data.combo.models : []);
    setComboStrategies(data.settings?.comboStrategies && typeof data.settings.comboStrategies === "object" ? data.settings.comboStrategies : {});
    setSettingsError(data.settingsError);
    setLogs(data.logs);
    setLogsError(data.logsError);
    setMaskedKeys(data.keys);
    setKeysError(data.keysError);
    setKeysLoading(false);
    setSelectedKeyId((current) =>
      current && data.keys.some((key) => key.id === current && key.isActive !== false)
        ? current
        : pickDefaultKeyId(data.keys) || ""
    );
    setConnections(data.connections);
    setAliases(data.aliases);
    setOptionsError(data.optionsError);
  };

  useEffect(() => {
    let alive = true;
    loadAll()
      .then((data) => {
        if (!alive) return;
        if (data.notFound) {
          setLoadState("not-found");
          return;
        }
        applyLoaded(data);
        setLoadState("ready");
      })
      .catch((error) => {
        if (!alive) return;
        setLoadError(error.message || "Combo could not be loaded.");
        setLoadState("failed");
      });
    return () => {
      alive = false;
    };
  }, [loadAll]);

  useEffect(() => {
    const timer = setTimeout(() => setOrigin(getGatewayOrigin()), 0);
    return () => clearTimeout(timer);
  }, []);

  const retryLoad = async () => {
    setRetrying(true);
    setLoadState("loading");
    setLoadError("");
    try {
      const data = await loadAll();
      if (data.notFound) {
        setLoadState("not-found");
        return;
      }
      applyLoaded(data);
      setLoadState("ready");
    } catch (error) {
      setLoadError(error.message || "Combo could not be loaded.");
      setLoadState("failed");
    } finally {
      setRetrying(false);
    }
  };

  const modelGroups = useMemo(() => {
    if (!combo) return [];
    const active = connections.filter((conn) => conn.isActive !== false);
    const groups = buildModelGroups({
      connections: active,
      allConnections: connections,
      modelAliases: aliases,
      kindFilter: combo.kind || null,
    });
    return Object.entries(groups)
      .map(([groupId, group]) => ({ id: groupId, ...group }))
      .filter((group) => Array.isArray(group.models) && group.models.length > 0);
  }, [combo, connections, aliases]);

  if (loadState === "loading") {
    return (
      <DashboardPage>
        <PageHeader eyebrow="Media" title="Media combo" description="Loading route chain." />
        <Panel className="min-w-0 overflow-hidden">
          <PanelBody>
            <Loading label="Loading route chain" rows={5} />
          </PanelBody>
        </Panel>
      </DashboardPage>
    );
  }

  if (loadState === "failed") {
    return (
      <DashboardPage>
        <PageHeader eyebrow="Media" title="Media combo" description="Route chain could not be loaded." />
        <LoadFailedState
          title="Could not load this route chain"
          message={`${loadError} Nothing is shown until this read succeeds.`}
          onRetry={retryLoad}
          retrying={retrying}
        />
      </DashboardPage>
    );
  }

  if (loadState === "not-found" || !combo) {
    notFound();
  }

  const kindConfig = MEDIA_PROVIDER_KINDS.find((item) => item.id === combo.kind) || null;
  const kindLabel = kindConfig?.label || "Combo";
  const listingHref = mediaComboListingHref(combo.kind);
  const strategyEntry = comboStrategies[combo.name] || {};
  const roundRobin = strategyEntry.fallbackStrategy === "round-robin";
  const strategyPill = strategyEntry.fallbackStrategy === "round-robin"
    ? { tone: "info", label: "Round robin" }
    : strategyEntry.fallbackStrategy === "fusion"
      ? { tone: "accent", label: "Fusion" }
      : { tone: "neutral", label: "Fallback" };

  const endpointPath = kindConfig?.endpoint?.path || "/v1/chat/completions";
  const endpointMethod = kindConfig?.endpoint?.method || "POST";
  const selectedKey = maskedKeys.find((key) => key.id === selectedKeyId) || null;
  const keyShown = onDemand.isRevealed(selectedKeyId)
    ? onDemand.revealedFor(selectedKeyId)
    : maskedKeyToken(selectedKey);
  const keysBlocked =
    maskedKeys.length === 0 ||
    isRunBlocked({ keys: maskedKeys, selectedId: selectedKeyId, loading: keysLoading, keysError });

  const requestBody = REQUEST_BODIES[combo.kind]
    ? REQUEST_BODIES[combo.kind](combo.name)
    : { model: combo.name, messages: [{ role: "user", content: "Hello" }] };

  const buildCurl = (token) => {
    if (combo.kind === "stt") {
      return (
        `curl -X POST ${origin}${endpointPath} \\\n` +
        `  -H "Authorization: Bearer ${token}" \\\n` +
        `  -F "model=${combo.name}" \\\n` +
        `  -F "file=@audio.mp3"`
      );
    }
    return (
      `curl -X ${endpointMethod} ${origin}${endpointPath} \\\n` +
      `  -H "Content-Type: application/json" \\\n` +
      `  -H "Authorization: Bearer ${token}" \\\n` +
      `  -d '${JSON.stringify(requestBody)}'`
    );
  };

  const curlSnippet = buildCurl(keyShown);
  const filteredLogs = logs
    .filter((line) => typeof line === "string" && line.includes(combo.name))
    .slice(0, 50);
  const logsText = filteredLogs.join("\n");

  const handleMembersChange = async (next) => {
    const previous = members;
    setMembers(next);
    setSavingMembers(true);
    setMembersError("");
    try {
      const res = await fetch(`/api/combos/${encodeURIComponent(combo.id)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ models: next }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload.error || "Could not save the member order.");
      notify.success("Combo members saved.");
    } catch (error) {
      setMembers(previous);
      setMembersError(error.message || "Could not save the member order.");
      notify.error(error.message || "Could not save the member order.");
    } finally {
      setSavingMembers(false);
    }
  };

  const handleToggleRoundRobin = async (enabled) => {
    setSavingStrategy(true);
    setStrategyError("");
    try {
      const settingsRes = await fetch("/api/settings", { cache: "no-store" });
      const settingsData = settingsRes.ok ? await settingsRes.json().catch(() => ({})) : null;
      if (!settingsData) throw new Error("Could not read settings.");
      const updated = { ...(settingsData.comboStrategies || {}) };
      if (enabled) {
        updated[combo.name] = { ...(updated[combo.name] || {}), fallbackStrategy: "round-robin" };
      } else {
        delete updated[combo.name];
      }
      const patchRes = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ comboStrategies: updated }),
      });
      if (!patchRes.ok) throw new Error("Could not save the routing strategy.");
      setComboStrategies(updated);
      notify.success("Combo strategy saved.");
    } catch (error) {
      setStrategyError(error.message || "Could not save the routing strategy.");
      notify.error(error.message || "Could not save the routing strategy.");
    } finally {
      setSavingStrategy(false);
    }
  };

  const handleDelete = async () => {
    setDeleteBusy(true);
    try {
      const res = await fetch(`/api/combos/${encodeURIComponent(combo.id)}`, { method: "DELETE" });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload.error || "Could not delete the route chain.");
      setDeleteTarget(false);
      notify.success(`Combo "${combo.name}" deleted.`);
      router.push(listingHref);
    } catch (error) {
      setDeleteTarget(false);
      notify.error(error.message || "Could not delete the route chain.");
    } finally {
      setDeleteBusy(false);
    }
  };

  const retryKeys = async () => {
    setKeysLoading(true);
    setKeysError("");
    try {
      const keys = await fetchKeys();
      setMaskedKeys(keys);
      setSelectedKeyId((current) =>
        current && keys.some((key) => key.id === current && key.isActive !== false)
          ? current
          : pickDefaultKeyId(keys) || ""
      );
    } catch (error) {
      setKeysError(error.message || "Failed to load API keys");
    } finally {
      setKeysLoading(false);
    }
  };

  const retryLogs = async () => {
    setLogsRetrying(true);
    setLogsError("");
    try {
      const loaded = await fetchLogs();
      setLogs(loaded);
    } catch (error) {
      setLogsError(error.message || "Failed to load usage logs");
    } finally {
      setLogsRetrying(false);
    }
  };

  const retryOptions = async () => {
    setOptionsError("");
    setSettingsError("");
    try {
      const [connectionsRes, aliasesRes, settingsRes] = await Promise.all([
        fetch("/api/providers?mode=full", { cache: "no-store" }),
        fetch("/api/models/alias", { cache: "no-store" }),
        fetch("/api/settings", { cache: "no-store" }),
      ]);
      const connectionsData = connectionsRes.ok ? await connectionsRes.json().catch(() => ({})) : null;
      const aliasesData = aliasesRes.ok ? await aliasesRes.json().catch(() => ({})) : null;
      const settingsData = settingsRes.ok ? await settingsRes.json().catch(() => ({})) : null;
      if (connectionsData && Array.isArray(connectionsData.connections)) setConnections(connectionsData.connections);
      if (aliasesData && aliasesData.aliases && typeof aliasesData.aliases === "object") setAliases(aliasesData.aliases);
      if (settingsData) {
        setComboStrategies(settingsData.comboStrategies && typeof settingsData.comboStrategies === "object" ? settingsData.comboStrategies : {});
        setSettingsError("");
      } else {
        setSettingsError("Settings could not be loaded, so the strategy state is unknown.");
      }
      if (!connectionsData || !aliasesData) {
        setOptionsError("Provider model options could not be loaded. Member pickers may be incomplete until retry.");
      }
    } catch {
      setOptionsError("Provider model options could not be loaded. Member pickers may be incomplete until retry.");
    }
  };

  return (
    <DashboardPage>
      <nav aria-label="Breadcrumb" className="mb-2">
        <Link
          href={listingHref}
          className="hit-target inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-[var(--text-muted)] hover:text-[var(--accent)]"
        >
          <Icon name="arrow_back" size={18} />
          Back to {kindConfig ? kindLabel : "Combos"}
        </Link>
      </nav>

      <PageHeader
        eyebrow="Media"
        className="[overflow-wrap:anywhere]"
        title={combo.name}
        description={`Route chain for ${kindLabel}. Member order and strategy save automatically.`}
        actions={
          <Button variant="danger-ghost" icon="delete" onClick={() => setDeleteTarget(true)}>
            Delete combo
          </Button>
        }
      />

      <div className="flex min-w-0 flex-col gap-5">
        {optionsError || settingsError ? (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-2 rounded-[var(--radius-control)] border border-[var(--warning)] bg-[var(--warning-wash)] px-3 py-2 text-sm text-[var(--text)]"
          >
            <Icon name="warning" size={18} className="shrink-0 text-[var(--warning)]" />
            <span className="min-w-0 flex-1 break-words">
              {[settingsError, optionsError].filter(Boolean).join(" ")}
            </span>
            <Button size="sm" variant="secondary" onClick={retryOptions}>
              Retry
            </Button>
          </div>
        ) : null}

        <Panel className="min-w-0 overflow-hidden">
          <PanelHeader
            title="Route members"
            count={members.length}
            actions={
              <div className="flex flex-wrap items-center gap-2">
                {savingMembers ? (
                  <span role="status" className="text-xs text-[var(--text-muted)]">Saving...</span>
                ) : null}
                <Badge tone={strategyPill.tone}>{strategyPill.label}</Badge>
              </div>
            }
          />
          <PanelBody className="flex min-w-0 flex-col gap-4">
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-3">
              <Toggle
                id={`combo-round-robin-${combo.id}`}
                checked={roundRobin}
                onChange={handleToggleRoundRobin}
                disabled={savingStrategy || Boolean(settingsError)}
                label={savingStrategy
                  ? "Saving strategy..."
                  : roundRobin
                    ? "Round robin enabled"
                    : "Round robin off (fallback order)"}
              />
              <span className="text-xs text-[var(--text-muted)]">
                Fallback tries members in order; round robin rotates the starting member.
              </span>
            </div>

            {strategyError ? (
              <p role="alert" className="m-0 break-words text-sm text-[var(--danger)]">{strategyError}</p>
            ) : null}
            {membersError ? (
              <div role="alert" className="flex flex-wrap items-center gap-2 rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-wash)] px-3 py-2 text-sm text-[var(--text)]">
                <span className="min-w-0 flex-1 break-words">{membersError}</span>
              </div>
            ) : null}

            <ComboMemberList
              members={members}
              onChange={handleMembersChange}
              modelGroups={modelGroups}
              disabled={savingMembers}
            />
          </PanelBody>
        </Panel>

        <Panel className="min-w-0 overflow-hidden">
          <PanelHeader title="Request" />
          <PanelBody className="flex min-w-0 flex-col gap-4">
            <div className="grid min-w-0 gap-3 sm:grid-cols-2">
              <div className="min-w-0">
                <p className="m-0 text-xs font-medium text-[var(--text-muted)]">Endpoint</p>
                <code className="data-text mt-1.5 flex min-h-11 min-w-0 items-center truncate rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-[13px] text-[var(--text)]" title={`${origin}${endpointPath}`}>
                  {endpointMethod} {origin}{endpointPath}
                </code>
              </div>
              <div className="min-w-0">
                {keysLoading ? (
                  <Select label="API key" disabled>
                    <option value="">Loading keys</option>
                  </Select>
                ) : keysError ? (
                  <div
                    role="alert"
                    className="flex flex-wrap items-center gap-2 rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-wash)] px-3 py-2 text-xs text-[var(--text)]"
                  >
                    <span className="min-w-0 flex-1 break-words">Could not load API keys: {keysError}</span>
                    <Button size="sm" variant="secondary" onClick={retryKeys}>Retry</Button>
                  </div>
                ) : maskedKeys.length === 0 ? (
                  <p className="m-0 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2.5 text-xs leading-5 text-[var(--text-muted)]">
                    No API keys yet.{" "}
                    <Link href="/dashboard" className="font-medium text-[var(--accent)] underline hover:text-[var(--accent-hover)]">
                      Create one on the Endpoint page
                    </Link>{" "}
                    to call this route chain.
                  </p>
                ) : (
                  <Select
                    label="API key"
                    value={selectedKeyId}
                    onChange={(event) => {
                      setSelectedKeyId(event.target.value);
                      onDemand.reset();
                    }}
                    disabled={Boolean(onDemand.pending)}
                  >
                    {maskedKeys.map((key) => (
                      <option key={key.id} value={key.id} disabled={key.isActive === false}>
                        {labelForMaskedKey(key)}
                        {key.isActive === false ? " (paused)" : ""}
                      </option>
                    ))}
                  </Select>
                )}
              </div>
            </div>

            {onDemand.error ? (
              <div
                role="alert"
                className="flex flex-wrap items-center gap-2 rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-wash)] px-3 py-2 text-sm text-[var(--text)]"
              >
                <span className="min-w-0 flex-1 break-words">{onDemand.error}</span>
                <Button size="sm" variant="secondary" onClick={onDemand.retry}>Retry</Button>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                icon={copied === "curl" ? "check" : "content_copy"}
                disabled={keysBlocked || Boolean(onDemand.pending)}
                onClick={() =>
                  onDemand.withKey(
                    (key) => copy(buildCurl(key), "curl"),
                    "copy"
                  )
                }
              >
                {copied === "curl" ? "Copied" : "Copy curl"}
              </Button>
              <Button
                variant="secondary"
                icon={onDemand.isRevealed(selectedKeyId) ? "visibility_off" : "visibility"}
                disabled={keysBlocked || Boolean(onDemand.pending)}
                onClick={() =>
                  onDemand.isRevealed(selectedKeyId)
                    ? onDemand.hide()
                    : onDemand.reveal(selectedKeyId)
                }
              >
                {onDemand.isRevealed(selectedKeyId) ? "Hide key" : "Reveal key"}
              </Button>
              {onDemand.pending ? (
                <span role="status" className="text-xs text-[var(--text-muted)]">Working...</span>
              ) : null}
            </div>

            <div className="flex min-w-0 flex-col gap-1.5">
              <p className="m-0 text-xs font-medium text-[var(--text-muted)]">curl</p>
              <pre className="code-surface data-text m-0 max-h-72 overflow-auto whitespace-pre-wrap break-all rounded-[var(--radius-control)] p-3 text-[13px] leading-5">
                {curlSnippet}
              </pre>
              <p className="m-0 text-xs leading-5 text-[var(--text-muted)]">
                Raw keys are only fetched on demand through the confirmed reveal endpoint and hide after 30 seconds.
              </p>
            </div>
          </PanelBody>
        </Panel>

        <Panel className="min-w-0 overflow-hidden">
          <PanelHeader
            title="Usage logs"
            count={filteredLogs.length}
            actions={
              filteredLogs.length > 0 ? (
                <CopyButton value={logsText} label="Copy logs" ariaLabel="Copy usage log lines" />
              ) : null
            }
          />
          <PanelBody className="flex min-w-0 flex-col gap-3">
            {logsError ? (
              <div
                role="alert"
                className="flex flex-wrap items-center gap-2 rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-wash)] px-3 py-2 text-sm text-[var(--text)]"
              >
                <span className="min-w-0 flex-1 break-words">{logsError}</span>
                <Button size="sm" variant="secondary" onClick={retryLogs} disabled={logsRetrying}>
                  {logsRetrying ? "Retrying..." : "Retry"}
                </Button>
              </div>
            ) : filteredLogs.length === 0 ? (
              <p className="m-0 text-sm leading-5 text-[var(--text-muted)]">
                No usage logs mention this combo yet. Recent gateway requests that route through it
                appear here.
              </p>
            ) : (
              <pre className="code-surface data-text log-surface m-0 max-h-96 overflow-auto whitespace-pre-wrap break-all rounded-[var(--radius-control)] p-3 text-[13px] leading-5">
                {logsText}
              </pre>
            )}
          </PanelBody>
        </Panel>
      </div>

      <ConfirmModal
        open={deleteTarget}
        onClose={() => !deleteBusy && setDeleteTarget(false)}
        onConfirm={handleDelete}
        title="Delete combo"
        message={`Delete combo "${combo.name}"? This removes the route name but does not delete provider models.`}
        confirmLabel="Delete combo"
        cancelLabel="Cancel"
        danger
        confirming={deleteBusy}
      />
    </DashboardPage>
  );
}
