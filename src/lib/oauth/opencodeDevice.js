// OpenCode Console device authorization flow (opencode.ai/console/auth/device/*).
// Ported from the Rust fork's `provider_auth/opencode.rs` behavior.

import { randomUUID } from "node:crypto";
import { proxyAwareFetch } from "open-sse/utils/proxyFetch.js";
import {
  OPENCODE_BASE_CONSOLE_URL,
  OPENCODE_CLIENT_ID,
  OPENCODE_DEVICE_CODE_URL,
  OPENCODE_TOKEN_URL,
  OPENCODE_DEFAULT_NAME,
  upsertOpenCodeConnection,
} from "./opencodeCredentials.js";
import {
  OpenCodeAuthError,
  OPENCODE_MESSAGES,
} from "./opencodeErrors.js";
import {
  claimSession,
  deleteSession,
  releaseSession,
  saveDeviceSession,
} from "./loginSessionStore.js";

const DEVICE_REQUEST_TIMEOUT_MS = 30_000;
const IDENTITY_REQUEST_TIMEOUT_MS = 10_000;
const OPENCODE_IDENTITY_UA = "opencode/latest/2.0.15/cli";
const SESSION_SCOPE = { provider: "opencode", purpose: "device" };

export { OPENCODE_BASE_CONSOLE_URL, OPENCODE_CLIENT_ID };

function textField(object, key) {
  const value = object?.[key];
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed || null;
}

function accountSuffix(timestamp) {
  return `${String(timestamp).slice(-4)}_${randomUUID().replace(/-/g, "").slice(0, 8)}`;
}

async function readJson(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function fetchWithTimeout(fetchImpl, url, options, timeoutMs, onTimeoutError) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error("timeout")), timeoutMs);
  if (timer.unref) timer.unref();
  return Promise.resolve()
    .then(() => fetchImpl(url, { ...options, signal: controller.signal }))
    .catch((error) => {
      throw onTimeoutError(error?.message || String(error));
    })
    .finally(() => clearTimeout(timer));
}

/**
 * POST /auth/device/code — returns the normalized device challenge. The raw
 * device_code is kept server-side by the caller.
 */
export async function requestOpenCodeDeviceAuthorization({
  fetchImpl = proxyAwareFetch,
  timeoutMs = DEVICE_REQUEST_TIMEOUT_MS,
} = {}) {
  let response;
  try {
    response = await fetchWithTimeout(
      fetchImpl,
      OPENCODE_DEVICE_CODE_URL,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ client_id: OPENCODE_CLIENT_ID }),
      },
      timeoutMs,
      (message) => new OpenCodeAuthError(
        500,
        OPENCODE_MESSAGES.deviceAuthTransportFailed(message),
      ),
    );
  } catch (error) {
    if (error instanceof OpenCodeAuthError) throw error;
    throw new OpenCodeAuthError(
      500,
      OPENCODE_MESSAGES.deviceAuthTransportFailed(error?.message || String(error)),
    );
  }

  const status = response.status;
  const payload = await readJson(response);
  if (!response.ok) {
    throw new OpenCodeAuthError(400, OPENCODE_MESSAGES.deviceAuthFailed(status));
  }

  const deviceCode = textField(payload, "device_code");
  const userCode = textField(payload, "user_code");
  if (!deviceCode || !userCode) {
    throw new OpenCodeAuthError(400, OPENCODE_MESSAGES.deviceAuthFailed(status));
  }

  const verificationUri = textField(payload, "verification_uri_complete");
  const authorizeUrl = verificationUri
    ? (/^https?:\/\//i.test(verificationUri)
      ? verificationUri
      : `https://opencode.ai${verificationUri.startsWith("/") ? "" : "/"}${verificationUri}`)
    : `https://opencode.ai/console/device?user_code=${encodeURIComponent(userCode)}&client_id=${OPENCODE_CLIENT_ID}`;

  const expiresIn = Number.isFinite(Number(payload?.expires_in)) ? Number(payload.expires_in) : 600;
  const interval = Number.isFinite(Number(payload?.interval)) ? Number(payload.interval) : 5;

  return {
    device_code: deviceCode,
    user_code: userCode,
    authorize_url: authorizeUrl,
    expires_in: expiresIn,
    interval,
  };
}

/**
 * Starts a device-flow session and returns the public challenge shape
 * (`authorize_url`, `state`, `user_code`, `expires_in`, `interval`).
 */
export async function startOpenCodeDeviceFlow({
  fetchImpl = proxyAwareFetch,
  now = Date.now(),
  makeUuid = randomUUID,
  deps = {},
} = {}) {
  const challenge = await requestOpenCodeDeviceAuthorization({ fetchImpl });
  const state = `opencode_${String(makeUuid()).replace(/-/g, "")}`;
  const save = deps.saveDeviceSession || saveDeviceSession;
  await save({
    state,
    deviceCode: challenge.device_code,
    clientId: OPENCODE_CLIENT_ID,
    now,
    ...SESSION_SCOPE,
  });
  return {
    authorize_url: challenge.authorize_url,
    state,
    user_code: challenge.user_code,
    expires_in: challenge.expires_in,
    interval: challenge.interval,
  };
}

/**
 * Exchanges the upstream device code at the console token endpoint.
 * Returns `{ pending: true }` while the user has not approved yet.
 */
export async function exchangeOpenCodeDeviceToken(deviceCode, {
  fetchImpl = proxyAwareFetch,
  now = Date.now(),
  timeoutMs = DEVICE_REQUEST_TIMEOUT_MS,
} = {}) {
  let response;
  try {
    response = await fetchWithTimeout(
      fetchImpl,
      OPENCODE_TOKEN_URL,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          client_id: OPENCODE_CLIENT_ID,
          grant_type: "urn:ietf:params:oauth:grant-type:device_code",
          device_code: deviceCode,
        }),
      },
      timeoutMs,
      (message) => new OpenCodeAuthError(
        500,
        OPENCODE_MESSAGES.pollTransportFailed(message),
      ),
    );
  } catch (error) {
    if (error instanceof OpenCodeAuthError) throw error;
    throw new OpenCodeAuthError(
      500,
      OPENCODE_MESSAGES.pollTransportFailed(error?.message || String(error)),
    );
  }

  const status = response.status;
  const payload = await readJson(response);
  if (!response.ok) {
    if (textField(payload, "error") === "authorization_pending") {
      return { pending: true };
    }
    throw new OpenCodeAuthError(400, OPENCODE_MESSAGES.pollFailed(status));
  }

  const accessToken = textField(payload, "access_token");
  if (!accessToken) {
    throw new OpenCodeAuthError(400, OPENCODE_MESSAGES.INVALID_TOKEN_RESPONSE);
  }
  const refreshToken = textField(payload, "refresh_token");
  const expiresIn = Number.isFinite(Number(payload?.expires_in)) ? Number(payload.expires_in) : null;
  return {
    pending: false,
    accessToken,
    refreshToken,
    expiresIn,
    tokenExpiresAt: expiresIn !== null ? now + expiresIn * 1000 : null,
  };
}

async function fetchIdentityJson(fetchImpl, url, headers, timeoutMs) {
  let response;
  try {
    response = await fetchImpl(url, {
      headers,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    return null;
  }
  if (!response?.ok) {
    try {
      await response?.body?.cancel?.();
    } catch {
      // body already consumed or locked
    }
    return null;
  }
  return readJson(response);
}

/** Best-effort user email + first org lookup; failures and timeouts never break the login. */
export async function fetchOpenCodeIdentityAndOrg(accessToken, fetchImpl = proxyAwareFetch, options = {}) {
  const timeoutMs = Number.isFinite(Number(options?.timeoutMs)) && Number(options.timeoutMs) > 0
    ? Number(options.timeoutMs)
    : IDENTITY_REQUEST_TIMEOUT_MS;
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    Accept: "application/json",
    "User-Agent": OPENCODE_IDENTITY_UA,
  };
  let email = null;
  let orgId = null;
  let orgName = null;
  try {
    const userPayload = await fetchIdentityJson(
      fetchImpl,
      `${OPENCODE_BASE_CONSOLE_URL}/api/user`,
      headers,
      timeoutMs,
    );
    email = textField(userPayload, "email");
  } catch { /* best effort */ }
  try {
    const orgsPayload = await fetchIdentityJson(
      fetchImpl,
      `${OPENCODE_BASE_CONSOLE_URL}/api/orgs`,
      headers,
      timeoutMs,
    );
    if (Array.isArray(orgsPayload) && orgsPayload.length > 0) {
      orgId = textField(orgsPayload[0], "id");
      orgName = textField(orgsPayload[0], "name");
    }
  } catch { /* best effort */ }
  return { email, orgId, orgName };
}

function connectedProvider(connection, fallback, now) {
  const id = connection?.id || fallback.id;
  const name = connection?.name || fallback.name;
  return {
    id,
    provider_id: "opencode",
    name,
    category: "oauth",
    protocol: "openai",
    enabled: true,
    created_at: now,
  };
}

/**
 * Exchanges the device code, fetches identity, and persists the connection.
 * Returns `{ pending: true }` while authorization is still pending.
 */
export async function connectOpenCodeDevice(deviceCode, {
  fetchImpl = proxyAwareFetch,
  now = Date.now(),
  deps = {},
} = {}) {
  const token = await exchangeOpenCodeDeviceToken(deviceCode, { fetchImpl, now });
  if (token.pending) return { pending: true };

  const identity = await fetchOpenCodeIdentityAndOrg(token.accessToken, fetchImpl);
  const name = identity.orgName || identity.email || OPENCODE_DEFAULT_NAME;
  const id = `opencode_${accountSuffix(now)}`;
  const write = {
    id,
    providerId: "opencode",
    name,
    accessToken: token.accessToken,
    refreshToken: token.refreshToken,
    tokenExpiresAt: token.tokenExpiresAt,
    orgId: identity.orgId,
    orgName: identity.orgName,
    email: identity.email,
    now,
  };
  const upsert = deps.upsertOpenCodeConnection || upsertOpenCodeConnection;
  const connection = await upsert(write, deps);
  return {
    pending: false,
    connection,
    provider: connectedProvider(connection, { id, name }, now),
  };
}

/**
 * One poll round-trip for the state-based device flow. Follows the fork's
 * claim/release/delete lifecycle:
 *  - unknown/expired/claimed state -> 400 "Session expired or not found"
 *  - no device code -> delete + pending(Session expired…)
 *  - authorization_pending -> release + pending
 *  - success -> delete + ok(provider)
 *  - error -> delete + throw
 */
export async function pollOpenCodeDeviceSession(state, {
  fetchImpl = proxyAwareFetch,
  now = Date.now(),
  deps = {},
} = {}) {
  const claim = deps.claimSession || claimSession;
  const release = deps.releaseSession || releaseSession;
  const del = deps.deleteSession || deleteSession;
  const session = await claim(state, { now, ...SESSION_SCOPE });
  if (!session) {
    throw new OpenCodeAuthError(400, "Session expired or not found");
  }
  const deviceCode = session.deviceCode;
  if (!deviceCode) {
    await del(state);
    return { status: "pending", error: "Session expired or not found" };
  }
  try {
    const result = await connectOpenCodeDevice(deviceCode, { fetchImpl, now, deps });
    if (result.pending) {
      await release(state);
      return { status: "pending" };
    }
    await del(state);
    return { status: "ok", provider: result.provider };
  } catch (error) {
    await del(state);
    throw error;
  }
}

/**
 * Token exchange for the generic OAuth provider adapter (which persists the
 * connection after mapping tokens). Does not write to the database itself.
 */
export async function pollOpenCodeProviderToken(state, {
  fetchImpl = proxyAwareFetch,
  now = Date.now(),
  deps = {},
} = {}) {
  const claim = deps.claimSession || claimSession;
  const release = deps.releaseSession || releaseSession;
  const del = deps.deleteSession || deleteSession;
  const session = await claim(state, { now, ...SESSION_SCOPE });
  if (!session) {
    return {
      ok: true,
      data: { error: "expired_token", error_description: "Session expired or not found" },
    };
  }
  const deviceCode = session.deviceCode;
  if (!deviceCode) {
    await del(state);
    return {
      ok: true,
      data: { error: "expired_token", error_description: "Session expired or not found" },
    };
  }
  try {
    const token = await exchangeOpenCodeDeviceToken(deviceCode, { fetchImpl, now });
    if (token.pending) {
      await release(state);
      return { ok: true, data: { error: "authorization_pending" } };
    }
    const identity = await fetchOpenCodeIdentityAndOrg(token.accessToken, fetchImpl);
    await del(state);
    return {
      ok: true,
      data: {
        access_token: token.accessToken,
        refresh_token: token.refreshToken || undefined,
        expires_in: token.expiresIn ?? undefined,
        email: identity.email,
        orgId: identity.orgId,
        orgName: identity.orgName,
      },
    };
  } catch (error) {
    await del(state);
    return {
      ok: true,
      data: {
        error: error?.status === 400 ? "invalid_grant" : "server_error",
        error_description: error?.message || String(error),
      },
    };
  }
}
