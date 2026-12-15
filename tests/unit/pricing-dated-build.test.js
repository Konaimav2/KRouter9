import { describe, expect, it } from "vitest";
import { getPricingForModel, snapshotStem } from "../../open-sse/providers/pricing.js";
import { getCapabilitiesForModel } from "../../open-sse/providers/capabilities.js";

// Port of upstream f2deb43e9: a vendor's dated build (4-digit MMDD/YYMM stamp)
// prices and resolves capabilities like the model it was cut from, but only
// when the un-stamped base is a real catalog row.
describe("dated build pricing", () => {
  it.each([
    ["claude", "claude-fable-5-2-1017", "claude-fable-5-2"],
    ["tokenrouter", "openai/gpt-5.4-1017", "openai/gpt-5.4"],
    ["tokenrouter", "qwen/qwen3.8-max-0902", "qwen/qwen3.8-max"],
    ["antigravity", "gemini-4-hydrogen-1017", "gemini-4-hydrogen"],
  ])("prices %s build %s like its base %s", (provider, build, base) => {
    const basePrice = getPricingForModel(provider, base);
    const buildPrice = getPricingForModel(provider, build);
    expect(basePrice).not.toBeNull();
    expect(buildPrice).toEqual(basePrice);
  });

  it("leaves an exact catalog variant untouched", () => {
    expect(getPricingForModel("claude", "claude-fable-5-2")).toEqual({
      input: 8, output: 40, cached: 0.2, reasoning: 40, cache_creation: 10,
    });
  });

  it("does not strip an 8-digit catalog date or a 5-digit suffix", () => {
    expect(snapshotStem("openai/gpt-5.4-20261017")).toBeNull();
    expect(snapshotStem("openai/gpt-5.4-10170")).toBeNull();
    // 8-digit stamp is not treated as a 4-digit build stamp; the pattern fallback remains.
    expect(getPricingForModel("tokenrouter", "openai/gpt-5.4-20261017")).not.toEqual(
      getPricingForModel("tokenrouter", "openai/gpt-5.4")
    );
  });

  it("does not invent a price for an unknown stamped id", () => {
    expect(getPricingForModel("claude", "no-such-model-1017")).toBeNull();
    expect(snapshotStem("no-such-model-1017")).toBe("no-such-model");
    expect(snapshotStem("no-dash")).toBeNull();
  });

  it("resolves the context window of a dated build from its base catalog row", () => {
    for (const [provider, build, base] of [
      ["codebuddy-cn", "deepseek-v4.1-flash-1017", "deepseek-v4.1-flash"],
      [null, "qwen3.8-max-0902", "qwen3.8-max"],
      [null, "mimo-v2.6-flash-free-1017", "mimo-v2.6-flash-free"],
    ]) {
      const baseCaps = getCapabilitiesForModel(provider, base);
      const buildCaps = getCapabilitiesForModel(provider, build);
      expect(buildCaps.contextWindow).toBe(baseCaps.contextWindow);
      expect(buildCaps.maxOutput).toBe(baseCaps.maxOutput);
    }
  });
});
