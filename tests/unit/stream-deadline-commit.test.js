// P0: the account-rotation deadline bounds the pre-stream attempt only. Once
// handleChatCore has returned a committed streaming response, a later deadline
// abort must not disconnect the stream or synthesize an error terminal.
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FORMATS } from "../../open-sse/translator/formats.js";
import { ROLE } from "../../open-sse/translator/schema/index.js";

const effects = vi.hoisted(() => ({
  execute: vi.fn(),
  detail: vi.fn(async () => {}),
  usage: vi.fn(async () => {}),
  pending: vi.fn(),
  requestLog: vi.fn(async () => {}),
  adapter: vi.fn(() => { throw new Error("deadline-commit fixture forbids database access"); }),
  streamTermination: vi.fn(),
}));

vi.mock("@/lib/usageDb.js", () => ({
  saveRequestDetail: effects.detail,
  saveRequestUsage: effects.usage,
  trackPendingRequest: effects.pending,
  appendRequestLog: effects.requestLog,
}));
vi.mock("@/lib/db/driver.js", () => ({ getAdapter: effects.adapter }));
vi.mock("../../open-sse/executors/index.js", () => ({
  getExecutor: () => ({ noAuth: false, execute: effects.execute }),
}));
vi.mock("../../open-sse/utils/requestLogger.js", () => ({
  createRequestLogger: async () => ({
    sessionPath: "",
    logClientRawRequest: vi.fn(),
    logRawRequest: vi.fn(),
    logTargetRequest: vi.fn(),
    logProviderResponse: vi.fn(),
    logConvertedResponse: vi.fn(),
    logError: vi.fn(),
    logStreamTermination: effects.streamTermination,
    appendProviderChunk: vi.fn(),
    appendConvertedChunk: vi.fn(),
    appendOpenAIChunk: vi.fn(),
  }),
}));

await import("../translator/registerAll.js");
const { handleChatCore } = await import("../../open-sse/handlers/chatCore.js");

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function openAiChunk(delta, finishReason = null) {
  return `data: ${JSON.stringify({
    id: "chatcmpl-deadline-fixture",
    object: "chat.completion.chunk",
    created: 1,
    model: "gpt-4o",
    choices: [{ index: 0, delta, finish_reason: finishReason }],
  })}\n\n`;
}

function parseFrames(text) {
  return text.replaceAll("\r\n", "\n").split("\n\n").flatMap((block) => {
    if (!block.trim()) return [];
    const data = block.split("\n").filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trimStart());
    if (!data.length) return [];
    const raw = data.join("\n");
    return [{ raw, data: raw === "[DONE]" ? raw : JSON.parse(raw) }];
  });
}

async function readAll(reader) {
  const out = [];
  for (let i = 0; i < 64; i++) {
    const { done, value } = await reader.read();
    if (done) break;
    out.push(decoder.decode(value, { stream: true }));
  }
  out.push(decoder.decode());
  return out.join("");
}

function makeLog() {
  return Object.fromEntries(
    ["info", "warn", "debug", "line", "errorLine", "tagForSession"].map((name) => [name, vi.fn()]),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  effects.execute.mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(() => {
  vi.clearAllMocks();
});

describe("deadline after stream commit", () => {
  it("does not disconnect or emit an error terminal when the deadline aborts after handleChatCore returns a stream", async () => {
    let upstreamController;
    const upstream = new ReadableStream({
      start(controller) {
        upstreamController = controller;
        controller.enqueue(encoder.encode(openAiChunk({ role: ROLE.ASSISTANT, content: "hello" })));
      },
    });
    effects.execute.mockResolvedValue({
      response: new Response(upstream, { status: 200, headers: { "content-type": "text/event-stream" } }),
      url: "https://upstream.example/v1/chat/completions",
      headers: { "content-type": "text/event-stream" },
      transformedBody: null,
      responseFormat: FORMATS.OPENAI,
    });

    const deadline = new AbortController();
    const body = { model: "openai/gpt-4o", stream: true, messages: [{ role: ROLE.USER, content: "hi" }] };
    const result = await handleChatCore({
      body,
      modelInfo: { provider: "openai", model: "gpt-4o" },
      credentials: { apiKey: "test-key" },
      connectionId: "conn-deadline-commit",
      clientRawRequest: { endpoint: "/v1/chat/completions", headers: {}, body },
      deadlineSignal: deadline.signal,
      sourceFormatOverride: FORMATS.OPENAI,
      log: makeLog(),
    });

    expect(result.success).toBe(true);
    expect(result.response.ok).toBe(true);
    const reader = result.response.body.getReader();

    // Read the initial heartbeat + first semantic chunk before the deadline.
    let prefix = decoder.decode((await reader.read()).value, { stream: true });
    for (let i = 0; i < 8 && !prefix.includes('"content":"hello"'); i++) {
      const { value } = await reader.read();
      if (!value) break;
      prefix += decoder.decode(value, { stream: true });
    }
    expect(prefix).toContain('"content":"hello"');

    // The 75s account-rotation deadline now fires while the response is already
    // committed and streaming to the client.
    deadline.abort();

    upstreamController.enqueue(
      encoder.encode(openAiChunk({}, "stop") + "data: [DONE]\n\n"),
    );
    upstreamController.close();

    const rest = await readAll(reader);
    const text = `${prefix}${rest}`;
    const frames = parseFrames(text);
    expect(frames.filter((frame) => frame.data === "[DONE]")).toHaveLength(1);
    expect(frames.some((frame) => frame.data?.choices?.[0]?.finish_reason === "stop")).toBe(true);
    expect(frames.filter((frame) => frame.data && typeof frame.data === "object" && frame.data.error)).toEqual([]);
    expect(text).not.toContain("stream_disconnected");
  });
});
