// Regression for #5592 — an openai passthrough stream whose upstream ends with an
// unterminated "data: [DONE]" (no trailing newline) was forwarded raw and then
// followed by the sentinel flush() appends, producing "data: [DONE]data: [DONE]".
import { describe, it, expect } from "vitest";

import { createSSEStream } from "../../open-sse/utils/stream.js";

const chunk = JSON.stringify({
  id: "chatcmpl-abc12345",
  object: "chat.completion.chunk",
  created: 1700000000,
  model: "m",
  choices: [{ index: 0, delta: { content: "hi" }, finish_reason: null }],
});

async function run(sse, extra = {}) {
  const stream = createSSEStream({ mode: "passthrough", provider: "openai", ...extra });
  const writer = stream.writable.getWriter();
  const reader = stream.readable.getReader();
  const decoder = new TextDecoder();
  const readPromise = (async () => {
    let out = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      out += decoder.decode(value, { stream: true });
    }
    return out;
  })();
  await writer.write(new TextEncoder().encode(sse));
  await writer.close();
  return readPromise;
}

const count = (s) => s.split("data: [DONE]").length - 1;

describe("passthrough [DONE] sentinel", () => {
  // Regression found by the W4a judge: dropping the unterminated tail sentinel
  // without recording the terminal made the premature-EOF detector fire on a
  // stream that actually completed (spurious error frame + ledger row).
  it("does not report premature EOF when the terminal was only in the tail", async () => {
    let eofCalls = 0;
    const out = await run(`data: ${chunk}\n\ndata: [DONE]`, {
      onPrematureEof: () => {
        eofCalls += 1;
        return new TextEncoder().encode('data: {"error":{"message":"premature"}}\n\n');
      },
    });

    expect(count(out)).toBe(1);
    expect(out).not.toContain("premature");
    expect(eofCalls).toBe(0);
  });

  it("frames and recognises a finish-bearing tail without a newline", async () => {
    let eofCalls = 0;
    const finish = JSON.stringify({ choices: [{ index: 0, delta: {}, finish_reason: "stop" }] });
    const out = await run(`data: ${chunk}\n\ndata: ${finish}`, {
      onPrematureEof: () => {
        eofCalls += 1;
        return new TextEncoder().encode('data: {"error":{"message":"premature"}}\n\n');
      },
    });

    expect(eofCalls).toBe(0);
    expect(out).toContain('"finish_reason":"stop"');
    expect(out).not.toContain("}data:");
    expect(count(out)).toBe(1);
  });

  it("recognises a Responses response.completed tail without a newline", async () => {
    let eofCalls = 0;
    const completed = JSON.stringify({ type: "response.completed", response: { status: "completed" } });
    const out = await run(`data: ${chunk}\n\ndata: ${completed}`, {
      onPrematureEof: () => {
        eofCalls += 1;
        return new TextEncoder().encode('data: {"error":{"message":"premature"}}\n\n');
      },
    });

    expect(eofCalls).toBe(0);
    expect(out).toContain('"response.completed"');
  });

  for (const [label, tail] of [
    ["error event", 'data: {"type":"error","message":"rate_limit_exceeded"}'],
    ["response.failed", 'data: {"type":"response.failed"}'],
    ["response.done", 'data: {"type":"response.done"}'],
    ["response.error", 'data: {"type":"response.error","message":"boom"}'],
    ["status-only completed", 'data: {"response":{"status":"completed"}}'],
    ["message_stop", 'data: {"type":"message_stop"}'],
    ["done:true", 'data: {"done":true}'],
  ]) {
    it(`treats a ${label} tail as terminal`, async () => {
      let eofCalls = 0;
      const out = await run(`data: ${chunk}\n\n${tail}`, {
        onPrematureEof: () => {
          eofCalls += 1;
          return new TextEncoder().encode('data: {"error":{"message":"premature"}}\n\n');
        },
      });

      expect(eofCalls).toBe(0);
      expect(out).not.toContain("premature");
      expect(out).not.toContain("}data:");
    });
  }

  it("still reports premature EOF when content ends with no terminal at all", async () => {
    let eofCalls = 0;
    const out = await run(`data: ${chunk}\n\n`, {
      onPrematureEof: () => {
        eofCalls += 1;
        return new TextEncoder().encode('data: {"error":{"message":"premature"}}\n\n');
      },
    });

    expect(eofCalls).toBe(1);
    expect(out).toContain("premature");
  });
  it("emits one properly framed sentinel when upstream's has no trailing newline", async () => {
    const out = await run(`data: ${chunk}\n\ndata: [DONE]`);
    expect(count(out)).toBe(1);
    expect(out).not.toContain("[DONE]data:");
    expect(out.endsWith("data: [DONE]\n\n")).toBe(true);
  });

  it("emits one sentinel when upstream's is fully terminated", async () => {
    const out = await run(`data: ${chunk}\n\ndata: [DONE]\n\n`);
    expect(count(out)).toBe(1);
    expect(out.endsWith("data: [DONE]\n\n")).toBe(true);
  });

  it("still appends a sentinel when upstream sent none", async () => {
    const out = await run(`data: ${chunk}\n\n`);
    expect(count(out)).toBe(1);
  });
});
