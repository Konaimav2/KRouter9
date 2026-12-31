import { afterAll, beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Handler-level regression: an unlisted bare model must answer 404 with the
// public error body, before any provider is contacted.
let dataDir;
let handleSingleModelChat;

beforeAll(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "kr9-chat-404-"));
  process.env.DATA_DIR = dataDir;
  ({ handleSingleModelChat } = await import("../../src/sse/handlers/chat.js"));
});

afterAll(() => {
  if (dataDir) fs.rmSync(dataDir, { recursive: true, force: true });
});

describe("chat unknown-model guard", () => {
  it("returns 404 model_not_found for a bare unknown model", async () => {
    const res = await handleSingleModelChat(
      { model: "totally-made-up-model", messages: [{ role: "user", content: "hi" }] },
      "totally-made-up-model",
    );

    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.error.code).toBe("model_not_found");
    expect(body.error.message).toContain("totally-made-up-model");
  });

  // Owner requirement: a combo may be named exactly like a model. The bare name
  // must still reach the combo, while the provider-qualified form is a direct
  // route to that model (it fails on credentials here, which proves it did not
  // get swallowed by the combo).
  it("sends a provider-qualified model to the provider, not the same-named combo", async () => {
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
      models: ["logits/deepseek/deepseek-v4.1-flash"],
    });

    const model = "logits/deepseek/deepseek-v4.1-flash";
    const res = await handleSingleModelChat(
      { model, messages: [{ role: "user", content: "hi" }] },
      model,
    );

    const body = await res.json();
    expect(body.error.message).toContain("credentials");
    expect(body.error.message).not.toContain("not found");
  });
});
