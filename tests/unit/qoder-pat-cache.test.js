import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { proxyAwareFetch } from "../../open-sse/utils/proxyFetch.js";
import {
  QODER_PAT_CACHE_MAX_ENTRIES,
  _qoderPatCacheKeysForTests,
  _resetQoderPatCacheForTests,
  resolveQoderCredentials,
} from "../../open-sse/services/qoderModels.js";

vi.mock("../../open-sse/utils/proxyFetch.js", () => ({
  proxyAwareFetch: vi.fn(),
}));

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function stubPatFetch({ expiresIn = 3600, token = "jt-1", refreshToken = "jrt-secret" } = {}) {
  const calls = [];
  proxyAwareFetch.mockImplementation(async (url, init) => {
    calls.push({ url: String(url), init });
    if (String(url).includes("/jobToken/exchange")) {
      const body = { token };
      if (expiresIn !== undefined) body.expires_in = expiresIn;
      if (refreshToken) body.refresh_token = refreshToken;
      return jsonResponse(body);
    }
    if (String(url).includes("/userinfo")) {
      return jsonResponse({ id: "user-1" });
    }
    return jsonResponse({}, 404);
  });
  return calls;
}

const exchangeCalls = (calls) => calls.filter((call) => call.url.includes("/jobToken/exchange"));

beforeEach(() => {
  _resetQoderPatCacheForTests();
  vi.clearAllMocks();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Qoder PAT job-token cache hardening", () => {
  it("hashes PAT cache keys, treats expires_in as seconds and drops refresh_token", async () => {
    const base = 1_700_000_000_000;
    const nowSpy = vi.spyOn(Date, "now").mockReturnValue(base);
    const calls = stubPatFetch({ expiresIn: 3600, token: "jt-abc", refreshToken: "jrt-secret" });
    const credentials = { provider: "qoder", apiKey: "pt-supersecret-pat", providerSpecificData: {} };

    const first = await resolveQoderCredentials(credentials);
    expect(first.accessToken).toBe("jt-abc");
    expect(first.providerSpecificData.userId).toBe("user-1");
    expect(JSON.stringify(first)).not.toContain("jrt-secret");
    expect(first.refreshToken).toBeUndefined();
    expect(exchangeCalls(calls)).toHaveLength(1);
    expect(JSON.parse(exchangeCalls(calls)[0].init.body).personal_token).toBe("pt-supersecret-pat");

    const keys = _qoderPatCacheKeysForTests();
    expect(keys).toHaveLength(1);
    expect(keys[0]).toMatch(/^[a-f0-9]{64}$/);
    expect(keys.join(",")).not.toContain("pt-supersecret-pat");

    // Old bug treated expires_in=3600 as 3.6s; ten minutes later it must still hit cache.
    nowSpy.mockReturnValue(base + 10 * 60 * 1000);
    const second = await resolveQoderCredentials(credentials);
    expect(second.accessToken).toBe("jt-abc");
    expect(exchangeCalls(calls)).toHaveLength(1);
  });

  it("clamps absurd expires_in values to the 24h ceiling", async () => {
    const base = 1_700_000_000_000;
    const nowSpy = vi.spyOn(Date, "now").mockReturnValue(base);
    const calls = stubPatFetch({ expiresIn: 10 ** 12, token: "jt-clamp", refreshToken: "" });
    const credentials = { provider: "qoder", apiKey: "pt-clamp", providerSpecificData: {} };

    await resolveQoderCredentials(credentials);
    nowSpy.mockReturnValue(base + 23 * 60 * 60 * 1000);
    await resolveQoderCredentials(credentials);
    expect(exchangeCalls(calls)).toHaveLength(1);

    nowSpy.mockReturnValue(base + 24 * 60 * 60 * 1000 + 1);
    await resolveQoderCredentials(credentials);
    expect(exchangeCalls(calls)).toHaveLength(2);
  });

  it("bounds the cache and evicts the oldest PAT entries", async () => {
    let exchangeCount = 0;
    proxyAwareFetch.mockImplementation(async (url) => {
      if (String(url).includes("/jobToken/exchange")) {
        exchangeCount += 1;
        return jsonResponse({ token: `jt-${exchangeCount}`, expires_in: 3600 });
      }
      return jsonResponse({ id: "user-1" });
    });

    for (let i = 0; i < QODER_PAT_CACHE_MAX_ENTRIES + 5; i++) {
      await resolveQoderCredentials({ provider: "qoder", apiKey: `pt-${i}`, providerSpecificData: {} });
    }
    expect(_qoderPatCacheKeysForTests()).toHaveLength(QODER_PAT_CACHE_MAX_ENTRIES);
    expect(exchangeCount).toBe(QODER_PAT_CACHE_MAX_ENTRIES + 5);

    await resolveQoderCredentials({ provider: "qoder", apiKey: "pt-0", providerSpecificData: {} });
    expect(exchangeCount).toBe(QODER_PAT_CACHE_MAX_ENTRIES + 6);
    expect(_qoderPatCacheKeysForTests()).toHaveLength(QODER_PAT_CACHE_MAX_ENTRIES);
  });
});
