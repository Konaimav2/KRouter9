// M3: model-test route validates the model identifier and kind, and the ping
// helper rejects malformed model specs before touching the internal API.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getApiKeys: vi.fn(),
  getProviderNodes: vi.fn(),
  getComboByName: vi.fn(),
  getModelAliases: vi.fn(),
  getConsistentMachineId: vi.fn(),
}));

vi.mock("@/lib/localDb", () => ({
  getApiKeys: mocks.getApiKeys,
  getProviderNodes: mocks.getProviderNodes,
  getComboByName: mocks.getComboByName,
  getModelAliases: mocks.getModelAliases,
}));

vi.mock("@/shared/utils/machineId", () => ({
  getConsistentMachineId: mocks.getConsistentMachineId,
}));

vi.mock("next/server", () => ({
  NextResponse: {
    json(body, init = {}) {
      return new Response(JSON.stringify(body), {
        status: init.status || 200,
        headers: { "Content-Type": "application/json" },
      });
    },
  },
}));

const originalFetch = global.fetch;

function req(body) {
  return new Request("http://localhost/api/models/test", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

describe("model test route validation (M3)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getApiKeys.mockResolvedValue([{ key: "sk-internal", isActive: true }]);
    mocks.getProviderNodes.mockResolvedValue([{ id: "node-1", prefix: "custom" }]);
    mocks.getComboByName.mockResolvedValue(null);
    mocks.getModelAliases.mockResolvedValue({});
    mocks.getConsistentMachineId.mockResolvedValue("cli-token");
    global.fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      choices: [{ message: { role: "assistant", content: "hi" } }],
    }), { status: 200, headers: { "Content-Type": "application/json" } }));
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("rejects non-string / missing models with 400 and no internal call", async () => {
    const { POST } = await import("../../src/app/api/models/test/route.js");
    for (const body of [{}, { model: 123 }, { model: null }, { model: ["openai/gpt-4o"] }]) {
      const res = await POST(req(body));
      expect(res.status).toBe(400);
    }
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("rejects invalid JSON / non-object body", async () => {
    const { POST } = await import("../../src/app/api/models/test/route.js");
    const badJson = await POST(req("{not-json"));
    expect(badJson.status).toBe(400);
    const arrayBody = await POST(req([1, 2]));
    expect(arrayBody.status).toBe(400);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("rejects overlong, whitespace, control-char, and injection-shaped model specs", async () => {
    const { POST } = await import("../../src/app/api/models/test/route.js");
    for (const model of [
      "a".repeat(300),
      " openai/gpt-4o",
      "openai/gpt-4o ",
      "openai/gpt 4o",
      "openai/gpt-4o\r\nX-Injected: 1",
      "http://evil.example/model",
      "openai/",
      "zzz-model-without-known-provider",
    ]) {
      const res = await POST(req({ model }));
      expect(res.status).toBe(400);
    }
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("rejects unknown provider prefixes and unknown bare names when catalog lookups are available", async () => {
    const { POST } = await import("../../src/app/api/models/test/route.js");
    const unknownProvider = await POST(req({ model: "zzz/model" }));
    expect(unknownProvider.status).toBe(400);

    const unknownBare = await POST(req({ model: "not-a-combo" }));
    expect(unknownBare.status).toBe(400);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("rejects unsupported kind values", async () => {
    const { POST } = await import("../../src/app/api/models/test/route.js");
    const res = await POST(req({ model: "openai/gpt-4o", kind: "weird" }));
    expect(res.status).toBe(400);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("accepts built-in provider model, configured node prefix, and configured combo", async () => {
    const { POST } = await import("../../src/app/api/models/test/route.js");
    for (const model of ["hf/black-forest-labs/FLUX.1-schnell", "custom/my-model"]) {
      const res = await POST(req({ model, kind: "image" }));
      expect(res.status).toBe(200);
    }
    mocks.getComboByName.mockResolvedValue({ name: "my-combo" });
    const comboRes = await POST(req({ model: "my-combo" }));
    expect(comboRes.status).toBe(200);
  });

  it("pingModelByKind refuses invalid model specs before fetching", async () => {
    const { pingModelByKind } = await import("../../src/app/api/models/test/ping.js");
    const result = await pingModelByKind("../etc/passwd", "llm", "http://127.0.0.1:20127");
    expect(result.ok).toBe(false);
    expect(result.status).toBe(400);
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
