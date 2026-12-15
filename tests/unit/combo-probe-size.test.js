// Combo first-chunk probe, sizing regression. The Responses backend echoes the request
// (instructions + tools) inside response.created: a real 236 KB codex request streamed a
// 232 KB preamble before the first reasoning delta. The probe's fixed 64 KB budget
// classified that as a dead stream, the account loop locked all seven accounts and the
// combo fell through to a provider without credit. The budget must scale with the request.
import { afterEach, describe, expect, it, vi } from "vitest";
import { FORMATS } from "../../open-sse/translator/formats.js";
import { PROVIDERS } from "../../open-sse/config/providers.js";

const effects = vi.hoisted(() => ({
  detail: vi.fn(async () => {}),
  usage: vi.fn(async () => {}),
  pending: vi.fn(),
  requestLog: vi.fn(async () => {}),
  fetch: vi.fn(async () => { throw new Error("fixture forbids fetch"); }),
  adapter: vi.fn(() => { throw new Error("fixture forbids database access"); }),
}));

vi.mock("@/lib/usageDb.js", () => ({
  saveRequestDetail: effects.detail,
  saveRequestUsage: effects.usage,
  trackPendingRequest: effects.pending,
  appendRequestLog: effects.requestLog,
}));
vi.mock("@/lib/db/driver.js", () => ({ getAdapter: effects.adapter }));
vi.mock("../../open-sse/utils/proxyFetch.js", () => ({
  default: effects.fetch,
  proxyAwareFetch: effects.fetch,
}));
vi.stubGlobal("fetch", effects.fetch);

await import("../translator/registerAll.js");
const { handleStreamingResponse } = await import("../../open-sse/handlers/chatCore/streamingHandler.js");
const { createStreamController } = await import("../../open-sse/utils/streamHandler.js");

const provider = Object.keys(PROVIDERS).find((id) => PROVIDERS[id].format === FORMATS.OPENAI);
const encoder = new TextEncoder();
const log = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {}, errorLine: () => {} };

function sse(type, data) {
  return `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
}

// response.created carrying an echo of the request, then one semantic delta.
function streamWithEcho(echoBytes) {
  const echo = "x".repeat(echoBytes);
  return new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode(sse("response.created", { response: { id: "resp_1", instructions: echo } })));
      controller.enqueue(encoder.encode(sse("response.output_text.delta", { delta: "hi" })));
      controller.close();
    },
  });
}

function options({ comboName, finalBody, stream, body = { model: "", stream: true, messages: [{ role: "user", content: "fixture" }] } }) {
  const model = `${provider}/size-probe`;
  const streamController = createStreamController({ provider, model, log });
  return {
    providerResponse: new Response(stream, { headers: { "content-type": "text/event-stream" } }),
    provider,
    model,
    sourceFormat: FORMATS.OPENAI,
    targetFormat: FORMATS.OPENAI_RESPONSES,
    body,
    finalBody,
    stream: true,
    requestStartTime: Date.now(),
    streamController,
    onStreamComplete: vi.fn(),
    streamDetailId: "size-probe",
    reqLogger: null,
    comboName,
    log,
  };
}

afterEach(() => vi.restoreAllMocks());

describe("combo probe budget scales with the request", () => {
  it("accepts a 200 KB echo preamble when the request is that large (codex shape)", async () => {
    const finalBody = { model: "gpt-5.6-terra", instructions: "y".repeat(200 * 1024), input: [], tools: [] };
    const result = await handleStreamingResponse(options({ comboName: "probe-size", finalBody, stream: streamWithEcho(200 * 1024) }));
    expect(result.success).toBe(true);
    expect(result.response?.status).toBe(200);
    await result.response.body.cancel().catch(() => {});
  });

  it("still rejects a stream that exceeds a small request's budget", async () => {
    const finalBody = { model: "gpt-5.6-terra", input: [] }; // tiny request -> 64 KB floor
    const result = await handleStreamingResponse(options({ comboName: "probe-size-small", finalBody, stream: streamWithEcho(200 * 1024) }));
    expect(result.success).toBe(false);
    expect(String(result.error || "")).toContain("precommit");
  });
});
