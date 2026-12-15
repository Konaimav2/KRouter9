// OpenCode Console credential resolution and token refresh.
// Ported from the Rust fork's `providers/opencode/auth.rs`.

import { proxyAwareFetch } from "../utils/proxyFetch.js";
import {
  OPENCODE_CLIENT_ID,
  OPENCODE_TOKEN_URL,
  OPENCODE_REFRESH_WINDOW_MS,
  isOpenCodeCredentialExpired,
  loadOpenCodeCredentials,
  updateOpenCodeTokens,
} from "@/lib/oauth/opencodeCredentials.js";
import { OpenCodeAuthError, OPENCODE_MESSAGES } from "@/lib/oauth/opencodeErrors.js";

const refreshLocks = new Map();
export const OPENCODE_REFRESH_TIMEOUT_MS = 30_000;

function nowFrom(options) {
  if (typeof options?.now === "function") return options.now();
  if (Number.isFinite(options?.now)) return options.now;
  return Date.now();
}

function textField(object, key) {
  const value = object?.[key];
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed || null;
}

async function readJson(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function withRefreshLock(key, fn) {
  const existing = refreshLocks.get(key);
  if (existing) return existing;
  const pending = Promise.resolve()
    .then(fn)
    .finally(() => {
      refreshLocks.delete(key);
    });
  refreshLocks.set(key, pending);
  return pending;
}

function needsRefresh(credentials, nowMs) {
  const expiresAt = credentials?.tokenExpiresAt;
  if (expiresAt === null || expiresAt === undefined) return false;
  return expiresAt - nowMs <= OPENCODE_REFRESH_WINDOW_MS;
}

/**
 * Ensures the connection's access token is fresh, refreshing through the
 * console token endpoint when inside the five-minute window.
 */
export async function ensureFreshOpenCodeCredentials(credentials, options = {}) {
  const fetchImpl = options.fetchImpl || proxyAwareFetch;
  const loadCredentials = options.loadCredentials || loadOpenCodeCredentials;
  const updateTokens = options.updateTokens || updateOpenCodeTokens;
  const now = () => nowFrom(options);
  const timeoutMs = Number.isFinite(Number(options?.timeoutMs)) && Number(options.timeoutMs) > 0
    ? Number(options.timeoutMs)
    : OPENCODE_REFRESH_TIMEOUT_MS;

  const currentNow = now();
  const expired = isOpenCodeCredentialExpired(credentials, currentNow);
  if (!needsRefresh(credentials, currentNow) && !expired) {
    return credentials;
  }

  if (!credentials?.refreshToken) {
    if (expired) {
      throw new OpenCodeAuthError(401, OPENCODE_MESSAGES.TOKEN_EXPIRED);
    }
    return credentials;
  }

  const lockKey = credentials.id || credentials.refreshToken || "opencode";
  return withRefreshLock(lockKey, async () => {
    let current = credentials;
    if (typeof loadCredentials === "function" && credentials.id) {
      try {
        const list = await loadCredentials();
        if (Array.isArray(list)) {
          current = list.find((entry) => entry.id === credentials.id) || credentials;
        }
      } catch {
        current = credentials;
      }
    }

    const recheckNow = now();
    const currentExpired = isOpenCodeCredentialExpired(current, recheckNow);
    if (!currentExpired && !needsRefresh(current, recheckNow)) {
      return current;
    }

    const refreshToken = current.refreshToken || credentials.refreshToken;
    let response;
    try {
      response = await fetchImpl(OPENCODE_TOKEN_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          client_id: OPENCODE_CLIENT_ID,
          grant_type: "refresh_token",
          refresh_token: refreshToken,
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      if (isOpenCodeCredentialExpired(current, now())) {
        throw new OpenCodeAuthError(
          500,
          OPENCODE_MESSAGES.refreshTransportFailed(error?.message || String(error)),
        );
      }
      return current;
    }

    if (!response?.ok) {
      try {
        await response?.body?.cancel?.();
      } catch {
        // body already consumed or locked
      }
      if (isOpenCodeCredentialExpired(current, now())) {
        throw new OpenCodeAuthError(
          401,
          OPENCODE_MESSAGES.refreshFailed(response?.status || 0),
        );
      }
      return current;
    }

    const payload = await readJson(response);
    const newAccessToken = textField(payload, "access_token");
    if (!newAccessToken) {
      throw new OpenCodeAuthError(400, OPENCODE_MESSAGES.INVALID_TOKEN_RESPONSE);
    }
    const newRefreshToken = textField(payload, "refresh_token");
    const rawExpiresIn = payload?.expires_in;
    const expiresIn = Number.isFinite(Number(rawExpiresIn)) && rawExpiresIn !== null && rawExpiresIn !== undefined
      ? Number(rawExpiresIn)
      : null;
    const refreshedAt = now();
    const newExpiresAt = expiresIn !== null ? refreshedAt + expiresIn * 1000 : null;

    await updateTokens(current.id, {
      accessToken: newAccessToken,
      refreshToken: newRefreshToken || current.refreshToken || null,
      tokenExpiresAt: newExpiresAt,
      orgId: current.orgId,
      now: refreshedAt,
    });

    return {
      ...current,
      accessToken: newAccessToken,
      refreshToken: newRefreshToken || current.refreshToken || null,
      tokenExpiresAt: newExpiresAt,
      lastRefreshedAt: refreshedAt,
    };
  });
}

/**
 * Resolves the authorization header and optional org id for an OpenCode
 * request. Falls back to `Bearer public` when no active connection exists.
 */
export async function resolveOpenCodeAuth(options = {}) {
  const loadCredentials = options.loadCredentials || loadOpenCodeCredentials;
  let connections;
  try {
    connections = await loadCredentials();
  } catch {
    connections = [];
  }
  const credentials = Array.isArray(connections) ? connections[0] : null;
  if (!credentials) {
    return {
      authorization: "Bearer public",
      orgId: null,
      connected: false,
      credentials: null,
    };
  }

  const fresh = await ensureFreshOpenCodeCredentials(credentials, options);
  return {
    authorization: `Bearer ${fresh.accessToken}`,
    orgId: fresh.orgId ?? null,
    connected: true,
    credentials: fresh,
  };
}

export function _resetOpenCodeRefreshLocks() {
  refreshLocks.clear();
}
