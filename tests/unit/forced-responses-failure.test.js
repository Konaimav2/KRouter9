import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/usageDb.js", () => ({
  appendRequestLog: vi.fn(async () => {}),
  saveRequestDetail: vi.fn(async () => {}),
  saveRequestUsage: vi.fn(async () => {}),
}));

import { handleForcedSSEToJson } from "../../open-sse/handlers/chatCore/sseToJsonHandler.js";
import { FORMATS } from "../../open-sse/translator/formats.js";

beforeEach(() => vi.clearAllMocks());

function context(raw) {
  return {
    providerResponse: new Response(raw, { headers: { "content-type": "text/event-stream" } }),
    sourceFormat: FORMATS.OPENAI,
    targetFormat: FORMATS.OPENAI_RESPONSES,
    provider: "codex",
    model: "test-model",
    body: { model: "test-model", stream: false, messages: [] },
    stream: false,
    translatedBody: null,
    finalBody: null,
    requestStartTime: Date.now(),
    connectionId: "test-connection",
    apiKey: "test-key",
    clientRawRequest: { endpoint: "/v1/chat/completions" },
    onRequestSuccess: vi.fn(),
    toolNameMap: null,
    customToolNames: null,
    trackDone: vi.fn(),
    appendLog: vi.fn(),
    reqTag: "t",
    log: { line: vi.fn() },
  };
}

// Round-2 judge finding: the forced Responses path called onRequestSuccess even
// when the stream ended in response.failed, returning 200 with empty content.
describe("forced Responses failure", () => {
  it("returns 502 for response.failed without success side effects", async () => {
    const ctx = context(
      'event: response.failed\ndata: {"type":"response.failed","response":{"error":{"message":"boom"}}}\n\n',
    );

    const result = await handleForcedSSEToJson(ctx);

    expect(result.success).toBe(false);
    expect(result.response.status).toBe(502);
    expect(ctx.onRequestSuccess).not.toHaveBeenCalled();
    expect(ctx.appendLog).toHaveBeenCalledWith({ status: "FAILED 502" });
    expect((await result.response.json()).error.message).toBe("boom");
  });

  it("returns 502 for a bare error event without success side effects", async () => {
    const ctx = context('event: error\ndata: {"type":"error","message":"boom2"}\n\n');

    const result = await handleForcedSSEToJson(ctx);

    expect(result.success).toBe(false);
    expect(result.response.status).toBe(502);
    expect(ctx.onRequestSuccess).not.toHaveBeenCalled();
    expect((await result.response.json()).error.message).toBe("boom2");
  });

  it("keeps a successfully completed stream successful", async () => {
    const ctx = context(
      'event: response.output_item.done\ndata: {"type":"response.output_item.done","output_index":0,"item":{"type":"message","role":"assistant","content":[{"type":"output_text","text":"hello"}]}}\n\n'
      + 'event: response.completed\ndata: {"type":"response.completed","response":{"status":"completed","usage":{"input_tokens":3,"output_tokens":2,"total_tokens":5}}}\n\n',
    );

    const result = await handleForcedSSEToJson(ctx);

    expect(result.success).toBe(true);
    expect(result.response.status).toBe(200);
    expect(ctx.onRequestSuccess).toHaveBeenCalledOnce();
  });
});
