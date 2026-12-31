// Judge M1 (round 1 and 2): some OpenAI-compatible upstreams attach a usage-only chunk
// with a real prompt count and completion_tokens: 0 before finish_reason, then send the
// real trailer after it. Accepting the first as final froze response.completed at 0 output
// tokens and Codex never compacted. Completion must defer to the trailer.
import { describe, expect, it } from "vitest";

import { FORMATS } from "../../open-sse/translator/formats.js";
import { createSSETransformStreamWithLogger } from "../../open-sse/utils/stream.js";
import { addBufferToUsage } from "../../open-sse/utils/usageTracking.js";

const BUFFER_TOKENS = addBufferToUsage({ prompt_tokens: 0 }).prompt_tokens;

async function runTransform(targetFormat, lines) {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode(lines.join("\n")));
      controller.close();
    },
  });
  const output = stream.pipeThrough(
    createSSETransformStreamWithLogger(targetFormat, FORMATS.OPENAI_RESPONSES, "test", null, null, "test-model"),
  );
  const reader = output.getReader();
  const decoder = new TextDecoder();
  let text = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}

function parse(text) {
  return text.split("\n\n").map((block) => {
    const event = block.match(/^event: (.+)$/m)?.[1];
    const data = block.match(/^data: (.+)$/m)?.[1];
    if (data === "[DONE]") return { event: "sentinel", data };
    if (!event || !data) return null;
    let parsed = data;
    try { parsed = JSON.parse(data); } catch { /* keep raw */ }
    return { event, data: parsed };
  }).filter(Boolean);
}

const sse = (data) => [`data: ${JSON.stringify(data)}`, ""];
const chunk = (delta, extra = {}) => ({ id: "c1", object: "chat.completion.chunk", choices: [{ index: 0, delta, ...extra }] });

describe("response.completed usage is never frozen on a zero-output placeholder", () => {
  it("uses the trailer's output tokens when a 0-output usage chunk arrives before finish", async () => {
    const events = parse(await runTransform(FORMATS.OPENAI, [
      ...sse(chunk({ role: "assistant", content: "Hi" })),
      ...sse({ id: "c1", object: "chat.completion.chunk", choices: [], usage: { prompt_tokens: 900, completion_tokens: 0, total_tokens: 900 } }),
      ...sse(chunk({}, { finish_reason: "stop" })),
      ...sse({ id: "c1", object: "chat.completion.chunk", choices: [], usage: { prompt_tokens: 900, completion_tokens: 40, total_tokens: 940 } }),
      "data: [DONE]",
      "",
    ]));
    const completed = events.filter((e) => e.event === "response.completed");
    expect(completed).toHaveLength(1);
    expect(completed[0].data.response.usage).toMatchObject({ input_tokens: 900 + BUFFER_TOKENS, output_tokens: 40, total_tokens: 940 + BUFFER_TOKENS });
    expect(events.findIndex((e) => e.event === "response.completed")).toBeLessThan(
      events.findIndex((e) => e.data === "[DONE]"),
    );
  });

  it("still completes a genuinely empty answer", async () => {
    const events = parse(await runTransform(FORMATS.OPENAI, [
      ...sse(chunk({}, { finish_reason: "stop" })),
      "data: [DONE]",
      "",
    ]));
    expect(events.filter((e) => e.event === "response.completed")).toHaveLength(1);
  });

  it("keeps the usage from a chunk that already carries output tokens", async () => {
    const events = parse(await runTransform(FORMATS.OPENAI, [
      ...sse(chunk({ role: "assistant", content: "Hi" })),
      ...sse({ id: "c1", object: "chat.completion.chunk", choices: [], usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } }),
      ...sse(chunk({}, { finish_reason: "stop" })),
      "data: [DONE]",
      "",
    ]));
    expect(events.find((e) => e.event === "response.completed").data.response.usage).toMatchObject({
      input_tokens: 10 + BUFFER_TOKENS, output_tokens: 5, total_tokens: 15 + BUFFER_TOKENS,
    });
  });
});
