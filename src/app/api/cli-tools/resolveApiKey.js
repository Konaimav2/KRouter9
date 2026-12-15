/**
 * Resolves the API key to write into a CLI tool config.
 *
 * CLI tool cards send an empty string when no key is explicitly selected
 * (e.g. the existing config already has a provider block but the frontend
 * can't read the stored Authorization header back). The routes previously
 * fell back to the literal placeholder "sk_9router" (or "sk_krouter9" in this
 * fork), which causes 401 "Invalid API key" for any deployment with
 * requireApiKey=true (#4399).
 *
 * Resolution order:
 *   1. The key supplied by the caller (non-empty string).
 *   2. The first active key in the dashboard's apiKeys table.
 *   3. Empty string — the route writes no Authorization header value,
 *      which is fine for requireApiKey=false deployments.
 *
 * The placeholder is NEVER written; it was never a real key.
 */

import { getApiKeys } from "@/lib/db";
import { looksMaskedSecret } from "@/lib/cliToolConfig.js";

const PLACEHOLDER_KEYS = new Set(["sk_9router", "sk_krouter9", "your_api_key"]);

/**
 * @param {string|null|undefined} callerKey  Key sent by the frontend.
 * @param {string} [existingKey]  Secret already stored in the tool config.
 * @returns {Promise<string>}
 */
export async function resolveCliApiKey(callerKey, existingKey = "") {
  const trimmed = typeof callerKey === "string" ? callerKey.trim() : "";
  // GET responses mask secrets; a masked echo sent back must keep the stored
  // secret instead of writing the mask or replacing it with another key.
  if (trimmed && looksMaskedSecret(trimmed)) {
    return typeof existingKey === "string" ? existingKey : "";
  }
  if (trimmed && !PLACEHOLDER_KEYS.has(trimmed)) {
    return trimmed;
  }
  try {
    const keys = await getApiKeys();
    const active = keys.find((k) => k.isActive);
    return active?.key || "";
  } catch {
    return "";
  }
}
