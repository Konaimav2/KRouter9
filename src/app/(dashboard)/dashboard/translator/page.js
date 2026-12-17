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

  const { copy } = useCopyToClipboard();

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
    if (stepId === 1) return <Button size="sm" loading={loading["toOpenAI"]} onClick={handleToOpenAI}><ArrowRight size={15} />OpenAI</Button>;
    if (stepId === 3) return <Button size="sm" loading={loading["toTarget"]} onClick={handleToTarget}><ArrowRight size={15} />Target</Button>;
    if (stepId === 4) return <Button size="sm" loading={loading["send"]} onClick={handleSend}><Send size={15} />Send</Button>;
    return null;
  };

  return (
    <div className="flex min-w-0 max-w-full flex-col gap-8 px-1 sm:px-0">
      <section className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--color-border-strong)] bg-[var(--color-surface)]">
        <header className="flex flex-col gap-3 border-b border-[var(--color-border-subtle)] bg-[var(--color-surface-strong)] px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-center gap-3"><span className="font-mono text-xs font-semibold tabular-nums text-[var(--color-primary)]">01</span><div><h1 className="text-title font-semibold tracking-[-0.02em]">Translation route</h1><p className="text-xs text-[var(--color-text-muted)]">Replay the seven-stage request and response ledger</p></div></div>
          {meta && <div className="flex min-w-0 flex-wrap items-center gap-2"><MetaBadge label="src" value={meta.sourceFormat}/><ArrowRight size={14} className="text-[var(--color-text-muted)]"/><MetaBadge label="dst" value={meta.targetFormat}/><MetaBadge label="provider" value={meta.provider}/><MetaBadge label="model" value={meta.model}/></div>}
        </header>
        <div className="divide-y divide-[var(--color-border-subtle)]">
          {STEPS.map((step) => {
            const action = getAction(step.id); const isExpanded = !!expanded[step.id]; const content = contents[step.id] || "";
            return <section key={step.id} className="min-w-0">
              <div className="grid min-h-[var(--row-h-default)] grid-cols-[2.5rem_minmax(0,1fr)_auto] items-center gap-3 px-3 py-3 hover:bg-[var(--color-surface-hover)]">
                <span className="border-r border-[var(--color-border-strong)] pr-3 text-center font-mono text-xs tabular-nums text-[var(--color-primary)]">{String(step.id).padStart(2, "0")}</span>
                <button onClick={() => toggle(step.id)} aria-expanded={isExpanded} className="flex min-h-11 min-w-0 items-center gap-3 text-left"><span className="shrink-0 text-[var(--color-text-muted)]">{isExpanded ? <ChevronDown size={18}/> : <ChevronRight size={18}/>}</span><span className="min-w-0"><span className="block truncate text-sm font-semibold">{step.label}</span><span className="block truncate font-mono text-xs text-[var(--color-text-muted)]">{step.file} · {step.desc}</span></span>{content && <span className="hidden items-center gap-1 text-xs text-[var(--color-success)] sm:inline-flex"><CheckCircle2 size={14}/>{content.length} chars</span>}</button>
                {!isExpanded && <div className="flex shrink-0 gap-1"><button type="button" onClick={() => handleLoad(step.id)} className="flex size-11 items-center justify-center rounded-[var(--radius-sm)] text-[var(--color-text-muted)] hover:bg-[var(--color-surface-hover)]" aria-label={`Load ${step.label}`}><FileInput size={17}/></button>{action}</div>}
              </div>
              {isExpanded && <div className="min-w-0 border-t border-[var(--color-border-subtle)] bg-[var(--color-surface-raised)] p-3 sm:p-4">
                <div className="max-w-full overflow-hidden rounded-[var(--radius-sm)] border border-[var(--input-border)]"><Editor height="400px" defaultLanguage={step.lang === "text" ? "plaintext" : "json"} value={content} onChange={(v) => { setContent(step.id, v || ""); if (step.id === 1) detectMeta(v || ""); }} theme="vs-dark" options={EDITOR_OPTIONS}/></div>
                <div className="mt-3 flex flex-wrap gap-2"><Button size="sm" variant="outline" className="min-h-11" loading={loading[`load-${step.id}`]} onClick={() => handleLoad(step.id)}><FileInput size={15}/>Load</Button><Button size="sm" variant="outline" onClick={() => handleFormat(step.id)}><Braces size={15}/>Format</Button><Button size="sm" variant="outline" onClick={() => handleCopy(step.id)}><Clipboard size={15}/>Copy</Button>{action}</div>
              </div>}
            </section>;
          })}
        </div>
      </section>
    </div>
  );
}

function MetaBadge({ label, value }) {
  return <span className="inline-flex max-w-full items-center gap-1 border border-[var(--badge-border)] bg-[var(--badge-bg)] px-2 py-1 font-mono text-xs text-[var(--badge-fg)]"><span className="font-sans text-micro text-[var(--color-text-subtle)]">{label}:</span><span className="max-w-52 truncate">{value}</span></span>;
}
