import { describe, it, expect } from "vitest";

import {
  getModelInfoCore,
  inferProviderFromModelName,
  isCatalogedModel,
} from "../../open-sse/services/model.js";

// Regression: a bare model name that no provider serves used to be inferred to
// `openai` (or `openrouter` for deepseek-*) and forwarded upstream, returning that
// vendor's quota error instead of a 404. Inference now reports itself so the chat
// handler can reject the request when the inferred provider does not list it.
describe("model inference reporting", () => {
  it("marks an inferred provider when asked", async () => {
    const info = await getModelInfoCore("totally-made-up-model", {}, { reportInference: true });

    expect(info).toEqual({
      provider: "openai",
      model: "totally-made-up-model",
      inferred: true,
    });
  });

  it("keeps the legacy shape for existing callers", async () => {
    const info = await getModelInfoCore("totally-made-up-model", {});

    expect(info).toEqual({ provider: "openai", model: "totally-made-up-model" });
    expect(info).not.toHaveProperty("inferred");
  });

  it("infers deepseek-* names to openrouter", () => {
    expect(inferProviderFromModelName("deepseek-v4.1-flash")).toBe("openrouter");
  });
});

describe("isCatalogedModel", () => {
  it("accepts a model the provider lists", () => {
    expect(isCatalogedModel("openai", "gpt-4o-mini")).toBe(true);
  });

  it("rejects a model the inferred provider does not list", () => {
    expect(isCatalogedModel("openrouter", "deepseek-v4.1-flash")).toBe(false);
    expect(isCatalogedModel("openai", "totally-made-up-model")).toBe(false);
  });

  it("is false for empty input", () => {
    expect(isCatalogedModel(null, "x")).toBe(false);
    expect(isCatalogedModel("openai", "")).toBe(false);
  });
});
