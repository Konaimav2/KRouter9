import { describe, expect, it } from "vitest";

import { getPricingForModel } from "../../open-sse/providers/pricing.js";

describe("gemini-4 pricing", () => {
  it("prices gemini-4 models from the gemini-4 pattern, not the generic gemini one", () => {
    const expected = { input: 2, output: 10, cached: 0.1, reasoning: 10, cache_creation: 0.1875 };
    expect(getPricingForModel("antigravity", "gemini-4-carbon")).toEqual(expected);
    expect(getPricingForModel("antigravity", "gemini-4-carbon-medium")).toEqual(expected);
    expect(getPricingForModel("vertex", "gemini-4-argon")).toEqual(expected);
  });
});
