// In-flight provider OAuth sessions: state, PKCE verifier/device code, and the
// claim lifecycle the device flows use. This is the in-process adaptation of
// the Rust fork's `oauth_sessions` table — the gateway keeps OAuth attempts in
// memory (see attemptStore.js) and has no oauth_sessions schema.
//
// A session is claimed while one caller talks to the upstream, so a second poll
// cannot exchange the same state twice. The caller releases the claim when the
// upstream is not ready yet and deletes it once tokens are stored or the flow
// is consumed.
//
// Sessions are namespaced by provider + purpose so one flow can only see and
// consume states it minted itself. Eviction is capped per provider as well as
// globally, so an unauthenticated start endpoint for one provider can never
// evict another provider's pending flows.

export const OAUTH_SESSION_TTL_MS = 15 * 60 * 1000;
export const MAX_SESSIONS = 500;
export const MAX_SESSIONS_PER_PROVIDER = 100;

const sessions = new Map();

function isLive(record, now) {
  return Boolean(record) && record.createdAt >= now - OAUTH_SESSION_TTL_MS;
}

function sweep(now = Date.now()) {
  for (const [state, record] of sessions) {
    if (!isLive(record, now)) sessions.delete(state);
  }
}

function normalizeScope(options) {
  if (!options || typeof options !== "object") {
    return { provider: "", purpose: "", now: Date.now() };
  }
  const now = Number.isFinite(options.now) ? options.now : Date.now();
  return {
    provider: typeof options.provider === "string" ? options.provider.trim() : "",
    purpose: typeof options.purpose === "string" ? options.purpose.trim() : "",
    now,
  };
}

function scopeMatches(record, provider, purpose) {
  if (!record || !provider) return false;
  if (record.provider !== provider) return false;
  if (purpose && record.purpose !== purpose) return false;
  return true;
}

function oldestForProvider(provider) {
  let count = 0;
  let oldest = null;
  for (const [state, record] of sessions) {
    if (record.provider !== provider) continue;
    count += 1;
    if (!oldest || record.createdAt < oldest.record.createdAt) {
      oldest = { state, record };
    }
  }
  return { count, oldest };
}

function evictOldestOverall() {
  let oldest = null;
  for (const [state, record] of sessions) {
    if (!oldest || record.createdAt < oldest.record.createdAt) {
      oldest = { state, record };
    }
  }
  if (oldest) sessions.delete(oldest.state);
}

function evictIfFull(provider) {
  // Per-provider cap: a single flow/attacker only churns its own provider's
  // oldest entries, never another provider's pending sessions.
  const own = oldestForProvider(provider);
  if (own.count >= MAX_SESSIONS_PER_PROVIDER && own.oldest) {
    sessions.delete(own.oldest.state);
  }
  if (sessions.size < MAX_SESSIONS) return;
  // Global cap fallback: prefer evicting one of the incoming provider's own
  // entries so a flood on one provider still cannot displace the others.
  const refreshedOwn = oldestForProvider(provider);
  if (refreshedOwn.oldest) {
    sessions.delete(refreshedOwn.oldest.state);
    return;
  }
  evictOldestOverall();
}

export function saveSession({
  state,
  codeVerifier = "",
  clientId = "",
  redirectUri = "",
  provider = "",
  purpose = "login",
  now = Date.now(),
}) {
  if (!state || typeof provider !== "string" || !provider.trim()) return false;
  const scopeProvider = provider.trim();
  const scopePurpose = typeof purpose === "string" && purpose.trim() ? purpose.trim() : "login";
  sweep(now);
  evictIfFull(scopeProvider);
  sessions.set(state, {
    state,
    provider: scopeProvider,
    purpose: scopePurpose,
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
  provider = "",
  purpose = "device",
  now = Date.now(),
}) {
  if (!state || typeof provider !== "string" || !provider.trim()) return false;
  const scopeProvider = provider.trim();
  const scopePurpose = typeof purpose === "string" && purpose.trim() ? purpose.trim() : "device";
  sweep(now);
  evictIfFull(scopeProvider);
  sessions.set(state, {
    state,
    provider: scopeProvider,
    purpose: scopePurpose,
    codeVerifier: "",
    deviceCode: deviceCode || "",
    clientId: clientId || "",
    redirectUri: redirectUri || "",
    createdAt: now,
    claimedAt: null,
  });
  return true;
}

/** True only for an existing, live, unclaimed session matching provider/purpose. */
export function hasLiveSession(state, options = {}) {
  if (!state) return false;
  const { provider, purpose, now } = normalizeScope(options);
  if (!provider) return false;
  const record = sessions.get(state);
  return Boolean(record)
    && record.claimedAt === null
    && isLive(record, now)
    && scopeMatches(record, provider, purpose);
}

/**
 * Parks the payload a browser hand-off posted back on a live, unclaimed
 * session. Returns false for an unknown, expired, claimed or mismatched state.
 */
export function recordSessionKey(state, payload, options = {}) {
  if (!state) return false;
  const { provider, purpose, now } = normalizeScope(options);
  if (!provider) return false;
  const record = sessions.get(state);
  if (!record || record.claimedAt !== null || !isLive(record, now)) return false;
  if (!scopeMatches(record, provider, purpose)) return false;
  record.deviceCode = payload;
  return true;
}

/**
 * Marks the session in use and returns a copy. Unknown, expired, claimed or
 * mismatched states return null.
 */
export function claimSession(state, options = {}) {
  if (!state) return null;
  const { provider, purpose, now } = normalizeScope(options);
  if (!provider) return null;
  const record = sessions.get(state);
  if (!record || record.claimedAt !== null || !isLive(record, now)) return null;
  if (!scopeMatches(record, provider, purpose)) return null;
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
