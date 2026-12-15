import { beforeEach, describe, expect, it } from "vitest";
import {
  MAX_SESSIONS_PER_PROVIDER,
  OAUTH_SESSION_TTL_MS,
  _loginSessionCount,
  _resetLoginSessions,
  claimSession,
  cleanupExpiredSessions,
  deleteSession,
  hasLiveSession,
  recordSessionKey,
  releaseSession,
  saveDeviceSession,
  saveSession,
  sweepExpiredSessions,
} from "../../src/lib/oauth/loginSessionStore.js";

const CC = { provider: "commandcode", purpose: "login" };
const CC_DEVICE = { provider: "commandcode", purpose: "device" };
const OC = { provider: "opencode", purpose: "device" };

beforeEach(() => {
  _resetLoginSessions();
});

describe("OAuth login session store", () => {
  it("claims a live session once and refuses a concurrent claim", () => {
    saveDeviceSession({ state: "s1", deviceCode: "dev-1", clientId: "commandcode", now: 1_000, ...CC_DEVICE });
    const first = claimSession("s1", { now: 1_100, ...CC_DEVICE });
    const second = claimSession("s1", { now: 1_101, ...CC_DEVICE });
    expect(first).toMatchObject({
      state: "s1",
      deviceCode: "dev-1",
      clientId: "commandcode",
      provider: "commandcode",
      purpose: "device",
    });
    expect(second).toBeNull();
    expect(_loginSessionCount()).toBe(1);
  });

  it("releases a claim so the next poll can claim it again", () => {
    saveDeviceSession({ state: "s2", deviceCode: "dev-2", now: 1_000, ...CC_DEVICE });
    expect(claimSession("s2", { now: 1_100, ...CC_DEVICE })).not.toBeNull();
    releaseSession("s2");
    expect(claimSession("s2", { now: 1_200, ...CC_DEVICE })).not.toBeNull();
  });

  it("refuses expired sessions and sweeps them", () => {
    saveSession({ state: "old", codeVerifier: "v", now: 1_000, ...CC });
    const after = 1_000 + OAUTH_SESSION_TTL_MS + 1;
    expect(claimSession("old", { now: after, ...CC })).toBeNull();
    saveSession({ state: "new", codeVerifier: "v", now: after, ...CC });
    sweepExpiredSessions(after);
    expect(_loginSessionCount()).toBe(1);
    cleanupExpiredSessions(after - OAUTH_SESSION_TTL_MS);
    expect(_loginSessionCount()).toBe(1);
  });

  it("parks a browser hand-off on an unclaimed live session only", () => {
    saveSession({
      state: "s3",
      codeVerifier: "",
      clientId: "commandcode",
      redirectUri: "http://localhost/cb",
      now: 1_000,
      ...CC,
    });
    expect(recordSessionKey("s3", JSON.stringify({ api_key: "k" }), { now: 1_100, ...CC })).toBe(true);
    const claimed = claimSession("s3", { now: 1_200, ...CC });
    expect(claimed.deviceCode).toBe(JSON.stringify({ api_key: "k" }));
    releaseSession("s3");
    expect(recordSessionKey("s3", JSON.stringify({ api_key: "k2" }), { now: 1_300, ...CC })).toBe(true);
    deleteSession("s3");
    expect(recordSessionKey("s3", "{}", { now: 1_400, ...CC })).toBe(false);
  });

  it("rejects an unknown or expired state in recordSessionKey", () => {
    expect(recordSessionKey("missing", "{}", { now: 1_000, ...CC })).toBe(false);
    saveSession({ state: "expired", codeVerifier: "", now: 1_000, ...CC });
    expect(recordSessionKey("expired", "{}", { now: 1_000 + OAUTH_SESSION_TTL_MS + 1, ...CC })).toBe(false);
  });

  it("deletes consumed sessions", () => {
    saveDeviceSession({ state: "s4", deviceCode: "d", now: 1_000, ...CC_DEVICE });
    deleteSession("s4");
    expect(claimSession("s4", { now: 1_100, ...CC_DEVICE })).toBeNull();
    expect(_loginSessionCount()).toBe(0);
  });

  it("reports only existing, live, unclaimed sessions as live", () => {
    expect(hasLiveSession("missing", { now: 1_000, ...CC })).toBe(false);
    expect(hasLiveSession("", { now: 1_000, ...CC })).toBe(false);

    saveSession({ state: "live", codeVerifier: "", now: 1_000, ...CC });
    expect(hasLiveSession("live", { now: 1_100, ...CC })).toBe(true);
    expect(hasLiveSession("live", { now: 1_000 + OAUTH_SESSION_TTL_MS + 1, ...CC })).toBe(false);

    expect(claimSession("live", { now: 1_200, ...CC })).not.toBeNull();
    expect(hasLiveSession("live", { now: 1_300, ...CC })).toBe(false);
    releaseSession("live");
    expect(hasLiveSession("live", { now: 1_400, ...CC })).toBe(true);
  });

  it("requires a provider and rejects cross-provider or cross-purpose access", () => {
    expect(saveSession({ state: "no-provider", codeVerifier: "" })).toBe(false);
    expect(saveDeviceSession({ state: "no-provider-device", deviceCode: "d" })).toBe(false);

    saveSession({ state: "scoped", codeVerifier: "v", now: 1_000, ...CC });
    expect(hasLiveSession("scoped", { now: 1_100, provider: "opencode" })).toBe(false);
    expect(hasLiveSession("scoped", { now: 1_100, provider: "commandcode", purpose: "device" })).toBe(false);
    expect(hasLiveSession("scoped", { now: 1_100 })).toBe(false);
    expect(claimSession("scoped", { now: 1_100, provider: "opencode" })).toBeNull();
    expect(claimSession("scoped", { now: 1_100, provider: "opencode", purpose: "login" })).toBeNull();
    expect(recordSessionKey("scoped", "{}", { now: 1_100, provider: "opencode" })).toBe(false);
    expect(recordSessionKey("scoped", "{}", { now: 1_100, provider: "commandcode", purpose: "device" })).toBe(false);
    expect(recordSessionKey("scoped", "{}", { now: 1_100, ...CC })).toBe(true);
    expect(claimSession("scoped", { now: 1_200, provider: "commandcode", purpose: "login" })).not.toBeNull();
  });

  it("caps entries per provider so one flow cannot evict another provider's sessions", () => {
    saveDeviceSession({ state: "opencode-victim", deviceCode: "dev-oc", now: 1_000, ...OC });
    for (let i = 0; i < MAX_SESSIONS_PER_PROVIDER + 5; i++) {
      saveSession({ state: `cc-${i}`, codeVerifier: "", now: 2_000 + i, ...CC });
    }
    expect(hasLiveSession("opencode-victim", { now: 10_000, ...OC })).toBe(true);
    for (let i = 0; i < 5; i++) {
      expect(hasLiveSession(`cc-${i}`, { now: 10_000, ...CC })).toBe(false);
    }
    expect(hasLiveSession("cc-5", { now: 10_000, ...CC })).toBe(true);
    expect(_loginSessionCount()).toBe(MAX_SESSIONS_PER_PROVIDER + 1);
  });
});
