// The Antigravity prompt-rewrite table exists to dodge a 429 fingerprint on Antigravity
// only. The OpenAI->Gemini converter is shared by gemini, gemini-cli and vertex, whose
// system prompts must arrive verbatim — no brand substitution, no deleted lines.
import { describe, expect, it } from "vitest";
import "./registerAll.js";
import { translateRequest } from "../../open-sse/translator/index.js";
import { FORMATS } from "../../open-sse/translator/formats.js";

const PROMPT = "OpenCode is a terminal coding agent. Prefer OpenCode for edits.\nYou are a Claude agent, built on Anthropic's Claude Agent SDK. Be careful.";

// gemini/gemini-cli keep the prompt at the envelope top level, Antigravity nests it
// under request — stringify so the assertion covers both shapes.
const systemText = (envelope) => JSON.stringify(envelope);

const via = (targetFormat, provider) =>
  translateRequest(FORMATS.OPENAI, targetFormat, "gemini-3.8-flash", {
    messages: [
      { role: "system", content: PROMPT },
      { role: "user", content: "hi" },
    ],
  }, true, null, provider);

describe("non-Antigravity providers keep the system prompt verbatim", () => {
  it("gemini", () => {
    const text = systemText(via(FORMATS.GEMINI, "gemini"));
    expect(text).toContain("OpenCode is a terminal coding agent");
    expect(text).toContain("Claude Agent SDK");
  });

  it("gemini-cli", () => {
    const text = systemText(via(FORMATS.GEMINI_CLI, "gemini-cli"));
    expect(text).toContain("OpenCode is a terminal coding agent");
    expect(text).toContain("Claude Agent SDK");
  });

  it("antigravity still rewrites", () => {
    const text = systemText(via(FORMATS.ANTIGRAVITY, "antigravity"));
    expect(text).not.toContain("OpenCode is a terminal coding agent");
    expect(text).toContain("Antigravity is a terminal coding agent");
    expect(text).not.toContain("Claude Agent SDK");
  });
});
