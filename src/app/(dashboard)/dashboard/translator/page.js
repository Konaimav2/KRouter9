"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  Badge,
  Button,
  CopyButton,
  DashboardPage,
  Icon,
  LoadFailedState,
  Loading,
  PageHeader,
} from "@/shared/components";
import useSettingsStore from "@/store/settingsStore";

const STEPS = [
  {
    id: 1,
    label: "Client Request",
    file: "1_req_client.json",
    lang: "json",
    desc: "Raw request from client",
  },
  {
    id: 2,
    label: "Source Body",
    file: "2_req_source.json",
    lang: "json",
    desc: "Body after initial conversion",
  },
  {
    id: 3,
    label: "OpenAI Intermediate",
    file: "3_req_openai.json",
    lang: "json",
    desc: "source to openai",
  },
  {
    id: 4,
    label: "Target Request",
    file: "4_req_target.json",
    lang: "json",
    desc: "openai to target plus URL and headers",
  },
  {
    id: 5,
    label: "Provider Response",
    file: "5_res_provider.txt",
    lang: "text",
    desc: "Raw SSE from provider",
  },
  {
    id: 6,
    label: "OpenAI Response",
    file: "6_res_openai.txt",
    lang: "text",
    desc: "target to openai response",
  },
  {
    id: 7,
    label: "Client Response",
    file: "7_res_client.txt",
    lang: "text",
    desc: "Final response to client",
  },
];

const REQUEST_STEPS = STEPS.filter((step) => step.id <= 4);
const RESPONSE_STEPS = STEPS.filter((step) => step.id >= 5);

const LINK_BUTTON =
  "hit-target inline-flex min-h-11 items-center justify-center gap-2 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-4 text-sm font-medium text-[var(--text)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--surface-hover)] active:bg-[var(--surface-muted)]";

function MetaBadge({ label, value }) {
  return (
    <span className="inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-[var(--radius-pill)] border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-1">
      <span className="shrink-0 text-micro text-[var(--text-muted)]">{label}:</span>
      <span className="data-text min-w-0 max-w-[12rem] truncate text-xs text-[var(--text)]">
        {value || "N/A"}
      </span>
    </span>
  );
}

export default function TranslatorPage() {
  const settings = useSettingsStore((s) => s.settings);
  const settingsLoading = useSettingsStore((s) => s.loading);
  const settingsError = useSettingsStore((s) => s.error);
  const fetchSettings = useSettingsStore((s) => s.fetchSettings);
  const [retrying, setRetrying] = useState(false);

  const [contents, setContents] = useState({});
  const [expanded, setExpanded] = useState({ 1: true });
  const [loading, setLoading] = useState({});
  const [meta, setMeta] = useState(null);
  const [actionError, setActionError] = useState("");

  const loadSettings = useCallback(
    async ({ showRetry = false } = {}) => {
      if (showRetry) setRetrying(true);
      try {
        await fetchSettings({ force: true });
      } finally {
        if (showRetry) setRetrying(false);
      }
    },
    [fetchSettings]
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadSettings();
  }, [loadSettings]);

  const setLoad = (key, value) => setLoading((prev) => ({ ...prev, [key]: value }));
  const setContent = (id, value) => setContents((prev) => ({ ...prev, [id]: value }));
  const toggle = (id) => setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));
  const openOnly = (id) => {
    const next = {};
    STEPS.forEach((step) => {
      next[step.id] = step.id === id;
    });
    setExpanded(next);
  };

  const saveFile = async (file, content) => {
    try {
      const res = await fetch("/api/translator/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ file, content }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      return true;
    } catch (error) {
      setActionError(`${file} could not be saved: ${error?.message || "network error"}.`);
      return false;
    }
  };

  const callTranslate = async (step, body) => {
    const res = await fetch("/api/translator/translate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ step, body }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.success === false) {
      throw new Error(data.error || `Translate step ${step} failed (HTTP ${res.status}).`);
    }
    return data.result;
  };

  const detectMeta = async (rawContent) => {
    try {
      const body = typeof rawContent === "string" ? JSON.parse(rawContent) : rawContent;
      const result = await callTranslate(1, body);
      if (result) setMeta(result);
    } catch {
      // Meta detection is best effort; N/A badges remain until step 1 parses.
    }
  };

  const handleLoad = async (step) => {
    setActionError("");
    setLoad(`load-${step.id}`, true);
    try {
      const res = await fetch(`/api/translator/load?file=${encodeURIComponent(step.file)}`, {
        cache: "no-store",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false || typeof data.content !== "string") {
        throw new Error(data.error || `File not found (HTTP ${res.status}).`);
      }
      setContent(step.id, data.content);
      setExpanded((prev) => ({ ...prev, [step.id]: true }));
      if (step.id === 1) await detectMeta(data.content);
    } catch (error) {
      setActionError(
        `Loading ${step.file} failed: ${error?.message || "network error"}. Load a recorded file or paste a payload instead.`
      );
    } finally {
      setLoad(`load-${step.id}`, false);
    }
  };

  const handleContentChange = (stepId, value) => {
    setContent(stepId, value);
  };

  const handleFormat = (step) => {
    const raw = contents[step.id];
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw);
      setContent(step.id, JSON.stringify(parsed, null, 2));
      setActionError("");
    } catch (error) {
      setActionError(`${step.label} is not valid JSON to format: ${error?.message || "parse error"}.`);
    }
  };

  const handleToOpenAI = async () => {
    setActionError("");
    const raw = contents[1];
    if (!raw || !raw.trim()) {
      setActionError("Step 1 has no request body. Load 1_req_client.json or paste a JSON request.");
      return;
    }
    let body;
    try {
      body = JSON.parse(raw);
    } catch (error) {
      setActionError(`Step 1 is not valid JSON: ${error?.message || "parse error"}.`);
      return;
    }
    setLoad("toOpenAI", true);
    try {
      await saveFile("1_req_client.json", raw);
      await saveFile(
        "2_req_source.json",
        JSON.stringify(
          { timestamp: new Date().toISOString(), headers: {}, body: body.body || body },
          null,
          2
        )
      );
      try {
        const detected = await callTranslate(1, body);
        if (detected) setMeta(detected);
      } catch {
        // Detection is best effort; step 2 still runs below.
      }
      const result = await callTranslate(2, body);
      setContent(3, JSON.stringify(result?.body ?? {}, null, 2));
      openOnly(3);
    } catch (error) {
      setActionError(error?.message || "Translation to OpenAI format failed.");
    } finally {
      setLoad("toOpenAI", false);
    }
  };

  const handleToTarget = async () => {
    setActionError("");
    const raw = contents[3];
    if (!raw || !raw.trim()) {
      setActionError("Step 3 has no OpenAI payload. Build it from step 1 or paste a payload first.");
      return;
    }
    let openaiBody;
    try {
      openaiBody = JSON.parse(raw);
    } catch (error) {
      setActionError(`Step 3 is not valid JSON: ${error?.message || "parse error"}.`);
      return;
    }
    const provider = meta?.provider;
    const model = meta?.model;
    if (!provider || !model) {
      setActionError(
        "Provider or model was not detected. Load 1_req_client.json at step 1 so the route can be detected."
      );
      return;
    }
    setLoad("toTarget", true);
    try {
      await saveFile("3_req_openai.json", raw);
      const result = await callTranslate(3, { ...openaiBody, provider, model });
      const step4Content = { ...(result || {}), provider, model };
      setContent(4, JSON.stringify(step4Content, null, 2));
      openOnly(4);
    } catch (error) {
      setActionError(error?.message || "Translation to target format failed.");
    } finally {
      setLoad("toTarget", false);
    }
  };

  const handleSend = async () => {
    setActionError("");
    const raw = contents[4];
    if (!raw || !raw.trim()) {
      setActionError("Step 4 has no target request. Build it from step 3 or paste a payload first.");
      return;
    }
    let step4;
    try {
      step4 = JSON.parse(raw);
    } catch (error) {
      setActionError(`Step 4 is not valid JSON: ${error?.message || "parse error"}.`);
      return;
    }
    const provider = step4.provider || meta?.provider;
    const model = step4.model || meta?.model;
    if (!provider || !model) {
      setActionError(
        "Missing provider or model in step 4. Run step 1 first to detect the provider and model."
      );
      return;
    }
    setLoad("send", true);
    try {
      await saveFile("4_req_target.json", raw);
      const res = await fetch("/api/translator/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider, model, body: step4.body || step4 }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || `Send failed (HTTP ${res.status}).`);
      }
      if (!res.body) throw new Error("Send returned no response stream.");
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let full = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        full += decoder.decode(value, { stream: true });
      }
      setContent(5, full);
      openOnly(5);
      await saveFile("5_res_provider.txt", full);
    } catch (error) {
      setActionError(error?.message || "Sending the target request failed.");
    } finally {
      setLoad("send", false);
    }
  };

  const loadedCount = Object.values(contents).filter(Boolean).length;
  const translatorEnabled = settings?.enableTranslator === true;
  const showGateLoading = settingsLoading && !settings && !settingsError;
  const showGateError = !settings && Boolean(settingsError);

  const renderAction = (stepId) => {
    if (stepId === 1) {
      return (
        <Button
          size="sm"
          icon="arrow_forward"
          onClick={handleToOpenAI}
          disabled={Boolean(loading.toOpenAI)}
        >
          {loading.toOpenAI ? "Working..." : "Build OpenAI"}
        </Button>
      );
    }
    if (stepId === 3) {
      return (
        <Button
          size="sm"
          icon="arrow_forward"
          onClick={handleToTarget}
          disabled={Boolean(loading.toTarget)}
        >
          {loading.toTarget ? "Working..." : "Build target"}
        </Button>
      );
    }
    if (stepId === 4) {
      return (
        <Button size="sm" icon="send" onClick={handleSend} disabled={Boolean(loading.send)}>
          {loading.send ? "Sending..." : "Send"}
        </Button>
      );
    }
    return null;
  };

  const renderStep = (step) => {
    const isExpanded = expanded[step.id] === true;
    const content = contents[step.id] || "";
    const panelId = `translator-step-${step.id}-panel`;
    const langLabel = step.lang === "text" ? "plaintext" : "json";
    const loadingFile = Boolean(loading[`load-${step.id}`]);
    return (
      <section key={step.id} className="min-w-0">
        <div className="flex min-w-0 flex-wrap items-center gap-2 px-3 py-2">
          <span
            aria-hidden="true"
            className="data-text inline-flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-compact)] border border-[var(--border)] bg-[var(--surface-muted)] text-xs font-semibold text-[var(--accent)]"
          >
            {String(step.id).padStart(2, "0")}
          </span>
          <button
            type="button"
            onClick={() => toggle(step.id)}
            aria-expanded={isExpanded}
            aria-controls={panelId}
            className="hit-target flex min-h-11 min-w-0 flex-1 basis-40 items-center gap-2 rounded-[var(--radius-control)] px-1 text-start hover:bg-[var(--surface-hover)]"
          >
            <Icon
              name="expand_more"
              size={20}
              className={`shrink-0 text-[var(--text-muted)] transition-transform duration-[var(--duration-fast)] ${isExpanded ? "rotate-180" : ""}`}
            />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-[var(--text)]">
                {step.label}
              </span>
              <span className="data-text block truncate text-xs text-[var(--text-muted)]">
                {step.file}
              </span>
            </span>
            {content ? (
              <Badge tone="success" compact className="hidden sm:inline-flex">
                {content.length} chars
              </Badge>
            ) : null}
          </button>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              icon="folder_open"
              onClick={() => handleLoad(step)}
              disabled={loadingFile}
              aria-label={`Load ${step.file}`}
            >
              {loadingFile ? "Loading..." : "Load"}
            </Button>
            {renderAction(step.id)}
          </div>
        </div>

        {isExpanded ? (
          <div id={panelId} className="border-t border-[var(--border-subtle)] p-3 sm:p-4">
            <div className="code-surface flex min-w-0 flex-col rounded-[var(--radius-control)] border border-[var(--border-strong)]">
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-3 py-2">
                <span className="data-text min-w-0 break-words text-xs text-[var(--code-muted)]">
                  {step.file}: {step.desc}
                </span>
                <span className="data-text shrink-0 rounded-[var(--radius-compact)] border border-[var(--border)] px-1.5 py-0.5 text-micro text-[var(--code-muted)]">
                  {langLabel}
                </span>
              </div>
              <textarea
                aria-label={`${step.label} payload`}
                value={content}
                onChange={(event) => handleContentChange(step.id, event.target.value)}
                placeholder="Load the recorded file or paste a payload to begin."
                spellCheck={false}
                wrap="off"
                className="data-text min-h-[220px] w-full resize-y bg-transparent px-3 py-2 text-[13px] leading-[18px] text-[var(--code-fg)] placeholder:text-[var(--code-muted)]"
              />
              <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border)] p-3">
                <p className="me-auto hidden min-w-0 flex-1 text-xs text-[var(--code-muted)] sm:block">
                  {content
                    ? "Payload loaded. Edit or run the next stage."
                    : "Load the recorded file or paste a payload to begin."}
                </p>
                <Button
                  variant="secondary"
                  size="sm"
                  icon="data_object"
                  onClick={() => handleFormat(step)}
                  disabled={!content}
                >
                  Format
                </Button>
                {content ? (
                  <CopyButton
                    value={content}
                    label="Copy"
                    ariaLabel={`Copy ${step.label} payload`}
                  />
                ) : null}
              </div>
            </div>
          </div>
        ) : null}
      </section>
    );
  };

  return (
    <DashboardPage>
      <PageHeader
        eyebrow="Observe"
        title="Translation route"
        description="Replay the seven-stage request and response ledger in a two-pane console."
        actions={
          translatorEnabled ? (
            <>
              <span className="data-text inline-flex min-h-8 items-center rounded-[var(--radius-pill)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 text-xs text-[var(--text-muted)]">
                {loadedCount} / {STEPS.length} stages loaded
              </span>
              {meta ? (
                <div
                  className="flex min-w-0 flex-wrap items-center gap-2"
                  role="group"
                  aria-label="Detected translation route"
                >
                  <MetaBadge label="src" value={meta.sourceFormat} />
                  <MetaBadge label="dst" value={meta.targetFormat} />
                  <MetaBadge label="provider" value={meta.provider} />
                  <MetaBadge label="model" value={meta.model} />
                </div>
              ) : null}
            </>
          ) : null
        }
      />

      {showGateLoading ? <Loading label="Checking translator availability" rows={3} /> : null}

      {showGateError ? (
        <LoadFailedState
          title="Translator availability could not be loaded"
          message="The gateway settings could not be read, so this route cannot open yet. Retry to load settings."
          onRetry={() => loadSettings({ showRetry: true })}
          retrying={retrying}
        />
      ) : null}

      {settings && !translatorEnabled ? (
        <div className="panel min-w-0">
          <div className="panel-header">
            <h2 className="m-0 text-lg font-semibold text-[var(--text)]">Translator is disabled</h2>
          </div>
          <div className="panel-body flex flex-col items-start gap-3">
            <span className="grid size-11 place-items-center rounded-[var(--radius-control)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
              <Icon name="translate" size={22} />
            </span>
            <p className="m-0 max-w-prose text-sm leading-5 text-[var(--text-muted)]">
              This route is gated by the enableTranslator setting. Set{" "}
              <code className="data-text rounded-[var(--radius-compact)] border border-[var(--border)] bg-[var(--surface-muted)] px-1.5 py-0.5 text-xs text-[var(--text)]">
                ENABLE_TRANSLATOR=true
              </code>{" "}
              in the gateway environment and restart the server to turn it on. The navigation item
              stays hidden while the setting is off.
            </p>
            <Link href="/dashboard/profile" className={LINK_BUTTON}>
              <Icon name="settings" size={18} />
              <span>Open settings</span>
            </Link>
          </div>
        </div>
      ) : null}

      {settings && translatorEnabled ? (
        <div className="flex min-w-0 flex-col gap-4">
          {actionError ? (
            <div
              role="alert"
              className="flex items-start gap-3 rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-wash)] px-4 py-3 text-sm text-[var(--text)]"
            >
              <Icon name="error" size={18} className="mt-0.5 shrink-0 text-[var(--danger)]" />
              <span className="min-w-0 flex-1 break-words">{actionError}</span>
              <button
                type="button"
                onClick={() => setActionError("")}
                aria-label="Dismiss error"
                className="hit-target grid size-9 shrink-0 place-items-center rounded-[var(--radius-control)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
              >
                <Icon name="close" size={18} />
              </button>
            </div>
          ) : null}

          <section
            aria-label="Request and response console"
            className="min-w-0 overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border-strong)] bg-[var(--surface-muted)] p-1.5 sm:p-2"
          >
            <div className="min-w-0 overflow-hidden rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)]">
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface-raised)] px-4 py-2">
                <span className="flex min-w-0 items-center gap-2 text-xs font-medium text-[var(--text-muted)]">
                  <span aria-hidden="true" className="size-2 rounded-full bg-[var(--accent)]" />
                  Request and response console
                </span>
                <span className="data-text shrink-0 text-xs text-[var(--text-muted)]">
                  Stages 01 to 07
                </span>
              </div>

              <div className="grid min-w-0 grid-cols-1 divide-y divide-[var(--border)] lg:grid-cols-2 lg:divide-x lg:divide-y-0">
                <div className="min-w-0" data-testid="translator-request-pane">
                  <div className="flex min-w-0 items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface-raised)] px-4 py-3">
                    <div className="min-w-0">
                      <p className="m-0 text-micro font-semibold uppercase tracking-[0.04em] text-[var(--accent)]">
                        Pane 01
                      </p>
                      <h2 className="m-0 text-lg font-semibold text-[var(--text)]">Request</h2>
                    </div>
                    <span className="data-text text-xs text-[var(--text-muted)]">Stages 01 to 04</span>
                  </div>
                  <div className="min-w-0 divide-y divide-[var(--border-subtle)]">
                    {REQUEST_STEPS.map(renderStep)}
                  </div>
                </div>

                <div className="min-w-0" data-testid="translator-response-pane">
                  <div className="flex min-w-0 items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface-raised)] px-4 py-3">
                    <div className="min-w-0">
                      <p className="m-0 text-micro font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                        Pane 02
                      </p>
                      <h2 className="m-0 text-lg font-semibold text-[var(--text)]">Response</h2>
                    </div>
                    <span className="data-text text-xs text-[var(--text-muted)]">Stages 05 to 07</span>
                  </div>
                  <div className="min-w-0 divide-y divide-[var(--border-subtle)]">
                    {RESPONSE_STEPS.map(renderStep)}
                  </div>
                </div>
              </div>
            </div>
          </section>
        </div>
      ) : null}
    </DashboardPage>
  );
}
