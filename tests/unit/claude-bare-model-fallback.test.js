import { beforeEach, describe, expect, it, vi } from "vitest";

const connections = vi.hoisted(() => ({ anthropic: [], claude: [] }));

vi.mock("@/lib/localDb", () => ({
  getModelAliases: async () => ({}),
  getComboByName: async () => null,
  getProviderNodes: async () => [],
  getProviderConnections: async ({ provider }) => connections[provider] ?? [],
}));

import { getModelInfo } from "../../src/sse/services/model.js";

describe("bare claude-* model routing", () => {
  beforeEach(() => {
    connections.anthropic = [];
    connections.claude = [];
  });

  it("with nothing connected a bare claude-* id stays a 404, not a phantom route", async () => {
    // This tree's 3.3.0 rule: inferred providers are honoured only when their catalog
    // lists the model, and the anthropic API-key catalog does not list 5.5 ids.
    expect(await getModelInfo("claude-sonnet-5-5")).toEqual({ provider: null, model: "claude-sonnet-5-5", unknownModel: true });
  });

  it("uses the Claude OAuth connection when no anthropic connection is active", async () => {
    connections.claude = [{ id: "c1" }];
    expect(await getModelInfo("claude-sonnet-5-5")).toMatchObject({ provider: "claude", model: "claude-sonnet-5-5" });
  });

  it("does not steal the route when an anthropic connection is active", async () => {
    connections.anthropic = [{ id: "a1" }];
    connections.claude = [{ id: "c1" }];
    const info = await getModelInfo("claude-sonnet-5-5");
    // The fallback must not fire; the catalog rule then decides (the API-key catalog
    // does not list 5.5 ids, so this bare id stays a 404 rather than a guessed route).
    expect(info.provider).not.toBe("claude");
    expect(info.unknownModel).toBe(true);
  });

  it("an explicit provider prefix always wins over the fallback", async () => {
    connections.claude = [{ id: "c1" }];
    expect(await getModelInfo("anthropic/claude-sonnet-5-5")).toEqual({ provider: "anthropic", model: "claude-sonnet-5-5" });
  });

  it("a bare id the claude catalog does not list is not routed", async () => {
    connections.claude = [{ id: "c1" }];
    expect(await getModelInfo("claude-made-up-9-9")).toEqual({ provider: null, model: "claude-made-up-9-9", unknownModel: true });
  });

  it("does not touch an explicit provider prefix", async () => {
    connections.claude = [{ id: "c1" }];
    expect(await getModelInfo("anthropic/claude-sonnet-5-5")).toEqual({ provider: "anthropic", model: "claude-sonnet-5-5" });
  });

  it("does not touch other model families", async () => {
    connections.claude = [{ id: "c1" }];
    expect((await getModelInfo("gpt-4o")).provider).toBe("openai");
  });
});
