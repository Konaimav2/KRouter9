import { describe, it, expect, vi, afterEach } from "vitest";

// Provider-qualified curated ids (e.g. miaw/deepseek-v4.1-flash) are explicit
// provider routes even when their tail matches a combo name. Bare combo names
// and prefixed provider rows can coexist; only an unknown head slug resolves
// through the legacy combo path.

vi.mock("@/lib/localDb", () => ({
  getProviderConnections: vi.fn(async () => [
    {
      id: "conn-grip-1",
      provider: "openai-compatible-chat-5339f391-012d-4853-ac16-44c3c335b83e",
      apiKey: "k",
      isActive: true,
      name: "1",
      providerSpecificData: { baseUrl: "https://griphubrouter.web.id/v1", prefix: "grip" },
    },
  ]),
  getCombos: vi.fn(async () => [
    { name: "gpt-5.6-terra", models: ["cx/a"] },
    { name: "gpt-5.6-sol", models: ["cx/b"] },
    { name: "deepseek-v4-flash", models: ["cx/c"] },
  ]),
  getCustomModels: vi.fn(async () => [
    { providerAlias: "grip", id: "deepseek-v4-pro", type: "llm", name: "DeepSeek V4 Pro" },
    { providerAlias: "grip", id: "gpt-5.6-terra", type: "llm", name: "GPT 5.6 Terra" },
    { providerAlias: "grip", id: "gpt-5.6-sol", type: "llm", name: "GPT 5.6 Sol" },
    { providerAlias: "grip", id: "deepseek-v4-flash", type: "llm", name: "DeepSeek V4 Flash" },
  ]),
  getModelAliases: vi.fn(async () => ({})),
}));
vi.mock("@/lib/disabledModelsDb", () => ({
  getDisabledModels: vi.fn(async () => ({})),
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

const { buildModelsList } = await import("@/app/api/v1/models/route.js");

describe("buildModelsList combo/provider collision handling", () => {
  it("lists curated provider models even when their id matches a combo name", async () => {
    const list = await buildModelsList(["llm"]);
    const ids = list.map((m) => m.id);
    expect(ids).toContain("grip/deepseek-v4-pro");
    expect(ids).toContain("gpt-5.6-terra");
    expect(ids).toContain("gpt-5.6-sol");
    expect(ids).toContain("deepseek-v4-flash");
    expect(ids).toContain("grip/gpt-5.6-terra");
    expect(ids).toContain("grip/gpt-5.6-sol");
    expect(ids).toContain("grip/deepseek-v4-flash");
  });

  it("keeps deepseek-v4.1-flash provider row beside its bare combo", async () => {
    const { getCombos, getCustomModels } = await import("@/lib/localDb");
    getCombos.mockResolvedValueOnce([
      { name: "deepseek-v4.1-flash", models: ["cx/a"] },
    ]);
    getCustomModels.mockResolvedValueOnce([
      { providerAlias: "grip", id: "deepseek-v4.1-flash", type: "llm", name: "DeepSeek V4.1 Flash" },
    ]);
    const list = await buildModelsList(["llm"]);
    const ids = list.map((m) => m.id);
    expect(ids).toContain("deepseek-v4.1-flash");
    expect(ids).toContain("grip/deepseek-v4.1-flash");
  });

  it("still surfaces node-id-keyed curated rows that are not combos", async () => {
    const { getCustomModels } = await import("@/lib/localDb");
    getCustomModels.mockResolvedValueOnce([
      {
        providerAlias: "openai-compatible-chat-5339f391-012d-4853-ac16-44c3c335b83e",
        id: "real-upstream-model",
        type: "llm",
        name: "Real",
      },
    ]);
    const list = await buildModelsList(["llm"]);
    expect(list.map((m) => m.id)).toContain("grip/real-upstream-model");
  });

  it("does not hide a curated id when its combo is gone", async () => {
    const { getCombos, getCustomModels } = await import("@/lib/localDb");
    getCombos.mockResolvedValueOnce([]);
    getCustomModels.mockResolvedValueOnce([
      { providerAlias: "grip", id: "gpt-5.6-sol", type: "llm", name: "GPT 5.6 Sol" },
    ]);
    const list = await buildModelsList(["llm"]);
    expect(list.map((m) => m.id)).toContain("grip/gpt-5.6-sol");
  });

  it("keeps alias-backed provider ids whose tail matches a combo", async () => {
    const { getCustomModels, getModelAliases } = await import("@/lib/localDb");
    getCustomModels.mockResolvedValueOnce([]);
    getModelAliases.mockResolvedValueOnce({ "my-alias": "grip/gpt-5.6-sol" });
    const list = await buildModelsList(["llm"]);
    expect(list.map((m) => m.id)).toContain("grip/gpt-5.6-sol");
  });
});
