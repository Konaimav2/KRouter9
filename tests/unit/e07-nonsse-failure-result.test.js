import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/usageDb.js", () => ({
  appendRequestLog: vi.fn(async () => {}),
  saveRequestDetail: vi.fn(async () => {}),
  saveRequestUsage: vi.fn(async () => {}),
}));

const { FORMATS } = await import("../../open-sse/translator/formats.js");
const { handleStreamingResponse } = await import("../../open-sse/handlers/chatCore/streamingHandler.js");

function baseCtx(providerResponse, overrides = {}) {
  return {
    providerResponse,
    provider: "openai",
    model: "gpt-4o",
    sourceFormat: FORMATS.OPENAI,
    targetFormat: FORMATS.OPENAI,
    userAgent: "test",
    body: { messages: [{ role: "user", content: "hi" }] },
    stream: true,
    translatedBody: null,
    finalBody: null,
    requestStartTime: Date.now(),
    connectionId: "conn-1",
    apiKey: null,
    clientRawRequest: { endpoint: "/v1/chat/completions" },
    reqLogger: null,
    toolNameMap: null,
    customToolNames: null,
    streamController: { handleError: vi.fn(), handleComplete: vi.fn(), handleDisconnect: vi.fn() },
    onStreamComplete: vi.fn(),
    streamDetailId: "sd-1",
    pxpipe: null,
    reqTag: "",
    log: null,
    credentials: null,
    comboName: null,
    clientIp: "",
    ...overrides,
  };
}

describe("E07 non-SSE streaming failure result contract", () => {
  it("propagates a real upstream 403 status and error string", async () => {
    const reqLogger = { logProviderResponse: vi.fn(), logError: vi.fn() };
    const upstream = new Response("<html><head><title>403 Forbidden</title></head></html>", {
      status: 403,
      headers: { "content-type": "text/html" },
    });
    const ctx = baseCtx(upstream, { reqLogger });
    const result = await handleStreamingResponse(ctx);
    expect(result.success).toBe(false);
    expect(result.status).toBe(403);
    expect(result.response.status).toBe(403);
    expect(result.error).toContain("[openai/gpt-4o]");
    expect(result.error).toContain("upstream non-SSE");
    expect(result.error).toContain("403 Forbidden");
    const body = await result.response.json();
    expect(body.error.message).toBe(result.error);
    expect(reqLogger.logError).toHaveBeenCalledWith(
      expect.any(Error),
      null,
      expect.objectContaining({ statusCode: 403, reason: "non_sse_upstream_403" }),
    );
  });

  it("maps a 200 HTML body to 502 (not 200) with a failure status/error", async () => {
    const upstream = new Response("<html><head><title>maintenance</title></head></html>", {
      status: 200,
      headers: { "content-type": "text/html" },
    });
    const result = await handleStreamingResponse(baseCtx(upstream));
    expect(result.success).toBe(false);
    expect(result.status).toBe(502);
    expect(result.response.status).toBe(502);
    expect(result.error).toContain("[openai/gpt-4o]");
    expect(result.error).toContain("maintenance");
  });
});
