import { getProviderConnections, validateApiKey, updateProviderConnection, getSettings, getProxyPools } from "@/lib/localDb";
import { resolveConnectionProxyConfig, pickProxyPoolId } from "@/lib/network/connectionProxy";
import { formatRetryAfter, checkFallbackError, isClientFault, isModelScopedError, MODEL_SCOPED_LOCK_MS, isModelLockActive, buildModelLockUpdate, getEarliestModelLockUntil } from "open-sse/services/accountFallback.js";
import { MAX_RATE_LIMIT_COOLDOWN_MS } from "open-sse/config/errorConfig.js";
import { isCodexModelAllowedForPlan } from "open-sse/config/codexPlans.js";
import { resolveProviderId, getProviderAlias, FREE_PROVIDERS } from "@/shared/constants/providers.js";
import { getDisabledByProvider } from "@/lib/disabledModelsDb";
import { getAntigravityQuotaCache, getAntigravityModelQuota } from "./antigravityQuota.js";
import * as log from "../utils/logger.js";
import { extractApiKey as extractRequestApiKey } from "@/lib/apiKeyCredentials.js";

// Mutex to prevent race conditions during account selection
let selectionMutex = Promise.resolve();

export const DEFAULT_STICKY_FALLBACK_TTL_MS = 5 * 60 * 1000;

// Sticky fallback TTL (ms): per-provider override → global → default.
// NaN/negative fall back to default; 0 disables stickiness.
export function resolveStickyFallbackTtlMs(override, settings) {
  const raw = override?.stickyFallbackTtlMs ?? settings?.stickyFallbackTtlMs ?? DEFAULT_STICKY_FALLBACK_TTL_MS;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return DEFAULT_STICKY_FALLBACK_TTL_MS;
  return Math.floor(n);
}

function newestStickyFirst(a, b) {
  return Date.parse(b.failoverStickyUntil) - Date.parse(a.failoverStickyUntil);
}

const GITHUB_MONTHLY_USAGE_LIMIT = "you've reached your additional usage limit for your plan";

function githubMonthlyResetMs(status, errorText, provider) {
  if (resolveProviderId(provider) !== "github" || Number(status) !== 402) return null;
  if (!String(errorText || "").toLowerCase().includes(GITHUB_MONTHLY_USAGE_LIMIT)) return null;
  const now = new Date();
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1);
}

/**
 * Read the dashboard's disabled-model list for a provider.
 * The UI writes kv scope "disabledModels" keyed by BOTH alias and provider id,
 * so check both. Fail-open: a DB error must never block routing.
 */
async function isModelDisabled(providerId, model) {
  if (!model) return false;
  try {
    const alias = getProviderAlias(providerId);
    const keys = alias && alias !== providerId ? [alias, providerId] : [providerId];
    for (const key of keys) {
      const disabled = await getDisabledByProvider(key);
      if (Array.isArray(disabled) && disabled.includes(model)) return true;
    }
  } catch {
    return false;
  }
  return false;
}

/**
 * Get provider credentials from localDb
 * Filters out unavailable accounts and returns the selected account based on strategy
 * @param {string} provider - Provider name
 * @param {Set<string>|string|null} excludeConnectionIds - Connection ID(s) to exclude (for retry with next account)
 * @param {string|null} model - Model name for per-model rate limit filtering
 */
export async function getProviderCredentials(provider, excludeConnectionIds = null, model = null, options = {}) {
  // Normalize to Set for consistent handling
  const excludeSet = excludeConnectionIds instanceof Set
    ? excludeConnectionIds
    : (excludeConnectionIds ? new Set([excludeConnectionIds]) : new Set());
  const preferredConnectionId = options?.preferredConnectionId || null;
  // Acquire mutex to prevent race conditions
  const currentMutex = selectionMutex;
  let resolveMutex;
  selectionMutex = new Promise(resolve => { resolveMutex = resolve; });

  try {
    await currentMutex;

    // Resolve alias to provider ID (e.g., "kc" -> "kilocode")
    const providerId = resolveProviderId(provider);

    // Honour the dashboard's disabled-model toggle at request time (#4249, #4246).
    // Without this the toggle is UI-only: a model switched off in the dashboard is
    // still routed, and a dead upstream model burns the full connect timeout first.
    // Returning null is the shape every caller already handles as "unavailable".
    if (await isModelDisabled(providerId, model)) {
      log.warn("AUTH", `${provider}|${model} is disabled in the dashboard — rejecting`);
      return null;
    }

    // Inject a virtual connection for no-auth free providers (with optional proxy pool from settings)
    if (FREE_PROVIDERS[providerId]?.noAuth) {
      const settings = await getSettings();
      const override = (settings.providerStrategies || {})[providerId] || {};
      const strategy = override.rotateStrategy || "none";
      const boundPoolId = override.proxyPoolId || null;
      const rotationActive = strategy !== "none";
      // A binding exists when the operator picked a pool or enabled rotation. With neither,
      // "None (direct)" is an explicit choice, so direct egress is allowed.
      const bindingActive = Boolean(boundPoolId) || rotationActive;

      let resolvedProxy;
      if (bindingActive) {
        const allPools = await getProxyPools({ isActive: true });
        const usablePools = allPools.filter(pool => pool.proxyUrl);
        const pickedId = rotationActive
          ? pickProxyPoolId(usablePools.map(pool => pool.id), strategy, providerId)
          : boundPoolId;

        // Q3: a bound free lane egresses through its pool or not at all. A silent direct
        // fallback would expose this server's own IP, so refuse loudly instead. Returning
        // the existing allRateLimited shape routes this through the 503 path that already
        // surfaces lastError to the client.
        const tried = (usablePools.length ? usablePools : allPools)
          .map(pool => pool.name || pool.id)
          .join(" → ");
        const refuse = (reason) => ({
          id: "noauth",
          connectionName: "Public",
          isActive: true,
          accessToken: "public",
          allRateLimited: true,
          lastError: `Free lane ${providerId} is bound to a proxy pool but ${reason}. Refusing direct egress. tried: ${tried || boundPoolId || "no active proxy pools"}`,
          providerSpecificData: {},
        });

        if (!pickedId) return refuse("no usable member is available");
        resolvedProxy = await resolveConnectionProxyConfig({ proxyPoolId: pickedId });
        if (resolvedProxy.source === "none" || resolvedProxy.source === "error") {
          return refuse(`pool ${pickedId} could not be resolved`);
        }
      } else {
        resolvedProxy = await resolveConnectionProxyConfig({ proxyPoolId: "" });
      }

      return {
        id: "noauth",
        connectionName: "Public",
        isActive: true,
        accessToken: "public",
        providerSpecificData: {
          connectionProxyEnabled: resolvedProxy.connectionProxyEnabled,
          connectionProxyUrl: resolvedProxy.connectionProxyUrl,
          connectionNoProxy: resolvedProxy.connectionNoProxy,
          connectionProxyPoolId: resolvedProxy.proxyPoolId || null,
          connectionStrictProxy: bindingActive ? true : resolvedProxy.strictProxy === true,
          connectionProxyPoolName: resolvedProxy.proxyPool?.name || "",
          vercelRelayUrl: resolvedProxy.vercelRelayUrl || "",
        },
      };
    }

    const connections = await getProviderConnections({ provider: providerId, isActive: true });
    log.debug("AUTH", `${provider} | total connections: ${connections.length}, excludeIds: ${excludeSet.size > 0 ? [...excludeSet].join(",") : "none"}, model: ${model || "any"}`);

    if (connections.length === 0) {
      log.warn("AUTH", `No credentials for ${provider}`);
      return null;
    }

    // Antigravity quota cache is lazy: only populated after that account returns 409/429.
    const isAntigravity = providerId === "antigravity";
    // Codex plans differ per account: a free ChatGPT plan cannot reach paid-plan
    // models (sol/astra/spark). Asking anyway returns
    // 400 "model is not supported when using Codex ..." and burns a round trip.
    const isCodex = providerId === "codex";
    const antigravityQuotaCache = isAntigravity && model ? getAntigravityQuotaCache() : null;
    let planSkipped = 0;

    // Filter out model-locked, excluded, and Antigravity quota-exhausted connections.
    const availableConnections = connections.filter(c => {
      if (excludeSet.has(c.id)) return false;
      if (isModelLockActive(c, model)) return false;
      if (isCodex && model && !isCodexModelAllowedForPlan(model, c.providerSpecificData?.chatgptPlanType)) {
        planSkipped++;
        return false;
      }
      // Antigravity: skip if live quota exhausted for this model
      if (isAntigravity && model && antigravityQuotaCache) {
        const quota = getAntigravityModelQuota(antigravityQuotaCache.get(c.id), model);
        if (quota && quota.remainingPercentage <= 0 && quota.resetAt && new Date(quota.resetAt).getTime() > Date.now()) {
          const account = c.id?.slice(0, 8) || "unknown";
          log.info("AG_QUOTA", `${account} | CACHE_BLOCK ${model} — skip upstream until ${quota.resetAt}`);
          return false;
        }
      }
      return true;
    });

    log.debug("AUTH", `${provider} | available: ${availableConnections.length}/${connections.length}`);
    if (planSkipped > 0) {
      log.info("AUTH", `${provider} | ${planSkipped} account(s) skipped: plan does not include ${model}`);
    }
    connections.forEach(c => {
      const excluded = excludeSet.has(c.id);
      const locked = isModelLockActive(c, model);
      if (excluded || locked) {
        const lockUntil = getEarliestModelLockUntil(c);
        log.debug("AUTH", `  → ${c.id?.slice(0, 8)} | ${excluded ? "excluded" : ""} ${locked ? `modelLocked(${model}) until ${lockUntil}` : ""}`);
      }
    });

    if (availableConnections.length === 0) {
      // Every account was filtered because its plan cannot use this model:
      // report that plainly instead of the generic "unavailable".
      if (planSkipped >= connections.length) {
        log.warn("AUTH", `${provider} | no account on a plan that includes ${model} (${planSkipped} skipped)`);
        return null;
      }
      // Find earliest persistent lock or lazy Antigravity quota-cache reset for retry timing.
      const lockedConns = connections.filter(c => isModelLockActive(c, model));
      const expiries = lockedConns.map(c => getEarliestModelLockUntil(c)).filter(Boolean);
      if (isAntigravity && model && antigravityQuotaCache) {
        connections.forEach((c) => {
          const resetAt = getAntigravityModelQuota(antigravityQuotaCache.get(c.id), model)?.resetAt;
          if (resetAt && new Date(resetAt).getTime() > Date.now()) expiries.push(resetAt);
        });
      }
      const earliest = expiries.sort()[0] || null;
      if (earliest) {
        const earliestConn = lockedConns[0];
        log.warn("AUTH", `${provider} | all ${connections.length} accounts locked for ${model || "all"} (${formatRetryAfter(earliest)}) | lastError=${earliestConn?.lastError?.slice(0, 50)}`);
        return {
          allRateLimited: true,
          retryAfter: earliest,
          retryAfterHuman: formatRetryAfter(earliest),
          lastError: earliestConn?.lastError || null,
          lastErrorCode: earliestConn?.errorCode || null
        };
      }
      log.warn("AUTH", `${provider} | all ${connections.length} accounts unavailable`);
      return null;
    }

    const settings = await getSettings();
    // Per-provider strategy overrides global setting
    const providerOverride = (settings.providerStrategies || {})[providerId] || {};
    const strategy = providerOverride.fallbackStrategy || settings.fallbackStrategy || "fill-first";
    const stickyTtlMs = resolveStickyFallbackTtlMs(providerOverride, settings);

    let connection;
    // Pin to preferred connection if specified and available
    if (preferredConnectionId) {
      connection = availableConnections.find((c) => c.id === preferredConnectionId);
      if (connection) {
        log.info("AUTH", `${provider} | pinned to ${connection.id?.slice(0, 8)} (${connection.name || connection.email || "unnamed"})`);
      }
    }
    // Sticky fallback (U1d): after a failover, fresh requests (nothing
    // excluded) pin to the newest unexpired failoverStickyUntil for the TTL.
    // No write here — refreshing on sticky hits would stick forever.
    // Excluded/locked connections never reach this list (filtered above).
    if (!connection && stickyTtlMs > 0 && excludeSet.size === 0) {
      const now = Date.now();
      const sticky = availableConnections
        .filter((c) => {
          const t = Date.parse(c.failoverStickyUntil || "");
          return Number.isFinite(t) && t > now;
        })
        .sort(newestStickyFirst)[0];
      if (sticky) {
        connection = sticky;
        log.info("AUTH", `${provider} | sticky ${connection.id?.slice(0, 8)} until ${connection.failoverStickyUntil}`);
      }
    }
    if (connection) {
      // skip strategy
    } else if (strategy === "round-robin") {
      const stickyLimit = providerOverride.stickyRoundRobinLimit || settings.stickyRoundRobinLimit || 3;

      // Sort by lastUsed (most recent first) to find current candidate
      const byRecency = [...availableConnections].sort((a, b) => {
        if (!a.lastUsedAt && !b.lastUsedAt) return (a.priority || 999) - (b.priority || 999);
        if (!a.lastUsedAt) return 1;
        if (!b.lastUsedAt) return -1;
        return new Date(b.lastUsedAt) - new Date(a.lastUsedAt);
      });

      const current = byRecency[0];
      const currentCount = current?.consecutiveUseCount || 0;

      if (current && current.lastUsedAt && currentCount < stickyLimit) {
        // Stay with current account
        connection = current;
        // Update lastUsedAt and increment count (await to ensure persistence)
        // On a real failover pick, also stamp the sticky TTL (U1d).
        await updateProviderConnection(connection.id, {
          lastUsedAt: new Date().toISOString(),
          consecutiveUseCount: (connection.consecutiveUseCount || 0) + 1,
          ...(excludeSet.size > 0 && stickyTtlMs > 0
            ? { failoverStickyUntil: new Date(Date.now() + stickyTtlMs).toISOString() }
            : {}),
        });
      } else {
        // Pick the least recently used (excluding current if possible)
        const sortedByOldest = [...availableConnections].sort((a, b) => {
          if (!a.lastUsedAt && !b.lastUsedAt) return (a.priority || 999) - (b.priority || 999);
          if (!a.lastUsedAt) return -1;
          if (!b.lastUsedAt) return 1;
          return new Date(a.lastUsedAt) - new Date(b.lastUsedAt);
        });

        connection = sortedByOldest[0];

        // Update lastUsedAt and reset count to 1 (await to ensure persistence)
        // On a real failover pick, also stamp the sticky TTL (U1d).
        await updateProviderConnection(connection.id, {
          lastUsedAt: new Date().toISOString(),
          consecutiveUseCount: 1,
          ...(excludeSet.size > 0 && stickyTtlMs > 0
            ? { failoverStickyUntil: new Date(Date.now() + stickyTtlMs).toISOString() }
            : {}),
        });
      }
    } else {
      // Default: fill-first (already sorted by priority in getProviderConnections)
      connection = availableConnections[0];
      // Single write for the failover pick (U1d sticky stamp). No write on
      // sticky hits — the pin branch above is read-only.
      if (connection && excludeSet.size > 0 && stickyTtlMs > 0) {
        await updateProviderConnection(connection.id, {
          failoverStickyUntil: new Date(Date.now() + stickyTtlMs).toISOString(),
        });
      }
    }

    const resolvedProxy = await resolveConnectionProxyConfig(connection.providerSpecificData || {});

    return {
      authType: connection.authType,
      apiKey: connection.apiKey,
      accessToken: connection.accessToken,
      refreshToken: connection.refreshToken,
      idToken: connection.idToken,
      expiresAt: connection.expiresAt,
      expiresIn: connection.expiresIn,
      lastRefreshAt: connection.lastRefreshAt,
      projectId: connection.projectId,
      connectionName: connection.displayName || connection.name || connection.email || connection.id,
      copilotToken: connection.providerSpecificData?.copilotToken,
      providerSpecificData: {
        ...(connection.providerSpecificData || {}),
        connectionProxyEnabled: resolvedProxy.connectionProxyEnabled,
        connectionProxyUrl: resolvedProxy.connectionProxyUrl,
        connectionNoProxy: resolvedProxy.connectionNoProxy,
        connectionProxyPoolId: resolvedProxy.proxyPoolId || null,
        connectionStrictProxy: resolvedProxy.strictProxy === true,
        connectionProxyPoolName: resolvedProxy.proxyPool?.name || "",
        vercelRelayUrl: resolvedProxy.vercelRelayUrl || "",
      },
      connectionId: connection.id,
      // Include current status for optimization check
      testStatus: connection.testStatus,
      lastError: connection.lastError,
      // Pass full connection for clearAccountError to read modelLock_* keys
      _connection: connection
    };
  } finally {
    if (resolveMutex) resolveMutex();
  }
}

/**
 * Mark account+model as unavailable — locks modelLock_${model} in DB.
 * All errors (429, 401, 5xx, etc.) lock per model, not per account.
 * @param {string} connectionId
 * @param {number} status - HTTP status code from upstream
 * @param {string} errorText
 * @param {string|null} provider
 * @param {string|null} model - The specific model that triggered the error
 * @returns {{ shouldFallback: boolean, cooldownMs: number }}
 */
function describeLockReason(errorText, status) {
  const raw = errorText && typeof errorText === "object" && typeof errorText.message === "string"
    ? errorText.message
    : errorText;
  const text = typeof raw === "string"
    ? raw.trim()
    : raw == null
      ? ""
      : String(raw).trim();
  if (text) return text.slice(0, 200);
  // Cards render this verbatim. A bare "Provider error" tells the operator nothing, so
  // at minimum keep the status that caused the lock.
  return status ? `Upstream error ${status}` : "Upstream error";
}

// "The 'x' model is not supported when using Codex with a ChatGPT account" is an
// entitlement fact for that account, not a transient failure. A 5-minute cooldown only
// makes the next request pay the same rejected round trip, so hold the model for a day.
const ENTITLEMENT_LOCK_MS = 24 * 60 * 60 * 1000;
const ENTITLEMENT_ERROR_RE = /model is not supported when using|model_not_found|does not have access to (?:this|that) model|not available on (?:this|your) plan/i;

function modelScopedLockMs(errorText) {
  const text = typeof errorText === "string" ? errorText : "";
  return ENTITLEMENT_ERROR_RE.test(text) ? ENTITLEMENT_LOCK_MS : MODEL_SCOPED_LOCK_MS;
}

export async function markAccountUnavailable(connectionId, status, errorText, provider = null, model = null, resetsAtMs = null) {
  if (!connectionId || connectionId === "noauth") return { shouldFallback: false, cooldownMs: 0 };

  // Client-fault (bad request) — switching accounts cannot help, and locking a
  // healthy account would be wrong. Do NOT fall back; return the real 4xx.
  // (A combo may still advance to a different model, which CAN help.)
  // EXCEPTION first: a model-scoped 4xx (model unsupported on THIS account)
  // is per-account, not per-request — a sibling account on another plan may
  // serve it. Lock the model on this account and rotate (P-SKIP).
  if (!resetsAtMs && model && isModelScopedError(status, errorText, model)) {
    const reason = describeLockReason(errorText, status);
    const lockMs = modelScopedLockMs(errorText);
    const lockUpdate = buildModelLockUpdate(model, lockMs);
    await updateProviderConnection(connectionId, {
      ...lockUpdate,
      testStatus: "unavailable",
      lastError: reason,
      errorCode: status,
      lastErrorAt: new Date().toISOString(),
    });
    const lockKey = Object.keys(lockUpdate)[0];
    log.warn("AUTH", `model-scoped ${status} on ${connectionId.slice(0, 8)} — locked ${lockKey}, rotating account`);
    return { shouldFallback: true, cooldownMs: lockMs };
  }
  const providerId = provider ? resolveProviderId(provider) : provider;
  if (isClientFault(status, errorText) && !resetsAtMs) {
    // Provider-scoped ERROR_RULES are account faults and must not be swallowed
    // by the generic client-fault classification.
    const providerRule = checkFallbackError(status, errorText, 0, providerId);
    if (!providerRule.shouldFallback) {
      return { shouldFallback: false, cooldownMs: 0, clientFault: true };
    }
  }

  const connections = await getProviderConnections({ provider: provider ? providerId : provider });
  const conn = connections.find(c => c.id === connectionId);
  const backoffLevel = conn?.backoffLevel || 0;

  // GitHub premium-request exhaustion is account-wide until the next UTC month.
  const githubResetAtMs = githubMonthlyResetMs(status, errorText, provider);

  // Provider-specific precise cooldown (e.g. codex usage_limit_reached resets_at) overrides backoff
  let shouldFallback, cooldownMs, newBackoffLevel;
  if (githubResetAtMs) {
    shouldFallback = true;
    cooldownMs = githubResetAtMs - Date.now();
    newBackoffLevel = 0;
  } else if (resetsAtMs && resetsAtMs > Date.now()) {
    shouldFallback = true;
    // Antigravity quota API provides exact per-model resetAt. Do not truncate it.
    cooldownMs = resolveProviderId(provider) === "antigravity"
      ? resetsAtMs - Date.now()
      : Math.min(resetsAtMs - Date.now(), MAX_RATE_LIMIT_COOLDOWN_MS);
    newBackoffLevel = 0;
  } else {
    ({ shouldFallback, cooldownMs, newBackoffLevel } = checkFallbackError(status, errorText, backoffLevel, providerId));
  }
  if (!shouldFallback) return { shouldFallback: false, cooldownMs: 0 };

  const reason = describeLockReason(errorText, status);
  const lockUpdate = buildModelLockUpdate(githubResetAtMs ? null : model, cooldownMs);

  await updateProviderConnection(connectionId, {
    ...lockUpdate,
    testStatus: "unavailable",
    lastError: reason,
    errorCode: status,
    lastErrorAt: new Date().toISOString(),
    backoffLevel: newBackoffLevel ?? backoffLevel
  });

  const lockKey = Object.keys(lockUpdate)[0];
  const connName = conn?.displayName || conn?.name || conn?.email || connectionId.slice(0, 8);
  log.warn("AUTH", `${connName} locked ${lockKey} for ${Math.round(cooldownMs / 1000)}s [${status}]`);

  if (provider && status && reason) {
    console.error(`❌ ${provider} [${status}]: ${reason}`);
  }

  return { shouldFallback: true, cooldownMs };
}

/**
 * Clear account error status on successful request.
 * - Clears modelLock_${model} (the model that just succeeded)
 * - Lazy-cleans any other expired modelLock_* keys
 * - Resets error state only if no active locks remain
 * @param {string} connectionId
 * @param {object} currentConnection - credentials object (has _connection) or raw connection
 * @param {string|null} model - model that succeeded
 */
export async function clearAccountError(connectionId, currentConnection, model = null) {
  if (!connectionId || connectionId === "noauth") return;
  const conn = currentConnection._connection || currentConnection;
  const now = Date.now();
  const allLockKeys = Object.keys(conn).filter(k => k.startsWith("modelLock_"));

  if (!conn.testStatus && !conn.lastError && allLockKeys.length === 0) return;

  // Keys to clear: current model's lock + all expired locks
  const keysToClear = allLockKeys.filter(k => {
    if (model && k === `modelLock_${model}`) return true; // succeeded model
    if (model && k === "modelLock___all") return true;    // account-level lock
    const expiry = conn[k];
    return expiry && new Date(expiry).getTime() <= now;   // expired
  });

  if (keysToClear.length === 0 && conn.testStatus !== "unavailable" && !conn.lastError) return;

  // Check if any active locks remain after clearing
  const remainingActiveLocks = allLockKeys.filter(k => {
    if (keysToClear.includes(k)) return false;
    const expiry = conn[k];
    return expiry && new Date(expiry).getTime() > now;
  });

  const clearObj = Object.fromEntries(keysToClear.map(k => [k, null]));

  // Only reset error state if no active locks remain
  if (remainingActiveLocks.length === 0) {
    Object.assign(clearObj, {
      testStatus: "active",
      lastError: null,
      errorCode: null,
      lastErrorAt: null,
      backoffLevel: 0
    });
  }

  await updateProviderConnection(connectionId, clearObj);
}

/**
 * Extract API key from request headers
 */
export function extractApiKey(request) {
  return extractRequestApiKey(request);
}

/**
 * Validate API key (optional - for local use can skip)
 */
export async function isValidApiKey(apiKey) {
  if (!apiKey) return false;
  return await validateApiKey(apiKey);
}
