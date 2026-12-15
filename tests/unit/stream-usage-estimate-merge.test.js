import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/usageDb.js", () => ({
  appendRequestLog: vi.fn(async () => {}),
  saveRequestDetail: vi.fn(async () => {}),
  saveRequestUsage: vi.fn(async () => {}),
  trackPendingRequest: vi.fn(),
}));

const { FORMATS } = await import("../../open-sse/translator/formats.js");
const { createPassthroughStreamWithLogger, createSSETransformStreamWithLogger } = await import("../../open-sse/utils/stream.js");
const { mergeUsage } = await import("../../open-sse/utils/usageTracking.js");

function streamOf(lines) {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode(lines.join("\n")));
      controller.close();
    },
  });
}

async function runPassthrough(lines, body) {
  const onStreamComplete = vi.fn();
  const output = streamOf(lines).pipeThrough(
    createPassthroughStreamWithLogger(
      "openai", null, "gpt-4o", "conn-1", body, onStreamComplete, null, null, null, "",
      null, FORMATS.OPENAI, FORMATS.OPENAI,
    ),
  );
  const reader = output.getReader();
  while (!(await reader.read()).done) { /* drain */ }
  expect(onStreamComplete).toHaveBeenCalledTimes(1);
  return onStreamComplete.mock.calls[0][1];
}

const bigBody = {
  model: "gpt-4o",
  stream: true,
  messages: [{ role: "user", content: "x".repeat(4000) }],
};

const chunk = (delta, extra = {}) => ({ id: "chatcmpl-1", object: "chat.completion.chunk", model: "gpt-4o", choices: [{ index: 0, delta, ...extra }] });
const sse = (data) => [`data: ${JSON.stringify(data)}`, ""];

describe("E01: passthrough streaming bills real usage, not estimate max-merged over it", () => {
  it("replaces the injected finish-chunk estimate when the real usage chunk arrives later", async () => {
    const usage = await runPassthrough([
      ...sse(chunk({ content: "hello" })),
      ...sse(chunk({}, { finish_reason: "stop" })),
      ...sse({ id: "chatcmpl-1", object: "chat.completion.chunk", model: "gpt-4o", choices: [], usage: { prompt_tokens: 12, completion_tokens: 3, total_tokens: 15 } }),
      "data: [DONE]",
      "",
    ], bigBody);

    expect(usage.prompt_tokens).toBe(12);
    expect(usage.completion_tokens).toBe(3);
    expect(usage.estimated).toBeUndefined();
  });

  it("keeps real usage from an earlier chunk when the finish chunk has no usage", async () => {
    const usage = await runPassthrough([
      ...sse(chunk({ content: "Hi" })),
      ...sse({ id: "chatcmpl-1", object: "chat.completion.chunk", model: "gpt-4o", choices: [], usage: { prompt_tokens: 900, completion_tokens: 0, total_tokens: 900 } }),
      ...sse(chunk({}, { finish_reason: "stop" })),
      ...sse({ id: "chatcmpl-1", object: "chat.completion.chunk", model: "gpt-4o", choices: [], usage: { prompt_tokens: 900, completion_tokens: 40, total_tokens: 940 } }),
      "data: [DONE]",
      "",
    ], bigBody);

    expect(usage.prompt_tokens).toBe(900);
    expect(usage.completion_tokens).toBe(40);
    expect(usage.estimated).toBeUndefined();
  });

  it("still falls back to an estimated usage object when upstream reports none", async () => {
    const usage = await runPassthrough([
      ...sse(chunk({ content: "hello" })),
      ...sse(chunk({}, { finish_reason: "stop" })),
      "data: [DONE]",
      "",
    ], bigBody);

    expect(usage.estimated).toBe(true);
    expect(usage.prompt_tokens).toBeGreaterThan(0);
    expect(usage.completion_tokens).toBeGreaterThan(0);
  });

  it("keeps field-wise max merging for real split-event (Claude) usage", () => {
    const start = { prompt_tokens: 1000, completion_tokens: 1, cache_read_input_tokens: 200 };
    const delta = { prompt_tokens: 0, completion_tokens: 50 };
    expect(mergeUsage(start, delta)).toMatchObject({
      prompt_tokens: 1000,
      completion_tokens: 50,
      cache_read_input_tokens: 200,
    });
  });

  it("never lets an estimated object override real usage in mergeUsage", () => {
    const estimated = { prompt_tokens: 3000, completion_tokens: 2020, total_tokens: 5020, estimated: true };
    const real = { prompt_tokens: 12, completion_tokens: 3, total_tokens: 15 };
    expect(mergeUsage(estimated, real)).toEqual(real);
    expect(mergeUsage(real, estimated)).toEqual(real);
  });

  it("translate-mode stream reports real Claude split usage to the callback", async () => {
    const onStreamComplete = vi.fn();
    const lines = [
      `event: message_start`,
      `data: ${JSON.stringify({ type: "message_start", message: { id: "msg_1", type: "message", role: "assistant", model: "claude-x", content: [], usage: { input_tokens: 1000, cache_read_input_tokens: 200, output_tokens: 1 } } })}`,
      "",
      `event: content_block_start`,
      `data: ${JSON.stringify({ type: "content_block_start", index: 0, content_block: { type: "text", text: "" } })}`,
      "",
      `event: content_block_delta`,
      `data: ${JSON.stringify({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "Hello" } })}`,
      "",
      `event: content_block_stop`,
      `data: ${JSON.stringify({ type: "content_block_stop", index: 0 })}`,
      "",
      `event: message_delta`,
      `data: ${JSON.stringify({ type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { output_tokens: 50 } })}`,
      "",
      `event: message_stop`,
      `data: ${JSON.stringify({ type: "message_stop" })}`,
      "",
    ];
    const output = streamOf(lines).pipeThrough(
      createSSETransformStreamWithLogger(
        FORMATS.CLAUDE, FORMATS.CLAUDE, "anthropic", null, null, "claude-x", "conn-1",
        bigBody, onStreamComplete, null, null, null, null, "",
        null,
      ),
    );
    const reader = output.getReader();
    while (!(await reader.read()).done) { /* drain */ }
    expect(onStreamComplete).toHaveBeenCalledTimes(1);
    const usage = onStreamComplete.mock.calls[0][1];
    expect(usage.completion_tokens).toBe(50);
    expect(usage.prompt_tokens).toBe(1000);
    expect(usage.cache_read_input_tokens).toBe(200);
  });
});
