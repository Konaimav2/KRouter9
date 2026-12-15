import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";

const refreshCredentials = vi.fn();

vi.mock("../../open-sse/executors/index.js", () => ({
  getExecutor: vi.fn(() => ({ refreshCredentials })),
  hasSpecializedExecutor: vi.fn(() => false),
}));
vi.mock("../../open-sse/services/tokenRefresh.js", () => ({
  refreshWithRetry: vi.fn(async (fn) => fn()),
}));
vi.mock("../../open-sse/utils/proxyFetch.js", () => ({ default: vi.fn() }));

const { handleEmbeddingsCore } = await import("../../open-sse/handlers/embeddingsCore.js");
const { handleImageGenerationCore } = await import("../../open-sse/handlers/imageGenerationCore.js");
const { buildTimeoutSignal } = await import("../../open-sse/utils/fetchTimeout.js");

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const EMBED_OK = {
  object: "list",
  data: [{ object: "embedding", index: 0, embedding: [0.1, 0.2] }],
  model: "text-embedding-ada-002",
  usage: { prompt_tokens: 2, total_tokens: 2 },
};

describe("fetch timeouts and signal propagation (E14)", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
    refreshCredentials.mockReset();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("embeddings retry fetch after token refresh carries a timeout signal", async () => {
    refreshCredentials.mockResolvedValue({ apiKey: "fresh-key" });
    vi.mocked(fetch)
      .mockResolvedValueOnce(jsonResponse({ error: { message: "expired" } }, 401))
      .mockResolvedValueOnce(jsonResponse(EMBED_OK));

    const res = await handleEmbeddingsCore({
      body: { model: "text-embedding-ada-002", input: "hello" },
      modelInfo: { provider: "openai", model: "text-embedding-ada-002" },
      credentials: { apiKey: "old-key" },
      log: null,
    });

    expect(res.success).toBe(true);
    const calls = vi.mocked(fetch).mock.calls;
    expect(calls).toHaveLength(2);
    expect(calls[0][1].signal).toBeInstanceOf(AbortSignal);
    expect(calls[1][1].signal).toBeInstanceOf(AbortSignal);
  });

  it("embeddings propagates an external abort signal into provider fetches", async () => {
    const controller = new AbortController();
    let capturedSignal = null;
    vi.mocked(fetch).mockImplementationOnce(async (_url, init) => {
      capturedSignal = init.signal;
      return jsonResponse(EMBED_OK);
    });

    await handleEmbeddingsCore({
      body: { model: "text-embedding-ada-002", input: "hello" },
      modelInfo: { provider: "openai", model: "text-embedding-ada-002" },
      credentials: { apiKey: "key" },
      log: null,
      signal: controller.signal,
    });

    expect(capturedSignal).toBeInstanceOf(AbortSignal);
    controller.abort();
    expect(capturedSignal.aborted).toBe(true);
  });

  it("image generation provider fetch carries a timeout signal and propagates external abort", async () => {
    const controller = new AbortController();
    let capturedSignal = null;
    vi.mocked(fetch).mockImplementationOnce(async (_url, init) => {
      capturedSignal = init.signal;
      return jsonResponse({
        created: 1,
        data: [{ url: "https://example.com/image.png" }],
      });
    });

    const result = await handleImageGenerationCore({
      body: { prompt: "cat" },
      modelInfo: { provider: "openai", model: "dall-e-3" },
      credentials: { apiKey: "key" },
      log: null,
      signal: controller.signal,
    });

    expect(result.success).toBe(true);
    expect(capturedSignal).toBeInstanceOf(AbortSignal);
    controller.abort();
    expect(capturedSignal.aborted).toBe(true);
  });

  it("buildTimeoutSignal aborts after its timeout and follows a parent signal", async () => {
    const timed = buildTimeoutSignal(5);
    expect(timed).toBeInstanceOf(AbortSignal);
    await new Promise((r) => setTimeout(r, 25));
    expect(timed.aborted).toBe(true);

    const controller = new AbortController();
    const combined = buildTimeoutSignal(60_000, controller.signal);
    controller.abort();
    expect(combined.aborted).toBe(true);
  });
});
