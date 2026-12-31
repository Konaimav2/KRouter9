// A bare GPT id must land on the provider that actually serves it. The Codex catalog is
// the gate: ids it lists (gpt-5.6-terra, gpt-6-astra, daybreak, reserve, auto-review) go
// to Codex so OAuth-only installs work; ids only the OpenAI API serves (gpt-5.1, gpt-5.2,
// gpt-5.4 family) must keep inferring to "openai" — routing them to Codex means a 404 for
// a model that exists (#4405 regression, round-5 F1).
import { describe, expect, it } from "vitest";
import { inferProviderFromModelName } from "../../open-sse/services/model.js";
import { getModelsByProviderId } from "../../open-sse/config/providerModels.js";

describe("bare GPT inference", () => {
  it("routes every catalogued Codex id to codex", () => {
    const codexIds = getModelsByProviderId("codex").map((m) => m.id).filter((id) => !id.includes("/"));
    expect(codexIds.length).toBeGreaterThan(10);
    for (const id of codexIds) {
      expect(inferProviderFromModelName(id), id).toBe("codex");
    }
  });

  it("keeps OpenAI-only gpt-5.x ids on the openai provider", () => {
    for (const id of ["gpt-5.1", "gpt-5.2", "gpt-5.4", "gpt-5.4-mini", "gpt-5.4-nano"]) {
      expect(inferProviderFromModelName(id), id).toBe("openai");
    }
  });

  it("keeps older families unchanged", () => {
    for (const id of ["gpt-4o", "gpt-4o-mini", "gpt-3.5-turbo", "o1", "o3-mini", "o4-mini"]) {
      expect(inferProviderFromModelName(id), id).toBe("openai");
    }
  });

  it("leaves non-OpenAI families alone", () => {
    expect(inferProviderFromModelName("claude-opus-5")).toBe("anthropic");
    expect(inferProviderFromModelName("gemini-3.8-flash")).toBe("gemini");
    expect(inferProviderFromModelName("deepseek-v4-pro")).toBe("openrouter");
  });

  it("still routes the auto-review virtual id", () => {
    expect(inferProviderFromModelName("codex-auto-review")).toBe("codex");
  });
});
