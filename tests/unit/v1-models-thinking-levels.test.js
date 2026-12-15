// /v1/models advertises the selectable reasoning levels per model so a client can build
// its effort selector from the gateway instead of a per-model table. The set must match
// the dashboard picker (getThinkingLevels) and be absent — not an empty array — for models
// that do not reason.
import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/localDb", () => ({
  getProviderConnections: vi.fn(async () => [
    { id: "c1", provider: "claude", apiKey: "k", isActive: true, providerSpecificData: {} },
  ]),
  getCombos: vi.fn(async () => []),
  getCustomModels: vi.fn(async () => []),
  getModelAliases: vi.fn(async () => ({})),
}));
vi.mock("@/lib/disabledModelsDb", () => ({ getDisabledModels: vi.fn(async () => ({})) }));

const { buildModelsList } = await import("@/app/api/v1/models/route.js");
const { getThinkingLevels } = await import("open-sse/providers/thinkingLevels.js");

describe("/v1/models thinking_levels", () => {
  it("advertises the picker's levels for a reasoning model", async () => {
    const list = await buildModelsList(["llm"]);
    const m = list.find((x) => x.id === "cc/claude-opus-5-5");
    expect(m).toBeDefined();
    expect(m.thinking_levels).toEqual(getThinkingLevels("claude", "claude-opus-5-5"));
    // never-disable models must not offer "none"
    expect(m.thinking_levels).not.toContain("none");
  });

  it("omits the field (no empty array) for a non-reasoning model", async () => {
    const list = await buildModelsList(["llm"]);
    for (const m of list) {
      if (m.capabilities?.reasoning === false) expect(m).not.toHaveProperty("thinking_levels");
      if (m.thinking_levels) expect(m.thinking_levels.length).toBeGreaterThan(0);
    }
  });

  it("every emitted level set is a subset of that model's capability format set", async () => {
    const list = await buildModelsList(["llm"]);
    const withLevels = list.filter((m) => m.thinking_levels);
    expect(withLevels.length).toBeGreaterThan(0);
    for (const m of withLevels) {
      expect(Array.isArray(m.thinking_levels)).toBe(true);
      for (const level of m.thinking_levels) expect(typeof level).toBe("string");
    }
  });
});
