import { describe, it, expect, beforeEach, vi } from "vitest";
import { mergeAnthropicBeta } from "open-sse/providers/shared.js";
import { upstreamResponseHeaders } from "open-sse/utils/upstreamHeaders.js";
import { createErrorResult, unavailableResponse } from "open-sse/utils/error.js";

const betaFlags = (headers) => (headers["Anthropic-Beta"] || "").split(",").map((s) => s.trim()).filter(Boolean);

describe("mergeAnthropicBeta", () => {
  it("unions and dedupes comma lists, ignoring blanks", () => {
    expect(mergeAnthropicBeta("a,b", " b , c ,", undefined, "")).toBe("a,b,c");
  });
});

describe("DefaultExecutor.buildHeaders() forwards client anthropic-beta", () => {
  let DefaultExecutor;

  beforeEach(async () => {
    vi.resetModules();
    ({ DefaultExecutor } = await import("open-sse/executors/default.js"));
  });

  it("keeps unknown client flags alongside the pinned set on claude", () => {
    const executor = new DefaultExecutor("claude");
    const rawHeaders = { "anthropic-beta": "safeguards-2026-09-01,context-1m-2025-08-07" };
    const flags = betaFlags(executor.buildHeaders({ apiKey: "k", rawHeaders }, true, undefined, "claude-opus-5"));
    expect(flags).toContain("safeguards-2026-09-01");
    expect(flags).toContain("context-1m-2025-08-07");
    expect(flags).toContain("context-management-2025-06-27");
    expect(new Set(flags).size).toBe(flags.length);
  });

  it("forwards client flags on anthropic-compatible Claude models", () => {
    const executor = new DefaultExecutor("anthropic-compatible-custom");
    const creds = { apiKey: "k", rawHeaders: { "anthropic-beta": "safeguards-2026-09-01" }, providerSpecificData: { baseUrl: "https://gw.example.com/v1" } };
    const flags = betaFlags(executor.buildHeaders(creds, true, undefined, "claude-sonnet-5"));
    expect(flags).toContain("safeguards-2026-09-01");
    expect(flags).not.toContain("claude-code-20250219");
  });

  it("forwards client flags on the anthropic provider", () => {
    const executor = new DefaultExecutor("anthropic");
    const flags = betaFlags(executor.buildHeaders({ apiKey: "k", rawHeaders: { "anthropic-beta": "safeguards-2026-09-01" } }, true, undefined, "claude-sonnet-5"));
    expect(flags).toContain("safeguards-2026-09-01");
  });
});

describe("upstream response header forwarding", () => {
  const upstream = new Headers({
    "retry-after": "12",
    "x-should-retry": "false",
    "anthropic-ratelimit-unified-status": "rejected",
    "anthropic-ratelimit-unified-reset": "1790000000",
    "set-cookie": "secret=1",
    "content-length": "99",
  });

  it("picks only retry and ratelimit headers", () => {
    expect(upstreamResponseHeaders(upstream)).toEqual({
      "retry-after": "12",
      "x-should-retry": "false",
      "anthropic-ratelimit-unified-status": "rejected",
      "anthropic-ratelimit-unified-reset": "1790000000",
    });
    expect(upstreamResponseHeaders(undefined)).toEqual({});
  });

  it("attaches them to error results", () => {
    const { response } = createErrorResult(429, "limited", undefined, upstreamResponseHeaders(upstream));
    expect(response.headers.get("x-should-retry")).toBe("false");
    expect(response.headers.get("anthropic-ratelimit-unified-status")).toBe("rejected");
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it("keeps the gateway retry-after on all-accounts-limited responses", () => {
    const retryAt = new Date(Date.now() + 30000).toISOString();
    const res = unavailableResponse(503, "busy", retryAt, "30s", upstreamResponseHeaders(upstream));
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(20);
    expect(res.headers.get("anthropic-ratelimit-unified-reset")).toBe("1790000000");
  });
});

describe("beta merge and header forwarding — edge shapes", () => {
  it("dedupes across three lists and keeps first-seen order", () => {
    expect(mergeAnthropicBeta("b,a", "a,c", "c,b")).toBe("b,a,c");
  });

  it("ignores non-string inputs", () => {
    expect(mergeAnthropicBeta(undefined, null, 42, ["x"], "x")).toBe("x");
  });

  it("reads a mixed-case client header", async () => {
    const { DefaultExecutor } = await import("open-sse/executors/default.js");
    const executor = new DefaultExecutor("claude");
    const headers = executor.buildHeaders({ apiKey: "k", rawHeaders: { "Anthropic-Beta": "safeguards-2026-09-01" } }, true, undefined, "claude-opus-5");
    expect(betaFlags(headers)).toContain("safeguards-2026-09-01");
  });

  it("forwards nothing at all from a plain object input", () => {
    expect(upstreamResponseHeaders({ "retry-after": "1" })).toEqual({});
    expect(upstreamResponseHeaders(null)).toEqual({});
  });

  it("never forwards cookies, auth or length headers", () => {
    const headers = new Headers({
      "set-cookie": "a=b",
      authorization: "Bearer x",
      "content-length": "10",
      "x-should-retry": "true",
    });
    expect(upstreamResponseHeaders(headers)).toEqual({ "x-should-retry": "true" });
  });
});

describe("anthropic provider: context_management body and beta header agree", () => {
  it("adds the context-management beta when the body carries the field", async () => {
    const { DefaultExecutor } = await import("open-sse/executors/default.js");
    const flags = (new DefaultExecutor("anthropic")
      .buildHeaders({ apiKey: "sk-ant-api-FAKE" }, false, undefined, "claude-opus-5", { context_management: { edits: [] } })
      ["Anthropic-Beta"] || "").split(",");
    expect(flags).toContain("context-management-2025-06-27");
  });

  it("does not add it when the body has no context_management", async () => {
    const { DefaultExecutor } = await import("open-sse/executors/default.js");
    const flags = (new DefaultExecutor("anthropic")
      .buildHeaders({ apiKey: "sk-ant-api-FAKE" }, false, undefined, "claude-opus-5", { messages: [] })
      ["Anthropic-Beta"] || "").split(",");
    expect(flags).not.toContain("context-management-2025-06-27");
  });
});
