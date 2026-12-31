import { beforeEach, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => ({
  getSettings: vi.fn(async () => ({ requireApiKey: false })),
  extractApiKey: vi.fn(() => null),
  isValidApiKey: vi.fn(async () => true),
}));

vi.mock("open-sse/index.js", () => ({}));
vi.mock("@/lib/localDb", () => ({
  getCachedSettings: vi.fn(async () => ({})),
  getCombos: vi.fn(async () => null),
  getApiKeyByKey: vi.fn(async () => null),
  getSettings: hoisted.getSettings,
  getModelAliases: vi.fn(async () => ({})),
  getProviderNodes: vi.fn(async () => []),
  getComboByName: vi.fn(async () => null),
}));
vi.mock("@/sse/services/auth.js", () => ({
  getProviderCredentials: vi.fn(),
  markAccountUnavailable: vi.fn(),
  clearAccountError: vi.fn(),
  extractApiKey: hoisted.extractApiKey,
  isValidApiKey: hoisted.isValidApiKey,
}));
vi.mock("@/sse/services/model.js", () => ({ getModelInfo: vi.fn(), getComboModels: vi.fn(async () => null) }));
vi.mock("@/sse/services/tokenRefresh.js", () => ({
  checkAndRefreshToken: vi.fn(async (p, c) => c), updateProviderCredentials: vi.fn(async () => {}),
}));
vi.mock("@/sse/services/antigravityQuota.js", () => ({
  handleAntigravityQuotaError: vi.fn(async () => null), clearAntigravityStrikes: vi.fn(),
}));
vi.mock("@/sse/utils/logger.js", () => ({
  debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn(), errorLine: vi.fn(), request: vi.fn(), maskKey: (s) => String(s).slice(0, 4),
}));
vi.mock("open-sse/handlers/chatCore.js", () => ({ handleChatCore: vi.fn() }));
vi.mock("open-sse/handlers/chatCore/requestDetail.js", () => ({ saveRequestError: vi.fn() }));
vi.mock("open-sse/services/combo.js", () => ({
  handleComboChat: vi.fn(), handleFusionChat: vi.fn(),
  detectRequiredCapabilities: vi.fn(() => new Set()),
  partitionComboMembers: vi.fn(async (models) => ({ safe: models, self: [] })),
}));
vi.mock("open-sse/services/capacityAdapter.js", () => ({
  augmentModelsWithCapacityAdapter: vi.fn((m) => m), withCapacityAdapterStripping: vi.fn((fn) => fn),
  getActiveAdapterStrategy: vi.fn(() => "fallback"),
}));
vi.mock("open-sse/services/responseCache.js", () => ({
  buildCacheKey: vi.fn(async () => null), isCacheableRequest: vi.fn(() => false),
  isCacheEntryLive: vi.fn(() => false), DEFAULT_RESPONSE_CACHE_TTL_MS: 30000,
}));
vi.mock("@/lib/db/repos/responseCacheRepo.js", () => ({
  getResponseCacheEntry: vi.fn(async () => null), setResponseCacheEntry: vi.fn(async () => {}),
}));
vi.mock("open-sse/services/projectId.js", () => ({ getProjectIdForConnection: vi.fn(async () => null) }));
vi.mock("open-sse/utils/bypassHandler.js", () => ({ handleBypassRequest: vi.fn(() => null) }));
vi.mock("open-sse/providers/opencodeFreeStatus.js", () => ({ getOpencodeRetirement: vi.fn(() => null) }));
vi.mock("open-sse/translator/formats.js", () => ({ detectFormatByEndpoint: vi.fn(() => "openai") }));
vi.mock("@/lib/headroom/detect", () => ({ DEFAULT_HEADROOM_URL: "http://headroom.invalid" }));
vi.mock("@/lib/pxpipe/loader.js", () => ({ getTransform: vi.fn(async () => null) }));
vi.mock("@/lib/pxpipe/events.js", () => ({ appendPxpipeEvent: vi.fn() }));
vi.mock("open-sse/handlers/embeddingsCore.js", () => ({ handleEmbeddingsCore: vi.fn() }));
vi.mock("@/lib/usageDb.js", () => ({
  appendRequestLog: vi.fn(async () => {}),
  saveRequestDetail: vi.fn(async () => {}),
  saveRequestUsage: vi.fn(async () => {}),
  trackPendingRequest: vi.fn(),
}));

const { MAX_BODY_BYTES } = await import("../../src/lib/bodyLimit.js");
const { readTextBodyWithLimit } = await import("../../src/lib/bodyReader.js");
const { handleChat } = await import("@/sse/handlers/chat.js");
const { handleEmbeddings } = await import("@/sse/handlers/embeddings.js");

beforeEach(() => {
  vi.clearAllMocks();
  hoisted.getSettings.mockResolvedValue({ requireApiKey: false });
  hoisted.extractApiKey.mockReturnValue(null);
  hoisted.isValidApiKey.mockResolvedValue(true);
});

describe("E05 request body limit before buffering / auth before parse", () => {
  it("handleChat rejects an over-limit Content-Length before reading the body", async () => {
    const text = vi.fn(async () => "a".repeat(30_000_000));
    const request = {
      url: "http://localhost:20128/v1/chat/completions",
      headers: new Headers({ "content-length": "30000000", "content-type": "application/json" }),
      text,
    };
    const res = await handleChat(request);
    expect(res.status).toBe(413);
    expect(text).not.toHaveBeenCalled();
  });

  it("handleChat rejects an oversized chunked body via the bounded reader and cancels the stream", async () => {
    let cancelled = false;
    const big = new Uint8Array(MAX_BODY_BYTES + 1);
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(big);
      },
      cancel() { cancelled = true; },
    });
    const request = {
      url: "http://localhost:20128/v1/chat/completions",
      headers: new Headers({ "content-type": "application/json" }),
      body: stream,
    };
    const res = await handleChat(request);
    expect(res.status).toBe(413);
    expect(cancelled).toBe(true);
  });

  it("bounded reader cancels a chunked stream as soon as the byte cap is crossed", async () => {
    let cancelled = false;
    let reads = 0;
    const stream = new ReadableStream({
      pull(controller) {
        reads += 1;
        controller.enqueue(new TextEncoder().encode(reads === 1 ? "abc" : "defgh"));
      },
      cancel() { cancelled = true; },
    });
    const request = {
      headers: new Headers({ "content-type": "application/json" }),
      body: stream,
    };
    const result = await readTextBodyWithLimit(request, 4);
    expect(result).toMatchObject({ ok: false, status: 413 });
    expect(cancelled).toBe(true);
  });

  it("non-chat handler rejects an over-limit Content-Length before auth/body parse", async () => {
    const text = vi.fn(async () => "x");
    const request = {
      url: "http://localhost/v1/embeddings",
      headers: new Headers({ "content-length": "30000000", "content-type": "application/json" }),
      text,
    };
    const res = await handleEmbeddings(request);
    expect(res.status).toBe(413);
    expect(text).not.toHaveBeenCalled();
    expect(hoisted.getSettings).not.toHaveBeenCalled();
  });

  it("non-chat handler enforces API-key auth before reading/parsing the body", async () => {
    hoisted.getSettings.mockResolvedValue({ requireApiKey: true });
    hoisted.extractApiKey.mockReturnValue(null);
    const text = vi.fn(async () => JSON.stringify({ model: "openai/x", input: "hello" }));
    const request = {
      url: "http://localhost/v1/embeddings",
      headers: new Headers({ "content-type": "application/json" }),
      text,
    };
    const res = await handleEmbeddings(request);
    expect(res.status).toBe(401);
    expect(text).not.toHaveBeenCalled();
  });
});
