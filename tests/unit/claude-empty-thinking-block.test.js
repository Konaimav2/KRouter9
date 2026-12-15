// A replayed assistant turn can carry a thinking block whose text is empty or
// whitespace-only while its signature is still valid — a thought stripped upstream, or
// a provider that streamed whitespace as reasoning. Both request paths that forward
// Claude history kept such blocks, and Anthropic rejects the whole request:
//   400 messages.N.content.0.thinking: each thinking block must contain non-whitespace thinking
//   - normalizeClaudePassthrough (native Claude passthrough clients) — signature check alone
//   - prepareClaudeRequest (translated clients; the deepSeekServed and
//     anthropic-compatible branches keep thinking unconditionally)
import { describe, it, expect } from "vitest";
import { normalizeClaudePassthrough, prepareClaudeRequest } from "../../open-sse/translator/formats/claude.js";
import { DEFAULT_THINKING_CLAUDE_SIGNATURE } from "../../open-sse/config/defaultThinkingSignature.js";

const assistant = (blocks) => ({ role: "assistant", content: blocks });
const thinking = (text) => ({ type: "thinking", thinking: text, signature: DEFAULT_THINKING_CLAUDE_SIGNATURE });

const claudeRequest = (messages) => ({ model: "deepseek-v4.1-flash", max_tokens: 1024, messages });

describe("normalizeClaudePassthrough — blank thinking blocks", () => {
  it("drops an empty thinking block and keeps its sibling text block", () => {
    const out = normalizeClaudePassthrough({
      messages: [{ role: "user", content: "hi" }, assistant([thinking(""), { type: "text", text: "kept" }])],
    });
    expect(out.messages[1].content).toEqual([{ type: "text", text: "kept" }]);
  });

  it("drops a whitespace-only thinking block", () => {
    const out = normalizeClaudePassthrough({
      messages: [{ role: "user", content: "hi" }, assistant([thinking("  \n\t "), { type: "text", text: "kept" }])],
    });
    expect(out.messages[1].content).toEqual([{ type: "text", text: "kept" }]);
  });

  it("drops the whole message when the blank thinking block was its only content", () => {
    const out = normalizeClaudePassthrough({
      messages: [{ role: "user", content: "hi" }, assistant([thinking("   ")])],
    });
    expect(out.messages.some((m) => m.role === "assistant")).toBe(false);
  });

  it("keeps a thinking block that has visible text", () => {
    const block = thinking("considered it");
    const out = normalizeClaudePassthrough({
      messages: [{ role: "user", content: "hi" }, assistant([block, { type: "text", text: "kept" }])],
    });
    expect(out.messages[1].content).toEqual([block, { type: "text", text: "kept" }]);
  });

});

describe("prepareClaudeRequest — blank thinking blocks", () => {
  const providers = ["claude", "deepseek", "opencode-go", "anthropic-compatible-x"];

  it.each(providers)("drops a blank thinking block (%s)", (provider) => {
    const out = prepareClaudeRequest(
      claudeRequest([{ role: "user", content: "hi" }, assistant([thinking("  "), { type: "text", text: "kept" }])]),
      provider,
    );
    const blocks = out.messages[1].content;
    expect(blocks.filter((b) => b.type === "thinking" && !String(b.thinking || "").trim())).toHaveLength(0);
    expect(blocks.some((b) => b.type === "text" && b.text === "kept")).toBe(true);
  });

  it.each(providers)("keeps visible thinking text (%s)", (provider) => {
    const out = prepareClaudeRequest(
      claudeRequest([{ role: "user", content: "hi" }, assistant([thinking("real thought"), { type: "text", text: "kept" }])]),
      provider,
    );
    expect(out.messages[1].content.some((b) => b.type === "thinking" && b.thinking === "real thought")).toBe(true);
  });

});
