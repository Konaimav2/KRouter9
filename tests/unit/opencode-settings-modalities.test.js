import { describe, expect, it, vi } from "vitest";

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
vi.mock("@/lib/localDb", () => ({
  getCombos: vi.fn(async () => [
    { name: "deepseek-v4.1-flash", models: ["river/deepseek-ai/DeepSeek-V4.1-Flash-1214", "oc/deepseek-v4.1-flash-free"] },
    { name: "deepseek-outer", models: ["deepseek-v4.1-flash"] },
  ]),
}));

const { POST } = await import("../../src/app/api/cli-tools/opencode-settings/route.js");
const post = (body) => POST({ json: async () => body });
const written = () => JSON.parse(fsMock.store).provider.krouter9.models;

describe("opencode-settings POST modalities and limits", () => {
  it("derives image modality and primary limits for a combo from its backing model", async () => {
    fsMock.store = null;
    const res = await post({ baseUrl: "http://localhost:20128", apiKey: "sk-test", models: ["deepseek-v4.1-flash"] });
    expect(res.status).toBe(200);
    expect(written()["deepseek-v4.1-flash"]).toMatchObject({
      name: "deepseek-v4.1-flash",
      modalities: { input: ["text", "image"], output: ["text"] },
      limit: { context: 1000000, output: 128000 },
    });
  });

  it("resolves nested combos to the same primary backing model", async () => {
    fsMock.store = null;
    await post({ baseUrl: "http://localhost:20128", apiKey: "sk-test", models: ["deepseek-outer"] });
    expect(written()["deepseek-outer"]).toMatchObject({
      modalities: { input: ["text", "image"], output: ["text"] },
      limit: { context: 1000000 },
    });
  });

  it("keeps text-only modalities when the backing model lacks vision", async () => {
    fsMock.store = null;
    await post({ baseUrl: "http://localhost:20128", apiKey: "sk-test", models: ["commandcode/deepseek/deepseek-v4-flash"] });
    expect(written()["commandcode/deepseek/deepseek-v4-flash"]).toMatchObject({
      modalities: { input: ["text"], output: ["text"] },
      limit: { context: 1000000, output: 384000 },
    });
  });
});
