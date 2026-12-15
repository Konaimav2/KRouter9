/**
 * Antigravity weekly quota — best-effort retrieval from retrieveUserQuotaSummary.
 * Failure never breaks existing per-model quota display.
 */

import { U, parseResetTime, fetchWithTimeout } from "./shared.js";
import { ANTIGRAVITY_IDE_USER_AGENT, ANTIGRAVITY_IDE_VERSION } from "../../providers/shared.js";

// — Weekly quota summary config ——————————————————————————————
const WEEKLY_CONFIG = {
  ...U("antigravity"),
  userAgent: ANTIGRAVITY_IDE_USER_AGENT,
};

// — Cache: TTL + in-flight dedup per project ———————————————
const WEEKLY_CACHE_TTL_MS = 180_000; // 3 minutes
const weeklyCache = new Map(); // cacheKey -> { result, expiresAt } | { promise }
// P3: hard cap so long-running processes with many accounts/tokens cannot grow
// the cache (which retains raw access tokens) without bound.
const WEEKLY_CACHE_MAX_ENTRIES = Number(process.env.ANTIGRAVITY_CACHE_MAX_ENTRIES) > 0
  ? Number(process.env.ANTIGRAVITY_CACHE_MAX_ENTRIES)
  : 1000;

function sweepWeeklyCache(now = Date.now()) {
  if (weeklyCache.size <= WEEKLY_CACHE_MAX_ENTRIES) return;
  for (const [k, v] of weeklyCache) {
    if (v?.expiresAt && v.expiresAt <= now) weeklyCache.delete(k);
  }
  if (weeklyCache.size > WEEKLY_CACHE_MAX_ENTRIES) {
    const over = weeklyCache.size - WEEKLY_CACHE_MAX_ENTRIES;
    let removed = 0;
    for (const k of weeklyCache.keys()) {
      weeklyCache.delete(k);
      if (++removed >= over) break;
    }
  }
}

function cacheKey(accessToken, projectId) {
  return `${accessToken}::${projectId || ""}`;
}

// Exported for tests only
export function _clearWeeklyCache() {
  weeklyCache.clear();
}

// — Group-name and window to stable key mapping ——————————————————————
// Order matters: more specific family patterns (e.g. Gemini 4 Argon) must precede the
// broader /gemini/i matcher so they do not get skipped.
const GROUP_CONFIGS = [
  {
    pattern: /argon/i,
    weekly: { key: "gemini_argon_weekly", displayName: "Gemini 4 Argon (Weekly)" },
    session: { key: "gemini_argon_session", displayName: "Gemini 4 Argon (5h)" },
  },
  {
    pattern: /gemini/i,
    weekly: { key: "gemini_weekly", displayName: "Gemini (Weekly)" },
    session: { key: "gemini_session", displayName: "Gemini (5h)" },
  },
  {
    pattern: /claude|gpt/i,
    weekly: { key: "claude_gpt_weekly", displayName: "Claude & GPT (Weekly)" },
    session: { key: "claude_gpt_session", displayName: "Claude & GPT (5h)" },
  },
];

/**
 * Parse a retrieveUserQuotaSummary response into normalized weekly quotas.
 * Pure function — safe to unit-test without network.
 *
 * @param {Object|null} data  Raw JSON response
 * @returns {Object}  e.g. { gemini_weekly: { used, total, ... }, claude_gpt_weekly: { ... } }
 */
export function parseWeeklyQuotaSummary(data) {
  if (!data || typeof data !== "object") return {};

  // Groups may live at data.groups or data.quotaSummary.groups
  const groups = Array.isArray(data.groups)
    ? data.groups
    : Array.isArray(data.quotaSummary?.groups)
      ? data.quotaSummary.groups
      : null;

  if (!groups) return {};

  const result = {};

  // Two passes so a disabled session bucket can consult its family's weekly row even
  // when the API lists the session bucket first.
  const rows = [];
  for (const group of groups) {
    if (!group || typeof group !== "object") continue;
    const displayName = group.displayName || "";
    for (const bucket of Array.isArray(group.buckets) ? group.buckets : []) {
      if (!bucket || typeof bucket !== "object") continue;
      const windowType = String(bucket.window || "").toLowerCase();
      const bucketText = `${bucket.bucketId || ""} ${bucket.displayName || ""}`.toLowerCase();
      const isWeekly = windowType === "weekly" || bucketText.includes("weekly");
      const isSession = windowType === "5h" || bucketText.includes("five hour") || bucketText.includes("5h") || bucketText.includes("daily") || windowType === "daily";
      if (!isWeekly && !isSession) continue;
      const config = GROUP_CONFIGS.find((c) => c.pattern.test(displayName));
      if (!config) continue;
      rows.push({ bucket, isWeekly, config });
    }
  }

  const store = (target, fraction, bucket) => {
    if (result[target.key]) return;
    const total = 1000;
    const remaining = Math.round(total * fraction);
    result[target.key] = {
      used: Math.max(0, total - remaining),
      total,
      resetAt: parseResetTime(bucket.resetTime),
      remainingPercentage: fraction * 100,
      unlimited: false,
      displayName: target.displayName,
    };
  };

  // Pass 1: weekly buckets. A disabled weekly bucket is truly gone.
  for (const { bucket, isWeekly, config } of rows) {
    if (!isWeekly || bucket.disabled === true) continue;
    const fraction = Number(bucket.remainingFraction);
    if (Number.isFinite(fraction)) store(config.weekly, fraction, bucket);
  }

  // Pass 2: 5h session buckets. A disabled session bucket only means "weekly was hit"
  // when the family's weekly row is actually exhausted — it is then shown at 0%. Any
  // other disabled session bucket (the plan does not include that bucket) is dropped
  // rather than rendered as a fabricated 0% row.
  for (const { bucket, isWeekly, config } of rows) {
    if (isWeekly) continue;
    if (bucket.disabled === true) {
      const weekly = result[config.weekly.key];
      if (!weekly || weekly.remainingPercentage > 0) continue;
      store(config.session, 0, bucket);
      continue;
    }
    const fraction = Number(bucket.remainingFraction);
    if (Number.isFinite(fraction)) store(config.session, fraction, bucket);
  }

  return result;
}

/**
 * Fetch weekly quota summary — cached, deduped, never throws.
 */
export async function fetchAntigravityWeeklyQuota(accessToken, projectId, proxyOptions = null) {
  const key = cacheKey(accessToken, projectId);

  // Serve in-flight or cached
  const hit = weeklyCache.get(key);
  if (hit?.promise) return hit.promise;
  if (hit && hit.expiresAt > Date.now()) return hit.result;

  const promise = (async () => {
    try {
      const url = WEEKLY_CONFIG.quotaSummaryApiUrl;
      if (!url) return {};

      const response = await fetchWithTimeout(url, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${accessToken}`,
          "User-Agent": WEEKLY_CONFIG.userAgent,
          "Content-Type": "application/json",
          "X-Client-Name": "antigravity",
          "X-Client-Version": ANTIGRAVITY_IDE_VERSION,
        },
        body: JSON.stringify({
          ...(projectId ? { project: projectId } : {}),
        }),
      }, 10000, proxyOptions);

      if (!response.ok) return {};

      const data = await response.json();
      return parseWeeklyQuotaSummary(data);
    } catch {
      return {};
    }
  })();

  weeklyCache.set(key, { promise });

  try {
    const result = await promise;
    if (result && Object.keys(result).length > 0) {
      weeklyCache.set(key, { result, expiresAt: Date.now() + WEEKLY_CACHE_TTL_MS });
      sweepWeeklyCache();
    } else {
      weeklyCache.delete(key);
    }
    return result;
  } catch {
    weeklyCache.delete(key);
    return {};
  }
}
