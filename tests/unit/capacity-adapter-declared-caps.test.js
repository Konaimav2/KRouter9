import { beforeEach, describe, expect, it, vi } from "vitest";

const declared = vi.hoisted(() => ({ getDeclaredModelCaps: vi.fn(async () => undefined) }));
vi.mock("../../open-sse/providers/declaredCaps.js", () => ({
  getDeclaredModelCaps: declared.getDeclaredModelCaps,
}));

import { augmentModelsWithCapacityAdapter } from "../../open-sse/services/capacityAdapter.js";

const VISION = new Set(["vision"]);
const SETTINGS = {
  capacityAdapter: {
    vision: {
      enabled: true,
      models: ["oc/deepseek-v4.1-flash-free", "cx/gpt-6-luna"],
    },
  },
};

describe("capacity adapter respects operator-declared capabilities", () => {
  beforeEach(() => declared.getDeclaredModelCaps.mockReset());

  it("keeps a declared-vision custom model instead of diverting it to the pool", async () => {
    declared.getDeclaredModelCaps.mockImplementation(async (provider, model) =>
      provider === "miaw" && model === "deepseek-uncensored" ? { vision: true } : undefined
    );
    const out = await augmentModelsWithCapacityAdapter(["miaw/deepseek-uncensored"], VISION, SETTINGS);
    expect(out).toEqual(["miaw/deepseek-uncensored"]);
    expect(declared.getDeclaredModelCaps).toHaveBeenCalledWith("miaw", "deepseek-uncensored");
  });

  it("still diverts a model with no vision declaration to the pool", async () => {
    declared.getDeclaredModelCaps.mockResolvedValue(undefined);
    const out = await augmentModelsWithCapacityAdapter(["miaw/glm-5.3-uncensored"], VISION, SETTINGS);
    expect(out).toEqual([
      "oc/deepseek-v4.1-flash-free",
      "cx/gpt-6-luna",
      "miaw/glm-5.3-uncensored",
    ]);
  });
});
