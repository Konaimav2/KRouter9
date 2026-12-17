// opencode CLI config: 9Router writes one "variant" per reasoning level it actually
// offers for the model, so the CLI's effort selector matches the dashboard picker
// instead of a per-model table baked into the client.
import { describe, expect, it, vi } from "vitest";
import { getThinkingLevels } from "../../open-sse/providers/thinkingLevels.js";

const fsMock = vi.hoisted(() => ({
  store: null,
  readFile: vi.fn(async () => {
    if (fsMock.store === null) throw Object.assign(new Error("ENOENT"), { code: "ENOENT" });
    return fsMock.store;
  }),
  writeFile: vi.fn(async (_p, content) => { fsMock.store = content; }),
  mkdir: vi.fn(async () => {}),
  access: vi.fn(async () => {}),
}));

vi.mock("fs/promises", () => ({ default: fsMock, ...fsMock }));
vi.mock("@/lib/localDb", () => ({ getCombos: vi.fn(async () => []) }));

const { POST } = await import("../../src/app/api/cli-tools/opencode-settings/route.js");

const post = (body) => POST({ json: async () => body });
// This project's provider key is krouter9 (upstream uses 9router).
const written = () => JSON.parse(fsMock.store).provider.krouter9.models;

describe("opencode-settings POST effort variants", () => {
  it("writes variants from the levels the gateway offers for the model", async () => {
    fsMock.store = null;
    await post({ baseUrl: "http://localhost:20128", models: ["cc/claude-haiku-5-5"] });
    const levels = getThinkingLevels("claude", "claude-haiku-5-5");
    expect(Object.keys(written()["cc/claude-haiku-5-5"].variants)).toEqual(levels);
    if (levels.includes("high")) {
      expect(written()["cc/claude-haiku-5-5"].variants.high).toEqual({ reasoningEffort: "high" });
    }
  });

  it("keeps variants the user already customized", async () => {
    const custom = { low: { reasoningEffort: "low" } };
    fsMock.store = JSON.stringify({
      provider: { krouter9: { npm: "@ai-sdk/openai-compatible", options: {}, models: { "cc/claude-haiku-5-5": { name: "x", variants: custom } } } },
    });
    await post({ baseUrl: "http://localhost:20128", models: ["cc/claude-haiku-5-5"] });
    expect(written()["cc/claude-haiku-5-5"].variants).toEqual(custom);
  });

  it("writes no variants for a model with no reasoning levels", async () => {
    fsMock.store = null;
    await post({ baseUrl: "http://localhost:20128", models: ["krouter9/no-such-model-xyz"] });
    expect(written()["krouter9/no-such-model-xyz"].variants).toBeUndefined();
  });

  it("writes no variants for a bare model id without a provider prefix", async () => {
    fsMock.store = null;
    await post({ baseUrl: "http://localhost:20128", models: ["claude-haiku-5-5"] });
    expect(written()["claude-haiku-5-5"].variants).toBeUndefined();
  });

  it("maps the alias to the provider id before resolving levels", async () => {
    fsMock.store = null;
    await post({ baseUrl: "http://localhost:20128", models: ["ocg/claude-haiku-5-5"] });
    const levels = getThinkingLevels("opencode-go", "claude-haiku-5-5");
    expect(Object.keys(written()["ocg/claude-haiku-5-5"].variants)).toEqual(levels);
  });
});
