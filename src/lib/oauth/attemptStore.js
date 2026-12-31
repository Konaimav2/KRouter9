// Server-side OAuth attempt store for the authorize → exchange handshake.
//
// Before this, `state` was minted in the browser flow and echoed straight back to
// `exchangeTokens` with no server record: any code that reached the callback could
// be redeemed, and a replayed state was accepted. An attempt is registered when the
// auth URL is generated, is bound to the provider + redirect URI + PKCE verifier,
// expires after 15 minutes, and is single-use.
//
// Exceptions (documented, not accidental): trae/windsurf/zed receive their state
// from the IDE's own local callback, and raw-JWT paste flows never run authorize,
// so neither registers an attempt here.

import { createHash } from "node:crypto";

export const OAUTH_ATTEMPT_TTL_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 500;

const attempts = new Map();

function hashVerifier(codeVerifier) {
  if (typeof codeVerifier !== "string" || !codeVerifier) return null;
  return createHash("sha256").update(codeVerifier).digest("hex");
}

function sweep(now = Date.now()) {
  for (const [state, record] of attempts) {
    if (record.expiresAt <= now) attempts.delete(state);
  }
}

export function registerOAuthAttempt({ state, provider, redirectUri, codeVerifier, now = Date.now() }) {
  if (!state || !provider) return false;
  sweep(now);
  // Never overwrite an existing attempt: a duplicate register would replace the
  // PKCE hash and make the legitimate verifier fail later.
  if (attempts.has(state)) return false;
  if (attempts.size >= MAX_ATTEMPTS) {
    // Drop the oldest entry; a full store means a burst, never a queue.
    const oldest = [...attempts.entries()].sort((a, b) => a[1].createdAt - b[1].createdAt)[0];
    if (oldest) attempts.delete(oldest[0]);
  }
  attempts.set(state, {
    provider,
    redirectUri: redirectUri || null,
    codeVerifierHash: hashVerifier(codeVerifier),
    createdAt: now,
    expiresAt: now + OAUTH_ATTEMPT_TTL_MS,
  });
  return true;
}

export function consumeOAuthAttempt({ state, provider, codeVerifier, now = Date.now() }) {
  if (!state) return { ok: false, reason: "missing" };
  const record = attempts.get(state);
  if (!record) return { ok: false, reason: "unknown" };
  if (record.expiresAt <= now) {
    attempts.delete(state);
    return { ok: false, reason: "expired" };
  }
  if (provider && record.provider !== provider) {
    // Do not delete: a mismatched provider must not burn someone else's attempt.
    return { ok: false, reason: "provider-mismatch" };
  }
  if (record.codeVerifierHash && hashVerifier(codeVerifier) !== record.codeVerifierHash) {
    return { ok: false, reason: "verifier-mismatch" };
  }
  // Single use: the delete happens synchronously before any await, so concurrent
  // double-exchange can only win once.
  attempts.delete(state);
  return { ok: true, record };
}

// Test/diagnostic helpers — never exposed over HTTP.
export function _resetOAuthAttempts() {
  attempts.clear();
}

export function _oauthAttemptCount() {
  return attempts.size;
}
