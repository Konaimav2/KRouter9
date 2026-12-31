import { describe, expect, it } from "vitest";
import { inspectAndWrapCommandCodeResponse } from "../../open-sse/executors/commandcode.js";
import { openaiToCommandCodeRequest } from "../../open-sse/translator/request/openai-to-commandcode.js";

function ndjson(lines) {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const line of lines) controller.enqueue(encoder.encode(line));
      controller.close();
    },
  });
}

describe("Command Code /alpha driver parity", () => {
  it("requests agent mode with the workspace snapshot", () => {
    const body = openaiToCommandCodeRequest("deepseek/deepseek-v4.1-flash", {
      messages: [{ role: "user", content: "hi" }],
      max_tokens: 1024,
    }, true);
    expect(body.mode).toBe("agent");
    expect(body.params.stream).toBe(true);
    expect(body.config).toMatchObject({ isGitRepo: false });
  });

  it("treats a 200 stream that ends after start as an empty/incomplete error", async () => {
    const response = new Response(ndjson([
      JSON.stringify({ type: "start" }) + "\n",
    ]), { status: 200, headers: { "content-type": "application/x-ndjson" } });

    const wrapped = await inspectAndWrapCommandCodeResponse(response, "deepseek/deepseek-v4.1-flash");
    expect(wrapped.ok).toBe(false);
    expect(wrapped.status).toBe(502);
    const body = await wrapped.json();
    expect(body.error.message).toContain("empty or incomplete");
  });

  it("treats a finish with no content or tool call as an empty/incomplete error", async () => {
    const response = new Response(ndjson([
      JSON.stringify({ type: "finish", finishReason: "stop" }) + "\n",
    ]), { status: 200, headers: { "content-type": "application/x-ndjson" } });

    const wrapped = await inspectAndWrapCommandCodeResponse(response, "deepseek/deepseek-v4.1-flash");
    expect(wrapped.ok).toBe(false);
    expect(wrapped.status).toBe(502);
    expect((await wrapped.json()).error.message).toContain("empty or incomplete");
  });

  it("keeps a normal stream with content alive", async () => {
    const response = new Response(ndjson([
      JSON.stringify({ type: "text-delta", text: "Hello" }) + "\n",
      JSON.stringify({ type: "finish", finishReason: "stop" }) + "\n",
    ]), { status: 200, headers: { "content-type": "text/event-stream" } });

    const wrapped = await inspectAndWrapCommandCodeResponse(response, "deepseek/deepseek-v4.1-flash");
    expect(wrapped.ok).toBe(true);
    expect(await wrapped.text()).toContain("Hello");
  });
});
