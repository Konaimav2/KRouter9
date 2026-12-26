import { ERROR_RULES, MODEL_SCOPED_ERROR_TEXTS, BACKOFF_CONFIG, TRANSIENT_COOLDOWN_MS, CONTENT_POLICY_REFUSAL_TEXTS, PERSISTENT_FORBIDDEN_TEXTS } from "../config/errorConfig.js";

const URL_IN_ERROR = /https?:\/\/[^\s"'<>]+/gi;

export function isContentPolicyRefusal(errorText) {
  // Strip URLs first: OpenCode's FreeUsageLimitError carries
  // `utm_medium=refusal` in its help URL, which must not turn a 429 quota
  // error into a non-retryable content-policy refusal.
  const raw = typeof errorText === "string" ? errorText : JSON.stringify(errorText) || "";
  const lower = raw.replace(URL_IN_ERROR, " ").toLowerCase();
  return CONTENT_POLICY_REFUSAL_TEXTS.some((text) => lower.includes(text));
}

/**
 * Calculate exponential backoff cooldown for rate limits (429)
 * Level 1: 1s, Level 2: 2s, Level 3: 4s... → max 4 min
 * @param {number} backoffLevel - Current backoff level
 * @returns {number} Cooldown in milliseconds
 */
export function getQuotaCooldown(backoffLevel = 0) {
  const level = Math.max(0, backoffLevel - 1);
  const cooldown = BACKOFF_CONFIG.base * Math.pow(2, level);
  return Math.min(cooldown, BACKOFF_CONFIG.max);
}

// Statuses that indicate the REQUEST is bad, not the account/provider. Retrying
// another account cannot fix these, so they must not lock or cooldown a healthy
// account.
const CLIENT_FAULT_STATUSES = new Set([400, 406, 413, 422]);
// Explicit bad-request signals in the message.
const CLIENT_FAULT_HINTS = [
  "invalid request",
  "improperly formed",
  "invalid_parameter",
  "invalid parameter",
  "unsupported parameter",
  "context length",
  "maximum context",
  "too long",
  "too large",
  "payload too large",
  "request body too large",
  "relay egress",
  "validation error",
];

/**
 * Provider/account fault signals. These MUST win over a client-fault status:
 * a 400 whose body says "quota exceeded" or "rate limit" is an account fault
 * and must still rotate. Mirrors the text rules in errorConfig.js.
 */
const PROVIDER_FAULT_HINTS = [
  "rate limit",
  "too many requests",
  "quota",
  "exhausted",
  "insufficient",
  "billing",
  "freeusagelimit",
  "usage limit",
  "usage_limit",
  "capacity",
  "overloaded",
  "no credentials",
  "request not allowed",
  "invalid api key",
  "invalid token",
  "unauthorized",
  "not eligible",
  "validation_required",
];

/**
 * Whether an error is the caller's fault (bad request) rather than the
 * account's/provider's. Such errors should NOT lock the current account.
 * Provider-fault text wins, so an account-specific 400 (quota/config) still
 * rotates instead of pinning routing to a broken account.
 */
export function isClientFault(status, errorText) {
  if (status === 410 || isContentPolicyRefusal(errorText)) return true;
  const lower = errorText
    ? (typeof errorText === "string" ? errorText : JSON.stringify(errorText)).toLowerCase()
    : "";
  // Locally generated validation errors are definitively client faults, even
  // if the reflected value contains provider-fault phrasing. Without this, a
  // request like reasoning_effort:"no credentials" would lock every account.
  if (lower.includes("invalid reasoning level")) return true;
  // Server-status semantics win for 5xx: text hints apply to 4xx/unknown only,
  // so a genuine transient (e.g. 503 "queue too long") still falls back.
  if (status >= 500) return false;
  if (PROVIDER_FAULT_HINTS.some((h) => lower.includes(h))) return false;
  if (status === 403 && PERSISTENT_FORBIDDEN_TEXTS.some((h) => lower.includes(h))) return true;
  if (CLIENT_FAULT_HINTS.some((h) => lower.includes(h))) return true;
  return CLIENT_FAULT_STATUSES.has(status) && !PROVIDER_FAULT_HINTS.some((h) => lower.includes(h));
}

/**
 * Check if error should trigger account fallback (switch to next account)
 * Config-driven: matches ERROR_RULES top-to-bottom (text rules first, then status)
 * @param {number} status - HTTP status code
 * @param {string} errorText - Error message text
 * @param {number} backoffLevel - Current backoff level for exponential backoff
 * @returns {{ shouldFallback: boolean, cooldownMs: number, newBackoffLevel?: number }}
 */
export function checkFallbackError(status, errorText, backoffLevel = 0, provider = null) {
  const lowerError = errorText
    ? (typeof errorText === "string" ? errorText : JSON.stringify(errorText)).toLowerCase()
    : "";

  const matchRule = (rule) => {
    // Text-based rule: match substring in error message
    if (rule.text && lowerError && lowerError.includes(rule.text)) {
      if (rule.backoff) {
        const newLevel = Math.min(backoffLevel + 1, BACKOFF_CONFIG.maxLevel);
        return { shouldFallback: true, cooldownMs: getQuotaCooldown(newLevel), newBackoffLevel: newLevel };
      }
      return { shouldFallback: true, cooldownMs: rule.cooldownMs };
    }

    // Status-based rule: match HTTP status code
    if (rule.status && rule.status === status) {
      if (rule.backoff) {
        const newLevel = Math.min(backoffLevel + 1, BACKOFF_CONFIG.maxLevel);
        return { shouldFallback: true, cooldownMs: getQuotaCooldown(newLevel), newBackoffLevel: newLevel };
      }
      return { shouldFallback: true, cooldownMs: rule.cooldownMs };
    }
    return null;
  };

  // Provider-scoped rules are explicit account faults and win over the generic
  // client-fault classification (e.g. CodeBuddy Intl gateway blocks).
  for (const rule of ERROR_RULES) {
    if (!rule.provider || rule.provider !== provider) continue;
    const matched = matchRule(rule);
    if (matched) return matched;
  }

  // Client faults never fall back: retrying another account/model with the
  // same bad request cannot succeed (e.g. 413 payload too large).
  if (isClientFault(status, errorText)) {
    return { shouldFallback: false, cooldownMs: 0 };
  }

  for (const rule of ERROR_RULES) {
    if (rule.provider) continue;
    const matched = matchRule(rule);
    if (matched) return matched;
  }

  // Request-scoped client errors that matched no rule above: a 400 caused by the
  // request itself (context overflow, malformed body, unsupported parameter) says
  // nothing about the credential, so cooling the account down only removes a
  // healthy connection from rotation. With a single connection it is worse: every
  // later request in the window fails with a copy of this very error
  // ("all 1 accounts locked for <model> | lastError=[400]: ..."), which hides the
  // real cause from the caller and makes unrelated sessions look like they hit the
  // same limit. Hand the upstream error back for this request instead.
  // Account-scoped statuses keep their rules above (401/402/403/404/429), and the
  // text rules still win for rate-limit / quota / capacity wording.
  if (status >= 400 && status < 500 && status !== 401 && status !== 402 && status !== 403 && status !== 429) {
    // `requestScoped` names the same fact combo rotation already acts on via
    // isModelScopedError: the request (not the credential) is what failed.
    return { shouldFallback: false, cooldownMs: 0, requestScoped: true };
  }

  // Default: transient cooldown for any unmatched error
  return { shouldFallback: true, cooldownMs: TRANSIENT_COOLDOWN_MS };
}

/**
 * Whether a failed request is scoped to the MODEL rather than the credential.
 *
 * A combo exists to try several models in turn, so a member that this account
 * cannot serve (unentitled slug, retired model) should not end the whole combo.
 * checkFallbackError() deliberately returns shouldFallback:false for generic
 * 4xx so a request-scoped fault does not cool down a healthy *account* — that
 * reasoning is right for account rotation but wrong for model rotation, so
 * combo rotation checks this first. #4271
 *
 * @param {number} status - HTTP status code
 * @param {string} errorText - Error message text
 * @returns {boolean} true when the failure says "this model can't serve it"
 */
/**
 * Lock TTL for a model-scoped failure on one account (unentitled slug, retired
 * model, plan-gated model). Short: entitlements change slowly, but a false
 * positive must not sideline a healthy account for long. Matches the 5min
 * sticky-fallback convention. Cleared early on success (clearAccountError).
 */
export const MODEL_SCOPED_LOCK_MS = 5 * 60 * 1000;

export function isModelScopedError(status, errorText, modelId = null) {
  if (isContentPolicyRefusal(errorText)) return false;
  // A retired model is still model-scoped diagnostically, but the anchored
  // account-lock path must not park a credential or retry a permanent 410.
  if (status === 410 && modelId) return false;
  // Only 4xx: a 5xx is a server fault and already falls back everywhere.
  if (!(status >= 400 && status < 500)) return false;

  // Explicit account-scoped statuses stay account-scoped even if the wording
  // happens to mention a model (e.g. a 403 on a specific slug is a permission
  // problem, and cooling/rotating the account is the right response).
  if (status === 401 || status === 402 || status === 403 || status === 429) return false;

  const lower = errorText
    ? (typeof errorText === "string" ? errorText : JSON.stringify(errorText)).toLowerCase()
    : "";
  if (!lower) return false;

  const hit = MODEL_SCOPED_ERROR_TEXTS.some((text) => lower.includes(text));
  if (!hit) return false;

  // Optional anchor: when the caller names the model, require it (or its model
  // family) to appear in the text. Prevents request-controlled 400s (e.g. a
  // tool/param validation error that happens to contain a scoped phrase) from
  // locking a valid model.
  // No anchor (combo path) keeps legacy phrase-only behavior.
  if (modelId) {
    const tail = String(modelId).includes("/") ? String(modelId).split("/").pop() : String(modelId);
    if (!tail) return false;
    const needle = tail.toLowerCase().replace(/\[[^\]]*\]$/, "");
    if (lower.includes(needle)) return true;
    // Upstreams name the FAMILY, not the exact id: asking Codex for
    // "gpt-6.1-sol" on an unentitled plan answers
    // `The 'gpt-6-sol' model is not supported when using Codex ...`.
    // Requiring an exact id match made that a client fault, so no other account
    // was tried and a single wrong-plan credential failed the whole provider.
    // Accept family + descriptor together (both must appear) — still anchored
    // enough that "tool web_search is not supported when using streaming" misses.
    const family = needle.match(/^[a-z]+[-_.]?\d+/)?.[0];
    const descriptor = needle.match(/[a-z]+$/)?.[0];
    if (family && family.length >= 4 && descriptor && descriptor.length >= 2
      && lower.includes(family) && lower.includes(descriptor)) {
      return true;
    }
    return false;
  }
  return true;
}

/**
 * Check if account is currently unavailable (cooldown not expired)
 */
export function isAccountUnavailable(unavailableUntil) {
  if (!unavailableUntil) return false;
  return new Date(unavailableUntil).getTime() > Date.now();
}

/**
 * Calculate unavailable until timestamp
 */
export function getUnavailableUntil(cooldownMs) {
  return new Date(Date.now() + cooldownMs).toISOString();
}

/**
 * Get the earliest rateLimitedUntil from a list of accounts
 * @param {Array} accounts - Array of account objects with rateLimitedUntil
 * @returns {string|null} Earliest rateLimitedUntil ISO string, or null
 */
export function getEarliestRateLimitedUntil(accounts) {
  let earliest = null;
  const now = Date.now();
  for (const acc of accounts) {
    if (!acc.rateLimitedUntil) continue;
    const until = new Date(acc.rateLimitedUntil).getTime();
    if (until <= now) continue;
    if (!earliest || until < earliest) earliest = until;
  }
  if (!earliest) return null;
  return new Date(earliest).toISOString();
}

/**
 * Format rateLimitedUntil to human-readable "reset after Xm Ys"
 * @param {string} rateLimitedUntil - ISO timestamp
 * @returns {string} e.g. "reset after 2m 30s"
 */
export function formatRetryAfter(rateLimitedUntil) {
  if (!rateLimitedUntil) return "";
  const diffMs = new Date(rateLimitedUntil).getTime() - Date.now();
  if (diffMs <= 0) return "reset after 0s";
  const totalSec = Math.ceil(diffMs / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const parts = [];
  if (h > 0) parts.push(`${h}h`);
  if (m > 0) parts.push(`${m}m`);
  if (s > 0 || parts.length === 0) parts.push(`${s}s`);
  return `reset after ${parts.join(" ")}`;
}

/** Prefix for model lock flat fields on connection record */
export const MODEL_LOCK_PREFIX = "modelLock_";

/** Special key used when no model is known (account-level lock) */
export const MODEL_LOCK_ALL = `${MODEL_LOCK_PREFIX}__all`;

/** Build the flat field key for a model lock */
export function getModelLockKey(model) {
  return model ? `${MODEL_LOCK_PREFIX}${model}` : MODEL_LOCK_ALL;
}

/**
 * Check if a model lock on a connection is still active.
 * Reads flat field `modelLock_${model}` (or `modelLock___all` when model=null).
 */
export function isModelLockActive(connection, model) {
  const key = getModelLockKey(model);
  const expiry = connection[key] || connection[MODEL_LOCK_ALL];
  if (!expiry) return false;
  return new Date(expiry).getTime() > Date.now();
}

/**
 * Get earliest active model lock expiry across all modelLock_* fields.
 * Used for UI cooldown display.
 */
export function getEarliestModelLockUntil(connection) {
  if (!connection) return null;
  let earliest = null;
  const now = Date.now();
  for (const [key, val] of Object.entries(connection)) {
    if (!key.startsWith(MODEL_LOCK_PREFIX) || !val) continue;
    const t = new Date(val).getTime();
    if (t <= now) continue;
    if (!earliest || t < earliest) earliest = t;
  }
  return earliest ? new Date(earliest).toISOString() : null;
}

/**
 * Build update object to set a model lock on a connection.
 */
export function buildModelLockUpdate(model, cooldownMs) {
  const key = getModelLockKey(model);
  return { [key]: new Date(Date.now() + cooldownMs).toISOString() };
}

/**
 * Build update object to clear all model locks on a connection.
 */
export function buildClearModelLocksUpdate(connection) {
  const cleared = {};
  for (const key of Object.keys(connection)) {
    if (key.startsWith(MODEL_LOCK_PREFIX)) cleared[key] = null;
  }
  return cleared;
}

/**
 * Filter available accounts (not in cooldown)
 */
export function filterAvailableAccounts(accounts, excludeId = null) {
  const now = Date.now();
  return accounts.filter(acc => {
    if (excludeId && acc.id === excludeId) return false;
    if (acc.rateLimitedUntil) {
      const until = new Date(acc.rateLimitedUntil).getTime();
      if (until > now) return false;
    }
    return true;
  });
}

/**
 * Reset account state when request succeeds
 * Clears cooldown and resets backoff level to 0
 * @param {object} account - Account object
 * @returns {object} Updated account with reset state
 */
export function resetAccountState(account) {
  if (!account) return account;
  return {
    ...account,
    rateLimitedUntil: null,
    backoffLevel: 0,
    lastError: null,
    status: "active"
  };
}

/**
 * Apply error state to account
 * @param {object} account - Account object
 * @param {number} status - HTTP status code
 * @param {string} errorText - Error message
 * @returns {object} Updated account with error state
 */
export function applyErrorState(account, status, errorText) {
  if (!account) return account;

  const backoffLevel = account.backoffLevel || 0;
  const { cooldownMs, newBackoffLevel } = checkFallbackError(status, errorText, backoffLevel);

  return {
    ...account,
    rateLimitedUntil: cooldownMs > 0 ? getUnavailableUntil(cooldownMs) : null,
    backoffLevel: newBackoffLevel ?? backoffLevel,
    lastError: { status, message: errorText, timestamp: new Date().toISOString() },
    status: "error"
  };
}
