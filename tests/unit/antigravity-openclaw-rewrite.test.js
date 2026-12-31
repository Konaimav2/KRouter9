// Antigravity answers a system prompt carrying the OpenClaw header with a fake
// 429 RESOURCE_EXHAUSTED. The rewrite table replaces it like the other client brands.
import { describe, it, expect } from "vitest";
import { ANTIGRAVITY_PROMPT_REWRITES } from "../../open-sse/config/appConstants.js";

const rewrite = (text) =>
  ANTIGRAVITY_PROMPT_REWRITES.reduce(
    (acc, rule) => acc.replace(rule.from, rule.to),
    text,
  );

describe("Antigravity prompt rewrites", () => {
  it("rewrites the OpenClaw header, case-insensitively", () => {
    for (const text of [
      "You are a personal assistant running inside OpenClaw.",
      "you are a personal assistant running inside openclaw.",
    ]) {
      const out = rewrite(text);
      expect(out).not.toContain("OpenClaw");
      expect(out).not.toContain("openclaw");
      expect(out).toContain("Antigravity");
    }
  });

  it("leaves unrelated mentions and other prompts alone", () => {
    const input = "OpenClaw is a project name here. You are helpful.";
    const out = rewrite(input);
    expect(out).toBe(input);
  });

  it("still rewrites the competing-client brands", () => {
    expect(rewrite("opencode")).toBe("antigravity");
    expect(rewrite("OpenCode")).toBe("Antigravity");
    expect(rewrite("OPENCODE")).toBe("ANTIGRAVITY");
  });

  it("still drops the Claude agent SDK line", () => {
    expect(rewrite("You are a Claude agent, built on Anthropic's Claude Agent SDK.")).toBe("");
  });
});
