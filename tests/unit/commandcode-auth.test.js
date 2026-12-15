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
  createProviderConnection: vi.fn(async (data) => {
    const now = new Date().toISOString();
    const existing = store.rows.find((row) => row.id === data.id);
    const row = existing || { id: data.id || `uuid-${++store.seq}`, createdAt: now };
    Object.assign(row, {
      provider: data.provider,
      authType: data.authType || "oauth",
      name: data.name || null,
      isActive: data.isActive !== false,
      updatedAt: now,
      ...data,
    });
    if (!existing) store.rows.push(row);
    return row;
  }),
}));

vi.mock("@/lib/localDb", () => ({
  getProviderConnections: store.getProviderConnections,
  createProviderConnection: store.createProviderConnection,
  getProviderConnectionById: vi.fn(async (id) => store.rows.find((row) => row.id === id) || null),
  updateProviderConnection: vi.fn(async (id, patch) => {
    const row = store.rows.find((item) => item.id === id);
    if (!row) return null;
    Object.assign(row, patch);
    return row;
  }),
}));

vi.mock("../../open-sse/utils/proxyFetch.js", () => ({
  proxyAwareFetch: (url, options) => globalThis.fetch(url, options),
}));

import {
  OAUTH_SESSION_TTL_MS,
  _resetLoginSessions,
  claimSession,
  saveDeviceSession,
  saveSession,
} from "../../src/lib/oauth/loginSessionStore.js";
import { GET as loginGET } from "../../src/app/api/oauth/commandcode/login/route.js";
import { GET as deviceCodeGET } from "../../src/app/api/oauth/commandcode/device-code/route.js";
import { GET as pollGET, POST as pollPOST } from "../../src/app/api/oauth/commandcode/poll/route.js";
import { POST as tokenPOST } from "../../src/app/api/oauth/commandcode/token/route.js";
import { POST as callbackPOST, OPTIONS as callbackOPTIONS } from "../../src/app/api/oauth/commandcode/callback/route.js";

const WHOAMI_URL = "https://api.commandcode.ai/alpha/whoami";

function json(body, status = 200, headers = {}) {
  const response = new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
  return response;
}

function stubWhoami(handler) {
  const fetcher = vi.fn(handler);
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}

function okWhoami() {
  return stubWhoami(async (url, options) => {
    if (url !== WHOAMI_URL) return json({}, 404);
    if (String(options?.headers?.Authorization || "").includes("rejected")) {
      return json({ error: "invalid key" }, 401);
    }
    return json({ user: { id: "user-1", userName: "Fixture Account" } });
  });
}

async function login(body = "") {
  const response = await loginGET(new Request(`http://localhost:3000/api/oauth/commandcode/login${body}`));
  return { response, body: await response.json() };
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

describe("GET /api/oauth/commandcode/login", () => {
  it("returns the studio URL and a live state with the local callback", async () => {
    const { response, body } = await login();
    expect(response.status).toBe(200);
    expect(body.authorize_url.startsWith("https://commandcode.ai/studio/auth/cli?")).toBe(true);
    expect(body.authorize_url).toContain(`state=${body.state}`);
    expect(body.authorize_url).toContain("callback=http%3A%2F%2Flocalhost%3A3000%2Fapi%2Foauth%2Fcommandcode%2Fcallback");
    expect(body.redirect_uri).toBe("http://localhost:3000/api/oauth/commandcode/callback");
    expect(body.code_verifier).toBe("");

    const poll = await pollGET(new Request(`http://localhost:3000/api/oauth/commandcode/poll?state=${body.state}`));
    expect(poll.status).toBe(200);
    expect(await poll.json()).toEqual({ status: "pending" });
    expect(store.createProviderConnection).not.toHaveBeenCalled();
  });

  it("honours loopback callback overrides for IPv4 and IPv6", async () => {
    const v4 = await login(`?callback=${encodeURIComponent("http://127.0.0.1:5959/api/oauth/commandcode/callback")}`);
    expect(v4.body.redirect_uri).toBe("http://127.0.0.1:5959/api/oauth/commandcode/callback");
    expect(v4.body.authorize_url).toContain("callback=http%3A%2F%2F127.0.0.1%3A5959%2Fapi%2Foauth%2Fcommandcode%2Fcallback");

    const v6 = await login(`?callback=${encodeURIComponent("http://[::1]:5959/api/oauth/commandcode/callback")}`);
    expect(v6.body.redirect_uri).toBe("http://[::1]:5959/api/oauth/commandcode/callback");
  });

  it("refuses every callback the studio would reject", async () => {
    const invalid = [
      "https://seavx.ai.id/api/oauth/commandcode/callback",
      "http://127.0.0.1.evil.example/api/oauth/commandcode/callback",
      "http://127.0.0.1:5959/admin",
      "http://127.0.0.1:5959/api/oauth/commandcode/callback/",
      "http://127.0.0.1:5959/api/oauth/commandcode/callback?x=1",
      "http://127.0.0.1:5959/api/oauth/commandcode/callback#done",
      "http://user:secret@127.0.0.1:5959/api/oauth/commandcode/callback",
    ];
    for (const callback of invalid) {
      const { response, body } = await login(`?callback=${encodeURIComponent(callback)}`);
      expect(response.status, callback).toBe(400);
      expect(body.error, callback).toContain("loopback");
    }
    const bare = await login("?callback");
    expect(bare.response.status).toBe(400);
  });
});

describe("POST /api/oauth/commandcode/callback", () => {
  it("rejects an unknown state without probing whoami or touching the database", async () => {
    const fetcher = okWhoami();
    const response = await callbackPOST(new Request("http://localhost:3000/api/oauth/commandcode/callback", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ state: "not-a-session", apiKey: "fixture-key" }),
    }));
    expect(response.status).toBe(400);
    expect((await response.json()).error).toContain("state");
    expect(fetcher).not.toHaveBeenCalled();
    expect(store.createProviderConnection).not.toHaveBeenCalled();
  });

  it("rejects an expired session before any whoami probe", async () => {
    saveSession({
      state: "expired-state",
      clientId: "commandcode",
      provider: "commandcode",
      purpose: "login",
      now: Date.now() - OAUTH_SESSION_TTL_MS - 5_000,
    });
    const fetcher = okWhoami();
    const response = await callbackPOST(new Request("http://localhost:3000/api/oauth/commandcode/callback", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ state: "expired-state", apiKey: "fixture-key" }),
    }));
    expect(response.status).toBe(400);
    expect(fetcher).not.toHaveBeenCalled();
    expect(store.createProviderConnection).not.toHaveBeenCalled();
  });

  it("rejects a state minted by another provider's flow", async () => {
    saveDeviceSession({
      state: "opencode_foreign_state",
      deviceCode: "dev",
      provider: "opencode",
      purpose: "device",
      now: Date.now(),
    });
    const fetcher = okWhoami();
    const response = await callbackPOST(new Request("http://localhost:3000/api/oauth/commandcode/callback", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ state: "opencode_foreign_state", apiKey: "fixture-key" }),
    }));
    expect(response.status).toBe(400);
    expect((await response.json()).error).toContain("state");
    expect(fetcher).not.toHaveBeenCalled();
    expect(store.createProviderConnection).not.toHaveBeenCalled();
  });

  it("rejects an already-claimed session before any whoami probe", async () => {
    const { body: session } = await login();
    expect(claimSession(session.state, { provider: "commandcode", purpose: "login" })).not.toBeNull();
    const fetcher = okWhoami();
    const response = await callbackPOST(new Request("http://localhost:3000/api/oauth/commandcode/callback", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ state: session.state, apiKey: "fixture-key" }),
    }));
    expect(response.status).toBe(400);
    expect(fetcher).not.toHaveBeenCalled();
    expect(store.createProviderConnection).not.toHaveBeenCalled();
  });

  it("never parks a rejected key", async () => {
    const { body: session } = await login();
    okWhoami();
    const response = await callbackPOST(new Request("http://localhost:3000/api/oauth/commandcode/callback", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ state: session.state, apiKey: "rejected-key" }),
    }));
    expect(response.status).toBe(400);
    expect((await response.json()).error).toContain("rejected");
    expect(store.createProviderConnection).not.toHaveBeenCalled();
    const poll = await pollGET(new Request(`http://localhost:3000/api/oauth/commandcode/poll?state=${session.state}`));
    expect(await poll.json()).toEqual({ status: "pending" });
  });

  it("parks the key and the poll stores exactly one connection", async () => {
    const { body: session } = await login();
    const fetcher = okWhoami();
    const callback = await callbackPOST(new Request("http://localhost:3000/api/oauth/commandcode/callback", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ state: session.state, apiKey: "fixture-key" }),
    }));
    expect(callback.status).toBe(200);
    const callbackBody = await callback.json();
    expect(callbackBody).toEqual({ success: true });
    expect(JSON.stringify(callbackBody)).not.toContain("fixture-key");
    expect(store.createProviderConnection).not.toHaveBeenCalled();
    expect(fetcher).toHaveBeenCalledWith(
      WHOAMI_URL,
      expect.objectContaining({
        method: "GET",
        headers: expect.objectContaining({
          Authorization: "Bearer fixture-key",
          "User-Agent": "cli",
          Accept: "application/json",
        }),
      }),
    );

    const poll = await pollGET(new Request(`http://localhost:3000/api/oauth/commandcode/poll?state=${session.state}`));
    expect(poll.status).toBe(200);
    const pollBody = await poll.json();
    expect(pollBody.status).toBe("ok");
    expect(pollBody.provider).toMatchObject({
      provider_id: "commandcode",
      name: "Fixture Account",
      category: "oauth",
      protocol: "openai",
      enabled: true,
    });
    expect(store.createProviderConnection).toHaveBeenCalledTimes(1);
    expect(store.createProviderConnection.mock.calls[0][0]).toMatchObject({
      provider: "commandcode",
      authType: "oauth",
      name: "Fixture Account",
      apiKey: "fixture-key",
      accessToken: "fixture-key",
    });

    const second = await pollGET(new Request(`http://localhost:3000/api/oauth/commandcode/poll?state=${session.state}`));
    const secondBody = await second.json();
    expect(secondBody.status).toBe("pending");
    expect(secondBody.error).toContain("expired");
    expect(store.createProviderConnection).toHaveBeenCalledTimes(1);
  });

  it("accepts state in a POST body and reports missing parameters", async () => {
    const missing = await callbackPOST(new Request("http://localhost:3000/api/oauth/commandcode/callback", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ state: "x" }),
    }));
    expect(missing.status).toBe(400);
    expect((await missing.json()).error).toContain("Missing required");

    const broken = await callbackPOST(new Request("http://localhost:3000/api/oauth/commandcode/callback", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{not json",
    }));
    expect(broken.status).toBe(400);

    const { body: session } = await login();
    okWhoami();
    await callbackPOST(new Request("http://localhost:3000/api/oauth/commandcode/callback", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ state: session.state, apiKey: "fixture-key" }),
    }));
    const poll = await pollPOST(new Request("http://localhost:3000/api/oauth/commandcode/poll", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ state: session.state }),
    }));
    expect(await poll.json()).toMatchObject({ status: "ok" });
  });

  it("returns studio CORS headers for the browser hand-off", async () => {
    const preflight = await callbackOPTIONS(new Request("http://localhost:3000/api/oauth/commandcode/callback", {
      method: "OPTIONS",
      headers: { Origin: "https://commandcode.ai" },
    }));
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get("access-control-allow-origin")).toBe("https://commandcode.ai");
    expect(preflight.headers.get("access-control-allow-methods")).toContain("POST");
    expect(preflight.headers.get("access-control-allow-private-network")).toBe("true");
  });
});

describe("POST /api/oauth/commandcode/token", () => {
  it("imports a pasted key and stores the connection", async () => {
    okWhoami();
    const response = await tokenPOST(new Request("http://localhost:3000/api/oauth/commandcode/token", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ access_token: "pasted-key" }),
    }));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toMatchObject({
      success: true,
      message: "Command Code API key registered and saved directly to SQLite database!",
      provider: { provider_id: "commandcode", name: "Fixture Account" },
    });
    expect(store.rows).toHaveLength(1);
    expect(store.rows[0].name).toBe("Fixture Account");
  });

  it("validates the body and key", async () => {
    const badJson = await tokenPOST(new Request("http://localhost:3000/api/oauth/commandcode/token", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{",
    }));
    expect(badJson.status).toBe(400);
    expect((await badJson.json()).error).toBe("Invalid JSON body");

    const missing = await tokenPOST(new Request("http://localhost:3000/api/oauth/commandcode/token", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    }));
    expect(missing.status).toBe(400);
    expect((await missing.json()).error).toContain("Missing required");

    okWhoami();
    const rejected = await tokenPOST(new Request("http://localhost:3000/api/oauth/commandcode/token", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ accessToken: "rejected-key" }),
    }));
    expect(rejected.status).toBe(400);
    expect((await rejected.json()).error).toContain("rejected");
    expect(store.rows).toHaveLength(0);
  });

  it("maps whoami transport/decoding failures to 502", async () => {
    stubWhoami(async () => { throw new Error("network down"); });
    const transport = await tokenPOST(new Request("http://localhost:3000/api/oauth/commandcode/token", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ accessToken: "k" }),
    }));
    expect(transport.status).toBe(502);
    expect((await transport.json()).error).toBe("could not verify the Command Code key with the provider");

    stubWhoami(async () => new Response("not json", { status: 200 }));
    const invalid = await tokenPOST(new Request("http://localhost:3000/api/oauth/commandcode/token", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ accessToken: "k" }),
    }));
    expect(invalid.status).toBe(502);
  });
});

describe("Command Code OAuthModal device flow", () => {
  it("exposes the login as a device-code challenge and polls with a modal response", async () => {
    const startResponse = await deviceCodeGET(new Request("http://localhost:3000/api/oauth/commandcode/device-code"));
    const start = await startResponse.json();
    expect(start.authorize_url.startsWith("https://commandcode.ai/studio/auth/cli?")).toBe(true);
    expect(start.device_code).toBe(start.state);
    expect(start.verification_uri_complete).toBe(start.authorize_url);
    expect(start.state).toMatch(/^[0-9a-f-]{36}$/);

    okWhoami();
    const pending = await pollPOST(new Request("http://localhost:3000/api/oauth/commandcode/poll", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ deviceCode: start.device_code }),
    }));
    expect(await pending.json()).toMatchObject({
      success: false,
      pending: true,
      error: "authorization_pending",
    });

    await callbackPOST(new Request("http://localhost:3000/api/oauth/commandcode/callback", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ state: start.state, apiKey: "fixture-key" }),
    }));
    const success = await pollPOST(new Request("http://localhost:3000/api/oauth/commandcode/poll", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ deviceCode: start.device_code }),
    }));
    expect(await success.json()).toMatchObject({
      success: true,
      status: "ok",
      connection: { provider: "commandcode" },
      provider: { provider_id: "commandcode" },
    });
  });
});
