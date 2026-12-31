/**
 * Codex refresh-token reuse guard (port of upstream 0bc7f86e4).
 *
 * OpenAI rotates the refresh token on every refresh and revokes the whole
 * session when a rotated token is reused. Verifies that:
 * - codex refreshLeadMs is 10 minutes (not 5 days), so a 1h token is not refreshed
 * - pre-existing in-flight dedup: 3 overlapping callers share 1 refresh (guard only;
 *   this already passed on 81cfca209 and does NOT prove the reuse fix)
 * - 3 staggered writers (request path, then background tick + usage poll) holding the
 *   same stale snapshot do 1 refresh and never reuse the rotated token (fails on 81cfca209)
 * - a late writer holding a stale snapshot adopts the newer DB tokens instead of
 *   refreshing with the old rotated refresh token
 * - an unrecoverable refresh throws and persists the refresh-invalid status
 * - fail-open: if the DB re-read throws, both writers refresh on the caller's snapshot
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const db = vi.hoisted(() => ({ rows: new Map(), updates: [], throwOnRead: false }));

vi.mock("../../src/lib/localDb.js", () => ({
  getProviderConnectionById: async (id) => {
    if (db.throwOnRead) throw new Error("SQLITE_BUSY");
    const row = db.rows.get(id);
    return row ? { ...row } : null;
  },
  updateProviderConnection: async (id, data) => {
    db.updates.push({ id, data });
    const row = db.rows.get(id);
    if (!row) return null;
    const next = { ...row, ...data };
    db.rows.set(id, next);
    return next;
  },
}));
vi.mock("open-sse/index.js", () => ({}));
vi.mock("@/lib/network/connectionProxy", () => ({
  resolveConnectionProxyConfig: async () => ({}),
}));
vi.mock("open-sse/services/usage.js", () => ({
  getUsageForProvider: async () => ({}),
}));

const NOW = Date.parse("2026-11-01T12:00:00.000Z");
const originalFetch = global.fetch;

function seedConnection(overrides = {}) {
  const row = {
    id: "codex-1",
    provider: "codex",
    authType: "oauth",
    accessToken: "access-old",
    refreshToken: "refresh-old",
    // Expires in 2 minutes: inside the 10 min lead, so a refresh is due.
    expiresAt: new Date(NOW + 2 * 60 * 1000).toISOString(),
    lastRefreshAt: new Date(NOW - 60 * 60 * 1000).toISOString(),
    providerSpecificData: {},
    ...overrides,
  };
  db.rows.set(row.id, row);
  return { ...row };
}

function mockTokenEndpoint(handler) {
  const fetchMock = vi.fn(async (_url, init) => {
    const body = JSON.parse(init.body);
    // Yield so concurrent callers really overlap.
    await new Promise((r) => setTimeout(r, 5));
    return handler(body);
  });
  global.fetch = fetchMock;
  return fetchMock;
}

function okRotation(body) {
  if (body.refresh_token !== "refresh-old") {
    return { ok: false, status: 400, text: async () => JSON.stringify({ error: "refresh_token_reused" }) };
  }
  const payload = { access_token: "access-new", refresh_token: "refresh-new", expires_in: 3600 };
  return { ok: true, status: 200, json: async () => payload, text: async () => JSON.stringify(payload) };
}

describe("codex refresh-token reuse guard", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    db.rows.clear();
    db.updates.length = 0;
    db.throwOnRead = false;
  });

  afterEach(() => {
    vi.useRealTimers();
    global.fetch = originalFetch;
  });

  it("uses a 10 minute lead, so a token with 1h left is not refreshed", async () => {
    const { getRefreshLeadMs } = await import("../../open-sse/services/tokenRefresh.js");
    const { shouldRefreshCredentials } = await import("../../open-sse/services/oauthCredentialManager.js");

    expect(getRefreshLeadMs("codex")).toBe(10 * 60 * 1000);
    expect(shouldRefreshCredentials("codex", {
      refreshToken: "rt",
      expiresAt: new Date(NOW + 60 * 60 * 1000).toISOString(),
      lastRefreshAt: new Date(NOW - 60 * 1000).toISOString(),
    }, NOW)).toBe(false);
    expect(shouldRefreshCredentials("codex", {
      refreshToken: "rt",
      expiresAt: new Date(NOW + 5 * 60 * 1000).toISOString(),
      lastRefreshAt: new Date(NOW - 60 * 1000).toISOString(),
    }, NOW)).toBe(true);
  });

  it("pre-existing in-flight dedup: 3 overlapping callers share 1 refresh (guard, passes on 81cfca209)", async () => {
    const snapshot = seedConnection();
    const fetchMock = mockTokenEndpoint(okRotation);
    const { checkAndRefreshToken } = await import("../../src/sse/services/tokenRefresh.js");
    const { refreshAndUpdateCredentials } = await import("../../src/app/api/usage/[connectionId]/route.js");

    const [reqPath, bgTick, usage] = await Promise.all([
      checkAndRefreshToken("codex", { ...snapshot }),
      checkAndRefreshToken("codex", { ...snapshot }, { force: true }),
      refreshAndUpdateCredentials({ ...snapshot }, false, null),
    ]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).refresh_token).toBe("refresh-old");
    expect(reqPath.accessToken).toBe("access-new");
    expect(bgTick.accessToken).toBe("access-new");
    expect(usage.connection.accessToken).toBe("access-new");
    expect(db.rows.get("codex-1").refreshToken).toBe("refresh-new");
  });

  it("3 staggered writers with the same stale snapshot do 1 refresh and never reuse the rotated token", async () => {
    const stale = seedConnection();
    // Real OpenAI semantics: refresh-old works exactly once; any later use is a reuse.
    let rotated = false;
    const fetchMock = mockTokenEndpoint((body) => {
      if (body.refresh_token === "refresh-old" && !rotated) {
        rotated = true;
        return okRotation(body);
      }
      return { ok: false, status: 400, text: async () => JSON.stringify({ error: "refresh_token_reused" }) };
    });
    const { checkAndRefreshToken } = await import("../../src/sse/services/tokenRefresh.js");
    const { refreshAndUpdateCredentials } = await import("../../src/app/api/usage/[connectionId]/route.js");

    // Writer 1: request path, awaited to completion (leaves the in-flight dedup window).
    const reqPath = await checkAndRefreshToken("codex", { ...stale });

    // Past the 10 s in-process result cache too; the stale snapshot is still inside the lead.
    vi.setSystemTime(NOW + 60 * 1000);

    // Writer 2 (background tick, no force) and writer 3 (usage poll) start with the
    // original pre-rotation snapshot.
    const [bgTick, usage] = await Promise.all([
      checkAndRefreshToken("codex", { ...stale }),
      refreshAndUpdateCredentials({ ...stale }, false, null),
    ]);

    const sentTokens = fetchMock.mock.calls.map((c) => JSON.parse(c[1].body).refresh_token);
    expect(sentTokens.slice(1)).not.toContain("refresh-old");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(reqPath.accessToken).toBe("access-new");
    expect(bgTick.accessToken).toBe("access-new");
    expect(usage.connection.accessToken).toBe("access-new");
    const row = db.rows.get("codex-1");
    expect(row.refreshToken).toBe("refresh-new");
    expect(row.testStatus).not.toBe("refresh-invalid");
  });

  it("a late writer with a stale snapshot adopts DB tokens instead of reusing the rotated token", async () => {
    const stale = seedConnection();
    const fetchMock = mockTokenEndpoint(okRotation);
    const { checkAndRefreshToken } = await import("../../src/sse/services/tokenRefresh.js");

    const first = await checkAndRefreshToken("codex", { ...stale });
    expect(first.refreshToken).toBe("refresh-new");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Move past the 10 s in-process dedup result cache so only the DB adoption
    // can stop the reuse. The stale snapshot is still inside the 10 min lead.
    vi.setSystemTime(NOW + 60 * 1000);

    // Second writer still holds the pre-rotation snapshot (old token, old expiry).
    const second = await checkAndRefreshToken("codex", { ...stale });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(second.refreshToken).toBe("refresh-new");
    expect(second.accessToken).toBe("access-new");
  });

  it("usage refresh re-reads the connection from the DB before refreshing", async () => {
    const stale = seedConnection();
    // Another writer already rotated: DB has fresh tokens valid for 1h.
    db.rows.set("codex-1", {
      ...stale,
      accessToken: "access-db",
      refreshToken: "refresh-db",
      expiresAt: new Date(NOW + 60 * 60 * 1000).toISOString(),
      lastRefreshAt: new Date(NOW - 30 * 1000).toISOString(),
    });
    const fetchMock = mockTokenEndpoint(okRotation);
    const { refreshAndUpdateCredentials } = await import("../../src/app/api/usage/[connectionId]/route.js");

    const result = await refreshAndUpdateCredentials({ ...stale }, false, null);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.refreshed).toBe(false);
    expect(result.connection.accessToken).toBe("access-db");
    expect(result.connection.refreshToken).toBe("refresh-db");
  });

  it("throws on unrecoverable refresh and persists refresh-invalid", async () => {
    const snapshot = seedConnection();
    mockTokenEndpoint(() => ({
      ok: false,
      status: 400,
      text: async () => JSON.stringify({ error: "refresh_token_reused" }),
    }));
    const { refreshAndUpdateCredentials } = await import("../../src/app/api/usage/[connectionId]/route.js");

    await expect(refreshAndUpdateCredentials({ ...snapshot }, false, null))
      .rejects.toThrow(/re-authorize/);

    const row = db.rows.get("codex-1");
    expect(row.testStatus).toBe("refresh-invalid");
    // The dead token must not be overwritten with an empty refresh result.
    expect(row.refreshToken).toBe("refresh-old");
    expect(db.updates.some((u) => "accessToken" in u.data)).toBe(false);
  });

  describe("fail-open when the DB re-read throws", () => {
    it("checkAndRefreshToken refreshes on the caller's snapshot", async () => {
      const snapshot = seedConnection();
      const fetchMock = mockTokenEndpoint(okRotation);
      const { checkAndRefreshToken } = await import("../../src/sse/services/tokenRefresh.js");
      db.throwOnRead = true;

      const result = await checkAndRefreshToken("codex", { ...snapshot });

      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(JSON.parse(fetchMock.mock.calls[0][1].body).refresh_token).toBe("refresh-old");
      expect(result.accessToken).toBe("access-new");
    });

    it("refreshAndUpdateCredentials refreshes on the caller's snapshot", async () => {
      const snapshot = seedConnection();
      const fetchMock = mockTokenEndpoint(okRotation);
      const { refreshAndUpdateCredentials } = await import("../../src/app/api/usage/[connectionId]/route.js");
      db.throwOnRead = true;

      const result = await refreshAndUpdateCredentials({ ...snapshot }, false, null);

      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(JSON.parse(fetchMock.mock.calls[0][1].body).refresh_token).toBe("refresh-old");
      expect(result.connection.accessToken).toBe("access-new");
    });
  });
});
