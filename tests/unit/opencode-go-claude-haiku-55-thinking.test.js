// OpenCode Go's claude-haiku-5-5 rejects the budget-shaped thinking the global
// *claude*haiku* capability pattern emits:
//   400 "thinking.type.enabled" is not supported for this model.
//       Use "thinking.type.adaptive" and "output_config.effort" to control thinking
// The provider-scoped capability override switches it to claude-adaptive, which emits
// exactly that pair. Tests drive the real applyThinking() so a regression in the
// capability entry shows up as the old (400-ing) shape.
import { describe, expect, it } from "vitest";
import { applyThinking } from "../../open-sse/translator/concerns/thinkingUnified.js";
import { getCapabilitiesForModel } from "../../open-sse/providers/capabilities.js";

const claudeWireBody = () => ({
  model: "claude-haiku-5-5",
  max_tokens: 4096,
  thinking: { type: "enabled", budget_tokens: 8000 },
  messages: [{ role: "user", content: "hi" }],
});

describe("opencode-go claude-haiku-5-5 thinking shape", () => {
  it("capability override selects adaptive for this provider only", () => {
    expect(getCapabilitiesForModel("opencode-go", "claude-haiku-5-5").thinkingFormat).toBe("claude-adaptive");
    expect(getCapabilitiesForModel(undefined, "claude-haiku-5-5").thinkingFormat).toBe("claude-budget");
  });

  it("emits thinking.type=adaptive + output_config.effort (never type=enabled)", () => {
    const body = applyThinking("claude", "claude-haiku-5-5", claudeWireBody(), "opencode-go");

    expect(body.thinking?.type).toBe("adaptive");
    expect(body.thinking).not.toHaveProperty("budget_tokens");
    expect(body.output_config?.effort).toBeTruthy();
  });

  it("holds for every effort level that keeps thinking on", () => {
    for (const effort of ["low", "medium", "high", "xhigh", "max", "auto"]) {
      const body = { model: "claude-haiku-5-5", thinking: { type: "enabled", budget_tokens: 8000 }, output_config: { effort } };
      applyThinking("claude", "claude-haiku-5-5", body, "opencode-go");
      expect(body.thinking?.type, effort).toBe("adaptive");
      expect(body.thinking).not.toHaveProperty("budget_tokens");
    }
  });

  it("never sends the budget shape, even when the client asks for no thinking", () => {
    // "none" may disable thinking (adaptive models accept disabled); what it must never
    // do is fall back to type=enabled + budget_tokens, the shape the upstream 400s on.
    for (const seed of [{ reasoning_effort: "none" }, { thinking: { type: "disabled" } }]) {
      const body = structuredClone(seed);
      applyThinking("claude", "claude-haiku-5-5", body, "opencode-go");
      expect(body.thinking).not.toHaveProperty("budget_tokens");
      expect(body.thinking?.type, JSON.stringify(seed)).not.toBe("enabled");
      expect(body.enable_thinking).toBeUndefined();
    }
  });

  it("other providers keep the budget shape for the same model id", () => {
    // Regression guard: the override must not leak past opencode-go.
    const body = applyThinking("claude", "claude-haiku-5-5", claudeWireBody(), "claude");
    expect(body.thinking?.type).toBe("enabled");
    expect(body.thinking?.budget_tokens).toBeGreaterThan(0);
    expect(body.output_config).toBeUndefined();
  });

  it("commandcode pins the same id to 1M/128k and its own thinking path", () => {
    const caps = getCapabilitiesForModel("commandcode", "claude-haiku-5-5");
    expect(caps.contextWindow).toBe(1000000);
    expect(caps.maxOutput).toBe(128000);
    expect(caps.thinkingFormat).toBe("commandcode");
    expect(caps.vision).toBe(true);
  });

  it("openai-wire clients still land on /messages", async () => {
    const { getModelTargetFormat, getModelSupportedFormats } = await import("../../open-sse/config/providerModels.js");
    expect(getModelSupportedFormats("opencode-go", "claude-haiku-5-5")).toEqual(["claude"]);
    expect(getModelTargetFormat("opencode-go", "claude-haiku-5-5")).toBe("claude");
  });
});
