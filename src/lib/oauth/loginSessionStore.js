// In-flight provider OAuth sessions: state, PKCE verifier/device code, and the
// claim lifecycle the device flows use. This is the in-process adaptation of
// the Rust fork's `oauth_sessions` table — the gateway keeps OAuth attempts in
// memory (see attemptStore.js) and has no oauth_sessions schema.
//
// A session is claimed while one caller talks to the upstream, so a second poll
// cannot exchange the same state twice. The caller releases the claim when the
// upstream is not ready yet and deletes it once tokens are stored or the flow
// is consumed.

export const OAUTH_SESSION_TTL_MS = 15 * 60 * 1000;
const MAX_SESSIONS = 500;

const sessions = new Map();

function isLive(record, now) {
  return Boolean(record) && record.createdAt >= now - OAUTH_SESSION_TTL_MS;
}

function sweep(now = Date.now()) {
  for (const [state, record] of sessions) {
    if (!isLive(record, now)) sessions.delete(state);
  }
}

function evictIfFull() {
  if (sessions.size < MAX_SESSIONS) return;
  const oldest = [...sessions.entries()].sort((a, b) => a[1].createdAt - b[1].createdAt)[0];
  if (oldest) sessions.delete(oldest[0]);
}

export function saveSession({
  state,
  codeVerifier = "",
  clientId = "",
  redirectUri = "",
  now = Date.now(),
}) {
  if (!state) return false;
  sweep(now);
  evictIfFull();
  sessions.set(state, {
    state,
    codeVerifier: codeVerifier || "",
    deviceCode: null,
    clientId: clientId || "",
    redirectUri: redirectUri || "",
    createdAt: now,
    claimedAt: null,
  });
  return true;
}

export function saveDeviceSession({
  state,
  deviceCode = "",
  clientId = "",
  redirectUri = "",
  now = Date.now(),
}) {
  if (!state) return false;
  sweep(now);
  evictIfFull();
  sessions.set(state, {
    state,
    codeVerifier: "",
    deviceCode: deviceCode || "",
    clientId: clientId || "",
    redirectUri: redirectUri || "",
    createdAt: now,
    claimedAt: null,
  });
  return true;
}

/** True only for an existing, live (within TTL) and unclaimed session. */
export function hasLiveSession(state, now = Date.now()) {
  if (!state) return false;
  const record = sessions.get(state);
  return Boolean(record) && record.claimedAt === null && isLive(record, now);
}

/**
 * Parks the payload a browser hand-off posted back on a live, unclaimed
 * session. Returns false for an unknown, expired or already-claimed state.
 */
export function recordSessionKey(state, payload, now = Date.now()) {
  if (!state) return false;
  const record = sessions.get(state);
  if (!record || record.claimedAt !== null || !isLive(record, now)) return false;
  record.deviceCode = payload;
  return true;
}

/**
 * Marks the session in use and returns a copy. Unknown, expired or claimed
 * states return null.
 */
export function claimSession(state, now = Date.now()) {
  if (!state) return null;
  const record = sessions.get(state);
  if (!record || record.claimedAt !== null || !isLive(record, now)) return null;
  record.claimedAt = now;
  return { ...record };
}

/** Returns a claimed session to the pool so the next poll can claim it again. */
export function releaseSession(state) {
  const record = sessions.get(state);
  if (record) record.claimedAt = null;
}

/** Consumes the session once tokens are stored or the hand-off is rejected. */
export function deleteSession(state) {
  sessions.delete(state);
}

/** Deletes every session created before `olderThanMs`. */
export function cleanupExpiredSessions(olderThanMs) {
  for (const [state, record] of sessions) {
    if (record.createdAt < olderThanMs) sessions.delete(state);
  }
}

export function sweepExpiredSessions(now = Date.now()) {
  cleanupExpiredSessions(now - OAUTH_SESSION_TTL_MS);
}

// Test/diagnostic helpers — never exposed over HTTP.
export function _resetLoginSessions() {
  sessions.clear();
}

export function _loginSessionCount() {
  return sessions.size;
}
