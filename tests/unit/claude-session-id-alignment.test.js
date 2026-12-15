// Claude OAuth requests carry the Claude Code fingerprint: a metadata.user_id blob whose
// session_id must equal the x-claude-code-session-id header, or Anthropic sees a mixed
// fingerprint and degrades/denies the request. When the client sends no header, the
// executor derives it from the user_id it will send.
import { describe, expect, it, beforeEach, vi } from "vitest";
import { extractClaudeSessionIdFromUserId } from "open-sse/utils/claudeCloaking.js";

let DefaultExecutor;
beforeEach(async () => {
  vi.resetModules();
  ({ DefaultExecutor } = await import("open-sse/executors/default.js"));
});

const OAUTH = "sk-ant-oat-FAKE-0001";
const headersFor = (provider, credentials, body) =>
  new DefaultExecutor(provider).buildHeaders(credentials, false, undefined, "claude-opus-5", body);
const userIdJson = (sid) => JSON.stringify({ device_id: "d", account_uuid: "a", session_id: sid });
const hdr = (sid) => {
  const raw = headersFor("claude", { apiKey: OAUTH }, { metadata: { user_id: userIdJson(sid) } });
  return raw["x-claude-code-session-id"];
};

describe("extractClaudeSessionIdFromUserId", () => {
  it("reads the JSON shape the cloaker writes", () => {
    expect(extractClaudeSessionIdFromUserId(userIdJson("abc-123"))).toBe("abc-123");
  });

  it("strips a leading claude: prefix on both shapes", () => {
    expect(extractClaudeSessionIdFromUserId(userIdJson("claude:abc-123"))).toBe("abc-123");
    expect(extractClaudeSessionIdFromUserId("claude:abc-123")).toBe("abc-123");
    expect(extractClaudeSessionIdFromUserId("abc-123")).toBe("abc-123");
  });

  it("returns null for garbage", () => {
    for (const v of [undefined, null, "", "   ", "{not json", "{}", 42]) {
      expect(extractClaudeSessionIdFromUserId(v)).toBeNull();
    }
  });
});

describe("DefaultExecutor — claude OAuth session header", () => {
  it("sets the header from metadata.user_id on an OAuth token", () => {
    expect(hdr("sess-1")).toBe("sess-1");
  });

  it("does not set it for an API-key (non OAuth) token", () => {
    const headers = headersFor("claude", { apiKey: "sk-ant-api-FAKE" }, { metadata: { user_id: userIdJson("sess-1") } });
    expect(headers["x-claude-code-session-id"]).toBeUndefined();
  });

  it("does not derive over a client-provided session header", () => {
    const headers = headersFor("claude", { apiKey: OAUTH, rawHeaders: { "x-claude-code-session-id": "client-side" } }, { metadata: { user_id: userIdJson("other") } });
    // The client's own id is authoritative; the executor must not contradict it with the
    // body's value (which normally already equals it, via applyCloaking's session resolve).
    expect(headers["x-claude-code-session-id"]).toBeUndefined();
  });

  it("does nothing when the body has no metadata", () => {
    const headers = headersFor("claude", { apiKey: OAUTH }, {});
    expect(headers["x-claude-code-session-id"]).toBeUndefined();
  });

  it("does not touch other providers", () => {
    const headers = headersFor("anthropic-compatible-x", { apiKey: OAUTH }, { metadata: { user_id: userIdJson("sess-1") } });
    expect(headers["x-claude-code-session-id"]).toBeUndefined();
  });

  it("uses accessToken when present", () => {
    const headers = headersFor("claude", { accessToken: OAUTH }, { metadata: { user_id: userIdJson("sess-2") } });
    expect(headers["x-claude-code-session-id"]).toBe("sess-2");
  });
});
