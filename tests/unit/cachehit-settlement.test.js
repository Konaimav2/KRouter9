import { describe, expect, it, vi } from "vitest";

// E02 regression: a live response-cache hit must pass apiKey to saveRequestUsage
// so usageRepo consumes the prepaid reservation.
const saveRequestUsage = vi.hoisted(() => vi.fn(async () => {}));
const reserveBudget = vi.hoisted(() => vi.fn(async () => ({ ok: true, reservation: { reserveCost: 0.01, reserveTokens: 4096 } })));

vi.mock("open-sse/index.js", () => ({}));
vi.mock("@/lib/usageDb.js", () => ({
  saveRequestUsage,
  appendRequestLog: vi.fn(async () => {}),
  saveRequestDetail: vi.fn(async () => {}),
  trackPendingRequest: vi.fn(),
}));
vi.mock("@/lib/localDb", () => ({
  getCachedSettings: vi.fn(async () => ({
    requireApiKey: false, responseCacheEnabled: true, responseCacheTtlMs: 60000, guardrailsEnabled: false,
  })),
  getCombos: vi.fn(async () => null),
  getApiKeyByKey: vi.fn(async () => ({ id: "key-1", key: "test-key", isActive: true, creditLimit: 10, quotaLimit: 100000 })),
}));
vi.mock("@/sse/services/auth.js", () => ({
  getProviderCredentials: vi.fn(),
  markAccountUnavailable: vi.fn(),
  clearAccountError: vi.fn(async () => {}),
  extractApiKey: vi.fn(() => "test-key"),
  isValidApiKey: vi.fn(async () => true),
}));
vi.mock("@/sse/services/model.js", () => ({
  getModelInfo: vi.fn(async () => ({ provider: "ag", model: "claude-sonnet-4-6" })),
  getComboModels: vi.fn(async () => null),
}));
vi.mock("@/sse/services/tokenRefresh.js", () => ({
  checkAndRefreshToken: vi.fn(async (p, c) => c), updateProviderCredentials: vi.fn(async () => {}),
}));
vi.mock("@/sse/services/antigravityQuota.js", () => ({
  handleAntigravityQuotaError: vi.fn(async () => null), clearAntigravityStrikes: vi.fn(),
}));
vi.mock("@/sse/utils/logger.js", () => ({
  debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn(), errorLine: vi.fn(), maskKey: (s) => String(s).slice(0, 4),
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
vi.mock("@/lib/db/repos/responseCacheRepo.js", () => ({
  getResponseCacheEntry: vi.fn(async () => ({
    expiresAt: Date.now() + 60_000,
    status: 200,
    bodyText: JSON.stringify({ id: "chatcmpl-cached", choices: [] }),
    contentType: "application/json",
  })),
  setResponseCacheEntry: vi.fn(async () => {}),
}));
vi.mock("open-sse/services/projectId.js", () => ({ getProjectIdForConnection: vi.fn(async () => null) }));
vi.mock("open-sse/utils/bypassHandler.js", () => ({ handleBypassRequest: vi.fn(() => null) }));
vi.mock("open-sse/providers/opencodeFreeStatus.js", () => ({ getOpencodeRetirement: vi.fn(() => null) }));
vi.mock("open-sse/translator/formats.js", () => ({ detectFormatByEndpoint: vi.fn(() => "openai") }));
vi.mock("@/lib/headroom/detect", () => ({ DEFAULT_HEADROOM_URL: "http://headroom.invalid" }));
vi.mock("@/lib/pxpipe/loader.js", () => ({ getTransform: vi.fn(async () => null) }));
vi.mock("@/lib/pxpipe/events.js", () => ({ appendPxpipeEvent: vi.fn() }));
vi.mock("@/lib/bodyLimit.js", () => ({ checkBodyLimit: vi.fn(() => ({ ok: true })), MAX_BODY_BYTES: 25_000_000 }));
vi.mock("@/lib/rateLimit.js", () => ({
  checkRateLimit: vi.fn(() => ({ ok: true })), checkTpmLimit: vi.fn(() => ({ ok: true })),
}));
vi.mock("@/lib/apiKeyPolicy.js", () => ({ isModelAllowedForKey: vi.fn(() => true) }));
vi.mock("@/lib/budget.js", () => ({ reserveBudget }));

const { handleChat } = await import("@/sse/handlers/chat.js");
const { saveRequestError } = await import("open-sse/handlers/chatCore/requestDetail.js");

describe("E02: response-cache hit settles the prepaid reservation", () => {
  it("passes the apiKey to saveRequestUsage so usageRepo can consume the reservation", async () => {
    const payload = JSON.stringify({ model: "ag/claude-sonnet-4-6", stream: false, messages: [{ role: "user", content: "hi" }] });
    const request = {
      url: "http://localhost:20128/v1/chat/completions",
      headers: new Headers({ "content-type": "application/json", authorization: "Bearer test-key" }),
      text: async () => payload,
    };
    const res = await handleChat(request);
    expect(res.status).toBe(200);
    expect(reserveBudget).toHaveBeenCalledTimes(1);
    expect(saveRequestUsage).toHaveBeenCalledTimes(1);
    expect(saveRequestUsage.mock.calls[0][0].apiKey).toBe("test-key");
  });

  it("records an early terminal error with apiKey so the reservation is released", async () => {
    const modelMod = await import("@/sse/services/model.js");
    modelMod.getModelInfo.mockResolvedValueOnce({ provider: null, model: "unknown-x", unknownModel: true });
    const payload = JSON.stringify({ model: "unknown-x", stream: false, messages: [{ role: "user", content: "hi" }] });
    const request = {
      url: "http://localhost:20128/v1/chat/completions",
      headers: new Headers({ "content-type": "application/json", authorization: "Bearer test-key" }),
      text: async () => payload,
    };
    const res = await handleChat(request);
    expect(res.status).toBe(404);
    expect(saveRequestError).toHaveBeenCalledWith(expect.objectContaining({
      status: 404,
      apiKey: "test-key",
    }));
  });
});
