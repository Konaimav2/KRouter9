import { afterAll, beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Decision-layer regression for the "unknown model was forwarded to a different
// provider" bug. Exercises the real src resolver (no mocks) against a throwaway
// DATA_DIR so combos/aliases/nodes are empty.
let dataDir;
let getModelInfo;
let getComboModels;

beforeAll(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "kr9-model-404-"));
  process.env.DATA_DIR = dataDir;
  ({ getModelInfo, getComboModels } = await import("../../src/sse/services/model.js"));
});

afterAll(() => {
  if (dataDir) fs.rmSync(dataDir, { recursive: true, force: true });
});

describe("unknown model resolution", () => {
  it("flags a bare name that no provider lists instead of guessing a provider", async () => {
    const info = await getModelInfo("totally-made-up-model");

    expect(info.unknownModel).toBe(true);
    expect(info.provider).toBeNull();
  });

  it("flags deepseek-* names that the inferred provider does not list", async () => {
    const info = await getModelInfo("deepseek-v4.1-flash");

    expect(info.unknownModel).toBe(true);
    expect(info.provider).toBeNull();
  });

  it("keeps a bare name that the inferred provider does list", async () => {
    const info = await getModelInfo("gpt-4o-mini");

    expect(info.provider).toBe("openai");
    expect(info.unknownModel).toBeUndefined();
  });

  it("flags an unknown provider head", async () => {
    const info = await getModelInfo("notaprovider/some-model");

    expect(info.unknownProvider).toBe(true);
    expect(info.provider).toBeNull();
  });

  it("keeps an explicit route to a real provider even when unlisted", async () => {
    const info = await getModelInfo("deepseek/deepseek-v4.1-flash");

    expect(info.provider).toBe("deepseek");
    expect(info.unknownProvider).toBeUndefined();
  });

  it("keeps an explicit provider route untouched", async () => {
    const info = await getModelInfo("openai/some-unlisted-passthrough");

    expect(info.provider).toBe("openai");
    expect(info.model).toBe("some-unlisted-passthrough");
    expect(info.unknownModel).toBeUndefined();
    expect(info.unknownProvider).toBeUndefined();
  });
});

// A combo may be named exactly like a real model (owner requirement: call
// `deepseek-v4.1-flash` and get the combo). The bare name must keep resolving to
// the combo, while `logits/deepseek/deepseek-v4.1-flash` is an explicit route.
describe("combo named like a model", () => {
  beforeAll(async () => {
    const { createProviderNode, createCombo } = await import("@/models");
    await createProviderNode({
      id: "openai-compatible-chat-test-logits",
      type: "openai-compatible",
      prefix: "logits",
      apiType: "chat",
      baseUrl: "https://api.logits.com/v1",
      name: "Logits",
    });
    await createCombo({
      name: "deepseek-v4.1-flash",
      models: ["logits/deepseek/deepseek-v4.1-flash", "other/deepseek-v4.1-flash"],
    });
  });

  it("resolves the bare name as the combo", async () => {
    const models = await getComboModels("deepseek-v4.1-flash");

    expect(models).toEqual(["logits/deepseek/deepseek-v4.1-flash", "other/deepseek-v4.1-flash"]);
  });

  it("treats a provider-qualified string as a direct route, not the combo", async () => {
    expect(await getComboModels("logits/deepseek/deepseek-v4.1-flash")).toBeNull();
  });

  it("still resolves an unknown client slug by its tail", async () => {
    const models = await getComboModels("zzz/deepseek-v4.1-flash");

    expect(models).toEqual(["logits/deepseek/deepseek-v4.1-flash", "other/deepseek-v4.1-flash"]);
  });
});
