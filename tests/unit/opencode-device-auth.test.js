import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => ({
  rows: [],
  seq: 0,
  getProviderConnections: vi.fn(async (filter = {}) => {
    return store.rows.filter((row) => {
      if (filter.provider && row.provider !== filter.provider) return false;
      if (filter.isActive !== undefined && Boolean(row.isActive) !== Boolean(filter.isActive)) return false;
      return true;
    });
  }),
  getProviderConnectionById: vi.fn(async (id) => store.rows.find((row) => row.id === id) || null),
  createProviderConnection: vi.fn(async (data) => {
    const now = new Date().toISOString();
    const row = {
      id: data.id || `uuid-${++store.seq}`,
      provider: data.provider,
      authType: data.authType || "oauth",
      name: data.name || null,
      email: data.email || null,
      isActive: data.isActive !== false,
      createdAt: now,
      updatedAt: now,
      ...data,
    };
    store.rows.push(row);
    return row;
  }),
  updateProviderConnection: vi.fn(async (id, patch) => {
    const row = store.rows.find((item) => item.id === id);
    if (!row) return null;
    Object.assign(row, patch, { updatedAt: new Date().toISOString() });
    return row;
  }),
}));

vi.mock("@/lib/localDb", () => ({
  getProviderConnections: store.getProviderConnections,
  getProviderConnectionById: store.getProviderConnectionById,
  createProviderConnection: store.createProviderConnection,
  updateProviderConnection: store.updateProviderConnection,
}));

vi.mock("../../open-sse/utils/proxyFetch.js", () => ({
  proxyAwareFetch: (url, options) => globalThis.fetch(url, options),
}));

import { _resetLoginSessions } from "../../src/lib/oauth/loginSessionStore.js";
import { connectOpenCodeDevice, fetchOpenCodeIdentityAndOrg } from "../../src/lib/oauth/opencodeDevice.js";
import { GET as deviceGET } from "../../src/app/api/oauth/opencode/device/route.js";
import { GET as deviceCodeGET } from "../../src/app/api/oauth/opencode/device-code/route.js";
import { GET as pollGET, POST as pollPOST } from "../../src/app/api/oauth/opencode/poll/route.js";

const DEVICE_URL = "https://opencode.ai/console/auth/device/code";
const TOKEN_URL = "https://opencode.ai/console/auth/device/token";

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function deviceResponse(overrides = {}) {
  return {
    device_code: "dev-123",
    user_code: "USER-CODE",
    verification_uri_complete: "https://opencode.ai/console/device?user_code=USER-CODE",
    expires_in: 600,
    interval: 5,
    ...overrides,
  };
}

function stubDeviceFetch(handler) {
  const fetcher = vi.fn(handler);
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}

beforeEach(() => {
  store.rows.length = 0;
  store.seq = 0;
  _resetLoginSessions();
  vi.clearAllMocks();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("GET /api/oauth/opencode/device", () => {
  it("requests a device code and returns the OpenCode Console response shape", async () => {
    const fetcher = stubDeviceFetch(async () => json(deviceResponse()));

    const response = await deviceGET(new Request("http://localhost/api/oauth/opencode/device"));
    expect(response.status).toBe(200);
    const body = await response.json();

    expect(body).toMatchObject({
      authorize_url: "https://opencode.ai/console/device?user_code=USER-CODE",
      user_code: "USER-CODE",
      expires_in: 600,
      interval: 5,
    });
    expect(body.state).toMatch(/^opencode_[0-9a-f]{32}$/);
    expect(body.device_code).toBeUndefined();

    expect(fetcher).toHaveBeenCalledTimes(1);
    const [url, options] = fetcher.mock.calls[0];
    expect(url).toBe(DEVICE_URL);
    expect(options.method).toBe("POST");
    expect(JSON.parse(options.body)).toEqual({ client_id: "opencode-cli" });
    expect(options.headers["Content-Type"]).toBe("application/json");
  });

  it("prefixes a relative verification URI and falls back when missing", async () => {
    stubDeviceFetch(async () => json(deviceResponse({
      verification_uri_complete: "/console/device?user_code=USER-CODE",
    })));
    const relative = await (await deviceGET(new Request("http://localhost/api/oauth/opencode/device"))).json();
    expect(relative.authorize_url).toBe("https://opencode.ai/console/device?user_code=USER-CODE");

    _resetLoginSessions();
    stubDeviceFetch(async () => json({
      device_code: "dev-2",
      user_code: "UC2",
    }));
    const fallback = await (await deviceGET(new Request("http://localhost/api/oauth/opencode/device"))).json();
    expect(fallback.authorize_url).toBe("https://opencode.ai/console/device?user_code=UC2&client_id=opencode-cli");
    expect(fallback.expires_in).toBe(600);
    expect(fallback.interval).toBe(5);
  });

  it("surfaces upstream failures with the upstream status message", async () => {
    stubDeviceFetch(async () => json({ error: "boom" }, 503));
    const failed = await deviceGET(new Request("http://localhost/api/oauth/opencode/device"));
    expect(failed.status).toBe(400);
    expect((await failed.json()).error).toBe("OpenCode device authorization failed (503)");

    stubDeviceFetch(async () => { throw new Error("network down"); });
    const transport = await deviceGET(new Request("http://localhost/api/oauth/opencode/device"));
    expect(transport.status).toBe(500);
    expect((await transport.json()).error).toBe("OpenCode device authorization failed: network down");
  });

  it("rejects a success response missing the device or user code", async () => {
    stubDeviceFetch(async () => json({ device_code: "dev-only" }));
    const response = await deviceGET(new Request("http://localhost/api/oauth/opencode/device"));
    expect(response.status).toBe(400);
    expect((await response.json()).error).toBe("OpenCode device authorization failed (200)");
  });
});

describe("GET/POST /api/oauth/opencode/poll", () => {
  async function startDevice() {
    stubDeviceFetch(async () => json(deviceResponse()));
    const response = await deviceGET(new Request("http://localhost/api/oauth/opencode/device"));
    return (await response.json()).state;
  }

  function stubPollFetch({ token, user, orgs }) {
    return stubDeviceFetch(async (url) => {
      if (url === TOKEN_URL) return token();
      if (url === "https://opencode.ai/console/api/user") return user();
      if (url === "https://opencode.ai/console/api/orgs") return orgs();
      return json({}, 404);
    });
  }

  it("keeps the session pending while authorization_pending comes back", async () => {
    const state = await startDevice();
    const fetcher = stubPollFetch({
      token: () => json({ error: "authorization_pending" }, 400),
      user: () => json({}, 404),
      orgs: () => json([], 404),
    });

    const response = await pollGET(new Request(`http://localhost/api/oauth/opencode/poll?state=${state}`));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "pending" });
    const tokenCall = fetcher.mock.calls.find(([url]) => url === TOKEN_URL);
    expect(JSON.parse(tokenCall[1].body)).toEqual({
      client_id: "opencode-cli",
      grant_type: "urn:ietf:params:oauth:grant-type:device_code",
      device_code: "dev-123",
    });

    // Still claimable on the next poll.
    const again = await pollGET(new Request(`http://localhost/api/oauth/opencode/poll?state=${state}`));
    expect(await again.json()).toEqual({ status: "pending" });
  });

  it("stores the connection with identity and org metadata on success", async () => {
    const state = await startDevice();
    stubPollFetch({
      token: () => json({ access_token: "st_new", refresh_token: "rt_new", expires_in: 3600 }),
      user: () => json({ email: "user@example.com" }),
      orgs: () => json([{ id: "org_1", name: "Team Org" }]),
    });

    const response = await pollGET(new Request(`http://localhost/api/oauth/opencode/poll?state=${state}`));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.status).toBe("ok");
    expect(body.provider).toMatchObject({
      provider_id: "opencode",
      name: "Team Org",
      category: "oauth",
      protocol: "openai",
      enabled: true,
    });
    expect(body.provider.id).toMatch(/^opencode_\d{4}_[0-9a-f]{8}$/);

    expect(store.createProviderConnection).toHaveBeenCalledTimes(1);
    expect(store.createProviderConnection.mock.calls[0][0]).toMatchObject({
      id: body.provider.id,
      provider: "opencode",
      authType: "oauth",
      name: "Team Org",
      accessToken: "st_new",
      refreshToken: "rt_new",
      email: "user@example.com",
      providerSpecificData: {
        authMethod: "device",
        orgId: "org_1",
        orgName: "Team Org",
        email: "user@example.com",
      },
    });
    expect(Date.parse(store.createProviderConnection.mock.calls[0][0].expiresAt)).toBeGreaterThan(Date.now());

    // Consumed: the second poll cannot claim the state again.
    const second = await pollGET(new Request(`http://localhost/api/oauth/opencode/poll?state=${state}`));
    expect(second.status).toBe(400);
    expect((await second.json()).error).toBe("Session expired or not found");
    expect(store.createProviderConnection).toHaveBeenCalledTimes(1);
  });

  it("accepts the state in a POST body and tolerates failed identity lookups", async () => {
    const state = await startDevice();
    stubPollFetch({
      token: () => json({ access_token: "st_ok" }),
      user: () => json({}, 500),
      orgs: () => json({}, 500),
    });

    const response = await pollPOST(new Request("http://localhost/api/oauth/opencode/poll", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ state }),
    }));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.status).toBe("ok");
    expect(body.provider.name).toBe("OpenCode Account");
    expect(store.createProviderConnection.mock.calls[0][0].name).toBe("OpenCode Account");
  });

  it("rejects missing state, expired state, and non-pending token errors", async () => {
    const missing = await pollGET(new Request("http://localhost/api/oauth/opencode/poll"));
    expect(missing.status).toBe(400);
    expect((await missing.json()).error).toBe("Missing state parameter");

    const unknown = await pollGET(new Request("http://localhost/api/oauth/opencode/poll?state=opencode_nope"));
    expect(unknown.status).toBe(400);
    expect((await unknown.json()).error).toBe("Session expired or not found");

    const state = await startDevice();
    stubPollFetch({
      token: () => json({ error: "access_denied" }, 400),
      user: () => json({}, 404),
      orgs: () => json([], 404),
    });
    const denied = await pollGET(new Request(`http://localhost/api/oauth/opencode/poll?state=${state}`));
    expect(denied.status).toBe(400);
    expect((await denied.json()).error).toBe("OpenCode device token poll failed (400)");
  });

  it("rejects a success token response without an access token", async () => {
    const state = await startDevice();
    stubPollFetch({
      token: () => json({ refresh_token: "rt" }),
      user: () => json({}, 404),
      orgs: () => json([], 404),
    });
    const response = await pollGET(new Request(`http://localhost/api/oauth/opencode/poll?state=${state}`));
    expect(response.status).toBe(400);
    expect((await response.json()).error).toBe("Invalid OpenCode token response");
  });

  it("generates distinct connection ids for sign-ins in the same instant", async () => {
    const now = 1_700_000_123_456;
    const fetchImpl = vi.fn(async (url) => {
      if (url === TOKEN_URL) return json({ access_token: "st_same", refresh_token: "rt_same", expires_in: 3600 });
      if (url === "https://opencode.ai/console/api/user") return json({ email: "same@example.com" });
      if (url === "https://opencode.ai/console/api/orgs") return json([]);
      return json({}, 404);
    });

    const first = await connectOpenCodeDevice("dev-1", { fetchImpl, now });
    const second = await connectOpenCodeDevice("dev-2", { fetchImpl, now });
    expect(first.pending).toBe(false);
    expect(second.pending).toBe(false);
    expect(first.provider.id).toMatch(/^opencode_3456_[0-9a-f]{8}$/);
    expect(second.provider.id).toMatch(/^opencode_3456_[0-9a-f]{8}$/);
    expect(first.provider.id).not.toBe(second.provider.id);
    expect(store.rows).toHaveLength(2);
  });

  it("returns the OAuthModal-compatible shape for the deviceCode poll variant", async () => {
    stubDeviceFetch(async () => json(deviceResponse()));
    const startResponse = await deviceCodeGET(new Request("http://localhost/api/oauth/opencode/device-code"));
    const start = await startResponse.json();
    expect(start).toMatchObject({
      device_code: start.state,
      verification_uri_complete: start.authorize_url,
      user_code: "USER-CODE",
      interval: 5,
      expires_in: 600,
    });

    stubPollFetch({
      token: () => json({ error: "authorization_pending" }, 400),
      user: () => json({}, 404),
      orgs: () => json([], 404),
    });
    const pending = await pollPOST(new Request("http://localhost/api/oauth/opencode/poll", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ deviceCode: start.device_code }),
    }));
    expect(await pending.json()).toMatchObject({
      success: false,
      pending: true,
      error: "authorization_pending",
    });

    stubPollFetch({
      token: () => json({ access_token: "st_modal", refresh_token: "rt_modal", expires_in: 3600 }),
      user: () => json({ email: "modal@example.com" }),
      orgs: () => json([{ id: "org_modal", name: "Modal Org" }]),
    });
    const success = await pollPOST(new Request("http://localhost/api/oauth/opencode/poll", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ deviceCode: start.device_code }),
    }));
    expect(await success.json()).toMatchObject({
      success: true,
      connection: { provider: "opencode" },
    });
  });
});

describe("OpenCode identity lookups — timeout/cancel", () => {
  it("passes an AbortSignal to both identity requests", async () => {
    const signals = [];
    const fetchImpl = vi.fn(async (url, options) => {
      signals.push({ url, signal: options?.signal });
      if (url.endsWith("/api/user")) return json({ email: "user@example.com" });
      if (url.endsWith("/api/orgs")) return json([{ id: "org_1", name: "Team Org" }]);
      return json({}, 404);
    });

    const identity = await fetchOpenCodeIdentityAndOrg("st_tok", fetchImpl);
    expect(identity).toEqual({ email: "user@example.com", orgId: "org_1", orgName: "Team Org" });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(signals).toHaveLength(2);
    for (const { signal } of signals) {
      expect(signal).toBeInstanceOf(AbortSignal);
    }
  });

  it("times out a stalled lookup and cancels non-OK bodies", async () => {
    let cancelled = false;
    const fetchImpl = vi.fn((url, options) => {
      if (url.endsWith("/api/user")) {
        return new Promise((_resolve, reject) => {
          options.signal.addEventListener("abort", () => reject(options.signal.reason || new Error("aborted")), { once: true });
        });
      }
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode("nope"));
        },
        cancel() {
          cancelled = true;
        },
      });
      return Promise.resolve(new Response(stream, { status: 503 }));
    });

    const identity = await fetchOpenCodeIdentityAndOrg("st_tok", fetchImpl, { timeoutMs: 20 });
    expect(identity).toEqual({ email: null, orgId: null, orgName: null });
    expect(cancelled).toBe(true);
  });
});
