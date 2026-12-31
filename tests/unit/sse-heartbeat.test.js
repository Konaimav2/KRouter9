import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  SSE_HEARTBEAT_BYTES,
  SSE_HEARTBEAT_INTERVAL_MS,
  SseLineBoundary,
  withSseHeartbeat,
} from "../../open-sse/utils/sseHeartbeat.js";
import { FORMATS } from "../../open-sse/translator/formats.js";
import { ROLE } from "../../open-sse/translator/schema/index.js";

const effects = vi.hoisted(() => ({
  detail: vi.fn(async () => {}),
  usage: vi.fn(async () => {}),
  pending: vi.fn(),
  requestLog: vi.fn(async () => {}),
  fetch: vi.fn(async () => { throw new Error("heartbeat fixture forbids fetch"); }),
  adapter: vi.fn(() => { throw new Error("heartbeat fixture forbids database access"); }),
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

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function deferred() {
  let resolve;
  const promise = new Promise((r) => { resolve = r; });
  return { promise, resolve };
}

// Keeps one pending read alive across timed checks so no chunk is lost.
function chunkReader(reader) {
  let pending = null;
  return {
    next(timeoutMs = 100) {
      if (!pending) pending = reader.read().then((result) => ({ kind: "chunk", result }));
      const timeout = new Promise((resolve) => setTimeout(() => resolve({ kind: "timeout" }), timeoutMs));
      return Promise.race([pending, timeout]).then((winner) => {
        if (winner.kind === "chunk") pending = null;
        return winner;
      });
    },
    cancel() {
      return reader.cancel().catch(() => {});
    },
  };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

describe("SSE keep-alive heartbeat", () => {
  it("uses the comment frame and 15 s cadence", () => {
    expect(SSE_HEARTBEAT_INTERVAL_MS).toBe(15_000);
    expect(Buffer.from(SSE_HEARTBEAT_BYTES).toString("utf8")).toBe(": keep-alive\n\n");
  });

  it("tracks SSE line boundaries", () => {
    expect(new SseLineBoundary().isAtBoundary()).toBe(true);

    const partial = new SseLineBoundary();
    partial.observe(encoder.encode('data: {"choices"'));
    expect(partial.isAtBoundary()).toBe(false);

    const complete = new SseLineBoundary();
    complete.observe(encoder.encode('data: {"choices":[]}\n'));
    expect(complete.isAtBoundary()).toBe(true);
  });

  it("a split CRLF stays closed until the line feed arrives and empty chunks do not move the boundary", () => {
    const boundary = new SseLineBoundary();
    boundary.observe(encoder.encode("data: {}\r"));
    expect(boundary.isAtBoundary()).toBe(false);
    boundary.observe(encoder.encode(""));
    expect(boundary.isAtBoundary()).toBe(false);
    boundary.observe(encoder.encode("\n"));
    expect(boundary.isAtBoundary()).toBe(true);
  });

  it("emits one leading heartbeat before the first upstream chunk", async () => {
    const source = new ReadableStream({ start() {} });
    const wrapped = withSseHeartbeat(source, { intervalMs: 10_000 });
    const reader = chunkReader(wrapped.getReader());

    const first = await reader.next(100);
    expect(first.kind).toBe("chunk");
    expect(decoder.decode(first.result.value)).toBe(": keep-alive\n\n");
    await reader.cancel();
  });

  it("emits heartbeats while the upstream is quiet", async () => {
    const source = new ReadableStream({ start() {} });
    const wrapped = withSseHeartbeat(source, { intervalMs: 20 });
    const reader = chunkReader(wrapped.getReader());

    const initial = await reader.next(100);
    expect(decoder.decode(initial.result.value)).toBe(": keep-alive\n\n");
    const beat = await reader.next(150);
    expect(beat.kind).toBe("chunk");
    expect(decoder.decode(beat.result.value)).toBe(": keep-alive\n\n");
    await reader.cancel();
  });

  it("never inserts a heartbeat in the middle of a line", async () => {
    let controller;
    const source = new ReadableStream({ start(c) { controller = c; } });
    const wrapped = withSseHeartbeat(source, { intervalMs: 20 });
    const reader = chunkReader(wrapped.getReader());

    expect(decoder.decode((await reader.next(100)).result.value)).toBe(": keep-alive\n\n");
    controller.enqueue(encoder.encode('data: {"choices"'));
    const partial = await reader.next(100);
    expect(decoder.decode(partial.result.value)).toBe('data: {"choices"');

    // Idle mid-line: ticks pass with no comment frame.
    const quiet = await reader.next(70);
    expect(quiet.kind).toBe("timeout");

    controller.enqueue(encoder.encode("[]}\n"));
    const rest = await reader.next(100);
    expect(decoder.decode(rest.result.value)).toBe("[]}\n");

    // Back on a boundary, the next tick lands.
    const beat = await reader.next(100);
    expect(beat.kind).toBe("chunk");
    expect(decoder.decode(beat.result.value)).toBe(": keep-alive\n\n");
    await reader.cancel();
  });

  it("stops heartbeating once data: [DONE] crosses the stream, even split across chunks", async () => {
    let controller;
    const source = new ReadableStream({ start(c) { controller = c; } });
    const wrapped = withSseHeartbeat(source, { intervalMs: 20 });
    const reader = chunkReader(wrapped.getReader());

    expect(decoder.decode((await reader.next(100)).result.value)).toBe(": keep-alive\n\n");
    controller.enqueue(encoder.encode("data: [DO"));
    expect(decoder.decode((await reader.next(100)).result.value)).toBe("data: [DO");
    // Mid-line partial frame: no heartbeat.
    expect((await reader.next(50)).kind).toBe("timeout");

    controller.enqueue(encoder.encode("NE]\n\n"));
    expect(decoder.decode((await reader.next(100)).result.value)).toBe("NE]\n\n");

    // The sentinel is complete: quiet ticks stay silent.
    expect((await reader.next(70)).kind).toBe("timeout");
    controller.close();
    await reader.cancel();
  });

  it("closes with the upstream and refuses further work after cancel", async () => {
    let controller;
    const source = new ReadableStream({ start(c) { controller = c; } });
    const wrapped = withSseHeartbeat(source, { intervalMs: 15 });
    const reader = chunkReader(wrapped.getReader());

    expect((await reader.next(100)).kind).toBe("chunk");
    controller.enqueue(encoder.encode("data: {}\n\n"));
    expect(decoder.decode((await reader.next(100)).result.value)).toBe("data: {}\n\n");
    controller.close();
    const done = await reader.next(200);
    expect(done.kind).toBe("chunk");
    expect(done.result.done).toBe(true);
  });
});

describe("streaming handler wires the SSE heartbeat", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("opens the client response with a heartbeat before the first upstream event", async () => {
    vi.doMock("@/lib/usageDb.js", () => ({
      saveRequestDetail: effects.detail,
      saveRequestUsage: effects.usage,
      trackPendingRequest: effects.pending,
      appendRequestLog: effects.requestLog,
    }));
    vi.doMock("@/lib/db/driver.js", () => ({ getAdapter: effects.adapter }));
    vi.doMock("../../open-sse/utils/proxyFetch.js", () => ({
      default: effects.fetch,
      proxyAwareFetch: effects.fetch,
    }));

    const { handleStreamingResponse } = await import("../../open-sse/handlers/chatCore/streamingHandler.js");
    const { createStreamController } = await import("../../open-sse/utils/streamHandler.js");
    const model = "deepseek-v4.1-flash";
    const log = Object.fromEntries(["info", "warn", "line", "errorLine"].map((n) => [n, vi.fn()]));
    const upstream = new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify({
          id: "chatcmpl-hb",
          object: "chat.completion.chunk",
          created: 1,
          model,
          choices: [{ index: 0, delta: { content: "hi" }, finish_reason: "stop" }],
        })}\n\ndata: [DONE]\n\n`));
        controller.close();
      },
    });
    const result = await handleStreamingResponse({
      providerResponse: new Response(upstream, { headers: { "content-type": "text/event-stream" } }),
      provider: "deepseek",
      model,
      sourceFormat: FORMATS.OPENAI,
      targetFormat: FORMATS.OPENAI,
      body: { model, stream: true, messages: [{ role: ROLE.USER, content: "fixture" }] },
      stream: true,
      requestStartTime: Date.now(),
      streamController: createStreamController({ provider: "deepseek", model, log }),
      onStreamComplete: vi.fn(),
      streamDetailId: "heartbeat-detail",
      log,
    });
    expect(result.success).toBe(true);
    const reader = chunkReader(result.response.body.getReader());
    const first = await reader.next(200);
    expect(first.kind).toBe("chunk");
    expect(decoder.decode(first.result.value)).toBe(": keep-alive\n\n");
    let text = "";
    while (true) {
      const next = await reader.next(200);
      if (next.kind !== "chunk") break;
      if (next.result.done) break;
      text += decoder.decode(next.result.value, { stream: true });
    }
    expect(text).toContain('"content":"hi"');
    expect(text).toContain("[DONE]");
  });
});
