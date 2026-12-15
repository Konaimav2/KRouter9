// Anthropic gates new models on a minimum Claude Code CLI version, so the spoofed
// claude-cli/x.y.z fingerprint must follow the live npm release. The lookups must never
// block the chat path, never downgrade below the bundled floor, and never rewrite a
// header that doesn't carry the fingerprint.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

const FLOOR = "2.1.322";

async function fresh() {
  vi.resetModules();
  return import("open-sse/utils/claudeCliVersion.js");
}

beforeEach(() => { delete process.env.CLAUDE_CLI_VERSION; });
afterEach(() => { delete process.env.CLAUDE_CLI_VERSION; });

describe("getClaudeCliVersion", () => {
  it("starts at the bundled floor", async () => {
    const { getClaudeCliVersion } = await fresh();
    expect(getClaudeCliVersion()).toBe(FLOOR);
  });

  it("honours the CLAUDE_CLI_VERSION pin", async () => {
    process.env.CLAUDE_CLI_VERSION = "9.9.9";
    const { getClaudeCliVersion } = await fresh();
    expect(getClaudeCliVersion()).toBe("9.9.9");
  });

  it("ignores a malformed pin", async () => {
    process.env.CLAUDE_CLI_VERSION = "latest";
    const { getClaudeCliVersion } = await fresh();
    expect(getClaudeCliVersion()).toBe(FLOOR);
  });
});

describe("ensureClaudeCliVersion", () => {
  it("adopts a newer published version", async () => {
    const { ensureClaudeCliVersion, getClaudeCliVersion } = await fresh();
    const fetchImpl = vi.fn(async () => ({ ok: true, json: async () => ({ version: "9.0.0" }) }));
    await ensureClaudeCliVersion(fetchImpl);
    expect(getClaudeCliVersion()).toBe("9.0.0");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("never downgrades below the floor", async () => {
    const { ensureClaudeCliVersion, getClaudeCliVersion } = await fresh();
    await ensureClaudeCliVersion(async () => ({ ok: true, json: async () => ({ version: "1.0.0" }) }));
    expect(getClaudeCliVersion()).toBe(FLOOR);
  });

  it("keeps the last known value when npm fails or times out", async () => {
    const { ensureClaudeCliVersion, getClaudeCliVersion } = await fresh();
    await ensureClaudeCliVersion(async () => ({ ok: false, json: async () => ({}) }));
    expect(getClaudeCliVersion()).toBe(FLOOR);
    await ensureClaudeCliVersion(async () => { throw new Error("ECONNRESET"); });
    expect(getClaudeCliVersion()).toBe(FLOOR);
  });

  it("does not call the network when pinned", async () => {
    process.env.CLAUDE_CLI_VERSION = "8.8.8";
    const { ensureClaudeCliVersion } = await fresh();
    const fetchImpl = vi.fn();
    await ensureClaudeCliVersion(fetchImpl);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("applyClaudeCliVersion", () => {
  it("rewrites the fingerprint in a plain object and leaves other headers alone", async () => {
    const { applyClaudeCliVersion } = await fresh();
    const out = applyClaudeCliVersion({ "User-Agent": "claude-cli/2.0.0 (external, sdk-cli)", "X-Other": "claude-cli/2.0.0" });
    expect(out["User-Agent"]).toBe(`claude-cli/${FLOOR} (external, sdk-cli)`);
    expect(out["X-Other"]).toBe(`claude-cli/${FLOOR}`);
  });

  it("handles a Headers instance and an entry array", async () => {
    const { applyClaudeCliVersion } = await fresh();
    const h = applyClaudeCliVersion(new Headers({ "user-agent": "claude-cli/1.2.3" }));
    expect(h.get("user-agent")).toBe(`claude-cli/${FLOOR}`);
    const arr = applyClaudeCliVersion([["user-agent", "claude-cli/1.2.3"], ["x", "y"]]);
    expect(arr).toEqual([["user-agent", `claude-cli/${FLOOR}`], ["x", "y"]]);
  });

  it("returns non-fingerprint headers untouched", async () => {
    const { applyClaudeCliVersion } = await fresh();
    const headers = { "x-api-key": "k", "user-agent": "curl/8" };
    expect(applyClaudeCliVersion(headers)).toEqual(headers);
  });

  it("tolerates null input", async () => {
    const { applyClaudeCliVersion } = await fresh();
    expect(applyClaudeCliVersion(null)).toBeNull();
  });
});
