import Link from "next/link";
import Image from "next/image";
import CopyButton from "./CopyButton";
import DocsJumpMenu from "./DocsJumpMenu";
import { getGatewayOrigin } from "@/shared/utils/gatewayOrigin";

export const metadata = {
  title: "API Reference - KRouter9",
  description: "KRouter9 OpenAI-compatible API reference",
};

// Server-rendered: NEXT_PUBLIC_BASE_URL when set, else the documented default.
const GATEWAY_ORIGIN = getGatewayOrigin();

const ENDPOINTS = [
  ["Chat", [
    { method: "POST", path: "/v1/chat/completions", description: "OpenAI-compatible chat completion. Supports stream=true, tools, and response_format.", body: { model: "openai/gpt-4o-mini", messages: [{ role: "user", content: "Say hello in five words." }] }, response: { id: "chatcmpl_example", object: "chat.completion", choices: [{ index: 0, message: { role: "assistant", content: "Hello, hope you are well!" }, finish_reason: "stop" }] } },
    { method: "POST", path: "/v1/api/chat", description: "Alternate chat entrypoint.", body: { model: "anthropic/claude-sonnet-4-5", messages: [{ role: "user", content: "Summarize: Routing keeps clients portable." }] }, response: { choices: [{ message: { role: "assistant", content: "Routing preserves client portability." } }] } },
  ]],
  ["Responses", [
    { method: "POST", path: "/v1/responses", description: "Responses API completion; previous_response_id for continuation.", body: { model: "openai/gpt-4o-mini", input: "Name one benefit of an API gateway." }, response: { id: "resp_example", object: "response", status: "completed", output: [{ type: "message", role: "assistant", content: [{ type: "output_text", text: "Centralized routing." }] }] } },
    { method: "POST", path: "/v1/responses/compact", description: "Compact a Responses conversation.", body: { model: "openai/gpt-4o-mini", input: [{ role: "user", content: "Remember that the project is named Atlas." }, { role: "assistant", content: "Understood." }] }, response: { id: "resp_compact_example", object: "response.compaction", compacted: true } },
  ]],
  ["Messages (Claude)", [
    { method: "POST", path: "/v1/messages", description: "Anthropic Messages API.", extraHeaders: { "anthropic-version": "2023-06-01" }, body: { model: "anthropic/claude-sonnet-4-5", max_tokens: 64, messages: [{ role: "user", content: "What is 2 + 2?" }] }, response: { id: "msg_example", type: "message", role: "assistant", content: [{ type: "text", text: "4" }], stop_reason: "end_turn" } },
    { method: "POST", path: "/v1/messages/count_tokens", description: "Count input tokens.", extraHeaders: { "anthropic-version": "2023-06-01" }, body: { model: "anthropic/claude-sonnet-4-5", messages: [{ role: "user", content: "Count these tokens." }] }, response: { input_tokens: 6 } },
  ]],
  ["Embeddings", [
    { method: "POST", path: "/v1/embeddings", description: "Create embeddings.", body: { model: "openai/text-embedding-3-small", input: "Routing made simple." }, response: { object: "list", data: [{ object: "embedding", index: 0, embedding: [0.012, -0.034, 0.056] }], model: "text-embedding-3-small" } },
  ]],
  ["Images / Audio / Video", [
    { method: "POST", path: "/v1/images/generations", description: "Generate an image.", body: { model: "openai/gpt-image-1", prompt: "A red paper kite over a blue sea", size: "1024x1024" }, response: { created: 1760000000, data: [{ url: "https://example.invalid/generated/kite.png" }] } },
    { method: "POST", path: "/v1/audio/speech", description: "Text-to-speech.", body: { model: "openai/tts-1", voice: "alloy", input: "KRouter9 is ready." }, responseText: "Binary audio/mpeg body (save as speech.mp3).", output: "speech.mp3" },
    { method: "POST", path: "/v1/audio/transcriptions", description: "Speech-to-text (multipart).", multipart: { file: "@speech.mp3", model: "openai/whisper-1" }, response: { text: "KRouter9 is ready." } },
    { method: "GET", path: "/v1/audio/voices", description: "List TTS voices.", response: { object: "list", data: [{ id: "alloy", name: "Alloy" }] } },
    { method: "POST", path: "/v1/videos/generations", description: "Create a video job.", body: { model: "video/sora", prompt: "A paper kite crossing a sunrise", seconds: 5 }, response: { id: "video_example_123", object: "video", status: "queued" } },
    { method: "GET", path: "/v1/videos/{id}", samplePath: "/v1/videos/video_example_123", description: "Get a video job status.", response: { id: "video_example_123", object: "video", status: "completed", url: "https://example.invalid/generated/video.mp4" } },
    { method: "POST", path: "/v1/videos/edits", description: "Edit a video.", body: { model: "video/sora", video: "video_example_123", prompt: "Change the sky to sunset" }, response: { id: "video_edit_456", object: "video", status: "queued" } },
    { method: "POST", path: "/v1/videos/extensions", description: "Extend a video.", body: { model: "video/sora", video: "video_example_123", prompt: "Continue for five seconds", seconds: 5 }, response: { id: "video_extension_789", object: "video", status: "queued" } },
    { method: "POST", path: "/v1/ocr", description: "OCR an image.", body: { model: "ocr/default", image_url: "https://example.invalid/receipt.png" }, response: { text: "TOTAL 24.50", pages: 1 } },
    { method: "POST", path: "/v1/music", description: "Music generation (returns 501 in this build).", body: { model: "music/default", prompt: "A calm piano loop" }, response: { error: { message: "Music generation is not implemented in this build.", type: "not_implemented", code: "not_implemented" } } },
  ]],
  ["Search / Ranking / Moderation", [
    { method: "POST", path: "/v1/search", description: "Web search.", body: { query: "KRouter9 documentation", max_results: 3 }, response: { results: [{ title: "KRouter9", url: "https://example.invalid/docs", snippet: "API gateway documentation." }] } },
    { method: "POST", path: "/v1/web/fetch", description: "Fetch and extract a web page.", body: { url: "https://example.com", format: "markdown" }, response: { url: "https://example.com", title: "Example Domain", content: "# Example Domain" } },
    { method: "POST", path: "/v1/rerank", description: "Rerank documents.", body: { model: "rerank/default", query: "API routing", documents: ["A guide to gardening", "A guide to routing APIs"] }, response: { results: [{ index: 1, relevance_score: 0.98 }, { index: 0, relevance_score: 0.03 }] } },
    { method: "POST", path: "/v1/moderations", description: "Content moderation.", body: { model: "moderation/default", input: "A friendly greeting." }, response: { id: "modr_example", results: [{ flagged: false, categories: {} }] } },
  ]],
  ["Models", [
    { method: "GET", path: "/v1/models", description: "List available models.", response: { object: "list", data: [{ id: "openai/gpt-4o-mini", object: "model", owned_by: "openai" }] } },
    { method: "GET", path: "/v1/models/{model}", samplePath: "/v1/models/openai%2Fgpt-4o-mini", description: "Model detail.", response: { id: "openai/gpt-4o-mini", object: "model", owned_by: "openai" } },
  ]],
];

const ERROR_STATUSES = [
  ["400", "Bad request"],
  ["401", "Missing or invalid key"],
  ["402", "Credit exhausted"],
  ["403", "Model not allowed"],
  ["404", "Model not found"],
  ["429", "Rate or token limit reached"],
  ["502 / 503 / 504", "Upstream failure"],
];

const slug = (value) => value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
const json = (value) => JSON.stringify(value, null, 2);

function curlExample(endpoint) {
  const path = endpoint.samplePath || endpoint.path;
  const lines = [
    `curl${endpoint.method === "GET" ? "" : ` -X ${endpoint.method}`} "$BASE${path}"`,
    '  -H "Authorization: Bearer sk-test-example"',
  ];
  Object.entries(endpoint.extraHeaders || {}).forEach(([name, value]) => {
    lines.push(`  -H "${name}: ${value}"`);
  });
  if (endpoint.multipart) {
    Object.entries(endpoint.multipart).forEach(([name, value]) => {
      lines.push(`  -F "${name}=${value}"`);
    });
  } else if (endpoint.body) {
    lines.push('  -H "Content-Type: application/json"');
    lines.push(`  --data '${JSON.stringify(endpoint.body)}'`);
  }
  if (endpoint.output) lines.push(`  --output ${endpoint.output}`);
  return lines.join(" \\\n");
}

function clientExample(endpoint) {
  const path = endpoint.samplePath || endpoint.path;
  if (endpoint.multipart) {
    return `const form = new FormData();\nform.append("file", fileInput.files[0]);\nform.append("model", "${endpoint.multipart.model}");\n\nconst response = await fetch(\`${"${baseUrl}"}${path}\`, {\n  method: "POST",\n  headers: { Authorization: "Bearer sk-test-example" },\n  body: form,\n});\nconst result = await response.json();`;
  }
  const headers = {
    Authorization: "Bearer sk-test-example",
    ...endpoint.extraHeaders,
    ...(endpoint.body ? { "Content-Type": "application/json" } : {}),
  };
  const options = [`method: "${endpoint.method}"`, `headers: ${JSON.stringify(headers, null, 2)}`];
  if (endpoint.body) options.push(`body: JSON.stringify(${json(endpoint.body)})`);
  return `const baseUrl = ${JSON.stringify(GATEWAY_ORIGIN)};\nconst response = await fetch(\`${"${baseUrl}"}${path}\`, {\n  ${options.join(",\n  ")}\n});\n${endpoint.output ? "const audio = await response.blob();" : "const result = await response.json();"}`;
}

const QUICKSTART = curlExample(ENDPOINTS[0][1][0]);

// Published to --docs-header-offset by a tiny inline measuring script would
// be ideal, but the header height here is fixed (64px) so a static fallback
// is exact and needs no JS. DESIGN.md 6.3 "focus not obscured" pattern.
const SECTION_SCROLL_MARGIN = "calc(4rem + 1rem)";

function CodeExample({ label, text, language = "json" }) {
  return (
    <div className="code-surface min-w-0 max-w-full overflow-hidden rounded-[var(--radius-control)] border border-[var(--border)]">
      <div className="flex min-h-11 min-w-0 max-w-full items-center justify-between gap-2 border-b border-[var(--border)] px-3 py-2">
        <span className="data-text text-micro text-[var(--code-muted)]">{label}</span>
        <CopyButton label={`Copy ${label}`} text={text} tone="code" />
      </div>
      <pre tabIndex={0} role="group" aria-label={label} className="min-w-0 max-w-full overflow-x-auto p-4 text-xs leading-5 text-[var(--code-fg)]">
        <code className={`language-${language}`}>{text}</code>
      </pre>
    </div>
  );
}

const panelClass = "min-w-0 overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-panel)]";
const panelHeaderClass = "flex min-h-14 flex-wrap items-center gap-3 border-b border-[var(--border-subtle)] bg-[var(--surface-muted)] px-4 py-3 sm:px-5";

function SectionHeader({ number, title, note, count }) {
  return (
    <header className={panelHeaderClass}>
      <span className="data-text shrink-0 text-xs font-semibold tabular-nums text-[var(--accent)]">{number}</span>
      <div className="min-w-0 flex-1">
        <h2 className="m-0 text-lg font-semibold text-[var(--text)]">{title}</h2>
        {note ? <p className="m-0 text-xs text-[var(--text-muted)]">{note}</p> : null}
        {count ? <span className="data-text block text-micro text-[var(--text-subtle)]">{count}</span> : null}
      </div>
    </header>
  );
}

export default function DocsPage() {
  const index = [
    ["quickstart", "Quickstart"],
    ["authentication", "Authentication"],
    ["errors", "Errors"],
    ...ENDPOINTS.map(([title]) => [slug(title), title]),
  ];

  return (
    <div className="min-h-dvh bg-[var(--bg)] text-[var(--text)]">
      <a href="#docs-main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[var(--z-toast)] focus:rounded-[var(--radius-control)] focus:bg-[var(--surface-raised)] focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:shadow-[var(--shadow-modal)]">
        Skip to content
      </a>
      <header className="sticky top-0 z-[var(--z-sticky)] border-b border-[var(--border-subtle)] bg-[var(--surface)]">
        <div className="mx-auto flex min-h-16 max-w-[var(--layout-content-max)] flex-wrap items-center gap-3 px-[var(--page-padding)] py-3 sm:flex-nowrap sm:py-0">
          <Link href="/landing" className="inline-flex min-h-11 items-center gap-2 text-[var(--text)] no-underline">
            <Image src="/krouter9.png" alt="" width={32} height={32} className="size-8 rounded-[var(--radius-compact)] object-contain" />
            <span className="font-semibold">KRouter9</span>
          </Link>
          <span aria-hidden="true" className="hidden text-[var(--text-subtle)] sm:inline">/</span>
          <span className="text-sm text-[var(--text-muted)]">API Reference</span>
          <nav aria-label="Documentation actions" className="flex w-full flex-wrap items-center gap-2 sm:ms-auto sm:w-auto sm:flex-nowrap">
            <Link href="/dashboard" className="hit-target inline-flex min-h-11 items-center rounded-[var(--radius-control)] px-3 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-hover)]">
              Dashboard
            </Link>
            <a href="/api/docs/openapi.yaml" className="hit-target inline-flex min-h-11 items-center rounded-[var(--radius-control)] bg-[var(--accent)] px-3 text-sm font-medium text-[var(--on-accent)] hover:bg-[var(--accent-hover)]">
              OpenAPI YAML
            </a>
          </nav>
        </div>
      </header>

      <div className="mx-auto grid max-w-[var(--layout-content-max)] grid-cols-1 gap-8 px-[var(--page-padding)] py-8 lg:grid-cols-[200px_minmax(0,1fr)_200px]">
        <aside aria-label="Page sections" className="hidden lg:block">
          <nav aria-label="Documentation sections" className="sticky top-24 border-s border-[var(--border)] ps-4">
            <p className="data-text mb-2 text-micro font-semibold uppercase tracking-[0.04em] text-[var(--text-subtle)]">Sections</p>
            <DocsJumpMenu sections={index} variant="links" />
          </nav>
        </aside>

        <main id="docs-main" tabIndex={-1} className="min-w-0">
          <DocsJumpMenu sections={index} />

          <header>
            <div className="flex flex-wrap items-center gap-2">
              <span className="data-text text-micro font-semibold uppercase tracking-[0.04em] text-[var(--accent)]">KRouter9 API</span>
              <span className="text-xs text-[var(--text-subtle)]">OpenAI compatible surface</span>
            </div>
            <h1 className="page-title mt-1">API Reference</h1>
            <p className="mt-2 max-w-[46rem] text-sm leading-6 text-[var(--text-muted)]">
              Send requests to the gateway origin with a KRouter9 API key. Endpoints accept JSON and return JSON unless a section says otherwise.
            </p>
            <dl className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <dt className="text-micro font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">Base URL</dt>
                <dd className="data-text mt-1 break-all text-sm text-[var(--text)]">{GATEWAY_ORIGIN}</dd>
              </div>
              <div>
                <dt className="text-micro font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">Auth header</dt>
                <dd className="data-text mt-1 text-sm text-[var(--text)]">Authorization: Bearer &lt;key&gt;</dd>
              </div>
              <div>
                <dt className="text-micro font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">Specification</dt>
                <dd className="mt-1">
                  <a href="/api/docs/openapi.yaml" className="hit-target text-sm text-[var(--accent)] underline underline-offset-2">OpenAPI YAML</a>
                </dd>
              </div>
            </dl>
          </header>

          <section id="quickstart" tabIndex={-1} style={{ scrollMarginTop: SECTION_SCROLL_MARGIN }} className={`${panelClass} mt-8`}>
            <SectionHeader number="01" title="Quickstart" note="First request from a shell" />
            <div className="p-4 sm:p-5">
              <p className="mb-4 text-sm leading-6 text-[var(--text-muted)]">
                Set <code>$BASE</code> to your gateway origin. Create an API key in Endpoint &amp; Keys. Replace the placeholder key before sending the request. Add <code>&quot;stream&quot;: true</code> for server-sent events.
              </p>
              <CodeExample label="shell" text={QUICKSTART} language="shell" />
            </div>
          </section>

          <section id="authentication" tabIndex={-1} style={{ scrollMarginTop: SECTION_SCROLL_MARGIN }} className={`${panelClass} mt-8`}>
            <SectionHeader number="02" title="Authentication" note="Key and session rules" />
            <ul className="m-0 list-disc space-y-2 p-4 ps-9 text-sm leading-6 text-[var(--text-muted)] sm:p-5 sm:ps-9">
              <li><strong className="text-[var(--text)]">LLM API</strong>: send <code>Authorization: Bearer &lt;key&gt;</code> or <code>x-api-key</code>. The Gemini-native <code>/v1beta/*</code> surface also accepts <code>x-goog-api-key</code> and <code>?key=</code>.</li>
              <li><strong className="text-[var(--text)]">Dashboard API</strong>: same-origin session cookie or JWT, or <code>x-9r-cli-token</code>.</li>
              <li>Per-key limits: RPM, TPM, model allow or deny lists, credit and token quota (0 means unlimited).</li>
            </ul>
          </section>

          <section id="errors" tabIndex={-1} style={{ scrollMarginTop: SECTION_SCROLL_MARGIN }} className={`${panelClass} mt-8`}>
            <SectionHeader number="03" title="Errors" note="Response shape and status codes" />
            <div className="p-4 sm:p-5">
              <pre tabIndex={0} role="group" aria-label="Error response shape" className="code-surface overflow-x-auto rounded-[var(--radius-control)] border border-[var(--border)] p-4 text-xs leading-5 text-[var(--code-fg)]">
                <code>{`{ "error": { "message": "...", "type": "...", "code": "..." } }`}</code>
              </pre>
              <dl className="mt-4 divide-y divide-[var(--border-subtle)]">
                {ERROR_STATUSES.map(([code, text]) => (
                  <div key={code} className="flex items-center gap-3 py-2">
                    <dt className="data-text w-28 shrink-0 text-sm text-[var(--text)]">{code}</dt>
                    <dd className="m-0 text-sm text-[var(--text-muted)]">{text}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </section>

          {ENDPOINTS.map(([title, endpoints], sectionIndex) => (
            <section id={slug(title)} key={title} tabIndex={-1} style={{ scrollMarginTop: SECTION_SCROLL_MARGIN }} className={`${panelClass} mt-8`}>
              <SectionHeader number={String(sectionIndex + 4).padStart(2, "0")} title={title} count={`${endpoints.length} ${endpoints.length === 1 ? "endpoint" : "endpoints"}`} />
              <div className="divide-y divide-[var(--border-subtle)]">
                {endpoints.map((endpoint) => {
                  const curl = curlExample(endpoint);
                  const client = clientExample(endpoint);
                  const response = endpoint.responseText || json(endpoint.response);
                  return (
                    <article key={endpoint.path} className="min-w-0 p-4 sm:p-5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className={`data-text rounded-[var(--radius-compact)] px-2 py-0.5 text-micro font-semibold ${endpoint.method === "GET" ? "bg-[var(--info-pill-bg)] text-[var(--info)]" : "bg-[var(--accent-pill-bg)] text-[var(--accent)]"}`}>{endpoint.method}</span>
                          <code className="data-text min-w-0 truncate text-sm text-[var(--text)]">{endpoint.path}</code>
                        </div>
                        <CopyButton label={`Copy ${endpoint.method} ${endpoint.path} URL`} path={endpoint.path} />
                      </div>
                      <p className="mt-2 text-sm leading-6 text-[var(--text-muted)]">{endpoint.description}</p>
                      <div className="mt-3 grid gap-3">
                        <CodeExample label="curl request" text={curl} language="shell" />
                        <CodeExample label="response" text={response} />
                        <CodeExample label="JavaScript client" text={client} language="javascript" />
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </main>

        <aside aria-label="On this page" className="hidden lg:block">
          <div className="sticky top-24 text-sm text-[var(--text-muted)]">
            <p className="data-text mb-2 text-micro font-semibold uppercase tracking-[0.04em] text-[var(--text-subtle)]">On this page</p>
            <p className="m-0 text-xs leading-5">Every endpoint includes a copyable curl request, a representative response, and a JavaScript client snippet.</p>
            <dl className="mt-3 space-y-2">
              <div>
                <dt className="text-micro font-semibold text-[var(--text-subtle)]">Examples</dt>
                <dd className="m-0 text-xs">Placeholder credentials only</dd>
              </div>
              <div>
                <dt className="text-micro font-semibold text-[var(--text-subtle)]">Base URL</dt>
                <dd className="m-0 text-xs">Set $BASE to the gateway origin</dd>
              </div>
              <div>
                <dt className="text-micro font-semibold text-[var(--text-subtle)]">Streaming</dt>
                <dd className="m-0 text-xs">Send stream: true for SSE</dd>
              </div>
            </dl>
            <nav aria-label="Jump links" className="mt-4 flex flex-col gap-1">
              <a href="#quickstart" className="hit-target text-xs text-[var(--accent)] underline underline-offset-2">Quickstart</a>
              <a href="#authentication" className="hit-target text-xs text-[var(--accent)] underline underline-offset-2">Authentication</a>
              <a href="#errors" className="hit-target text-xs text-[var(--accent)] underline underline-offset-2">Errors</a>
            </nav>
          </div>
        </aside>
      </div>
    </div>
  );
}
