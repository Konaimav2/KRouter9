// Command Code dashboard sign-in.
//
// The studio page hands a static key back to a loopback callback; the browser
// POSTs {state, apiKey} there, the callback verifies the key and parks it on
// the pending login session, and the poll that follows stores the connection.
// Ported from the Rust fork's `provider_auth/commandcode.rs`.

import { randomUUID } from "node:crypto";
import { proxyAwareFetch } from "open-sse/utils/proxyFetch.js";
import {
  COMMANDCODE_CALLBACK_PATH,
  COMMANDCODE_STUDIO_AUTH_URL,
  COMMANDCODE_STUDIO_ORIGIN,
  COMMANDCODE_WHOAMI_URL,
  upsertCommandCodeConnection,
} from "./commandcodeCredentials.js";
import {
  claimSession,
  deleteSession,
  hasLiveSession,
  recordSessionKey,
  releaseSession,
  saveSession,
} from "./loginSessionStore.js";

const WHOAMI_TIMEOUT_MS = 10_000;
const SESSION_SCOPE = { provider: "commandcode", purpose: "login" };

export class CommandCodeAuthError extends Error {
  constructor(status, message) {
    super(message);
    this.name = "CommandCodeAuthError";
    this.status = status;
  }
}

function text(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed || null;
}

function isLoopbackHostname(hostname) {
  if (!hostname) return false;
  let host = String(hostname).trim().toLowerCase();
  if (host.startsWith("[") && host.endsWith("]")) host = host.slice(1, -1);
  return host === "localhost" || host === "127.0.0.1" || host === "::1";
}

/**
 * The studio only accepts a loopback callback on this router's own callback
 * path, with no query, fragment or credentials appended. Returns the
 * normalized URL or throws a 400.
 */
export function validateLoopbackCallback(raw) {
  const invalid = () => new CommandCodeAuthError(
    400,
    "the callback must be a loopback URL on this sign-in's callback path",
  );
  let parsed;
  try {
    parsed = new URL(String(raw ?? "").trim());
  } catch {
    throw invalid();
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") throw invalid();
  if (!isLoopbackHostname(parsed.hostname)) throw invalid();
  if (parsed.pathname !== COMMANDCODE_CALLBACK_PATH) throw invalid();
  if (parsed.search !== "" || parsed.hash !== "") throw invalid();
  if (parsed.username !== "" || parsed.password !== "") throw invalid();
  return parsed.toString();
}

/**
 * Starts a Command Code sign-in: stores a state session and returns the
 * studio URL carrying our callback + state. `callbackParam` is `undefined`
 * when the query did not name one; an empty value is malformed, not a default.
 */
export function startCommandCodeLogin({
  requestUrl = "http://localhost:3000",
  callbackParam,
  now = Date.now(),
  deps = {},
} = {}) {
  let redirectUri;
  if (callbackParam !== undefined) {
    redirectUri = validateLoopbackCallback(callbackParam);
  } else {
    redirectUri = `${new URL(requestUrl).origin}${COMMANDCODE_CALLBACK_PATH}`;
  }

  const state = (deps.makeUuid || randomUUID)();
  const save = deps.saveSession || saveSession;
  save({
    state,
    codeVerifier: "",
    clientId: "commandcode",
    redirectUri,
    now,
    ...SESSION_SCOPE,
  });

  const query = new URLSearchParams({ callback: redirectUri, state }).toString();
  return {
    authorize_url: `${COMMANDCODE_STUDIO_AUTH_URL}?${query}`,
    state,
    code_verifier: "",
    redirect_uri: redirectUri,
  };
}

function fetchWithTimeout(fetchImpl, url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error("timeout")), timeoutMs);
  if (timer.unref) timer.unref();
  return Promise.resolve()
    .then(() => fetchImpl(url, { ...options, signal: controller.signal }))
    .finally(() => clearTimeout(timer));
}

/**
 * Confirms the key with `/alpha/whoami` and returns `{userId, userName}`, both
 * possibly null. The key is never logged or echoed back.
 */
export async function verifyCommandCodeKey(apiKey, {
  fetchImpl = proxyAwareFetch,
  timeoutMs = WHOAMI_TIMEOUT_MS,
  whoamiUrl = COMMANDCODE_WHOAMI_URL,
} = {}) {
  const failed = () => new CommandCodeAuthError(
    502,
    "could not verify the Command Code key with the provider",
  );
  let response;
  try {
    response = await fetchWithTimeout(
      fetchImpl,
      whoamiUrl,
      {
        method: "GET",
        headers: {
          Accept: "application/json",
          "User-Agent": "cli",
          Authorization: `Bearer ${apiKey}`,
        },
      },
      timeoutMs,
    );
  } catch {
    throw failed();
  }
  if (!response?.ok) {
    throw new CommandCodeAuthError(400, `Command Code rejected the key (${response?.status})`);
  }
  let payload;
  try {
    payload = await response.json();
  } catch {
    throw failed();
  }
  const user = payload?.user && typeof payload.user === "object" ? payload.user : {};
  return {
    userId: text(user.id) || text(user.userId),
    userName: text(user.userName) || text(user.user_name) || text(user.name),
  };
}

function providerDescriptor(connection, fallback, createdAt) {
  return {
    id: connection?.id || fallback.id,
    provider_id: "commandcode",
    name: connection?.name || fallback.name,
    category: "oauth",
    protocol: "openai",
    enabled: true,
    created_at: createdAt,
  };
}

function accountName(userName, userId, now) {
  return userName || userId || `Command Code (Account #${String(now).slice(-4)})`;
}

async function storeConnection({ apiKey, userId, userName, now, deps }) {
  const id = `commandcode_${now}`;
  const name = accountName(userName, userId, now);
  const upsert = deps.upsertCommandCodeConnection || upsertCommandCodeConnection;
  const connection = await upsert({
    id,
    providerId: "commandcode",
    name,
    accessToken: apiKey,
    userId,
    userName,
    now,
  }, deps);
  return { connection, id, name };
}

/**
 * Callback hand-off: verifies the posted key, then parks it on the live state
 * session. Unknown/expired/claimed states reject without storing anything.
 */
export async function handleCommandCodeCallback(payload, {
  fetchImpl = proxyAwareFetch,
  deps = {},
} = {}) {
  const state = text(payload?.state);
  const apiKey = text(payload?.apiKey);
  if (!state || !apiKey) {
    throw new CommandCodeAuthError(400, "Missing required callback parameters");
  }
  // The callback does not require admin auth, so a key for an unknown state must
  // not reach the upstream probe in the first place.
  const checkLiveSession = deps.hasLiveSession || hasLiveSession;
  if (!(await checkLiveSession(state, SESSION_SCOPE))) {
    throw new CommandCodeAuthError(400, "Invalid or expired OAuth state parameter");
  }
  const identity = await verifyCommandCodeKey(apiKey, { fetchImpl });
  const parked = JSON.stringify({
    api_key: apiKey,
    user_id: identity.userId,
    user_name: identity.userName,
  });
  const record = deps.recordSessionKey || recordSessionKey;
  const recorded = await record(state, parked, SESSION_SCOPE);
  if (!recorded) {
    throw new CommandCodeAuthError(400, "Invalid or expired OAuth state parameter");
  }
  return { success: true };
}

/**
 * One poll round-trip: claims the parked key, stores the connection and
 * consumes the session. Unknown/expired states come back as pending+error.
 */
export async function pollCommandCodeSession(state, {
  now = Date.now(),
  deps = {},
} = {}) {
  if (!state) {
    throw new CommandCodeAuthError(400, "Missing state parameter");
  }
  const claim = deps.claimSession || claimSession;
  const release = deps.releaseSession || releaseSession;
  const del = deps.deleteSession || deleteSession;
  const session = await claim(state, { now, ...SESSION_SCOPE });
  if (!session) {
    return { status: "pending", error: "Session expired or not found" };
  }
  const parkedRaw = session.deviceCode;
  if (!parkedRaw) {
    await release(state);
    return { status: "pending" };
  }

  let parked;
  try {
    parked = JSON.parse(parkedRaw);
  } catch {
    await del(state);
    throw new CommandCodeAuthError(400, "Invalid or expired OAuth state parameter");
  }
  const apiKey = text(parked?.api_key);
  if (!apiKey) {
    throw new CommandCodeAuthError(400, "Missing required 'accessToken' parameter");
  }
  const userId = text(parked?.user_id);
  const userName = text(parked?.user_name);
  const timestamp = now;
  const stored = await storeConnection({ apiKey, userId, userName, now: timestamp, deps });
  await del(state);
  return {
    status: "ok",
    provider: providerDescriptor(stored.connection, stored, timestamp),
  };
}

/** Imports a pasted key directly into a saved connection. */
export async function importCommandCodeToken(payload, {
  fetchImpl = proxyAwareFetch,
  now = Date.now(),
  deps = {},
} = {}) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new CommandCodeAuthError(400, "Invalid JSON body");
  }
  const apiKey = text(payload.accessToken) || text(payload.access_token);
  if (!apiKey) {
    throw new CommandCodeAuthError(400, "Missing required 'accessToken' parameter");
  }
  const identity = await verifyCommandCodeKey(apiKey, { fetchImpl });
  const timestamp = now;
  const stored = await storeConnection({
    apiKey,
    userId: identity.userId,
    userName: identity.userName,
    now: timestamp,
    deps,
  });
  return {
    success: true,
    message: "Command Code API key registered and saved directly to SQLite database!",
    provider: providerDescriptor(stored.connection, stored, timestamp),
  };
}

/** The studio origin is reflected on the callback route alone. */
export function studioCorsHeaders(request) {
  const origin = request?.headers?.get?.("origin");
  const headers = { Vary: "Origin", "Access-Control-Allow-Private-Network": "true" };
  if (origin && origin.trim().toLowerCase() === COMMANDCODE_STUDIO_ORIGIN) {
    headers["Access-Control-Allow-Origin"] = COMMANDCODE_STUDIO_ORIGIN;
  }
  return headers;
}
