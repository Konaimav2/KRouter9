"use client";

import { useState } from "react";
import { Button } from "@/shared/components";
import { ArrowRight, Braces, CheckCircle2, ChevronDown, ChevronRight, Clipboard, FileInput, Send } from "lucide-react";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";
import dynamic from "next/dynamic";
import { MONACO_VS_PATH } from "@/shared/constants/monaco";

const Editor = dynamic(
  () => import("@monaco-editor/react").then((mod) => {
    mod.loader.config({ paths: { vs: MONACO_VS_PATH } });
    return mod.default;
  }),
  { ssr: false }
);

// 7 steps matching requestLogger files exactly
const STEPS = [
  { id: 1, label: "Client Request",         file: "1_req_client.json",  lang: "json", desc: "Raw request from client" },
  { id: 2, label: "Source Body",            file: "2_req_source.json",  lang: "json", desc: "After initial conversion" },
  { id: 3, label: "OpenAI Intermediate",    file: "3_req_openai.json",  lang: "json", desc: "source → openai" },
  { id: 4, label: "Target Request",         file: "4_req_target.json",  lang: "json", desc: "openai → target + URL + headers" },
  { id: 5, label: "Provider Response",      file: "5_res_provider.txt", lang: "text", desc: "Raw SSE from provider" },
  { id: 6, label: "OpenAI Response",        file: "6_res_openai.txt",   lang: "text", desc: "target → openai (response)" },
  { id: 7, label: "Client Response",        file: "7_res_client.txt",   lang: "text", desc: "Final response to client" },
];

const REQUEST_STEPS = STEPS.filter((step) => step.id <= 4);
const RESPONSE_STEPS = STEPS.filter((step) => step.id >= 5);

const EDITOR_OPTIONS = {
  minimap: { enabled: false },
  fontSize: 12,
  lineNumbers: "on",
  scrollBeyondLastLine: false,
  wordWrap: "on",
  automaticLayout: true,
};

export default function TranslatorPage() {
  const [contents, setContents] = useState({});
  const [expanded, setExpanded] = useState({ 1: true });
  const [loading, setLoading] = useState({});
  // Detected from step 1: { provider, model, sourceFormat, targetFormat }
  const [meta, setMeta] = useState(null);

  const setLoad = (key, val) => setLoading(prev => ({ ...prev, [key]: val }));
  const setContent = (id, val) => setContents(prev => ({ ...prev, [id]: val }));
  const toggle = (id) => setExpanded(prev => ({ ...prev, [id]: !prev[id] }));

  const openNext = (nextId) => setExpanded(prev => {
    const next = {};
    STEPS.forEach(s => { next[s.id] = false; });
    next[nextId] = true;
    return next;
  });

  // Load file from logs/translator/
  const handleLoad = async (stepId) => {
    const step = STEPS.find(s => s.id === stepId);
    setLoad(`load-${stepId}`, true);
    try {
      const res = await fetch(`/api/translator/load?file=${step.file}`);
      const data = await res.json();
      if (data.success) {
        setContent(stepId, data.content);
        if (stepId === 1) await detectMeta(data.content);
      } else {
        alert(data.error || "File not found");
      }
    } catch (e) {
      alert(e.message);
    }
    setLoad(`load-${stepId}`, false);
  };

  // Step 1: detect provider/format from model field
  const detectMeta = async (rawContent) => {
    try {
      const body = typeof rawContent === "string" ? JSON.parse(rawContent) : rawContent;
      const res = await fetch("/api/translator/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ step: 1, body })
      });
      const data = await res.json();
      if (data.success) setMeta(data.result);
    } catch { /* ignore */ }
  };

  const save = (file, content) => fetch("/api/translator/save", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ file, content })
  }).catch(() => {});

  // Step 1 → Step 3: source → OpenAI intermediate
  const handleToOpenAI = async () => {
    setLoad("toOpenAI", true);
    try {
      const raw = contents[1];
      const body = JSON.parse(raw);
      // Save input: 1_req_client.json + 2_req_source.json (body only)
      save("1_req_client.json", raw);
      save("2_req_source.json", JSON.stringify({ timestamp: new Date().toISOString(), headers: {}, body: body.body || body }, null, 2));

      const res = await fetch("/api/translator/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ step: 2, body })
      });
      const data = await res.json();
      if (!data.success) { alert(data.error); return; }
      const str = JSON.stringify(data.result.body, null, 2);
      setContent(3, str);
      openNext(3);
    } catch (e) { alert(e.message); }
    setLoad("toOpenAI", false);
  };

  // Step 3 → Step 4: OpenAI → target + build URL/headers
  const handleToTarget = async () => {
    setLoad("toTarget", true);
    try {
      const raw = contents[3];
      const openaiBody = JSON.parse(raw);
      // Save input: 3_req_openai.json
      save("3_req_openai.json", raw);

      const res = await fetch("/api/translator/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ step: 3, body: { ...openaiBody, provider: meta?.provider, model: meta?.model } })
      });
      const data = await res.json();
      if (!data.success) { alert(data.error); return; }
      // Embed provider + model so Send works even without meta
      const step4Content = { ...data.result, provider: meta?.provider, model: meta?.model };
      setContent(4, JSON.stringify(step4Content, null, 2));
      openNext(4);
    } catch (e) { alert(e.message); }
    setLoad("toTarget", false);
  };

  // Step 4 → Step 5: send to provider via executor
  const handleSend = async () => {
    setLoad("send", true);
    try {
      const raw = contents[4];
      const step4 = JSON.parse(raw);
      // Save input: 4_req_target.json
      save("4_req_target.json", raw);

      // Read provider/model from step4 content (embedded during build), fallback to meta
      const provider = step4.provider || meta?.provider;
      const model = step4.model || meta?.model;

      if (!provider || !model) {
        alert("Missing provider or model. Please run step 1 first to detect them.");
        return;
      }

      const res = await fetch("/api/translator/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider, model, body: step4.body || step4 })
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: res.statusText }));
        alert(err.error || "Send failed");
        return;
      }

      // Accumulate streaming response
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let full = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        full += decoder.decode(value, { stream: true });
      }

      setContent(5, full);
      openNext(5);

      // Save to logs/translator/5_res_provider.txt
      await fetch("/api/translator/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ file: "5_res_provider.txt", content: full })
      });
    } catch (e) {
      alert(e.message);
    } finally {
      setLoad("send", false);
    }
  };

  const { copy, copied } = useCopyToClipboard();

  const handleCopy = async (id) => {
    if (!contents[id]) return;
    copy(contents[id], `translator-step-${id}`);
  };

  const handleFormat = (id) => {
    try {
      const obj = JSON.parse(contents[id]);
      setContent(id, JSON.stringify(obj, null, 2));
    } catch { /* not JSON, skip */ }
  };

  // Render action button per step
  const getAction = (stepId) => {
    if (stepId === 1) return <Button size="sm" className="min-h-11" loading={loading["toOpenAI"]} onClick={handleToOpenAI}><ArrowRight size={15} aria-hidden="true" />OpenAI</Button>;
    if (stepId === 3) return <Button size="sm" className="min-h-11" loading={loading["toTarget"]} onClick={handleToTarget}><ArrowRight size={15} aria-hidden="true" />Target</Button>;
    if (stepId === 4) return <Button size="sm" className="min-h-11" loading={loading["send"]} onClick={handleSend}><Send size={15} aria-hidden="true" />Send</Button>;
    return null;
  };

  const renderStep = (step) => {
    const action = getAction(step.id);
    const isExpanded = !!expanded[step.id];
    const content = contents[step.id] || "";
    const copyKey = `translator-step-${step.id}`;
    const panelId = `translator-step-${step.id}-panel`;
    const langLabel = step.lang === "text" ? "plaintext" : "json";

    return (
      <section key={step.id} className={`translator-step min-w-0 ${isExpanded ? "translator-step--open" : ""}`}>
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2 transition-colors hover:bg-[var(--surface-hover)]">
          <span className="data-text inline-flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-compact)] border border-[var(--border)] bg-[var(--surface-muted)] text-xs font-semibold text-[var(--accent)]" aria-hidden="true">
            {String(step.id).padStart(2, "0")}
          </span>
          <button
            type="button"
            onClick={() => toggle(step.id)}
            aria-expanded={isExpanded}
            aria-controls={panelId}
            className="flex min-h-11 min-w-0 flex-1 basis-44 items-center gap-2.5 rounded-[var(--radius-control)] px-1 text-start"
          >
            <span className="shrink-0 text-[var(--text-muted)]" aria-hidden="true">
              {isExpanded ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-[var(--text)]">{step.label}</span>
              <span className="block truncate font-mono text-xs text-[var(--text-muted)]">{step.file}</span>
            </span>
            <span className="hidden shrink-0 rounded-[var(--radius-compact)] border border-[var(--border)] bg-[var(--surface-muted)] px-1.5 py-0.5 font-mono text-micro text-[var(--text-muted)] md:inline-flex">
              {langLabel}
            </span>
            {content && (
              <span className="hidden shrink-0 items-center gap-1 text-xs text-[var(--success)] sm:inline-flex">
                <CheckCircle2 size={14} aria-hidden="true" />{content.length} chars
              </span>
            )}
          </button>
          {!isExpanded && (
            <div className="ms-auto flex shrink-0 flex-wrap items-center justify-end gap-1">
              <button
                type="button"
                onClick={() => handleLoad(step.id)}
                aria-label={`Load ${step.label}`}
                className="inline-flex size-11 shrink-0 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
              >
                <FileInput size={17} aria-hidden="true" />
              </button>
              {action}
            </div>
          )}
        </div>
        {isExpanded && (
          <div id={panelId} className="min-w-0 border-t border-[var(--border-subtle)] bg-[var(--surface-raised)] p-3 sm:p-4">
            <div className="code-surface min-w-0 overflow-hidden rounded-[var(--radius-control)] border border-[var(--border-strong)]">
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-3 py-2">
                <span className="min-w-0 break-words font-mono text-xs text-[var(--code-muted)]">{step.file} · {step.desc}</span>
                <span className="shrink-0 rounded-[var(--radius-compact)] border border-[var(--border)] px-1.5 py-0.5 font-mono text-micro text-[var(--code-muted)]">{langLabel}</span>
              </div>
              <div className="min-w-0 overflow-hidden">
                <Editor
                  height="400px"
                  defaultLanguage={step.lang === "text" ? "plaintext" : "json"}
                  value={content}
                  onChange={(v) => { setContent(step.id, v || ""); if (step.id === 1) detectMeta(v || ""); }}
                  theme="vs-dark"
                  options={EDITOR_OPTIONS}
                />
              </div>
              <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border)] p-3">
                <p className="me-auto hidden min-w-0 flex-1 items-center gap-1.5 text-xs text-[var(--code-muted)] sm:flex">
                  {content ? "Payload loaded. Edit or run the next stage." : "Load the recorded file or paste a payload to begin."}
                </p>
                <Button size="sm" variant="secondary" className="min-h-11" loading={loading[`load-${step.id}`]} onClick={() => handleLoad(step.id)}>
                  <FileInput size={15} aria-hidden="true" />Load
                </Button>
                <Button size="sm" variant="secondary" className="min-h-11" onClick={() => handleFormat(step.id)}>
                  <Braces size={15} aria-hidden="true" />Format
                </Button>
                <Button size="sm" variant="secondary" className="min-h-11" onClick={() => handleCopy(step.id)}>
                  <Clipboard size={15} aria-hidden="true" />{copied === copyKey ? "Copied" : "Copy"}
                </Button>
                {action}
              </div>
            </div>
          </div>
        )}
      </section>
    );
  };

  const loadedStepCount = Object.values(contents).filter(Boolean).length;

  return (
    <div className="translator-page flex min-w-0 max-w-full flex-col gap-5 px-1 sm:px-0">
      <header className="translator-hero flex min-w-0 flex-col gap-3 border-b border-[var(--border)] pb-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <p className="text-micro font-semibold uppercase tracking-[0.04em] text-[var(--accent)]">Observe</p>
          <h1 className="page-title text-title font-semibold tracking-[-0.02em] text-[var(--text)]">Translation route</h1>
          <p className="mt-1 max-w-[var(--layout-reading-max)] text-sm text-[var(--text-muted)]">Replay the seven-stage request and response ledger in a two-pane console.</p>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="data-text inline-flex min-h-8 items-center rounded-[var(--radius-pill)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 text-xs text-[var(--text-muted)]">
            {loadedStepCount} / {STEPS.length} stages loaded
          </span>
          {meta && (
            <div className="flex min-w-0 flex-wrap items-center gap-2" role="group" aria-label="Detected translation route">
              <MetaBadge label="src" value={meta.sourceFormat} />
              <ArrowRight size={14} className="shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
              <MetaBadge label="dst" value={meta.targetFormat} />
              <MetaBadge label="provider" value={meta.provider} />
              <MetaBadge label="model" value={meta.model} />
            </div>
          )}
        </div>
      </header>

      <section
        aria-label="Request and response console"
        className="translator-console min-w-0 overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border-strong)] bg-[var(--surface-muted)]"
      >
        <div className="translator-console__frame min-w-0 bg-[var(--surface)]">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface-raised)] px-4 py-2">
            <span className="flex min-w-0 items-center gap-2 text-xs font-medium text-[var(--text-muted)]">
              <span aria-hidden="true" className="size-2 rounded-full bg-[var(--accent)]" />
              Request / response console
            </span>
            <span className="data-text shrink-0 text-xs text-[var(--text-muted)]">Stages 01 to 07</span>
          </div>
          <div className="grid min-w-0 grid-cols-1 divide-y divide-[var(--border)] lg:grid-cols-2 lg:divide-x">
            <div className="translator-pane min-w-0" data-testid="translator-request-pane">
              <div className="flex min-w-0 items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface-raised)] px-4 py-3">
                <div className="min-w-0">
                  <p className="text-micro font-semibold uppercase tracking-[0.04em] text-[var(--accent)]">Pane 01</p>
                  <h2 className="m-0 text-lg font-semibold text-[var(--text)]">Request</h2>
                </div>
                <span className="font-mono text-xs text-[var(--text-muted)]">Stages 01 to 04</span>
              </div>
              <div className="divide-y divide-[var(--border-subtle)]">
                {REQUEST_STEPS.map(renderStep)}
              </div>
            </div>
            <div className="translator-pane min-w-0" data-testid="translator-response-pane">
              <div className="flex min-w-0 items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface-raised)] px-4 py-3">
                <div className="min-w-0">
                  <p className="text-micro font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">Pane 02</p>
                  <h2 className="m-0 text-lg font-semibold text-[var(--text)]">Response</h2>
                </div>
                <span className="font-mono text-xs text-[var(--text-muted)]">Stages 05 to 07</span>
              </div>
              <div className="divide-y divide-[var(--border-subtle)]">
                {RESPONSE_STEPS.map(renderStep)}
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

function MetaBadge({ label, value }) {
  const shown = value ?? "N/A";
  return (
    <span className="inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-[var(--radius-pill)] border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-1 font-mono text-xs text-[var(--text)]">
      <span className="shrink-0 font-sans text-micro text-[var(--text-muted)]">{label}:</span>
      <span className="min-w-0 max-w-52 truncate">{shown}</span>
    </span>
  );
}
