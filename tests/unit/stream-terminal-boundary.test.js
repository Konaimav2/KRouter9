// P0 stream framing: synthesized abort / premature-EOF terminals must start on
// a fresh SSE event boundary, otherwise the error JSON merges with the last
// data chunk and clients reject the stream as invalid JSON.
import { describe, expect, it } from "vitest";
import { createDisconnectAwareStream, createStreamController } from "../../open-sse/utils/streamHandler.js";
import { createSSEStream } from "../../open-sse/utils/stream.js";
import { buildAbortedOpenAITerminalBytes } from "../../open-sse/utils/responsesStreamHelpers.js";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function parseSseFrames(text) {
  return text.replaceAll("\r\n", "\n").split("\n\n").flatMap((block) => {
    if (!block.trim()) return [];
    let event = null;
    const data = [];
    for (const line of block.split("\n")) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
    }
    if (!data.length) return [];
    const raw = data.join("\n");
    return [{ event, raw, data: raw === "[DONE]" ? raw : JSON.parse(raw) }];
  });
}

async function readAll(stream) {
  const reader = stream.getReader();
  let text = "";
  for (let i = 0; i < 32; i++) {
    const { done, value } = await reader.read();
    if (done) break;
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}

const contentChunk = {
  id: "chatcmpl-boundary-fixture",
  object: "chat.completion.chunk",
  created: 1,
  model: "fixture",
  choices: [{ index: 0, delta: { content: "hi" }, finish_reason: null }],
};
const contentLine = `data: ${JSON.stringify(contentChunk)}`;

describe("synthesized terminal SSE boundaries", () => {
  it("separates an abort terminal from a prior data line that ended with a single newline", async () => {
    const upstream = new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode(`${contentLine}\n`));
      },
    });
    const streamController = createStreamController({ provider: "openai", model: "fixture" });
    const out = createDisconnectAwareStream(
      { readable: upstream, writable: { getWriter: () => ({ abort: async () => {} }) } },
      streamController,
      () => buildAbortedOpenAITerminalBytes("deadline exceeded"),
    );

    const reader = out.getReader();
    const first = await reader.read();
    expect(decoder.decode(first.value)).toContain('"content":"hi"');

    streamController.handleDisconnect("deadline_exceeded");
    const rest = await readAll({ getReader: () => reader });
    const text = `${decoder.decode(first.value)}${rest}`.replace(/\r\n/g, "\n");
    const frames = parseSseFrames(text);

    expect(frames.filter((frame) => frame.data === "[DONE]")).toHaveLength(1);
    const errors = frames.filter((frame) => frame.data && typeof frame.data === "object" && frame.data.error);
    expect(errors).toHaveLength(1);
    expect(errors[0].data.error.message).toContain("deadline exceeded");
    expect(frames.some((frame) => frame.data?.choices?.[0]?.delta?.content === "hi")).toBe(true);
    expect(text).not.toContain('}\ndata:');
  });

  it("does not add a prefix when the previous event already ended with a blank line", async () => {
    const upstream = new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode(`${contentLine}\n\n`));
      },
    });
    const streamController = createStreamController({ provider: "openai", model: "fixture" });
    const out = createDisconnectAwareStream(
      { readable: upstream, writable: { getWriter: () => ({ abort: async () => {} }) } },
      streamController,
      () => buildAbortedOpenAITerminalBytes("deadline exceeded"),
    );
    const reader = out.getReader();
    const first = await reader.read();
    expect(decoder.decode(first.value)).toContain('"content":"hi"');
    streamController.handleDisconnect("deadline_exceeded");
    const rest = await readAll({ getReader: () => reader });
    const text = `${decoder.decode(first.value)}${rest}`;
    expect(text).toContain(`${contentLine}\n\ndata: {`);
    expect(parseSseFrames(text).filter((frame) => frame.data === "[DONE]")).toHaveLength(1);
  });

  it("separates a passthrough premature-EOF terminal from a single-newline data line", async () => {
    const stream = createSSEStream({
      mode: "passthrough",
      provider: "openai",
      sourceFormat: "openai",
      targetFormat: "openai",
      onPrematureEof: () => buildAbortedOpenAITerminalBytes("stream ended without a terminal event"),
    });
    const reader = stream.readable.getReader();
    const readPromise = readAll({ getReader: () => reader });
    const writer = stream.writable.getWriter();
    await writer.write(encoder.encode(`${contentLine}\n`));
    await writer.close();
    const text = await readPromise;
    const frames = parseSseFrames(text);

    expect(frames.some((frame) => frame.data?.choices?.[0]?.delta?.content === "hi")).toBe(true);
    expect(frames.filter((frame) => frame.data && typeof frame.data === "object" && frame.data.error)).toHaveLength(1);
    expect(frames.filter((frame) => frame.data === "[DONE]")).toHaveLength(1);
    expect(text).not.toContain('}\ndata:');
  });

  it("keeps normal blank-line-framed passthrough EOF output valid", async () => {
    const stream = createSSEStream({
      mode: "passthrough",
      provider: "openai",
      sourceFormat: "openai",
      targetFormat: "openai",
      onPrematureEof: () => buildAbortedOpenAITerminalBytes("stream ended without a terminal event"),
    });
    const reader = stream.readable.getReader();
    const readPromise = readAll({ getReader: () => reader });
    const writer = stream.writable.getWriter();
    await writer.write(encoder.encode(`${contentLine}\n\n`));
    await writer.close();
    const text = await readPromise;
    const frames = parseSseFrames(text);
    expect(frames.some((frame) => frame.data?.choices?.[0]?.delta?.content === "hi")).toBe(true);
    expect(frames.filter((frame) => frame.data && typeof frame.data === "object" && frame.data.error)).toHaveLength(1);
    expect(frames.filter((frame) => frame.data === "[DONE]")).toHaveLength(1);
  });
});
