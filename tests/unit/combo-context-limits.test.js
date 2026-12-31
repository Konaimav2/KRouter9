import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/localDb", () => ({
  getProviderConnections: vi.fn(async () => []),
  getCombos: vi.fn(async () => [
    { name: "mix-combo", models: ["ag/claude-opus-4-8", "cx/unknown-model-xyz"] },
    { name: "deepseek-mix", models: ["river/deepseek-ai/DeepSeek-V4.1-Flash-1214", "oc/deepseek-v4.1-flash-free"] },
    { name: "empty-combo", models: [] },
  ]),
  getCustomModels: vi.fn(async () => []),
  getModelAliases: vi.fn(async () => ({})),
}));
vi.mock("@/lib/disabledModelsDb", () => ({
  getDisabledModels: vi.fn(async () => ({})),
}));

const { buildModelsList } = await import("@/app/api/v1/models/route.js");

describe("combo entries inherit metadata from their primary backing model", () => {
  it("uses the primary member's window and capabilities, not the smallest fallback", async () => {
    const list = await buildModelsList(["llm"]);
    const combo = list.find((m) => m.id === "mix-combo");
    expect(combo).toBeDefined();
    // ag/claude-opus-4-8 advertises 1M; the unknown fallback must not lower it.
    expect(combo.context_length).toBe(1000000);
    expect(combo.capabilities).toMatchObject({ contextWindow: 1000000, vision: true });
    expect(combo.modalities.input).toEqual(expect.arrayContaining(["text", "image"]));
  });

  it("resolves the primary model through a real-world deepseek fallback combo", async () => {
    const list = await buildModelsList(["llm"]);
    const combo = list.find((m) => m.id === "deepseek-mix");
    expect(combo).toBeDefined();
    expect(combo.context_length).toBe(1000000);
    expect(combo.capabilities).toMatchObject({ contextWindow: 1000000, vision: true });
    expect(combo.modalities).toEqual({ input: ["text", "image"], output: ["text"] });
  });

  it("expands nested combos cycle-guarded from the primary member", async () => {
    const { getCombos } = await import("@/lib/localDb");
    getCombos.mockResolvedValueOnce([
      { name: "outer", models: ["mix-combo"] },
      { name: "mix-combo", models: ["ag/claude-opus-4-8", "cx/unknown-model-xyz"] },
    ]);
    const list = await buildModelsList(["llm"]);
    const outer = list.find((m) => m.id === "outer");
    expect(outer?.context_length).toBe(1000000);
    expect(outer?.capabilities).toMatchObject({ contextWindow: 1000000, vision: true });
    expect(outer?.modalities.input).toContain("image");
  });
});
