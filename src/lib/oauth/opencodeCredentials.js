//! OpenCode Console credential store and helpers.
//! Adapted from the Rust fork's `database/providers/credentials/opencode.rs`:
//! connections live in `providerConnections` instead of the SRouter `providers`
//! table, and token expiry is stored as an ISO timestamp (converted back to an
//! epoch-ms `tokenExpiresAt` when resolved).

import {
  getProviderConnections,
  getProviderConnectionById,
  createProviderConnection,
  updateProviderConnection,
} from "@/lib/localDb";

export const OPENCODE_CLIENT_ID = "opencode-cli";
export const OPENCODE_BASE_CONSOLE_URL = "https://opencode.ai/console";
export const OPENCODE_DEVICE_CODE_URL = `${OPENCODE_BASE_CONSOLE_URL}/auth/device/code`;
export const OPENCODE_TOKEN_URL = `${OPENCODE_BASE_CONSOLE_URL}/auth/device/token`;
export const OPENCODE_REFRESH_WINDOW_MS = 5 * 60 * 1000;
export const OPENCODE_DEFAULT_NAME = "OpenCode Account";
export const OPENCODE_CONNECTION_PROVIDERS = new Set([
  "opencode",
  "opencode_zen",
  "opencode-zen",
]);

function text(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed || null;
}

function pickText(object, keys) {
  if (!object || typeof object !== "object") return null;
  for (const key of keys) {
    const value = text(object[key]);
    if (value) return value;
  }
  return null;
}

function parseExpiryMs(value) {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;
    if (/^\d+$/.test(trimmed)) return Number(trimmed);
    const parsed = Date.parse(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/**
 * Normalizes either the snake_case console credential blob or the camelCase
 * `providerConnections` row into one shape.
 */
export function parseOpenCodeCredentials(input) {
  let value = input;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;

  const accessToken = pickText(value, ["access_token", "accessToken"]);
  if (!accessToken) return null;

  const specific = (value.provider_specific_data || value.providerSpecificData);
  const specificObject = specific && typeof specific === "object" && !Array.isArray(specific)
    ? specific
    : {};

  const refreshToken = pickText(value, ["refresh_token", "refreshToken"]);
  const tokenExpiresAt = parseExpiryMs(
    value.token_expires_at ?? value.tokenExpiresAt ?? value.expiresAt
  );
  const lastRefreshedAt = parseExpiryMs(
    specificObject.last_refreshed_at ??
      specificObject.lastRefreshedAt ??
      value.last_refreshed_at ??
      value.lastRefreshedAt
  );
  const orgId = pickText(specificObject, ["org_id", "orgId"]) || pickText(value, ["org_id", "orgId"]);
  const orgName = pickText(specificObject, ["org_name", "orgName"]) || pickText(value, ["org_name", "orgName"]);
  const email = pickText(specificObject, ["email"]) || pickText(value, ["email"]);

  return {
    id: text(value.id) || "",
    accessToken,
    refreshToken,
    tokenExpiresAt,
    lastRefreshedAt,
    orgId,
    orgName,
    email,
    providerSpecificData: specificObject,
  };
}

export function isOpenCodeCredentialExpired(credentials, now = Date.now()) {
  return (
    credentials?.tokenExpiresAt !== null &&
    credentials?.tokenExpiresAt !== undefined &&
    credentials.tokenExpiresAt <= now
  );
}

/**
 * Loads the enabled OpenCode connections, newest first. Errors never break the
 * request path: the executor falls back to `Bearer public` on a read failure.
 */
export async function loadOpenCodeCredentials(deps = {}) {
  const getConnections = deps.getProviderConnections || getProviderConnections;
  let rows;
  try {
    rows = await getConnections({ isActive: true });
  } catch {
    return [];
  }
  if (!Array.isArray(rows)) return [];

  return rows
    .filter((row) => {
      if (!row || row.isActive === false) return false;
      const provider = String(row.provider || "").toLowerCase();
      if (!OPENCODE_CONNECTION_PROVIDERS.has(provider)) return false;
      return true;
    })
    .sort((a, b) => {
      const at = Date.parse(a.createdAt || "") || 0;
      const bt = Date.parse(b.createdAt || "") || 0;
      return bt - at;
    })
    .map((row) => {
      const parsed = parseOpenCodeCredentials(row);
      return parsed ? { ...parsed, id: row.id || parsed.id } : null;
    })
    .filter(Boolean);
}

/**
 * Upserts one OpenCode Console connection (keyed by the deterministic
 * `opencode_<suffix>` id when the caller supplies one).
 */
export async function upsertOpenCodeConnection(write, deps = {}) {
  const create = deps.createProviderConnection || createProviderConnection;
  const now = Number.isFinite(write?.now) ? write.now : Date.now();
  const tokenExpiresAt = write?.tokenExpiresAt ?? null;
  const expiresAt = tokenExpiresAt !== null && tokenExpiresAt !== undefined
    ? new Date(tokenExpiresAt).toISOString()
    : null;
  const providerSpecificData = {
    authMethod: "device",
    orgId: write?.orgId ?? null,
    orgName: write?.orgName ?? null,
    email: write?.email ?? null,
    lastRefreshedAt: now,
  };

  return create({
    ...(write?.id ? { id: write.id } : {}),
    provider: write?.providerId || "opencode",
    authType: "oauth",
    name: write?.name || OPENCODE_DEFAULT_NAME,
    accessToken: write?.accessToken,
    ...(write?.refreshToken ? { refreshToken: write.refreshToken } : {}),
    ...(expiresAt ? { expiresAt } : {}),
    ...(write?.email ? { email: write.email } : {}),
    providerSpecificData,
    testStatus: "active",
    isActive: true,
  });
}

/**
 * Rewrites the tokens on one OpenCode connection, preserving the org/label
 * fields already stored in `providerSpecificData`.
 */
export async function updateOpenCodeTokens(id, tokens, deps = {}) {
  const update = deps.updateProviderConnection || updateProviderConnection;
  const findOne = deps.getProviderConnectionById || getProviderConnectionById;
  const now = Number.isFinite(tokens?.now) ? tokens.now : Date.now();
  let existing = null;
  try {
    existing = typeof findOne === "function" ? await findOne(id) : null;
  } catch {
    existing = null;
  }

  const tokenExpiresAt = tokens?.tokenExpiresAt ?? tokens?.expiresAt ?? null;
  const expiresAt = tokenExpiresAt !== null && tokenExpiresAt !== undefined
    ? new Date(tokenExpiresAt).toISOString()
    : null;
  const providerSpecificData = {
    ...(existing?.providerSpecificData || {}),
    authMethod: "device",
    ...(tokens?.orgId !== undefined ? { orgId: tokens.orgId } : {}),
    lastRefreshedAt: now,
  };

  return update(id, {
    accessToken: tokens.accessToken,
    refreshToken: tokens?.refreshToken || existing?.refreshToken || null,
    expiresAt,
    providerSpecificData,
    lastRefreshAt: new Date(now).toISOString(),
  });
}
