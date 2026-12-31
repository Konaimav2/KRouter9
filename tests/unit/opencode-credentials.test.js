import { beforeEach, describe, expect, it, vi } from "vitest";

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

import {
  OPENCODE_REFRESH_WINDOW_MS,
  isOpenCodeCredentialExpired,
  loadOpenCodeCredentials,
  parseOpenCodeCredentials,
  updateOpenCodeTokens,
  upsertOpenCodeConnection,
} from "../../src/lib/oauth/opencodeCredentials.js";

beforeEach(() => {
  store.rows.length = 0;
  store.seq = 0;
  vi.clearAllMocks();
});

describe("parseOpenCodeCredentials", () => {
  it("parses the snake_case credential blob the console stores", () => {
    const parsed = parseOpenCodeCredentials(JSON.stringify({
      access_token: "st_123",
      refresh_token: "rt_456",
      token_expires_at: 2000,
      last_refreshed_at: 1000,
      provider_specific_data: { org_id: "org_1", org_name: "Team", email: "a@example.com" },
    }));
    expect(parsed).toMatchObject({
      accessToken: "st_123",
      refreshToken: "rt_456",
      tokenExpiresAt: 2000,
      lastRefreshedAt: 1000,
      orgId: "org_1",
      orgName: "Team",
      email: "a@example.com",
    });
  });

  it("parses the camelCase connection row shape", () => {
    const parsed = parseOpenCodeCredentials({
      id: "conn-1",
      accessToken: "st_camel",
      refreshToken: "rt_camel",
      expiresAt: "2030-01-01T00:00:00.000Z",
      providerSpecificData: { orgId: "org_camel", orgName: "Camel Org", email: "c@example.com" },
    });
    expect(parsed).toMatchObject({
      id: "conn-1",
      accessToken: "st_camel",
      refreshToken: "rt_camel",
      orgId: "org_camel",
      orgName: "Camel Org",
      email: "c@example.com",
    });
    expect(parsed.tokenExpiresAt).toBe(Date.parse("2030-01-01T00:00:00.000Z"));
  });

  it("rejects malformed payloads and missing access tokens", () => {
    expect(parseOpenCodeCredentials("not json")).toBeNull();
    expect(parseOpenCodeCredentials(null)).toBeNull();
    expect(parseOpenCodeCredentials({ refresh_token: "rt_only" })).toBeNull();
    expect(parseOpenCodeCredentials({ access_token: "   " })).toBeNull();
  });
});

describe("isOpenCodeCredentialExpired", () => {
  it("compares the expiry against the supplied clock", () => {
    const creds = { accessToken: "st", tokenExpiresAt: 1000 };
    expect(isOpenCodeCredentialExpired(creds, 999)).toBe(false);
    expect(isOpenCodeCredentialExpired(creds, 1000)).toBe(true);
    expect(isOpenCodeCredentialExpired(creds, 1001)).toBe(true);
    expect(isOpenCodeCredentialExpired({ accessToken: "st", tokenExpiresAt: null }, 9e15)).toBe(false);
  });

  it("exports the five-minute refresh window", () => {
    expect(OPENCODE_REFRESH_WINDOW_MS).toBe(5 * 60 * 1000);
  });
});

describe("loadOpenCodeCredentials", () => {
  it("loads active OpenCode connections newest first and skips unusable rows", async () => {
    store.rows.push(
      { id: "old", provider: "opencode", isActive: true, createdAt: "2026-01-01T00:00:00.000Z", accessToken: "st_old" },
      { id: "new", provider: "opencode_zen", isActive: true, createdAt: "2026-03-01T00:00:00.000Z", accessToken: "st_new", providerSpecificData: { orgId: "org_new" } },
      { id: "disabled", provider: "opencode", isActive: false, createdAt: "2026-04-01T00:00:00.000Z", accessToken: "st_disabled" },
      { id: "apikey", provider: "opencode-zen", isActive: true, createdAt: "2026-05-01T00:00:00.000Z", apiKey: "paid-key" },
      { id: "other", provider: "codex", isActive: true, createdAt: "2026-06-01T00:00:00.000Z", accessToken: "st_other" },
    );

    const loaded = await loadOpenCodeCredentials();
    expect(loaded.map((entry) => entry.id)).toEqual(["new", "old"]);
    expect(loaded[0]).toMatchObject({ accessToken: "st_new", orgId: "org_new" });
    expect(loaded[1]).toMatchObject({ accessToken: "st_old" });
  });

  it("fails soft when the database throws", async () => {
    store.getProviderConnections.mockRejectedValueOnce(new Error("db offline"));
    expect(await loadOpenCodeCredentials()).toEqual([]);
  });
});

describe("upsertOpenCodeConnection", () => {
  it("stores the device connection with tokens and device metadata", async () => {
    const now = 1_700_000_000_000;
    const connection = await upsertOpenCodeConnection({
      id: "opencode_1234",
      name: "Team Org",
      accessToken: "st_new",
      refreshToken: "rt_new",
      tokenExpiresAt: now + 3_600_000,
      orgId: "org_1",
      orgName: "Team Org",
      email: "user@example.com",
      now,
    });

    expect(connection).toMatchObject({
      id: "opencode_1234",
      provider: "opencode",
      authType: "oauth",
      name: "Team Org",
      accessToken: "st_new",
      refreshToken: "rt_new",
      expiresAt: new Date(now + 3_600_000).toISOString(),
      email: "user@example.com",
      testStatus: "active",
    });
    expect(connection.providerSpecificData).toMatchObject({
      authMethod: "device",
      orgId: "org_1",
      orgName: "Team Org",
      email: "user@example.com",
      lastRefreshedAt: now,
    });
  });
});

describe("updateOpenCodeTokens", () => {
  it("rewrites the tokens and keeps the org metadata on the connection", async () => {
    store.rows.push({
      id: "conn-1",
      provider: "opencode",
      name: "Account",
      accessToken: "st_old",
      refreshToken: "rt_old",
      providerSpecificData: { authMethod: "device", orgId: "org_1", orgName: "Team", email: "u@example.com" },
    });
    const now = 1_700_000_001_000;
    const updated = await updateOpenCodeTokens("conn-1", {
      accessToken: "st_fresh",
      refreshToken: "rt_fresh",
      tokenExpiresAt: now + 7_200_000,
      orgId: "org_1",
      now,
    });

    expect(updated).toMatchObject({
      accessToken: "st_fresh",
      refreshToken: "rt_fresh",
      expiresAt: new Date(now + 7_200_000).toISOString(),
    });
    expect(updated.providerSpecificData).toMatchObject({
      authMethod: "device",
      orgId: "org_1",
      orgName: "Team",
      email: "u@example.com",
      lastRefreshedAt: now,
    });
  });

  it("keeps the stored refresh token when the update omits one", async () => {
    store.rows.push({
      id: "conn-2",
      provider: "opencode",
      name: "Account",
      accessToken: "st_old",
      refreshToken: "rt_keep",
      providerSpecificData: { authMethod: "device" },
    });
    const updated = await updateOpenCodeTokens("conn-2", {
      accessToken: "st_fresh",
      tokenExpiresAt: 1_700_000_003_600_000,
      now: 1_700_000_000_000,
    });
    expect(updated).toMatchObject({
      accessToken: "st_fresh",
      refreshToken: "rt_keep",
    });
  });
});
