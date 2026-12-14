import { beforeEach, describe, expect, it } from "vitest";

import {
  OAUTH_ATTEMPT_TTL_MS,
  _oauthAttemptCount,
  _resetOAuthAttempts,
  consumeOAuthAttempt,
  registerOAuthAttempt,
} from "../../src/lib/oauth/attemptStore.js";

const base = { provider: "codex", redirectUri: "http://localhost:8080/callback", codeVerifier: "verifier-123" };

beforeEach(() => {
  _resetOAuthAttempts();
});

describe("OAuth attempt store", () => {
  it("accepts a fresh attempt once", () => {
    expect(registerOAuthAttempt({ ...base, state: "s1" })).toBe(true);
    expect(_oauthAttemptCount()).toBe(1);

    expect(consumeOAuthAttempt({ state: "s1", provider: "codex", codeVerifier: "verifier-123" })).toMatchObject({ ok: true });
    expect(_oauthAttemptCount()).toBe(0);
  });

  it("rejects a replay of the same state", () => {
    registerOAuthAttempt({ ...base, state: "s2" });
    expect(consumeOAuthAttempt({ state: "s2", provider: "codex", codeVerifier: "verifier-123" }).ok).toBe(true);
    expect(consumeOAuthAttempt({ state: "s2", provider: "codex", codeVerifier: "verifier-123" })).toMatchObject({ ok: false, reason: "unknown" });
  });

  it("rejects an expired attempt and removes it", () => {
    const start = 1_000_000;
    registerOAuthAttempt({ ...base, state: "s3", now: start });
    const result = consumeOAuthAttempt({
      state: "s3",
      provider: "codex",
      codeVerifier: "verifier-123",
      now: start + OAUTH_ATTEMPT_TTL_MS + 1,
    });
    expect(result).toMatchObject({ ok: false, reason: "expired" });
    expect(_oauthAttemptCount()).toBe(0);
  });

  it("rejects a provider mismatch without burning the attempt", () => {
    registerOAuthAttempt({ ...base, state: "s4" });
    expect(consumeOAuthAttempt({ state: "s4", provider: "claude", codeVerifier: "verifier-123" })).toMatchObject({ ok: false, reason: "provider-mismatch" });
    expect(consumeOAuthAttempt({ state: "s4", provider: "codex", codeVerifier: "verifier-123" }).ok).toBe(true);
  });

  it("rejects a wrong PKCE verifier", () => {
    registerOAuthAttempt({ ...base, state: "s5" });
    expect(consumeOAuthAttempt({ state: "s5", provider: "codex", codeVerifier: "wrong" })).toMatchObject({ ok: false, reason: "verifier-mismatch" });
  });

  it("rejects unknown and missing states", () => {
    expect(consumeOAuthAttempt({ state: "nope", provider: "codex" })).toMatchObject({ ok: false, reason: "unknown" });
    expect(consumeOAuthAttempt({ state: "", provider: "codex" })).toMatchObject({ ok: false, reason: "missing" });
  });

  it("lets only one of two concurrent exchanges win", () => {
    registerOAuthAttempt({ ...base, state: "s6" });
    const first = consumeOAuthAttempt({ state: "s6", provider: "codex", codeVerifier: "verifier-123" });
    const second = consumeOAuthAttempt({ state: "s6", provider: "codex", codeVerifier: "verifier-123" });
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(false);
  });

  it("sweeps expired entries on the next registration", () => {
    const start = 2_000_000;
    registerOAuthAttempt({ ...base, state: "old", now: start });
    registerOAuthAttempt({ ...base, state: "new", now: start + OAUTH_ATTEMPT_TTL_MS + 5 });
    expect(_oauthAttemptCount()).toBe(1);
  });

  it("does not overwrite an existing attempt on a duplicate register", () => {
    registerOAuthAttempt({ ...base, state: "s7", codeVerifier: "first" });
    expect(registerOAuthAttempt({ ...base, state: "s7", codeVerifier: "second" })).toBe(false);
    expect(consumeOAuthAttempt({ state: "s7", provider: "codex", codeVerifier: "first" }).ok).toBe(true);
  });

  it("ignores registrations without a state", () => {
    expect(registerOAuthAttempt({ provider: "codex" })).toBe(false);
    expect(_oauthAttemptCount()).toBe(0);
  });
});
