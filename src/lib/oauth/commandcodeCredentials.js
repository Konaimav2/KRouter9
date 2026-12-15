// Command Code connection storage and credential parsing.
// Ported from the Rust fork's `providers/commandcode` credential layer; rows
// live in `providerConnections` with the static key stored as apiKey/accessToken.

import {
  getProviderConnections,
  createProviderConnection,
} from "@/lib/localDb";

export const COMMANDCODE_PROVIDER_ID = "commandcode";
export const COMMANDCODE_API_ORIGIN = "https://api.commandcode.ai";
export const COMMANDCODE_GENERATE_URL = `${COMMANDCODE_API_ORIGIN}/alpha/generate`;
export const COMMANDCODE_MODELS_URL = `${COMMANDCODE_API_ORIGIN}/provider/v1/models`;
export const COMMANDCODE_WHOAMI_URL = `${COMMANDCODE_API_ORIGIN}/alpha/whoami`;
export const COMMANDCODE_STUDIO_ORIGIN = "https://commandcode.ai";
export const COMMANDCODE_STUDIO_AUTH_URL = `${COMMANDCODE_STUDIO_ORIGIN}/studio/auth/cli`;
export const COMMANDCODE_CALLBACK_PATH = "/api/oauth/commandcode/callback";
export const COMMANDCODE_RELAY_PATH = "/api/oauth/commandcode/relay.mjs";

function text(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed || null;
}

function accountSuffix(timestamp) {
  return String(timestamp).slice(-4);
}

/**
 * Parses a stored Command Code connection (row or raw credential blob). The
 * static key may be under access_token/accessToken or the legacy apiKey field.
 */
export function parseCommandCodeCredentials(input) {
  let value = input;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;

  const accessToken =
    text(value.access_token) ||
    text(value.accessToken) ||
    text(value.apiKey) ||
    text(value.api_key);
  if (!accessToken) return null;

  const specific = value.provider_specific_data || value.providerSpecificData;
  const specificObject = specific && typeof specific === "object" && !Array.isArray(specific)
    ? specific
    : {};

  return {
    id: text(value.id) || "",
    accessToken,
    userId:
      text(specificObject.user_id) ||
      text(specificObject.userId) ||
      text(value.user_id) ||
      text(value.userId),
    userName:
      text(specificObject.user_name) ||
      text(specificObject.userName) ||
      text(value.user_name) ||
      text(value.userName),
    baseUrl:
      text(specificObject.base_url) ||
      text(specificObject.baseUrl) ||
      text(value.base_url) ||
      text(value.baseUrl) ||
      COMMANDCODE_GENERATE_URL,
  };
}

/** Loads the newest enabled Command Code connection, or null. */
export async function loadCommandCodeCredentials(deps = {}) {
  const getConnections = deps.getProviderConnections || getProviderConnections;
  let rows;
  try {
    rows = await getConnections({ provider: COMMANDCODE_PROVIDER_ID, isActive: true });
  } catch {
    return null;
  }
  if (!Array.isArray(rows)) return null;

  const sorted = rows
    .filter((row) => row && row.isActive !== false)
    .sort((a, b) => (Date.parse(b.createdAt || "") || 0) - (Date.parse(a.createdAt || "") || 0));
  for (const row of sorted) {
    const parsed = parseCommandCodeCredentials(row);
    if (parsed) return { ...parsed, id: row.id || parsed.id };
  }
  return null;
}

/**
 * Upserts the connection written after dashboard sign-in or token import.
 */
export async function upsertCommandCodeConnection(write, deps = {}) {
  const create = deps.createProviderConnection || createProviderConnection;
  const now = Number.isFinite(write?.now) ? write.now : Date.now();
  const userName = text(write?.userName);
  const userId = text(write?.userId);
  const name =
    text(write?.name) ||
    userName ||
    userId ||
    `Command Code (Account #${accountSuffix(now)})`;
  const id = text(write?.id) || `commandcode_${now}`;
  const token = text(write?.accessToken);
  const providerSpecificData = {
    authMethod: "commandcode",
    userId,
    userName,
    baseUrl: text(write?.baseUrl) || COMMANDCODE_GENERATE_URL,
    lastRefreshedAt: now,
  };

  return create({
    id,
    provider: write?.providerId || COMMANDCODE_PROVIDER_ID,
    authType: "oauth",
    name,
    apiKey: token,
    accessToken: token,
    providerSpecificData,
    testStatus: "active",
    isActive: true,
  });
}
