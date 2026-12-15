import { beforeEach, describe, expect, it } from "vitest";
import {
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

beforeEach(() => {
  _resetLoginSessions();
});

describe("OAuth login session store", () => {
  it("claims a live session once and refuses a concurrent claim", () => {
    saveDeviceSession({ state: "s1", deviceCode: "dev-1", clientId: "commandcode", now: 1_000 });
    const first = claimSession("s1", 1_100);
    const second = claimSession("s1", 1_101);
    expect(first).toMatchObject({ state: "s1", deviceCode: "dev-1", clientId: "commandcode" });
    expect(second).toBeNull();
    expect(_loginSessionCount()).toBe(1);
  });

  it("releases a claim so the next poll can claim it again", () => {
    saveDeviceSession({ state: "s2", deviceCode: "dev-2", now: 1_000 });
    expect(claimSession("s2", 1_100)).not.toBeNull();
    releaseSession("s2");
    expect(claimSession("s2", 1_200)).not.toBeNull();
  });

  it("refuses expired sessions and sweeps them", () => {
    saveSession({ state: "old", codeVerifier: "v", now: 1_000 });
    const after = 1_000 + OAUTH_SESSION_TTL_MS + 1;
    expect(claimSession("old", after)).toBeNull();
    saveSession({ state: "new", codeVerifier: "v", now: after });
    sweepExpiredSessions(after);
    expect(_loginSessionCount()).toBe(1);
    cleanupExpiredSessions(after - OAUTH_SESSION_TTL_MS);
    expect(_loginSessionCount()).toBe(1);
  });

  it("parks a browser hand-off on an unclaimed live session only", () => {
    saveSession({ state: "s3", codeVerifier: "", clientId: "commandcode", redirectUri: "http://localhost/cb", now: 1_000 });
    expect(recordSessionKey("s3", JSON.stringify({ api_key: "k" }), 1_100)).toBe(true);
    const claimed = claimSession("s3", 1_200);
    expect(claimed.deviceCode).toBe(JSON.stringify({ api_key: "k" }));
    releaseSession("s3");
    expect(recordSessionKey("s3", JSON.stringify({ api_key: "k2" }), 1_300)).toBe(true);
    deleteSession("s3");
    expect(recordSessionKey("s3", "{}", 1_400)).toBe(false);
  });

  it("rejects an unknown or expired state in recordSessionKey", () => {
    expect(recordSessionKey("missing", "{}", 1_000)).toBe(false);
    saveSession({ state: "expired", codeVerifier: "", now: 1_000 });
    expect(recordSessionKey("expired", "{}", 1_000 + OAUTH_SESSION_TTL_MS + 1)).toBe(false);
  });

  it("deletes consumed sessions", () => {
    saveDeviceSession({ state: "s4", deviceCode: "d", now: 1_000 });
    deleteSession("s4");
    expect(claimSession("s4", 1_100)).toBeNull();
    expect(_loginSessionCount()).toBe(0);
  });

  it("reports only existing, live, unclaimed sessions as live", () => {
    expect(hasLiveSession("missing", 1_000)).toBe(false);
    expect(hasLiveSession("", 1_000)).toBe(false);

    saveSession({ state: "live", codeVerifier: "", now: 1_000 });
    expect(hasLiveSession("live", 1_100)).toBe(true);
    expect(hasLiveSession("live", 1_000 + OAUTH_SESSION_TTL_MS + 1)).toBe(false);

    expect(claimSession("live", 1_200)).not.toBeNull();
    expect(hasLiveSession("live", 1_300)).toBe(false);
    releaseSession("live");
    expect(hasLiveSession("live", 1_400)).toBe(true);
  });
});
