import { beforeEach, describe, expect, it, vi } from "vitest";

const { fetchMock } = vi.hoisted(() => ({ fetchMock: vi.fn() }));
vi.mock("../../open-sse/utils/proxyFetch.js", () => ({ proxyAwareFetch: fetchMock }));

const credentials = vi.hoisted(() => ({
  connections: [],
  load: vi.fn(async () => credentials.connections.slice()),
  update: vi.fn(async (id, tokens) => {
    const row = credentials.connections.find((entry) => entry.id === id);
    if (row) {
      row.accessToken = tokens.accessToken;
      if (tokens.refreshToken !== undefined) row.refreshToken = tokens.refreshToken;
      row.tokenExpiresAt = tokens.tokenExpiresAt;
    }
    return row || null;
  }),
}));

vi.mock("@/lib/oauth/opencodeCredentials.js", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    loadOpenCodeCredentials: credentials.load,
    updateOpenCodeTokens: credentials.update,
  };
});

import {
  ensureFreshOpenCodeCredentials,
  resolveOpenCodeAuth,
} from "../../open-sse/executors/opencode-auth.js";
import { OpenCodeExecutor } from "../../open-sse/executors/opencode.js";

const TOKEN_URL = "https://opencode.ai/console/auth/device/token";

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function setConnection(overrides = {}) {
  credentials.connections = [{
    id: "opencode_1234",
    accessToken: "st_live",
    refreshToken: "rt_live",
    tokenExpiresAt: Date.now() + 3_600_000,
    orgId: "org_live",
    ...overrides,
  }];
}

beforeEach(() => {
  credentials.connections = [];
  credentials.load.mockClear();
  credentials.load.mockImplementation(async () => credentials.connections.slice());
  credentials.update.mockClear();
  credentials.update.mockImplementation(async (id, tokens) => {
    const row = credentials.connections.find((entry) => entry.id === id);
    if (row) {
      row.accessToken = tokens.accessToken;
      if (tokens.refreshToken !== undefined) row.refreshToken = tokens.refreshToken;
      row.tokenExpiresAt = tokens.tokenExpiresAt;
    }
    return row || null;
  });
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(new Response("{}", {
    status: 200,
    headers: { "content-type": "application/json" },
  }));
});

describe("OpenCode Console auth resolution", () => {
  it("falls back to Bearer public when no OpenCode connection exists", async () => {
    const auth = await resolveOpenCodeAuth();
    expect(auth).toMatchObject({ authorization: "Bearer public", orgId: null, connected: false });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("emits the stored access token and org header when fresh", async () => {
    setConnection();
    const auth = await resolveOpenCodeAuth();
    expect(auth).toMatchObject({
      authorization: "Bearer st_live",
      orgId: "org_live",
      connected: true,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refreshes a token inside the five-minute window and persists the new pair", async () => {
    const now = Date.now();
    setConnection({ tokenExpiresAt: now + 60_000, refreshToken: "rt_old" });
    fetchMock.mockResolvedValueOnce(json({
      access_token: "st_fresh",
      refresh_token: "rt_fresh",
      expires_in: 3600,
    }));

    const auth = await resolveOpenCodeAuth();
    expect(auth).toMatchObject({ authorization: "Bearer st_fresh", orgId: "org_live", connected: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe(TOKEN_URL);
    expect(options.method).toBe("POST");
    expect(options.signal).toBeInstanceOf(AbortSignal);
    expect(JSON.parse(options.body)).toEqual({
      client_id: "opencode-cli",
      grant_type: "refresh_token",
      refresh_token: "rt_old",
    });
    expect(credentials.update).toHaveBeenCalledWith("opencode_1234", expect.objectContaining({
      accessToken: "st_fresh",
      refreshToken: "rt_fresh",
      orgId: "org_live",
    }));
  });

  it("preserves the stored refresh token when the refresh response omits one", async () => {
    const now = Date.now();
    setConnection({ tokenExpiresAt: now + 60_000, refreshToken: "rt_old" });
    fetchMock.mockResolvedValueOnce(json({ access_token: "st_fresh", expires_in: 3600 }));

    const auth = await resolveOpenCodeAuth();
    expect(auth).toMatchObject({ authorization: "Bearer st_fresh", connected: true });
    expect(auth.credentials.refreshToken).toBe("rt_old");
    expect(credentials.update).toHaveBeenCalledWith("opencode_1234", expect.objectContaining({
      accessToken: "st_fresh",
      refreshToken: "rt_old",
    }));
    expect(credentials.connections[0].refreshToken).toBe("rt_old");
  });

  it("coalesces concurrent refreshes for the same connection", async () => {
    setConnection({ tokenExpiresAt: Date.now() + 60_000, refreshToken: "rt_old" });
    let release;
    fetchMock.mockImplementationOnce(() => new Promise((resolve) => {
      release = () => resolve(json({ access_token: "st_fresh", refresh_token: "rt_2", expires_in: 3600 }));
    }));
    const first = resolveOpenCodeAuth();
    // Let the first call obtain the refresh lock and issue the request.
    await Promise.resolve();
    await Promise.resolve();
    const second = resolveOpenCodeAuth();
    await Promise.resolve();
    release();
    const [a, b] = await Promise.all([first, second]);
    expect(a.authorization).toBe("Bearer st_fresh");
    expect(b.authorization).toBe("Bearer st_fresh");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(credentials.update).toHaveBeenCalledTimes(1);
  });

  it("keeps the current token when a refresh fails but it has not expired", async () => {
    setConnection({ tokenExpiresAt: Date.now() + 60_000, refreshToken: "rt_old" });
    fetchMock.mockResolvedValueOnce(json({ error: "temporary" }, 500));
    const auth = await resolveOpenCodeAuth();
    expect(auth).toMatchObject({ authorization: "Bearer st_live", connected: true });
    expect(credentials.update).not.toHaveBeenCalled();
  });

  it("throws 401 when a refresh fails and the current token is expired", async () => {
    setConnection({ tokenExpiresAt: Date.now() - 1_000, refreshToken: "rt_old" });
    fetchMock.mockResolvedValueOnce(json({ error: "invalid" }, 500));
    await expect(resolveOpenCodeAuth()).rejects.toMatchObject({
      status: 401,
      message: "OpenCode token refresh failed (500)",
    });
  });

  it("throws 401 TOKEN_EXPIRED when expired with no refresh token", async () => {
    setConnection({ tokenExpiresAt: Date.now() - 1_000, refreshToken: null });
    await expect(resolveOpenCodeAuth()).rejects.toMatchObject({
      status: 401,
      message: "The OpenCode token has expired; reconnect the OpenCode account.",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns the current token without refresh when no refresh token and not expired", async () => {
    setConnection({ tokenExpiresAt: Date.now() + 60_000, refreshToken: null });
    const fresh = await ensureFreshOpenCodeCredentials(credentials.connections[0]);
    expect(fresh.accessToken).toBe("st_live");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("throws 500 on refresh transport failure while expired", async () => {
    setConnection({ tokenExpiresAt: Date.now() - 1_000, refreshToken: "rt_old" });
    fetchMock.mockRejectedValueOnce(new Error("network down"));
    await expect(resolveOpenCodeAuth()).rejects.toMatchObject({
      status: 500,
      message: "OpenCode token refresh failed: network down",
    });
  });

  it("aborts a stalled refresh request after the configured timeout", async () => {
    const now = Date.now();
    setConnection({ tokenExpiresAt: now - 1_000, refreshToken: "rt_old" });
    let seenSignal = null;
    fetchMock.mockImplementationOnce((_url, options) => new Promise((_resolve, reject) => {
      seenSignal = options.signal;
      options.signal.addEventListener("abort", () => reject(options.signal.reason || new Error("aborted")), { once: true });
    }));

    await expect(resolveOpenCodeAuth({ timeoutMs: 20 })).rejects.toMatchObject({
      status: 500,
      message: expect.stringMatching(/refresh failed/i),
    });
    expect(seenSignal).toBeInstanceOf(AbortSignal);
    expect(seenSignal.aborted).toBe(true);
    expect(credentials.update).not.toHaveBeenCalled();
  });

  it("cancels a non-OK refresh response body", async () => {
    const now = Date.now();
    setConnection({ tokenExpiresAt: now + 60_000, refreshToken: "rt_old" });
    let cancelled = false;
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode("busy"));
      },
      cancel() {
        cancelled = true;
      },
    });
    fetchMock.mockResolvedValueOnce(new Response(stream, { status: 500 }));

    const auth = await resolveOpenCodeAuth();
    expect(auth).toMatchObject({ authorization: "Bearer st_live", connected: true });
    expect(cancelled).toBe(true);
  });

  it("rejects a refresh response without access_token", async () => {
    setConnection({ tokenExpiresAt: Date.now() - 1_000, refreshToken: "rt_old" });
    fetchMock.mockResolvedValueOnce(json({ refresh_token: "rt_new" }));
    await expect(resolveOpenCodeAuth()).rejects.toMatchObject({
      status: 400,
      message: "Invalid OpenCode token response",
    });
  });
});

describe("OpenCodeExecutor dynamic auth headers", () => {
  it("overrides Bearer public with the stored connection token and org headers", async () => {
    setConnection();
    fetchMock.mockResolvedValueOnce(new Response("{}", {
      status: 200,
      headers: { "content-type": "application/json" },
    }));
    const executor = new OpenCodeExecutor();
    const result = await executor.execute({
      model: "muse-spark-1.3-contributor-free",
      body: { input: [{ type: "message", role: "user", content: [{ type: "input_text", text: "hi" }] }] },
      stream: false,
      credentials: { connectionId: "noauth", accessToken: "public", rawHeaders: {} },
    });

    expect(result.response.status).toBe(200);
    const headers = fetchMock.mock.calls[0][1].headers;
    expect(headers.Authorization).toBe("Bearer st_live");
    expect(headers["x-org-id"]).toBe("org_live");
    expect(headers["x-opencode-org-id"]).toBe("org_live");
  });

  it("returns a 401 error response when stored credentials are expired and unrefreshable", async () => {
    setConnection({ tokenExpiresAt: Date.now() - 1_000, refreshToken: null });
    const executor = new OpenCodeExecutor();
    const result = await executor.execute({
      model: "big-pickle",
      body: { messages: [{ role: "user", content: "hi" }] },
      stream: false,
      credentials: { connectionId: "noauth", accessToken: "public", rawHeaders: {} },
    });
    expect(result.response.status).toBe(401);
    const body = await result.response.json();
    expect(body.error.message).toBe("The OpenCode token has expired; reconnect the OpenCode account.");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
