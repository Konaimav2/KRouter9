// A custom-model row created before a model existed in the registry (dashboard
// "add custom model") stores thin caps — {vision, reasoning}, no contextWindow —
// under the UI alias (`ocg|claude-haiku-5-5|llm`). Once the registry gains the model,
// /api/models lists the real entry (fullModel opencode-go/...) AND the custom shadow
// (fullModel ocg/...), both with routedModel ocg/claude-haiku-5-5. The client's
// useModelCaps builds byFull[routedModel] last-write-wins, so the shadow (resolved via
// the alias `ocg`, which misses the provider-scoped 1M entry and falls back to
// *claude*haiku* -> 200k/64k) overwrote the real 1M/128k caps.
//
// Two behaviors pinned here (drive the route handler with mocked repos):
// 1. a custom row whose providerAlias/id collides with a listed routedModel is dropped
//    (read-time filter; the kv row itself is untouched);
// 2. surviving custom rows resolve caps through the provider id, not the alias.
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/models", () => ({
  getModelAliases: vi.fn(async () => ({})),
  setModelAlias: vi.fn(),
  getCustomModels: vi.fn(async () => []),
}));
vi.mock("@/lib/disabledModelsDb", () => ({
  getDisabledModels: vi.fn(async () => ({})),
}));

import { GET } from "@/app/api/models/route.js";
import { getCustomModels } from "@/models";

async function fetchModels() {
  const res = await GET();
  const body = await res.json();
  return body.models || [];
}

beforeEach(() => {
  vi.mocked(getCustomModels).mockClear();
});

describe("/api/models — custom-model shadow dedupe", () => {
  it("drops the ocg/claude-haiku-5-5 shadow and keeps the 1M registry entry", async () => {
    vi.mocked(getCustomModels).mockResolvedValueOnce([
      { providerAlias: "ocg", id: "claude-haiku-5-5", type: "llm", name: "claude-haiku-5-5", caps: { vision: true, reasoning: true } },
    ]);

    const models = await fetchModels();
    const routed = models.filter((m) => m.routedModel === "ocg/claude-haiku-5-5" || m.fullModel === "opencode-go/claude-haiku-5-5");

    expect(routed).toHaveLength(1);
    expect(routed[0].fullModel).toBe("opencode-go/claude-haiku-5-5");
    expect(routed[0].caps.contextWindow).toBe(1000000);
    expect(routed[0].caps.maxOutput).toBe(128000);
  });

  it("keeps non-colliding custom rows and resolves their caps by provider id", async () => {
    // commandcode's registry has no claude-haiku-5-5, so this row survives; the caps
    // must come from the commandcode provider entry (1M/128k) and not from the alias
    // lookup `cmc` (200k/64k).
    vi.mocked(getCustomModels).mockResolvedValueOnce([
      { providerAlias: "cmc", id: "claude-haiku-5-5", type: "llm", name: "x", caps: {} },
    ]);

    const models = await fetchModels();
    const kept = models.find((m) => m.fullModel === "cmc/claude-haiku-5-5");
    expect(kept).toBeDefined();
    expect(kept.caps.contextWindow).toBe(1000000);
    expect(kept.caps.maxOutput).toBe(128000);
  });

  it("still lists a custom row under an unknown alias", async () => {
    vi.mocked(getCustomModels).mockResolvedValueOnce([
      { providerAlias: "totally-unknown", id: "my-model", type: "llm", name: "my", caps: {} },
    ]);
    const models = await fetchModels();
    const kept = models.find((m) => m.fullModel === "totally-unknown/my-model");
    expect(kept).toBeDefined();
    expect(kept.caps.contextWindow).toBeGreaterThan(0);
  });
});

describe("/api/models — thinking_levels", () => {
  it("publishes the picker's levels on registry rows", async () => {
    vi.mocked(getCustomModels).mockResolvedValueOnce([]);
    const models = await fetchModels();
    // PROVIDER_MODELS is keyed by the registry alias, so the Claude provider row is cc/*.
    const m = models.find((x) => x.fullModel === "cc/claude-opus-5-5");
    expect(m).toBeDefined();
    expect(Array.isArray(m.thinking_levels)).toBe(true);
    expect(m.thinking_levels.length).toBeGreaterThan(0);
  });

  it("omits the field for rows with no reasoning levels", async () => {
    vi.mocked(getCustomModels).mockResolvedValueOnce([
      { providerAlias: "totally-unknown", id: "no-reasoning-here", type: "llm", name: "x", caps: {} },
    ]);
    const models = await fetchModels();
    const kept = models.find((x) => x.fullModel === "totally-unknown/no-reasoning-here");
    expect(kept).toBeDefined();
    expect(kept).not.toHaveProperty("thinking_levels");
  });

  it("resolves levels through the provider id for custom rows", async () => {
    vi.mocked(getCustomModels).mockResolvedValueOnce([
      { providerAlias: "cmc", id: "claude-haiku-5-5", type: "llm", name: "x", caps: {} },
    ]);
    const models = await fetchModels();
    const kept = models.find((x) => x.fullModel === "cmc/claude-haiku-5-5");
    expect(kept.thinking_levels).toEqual(["none", "low", "medium", "high", "xhigh", "max"]);
  });
});
