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
  createProviderConnection: vi.fn(async (data) => {
    const now = new Date().toISOString();
    const existing = store.rows.find((row) => row.id === data.id);
    const row = existing || {
      id: data.id || `uuid-${++store.seq}`,
      createdAt: now,
    };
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
}));

import {
  COMMANDCODE_CALLBACK_PATH,
  COMMANDCODE_GENERATE_URL,
  COMMANDCODE_RELAY_PATH,
  COMMANDCODE_STUDIO_AUTH_URL,
  loadCommandCodeCredentials,
  parseCommandCodeCredentials,
  upsertCommandCodeConnection,
} from "../../src/lib/oauth/commandcodeCredentials.js";

beforeEach(() => {
  store.rows.length = 0;
  store.seq = 0;
  vi.clearAllMocks();
});

describe("Command Code endpoint constants", () => {
  it("uses the JS gateway callback/relay routes and the studio auth URL", () => {
    expect(COMMANDCODE_GENERATE_URL).toBe("https://api.commandcode.ai/alpha/generate");
    expect(COMMANDCODE_STUDIO_AUTH_URL).toBe("https://commandcode.ai/studio/auth/cli");
    expect(COMMANDCODE_CALLBACK_PATH).toBe("/api/oauth/commandcode/callback");
    expect(COMMANDCODE_RELAY_PATH).toBe("/api/oauth/commandcode/relay.mjs");
  });
});

describe("parseCommandCodeCredentials", () => {
  it("reads accessToken or the stored apiKey and account labels", () => {
    expect(parseCommandCodeCredentials({
      id: "c1",
      accessToken: "user_abc",
      providerSpecificData: { userId: "u1", userName: "Alwa", baseUrl: "https://api.commandcode.ai/alpha/generate" },
    })).toMatchObject({
      id: "c1",
      accessToken: "user_abc",
      userId: "u1",
      userName: "Alwa",
    });
    expect(parseCommandCodeCredentials(JSON.stringify({
      access_token: "user_json",
      user_id: "u2",
      user_name: "Json User",
    }))).toMatchObject({
      accessToken: "user_json",
      userId: "u2",
      userName: "Json User",
    });
    expect(parseCommandCodeCredentials({ apiKey: "user_key_only" })).toMatchObject({
      accessToken: "user_key_only",
    });
  });

  it("rejects malformed payloads and missing keys", () => {
    expect(parseCommandCodeCredentials("not json")).toBeNull();
    expect(parseCommandCodeCredentials({ userId: "only-id" })).toBeNull();
    expect(parseCommandCodeCredentials(null)).toBeNull();
  });
});

describe("loadCommandCodeCredentials", () => {
  it("loads the newest enabled Command Code connection", async () => {
    store.rows.push(
      { id: "old", provider: "commandcode", isActive: true, createdAt: "2026-01-01T00:00:00.000Z", accessToken: "user_old" },
      { id: "new", provider: "commandcode", isActive: true, createdAt: "2026-02-01T00:00:00.000Z", accessToken: "user_new" },
      { id: "off", provider: "commandcode", isActive: false, createdAt: "2026-03-01T00:00:00.000Z", accessToken: "user_off" },
      { id: "other", provider: "opencode", isActive: true, createdAt: "2026-04-01T00:00:00.000Z", accessToken: "user_other" },
    );
    expect(await loadCommandCodeCredentials()).toMatchObject({ id: "new", accessToken: "user_new" });
  });

  it("returns null when there is no connection or the read fails", async () => {
    expect(await loadCommandCodeCredentials()).toBeNull();
    store.getProviderConnections.mockRejectedValueOnce(new Error("db offline"));
    expect(await loadCommandCodeCredentials()).toBeNull();
  });
});

describe("upsertCommandCodeConnection", () => {
  it("stores a sign-in connection with oauth auth and CLI headers", async () => {
    const now = 1_700_000_000_000;
    const connection = await upsertCommandCodeConnection({
      id: "commandcode_1234",
      name: "Fixture Account",
      accessToken: "user_fixture",
      userId: "user-1",
      userName: "Fixture Account",
      now,
    });
    expect(connection).toMatchObject({
      id: "commandcode_1234",
      provider: "commandcode",
      authType: "oauth",
      name: "Fixture Account",
      apiKey: "user_fixture",
      accessToken: "user_fixture",
      testStatus: "active",
    });
    expect(connection.providerSpecificData).toMatchObject({
      authMethod: "commandcode",
      userId: "user-1",
      userName: "Fixture Account",
      baseUrl: COMMANDCODE_GENERATE_URL,
    });
  });

  it("derives the account label from user name, user id, then timestamp suffix", async () => {
    const byName = await upsertCommandCodeConnection({
      accessToken: "k1",
      userName: "Alice",
      userId: "uid-1",
      now: 123456,
    });
    expect(byName.name).toBe("Alice");

    const byId = await upsertCommandCodeConnection({
      accessToken: "k2",
      userId: "uid-2",
      now: 123456,
    });
    expect(byId.name).toBe("uid-2");
    expect(byId.id).toMatch(/^commandcode_/);

    const fallback = await upsertCommandCodeConnection({
      accessToken: "k3",
      now: 987654,
    });
    expect(fallback.name).toBe("Command Code (Account #7654)");
  });
});
