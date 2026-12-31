// Runtime sanitizer for per-connection custom headers. Persistence already
// sanitizes node headers, but connections can be written through other routes
// and legacy rows predate the check. Apply the same rules at the point of use:
// lowercase token names, no CR/LF, reserved auth/host headers dropped, caps.

const MAX_HEADERS = 50;
const MAX_NAME_LEN = 128;
const MAX_VALUE_LEN = 8192;
const TOKEN_RE = /^[!#$%&'*+\-.^_`|~0-9a-z]+$/;
// Shared reserved set: request-structure / auth / hop-by-hop headers that
// neither per-connection customHeaders nor provider header overrides may set.
// The provider overrides API route imports this same set (single source of truth).
export const RESERVED_CUSTOM_HEADERS = new Set([
  "authorization",
  "proxy-authorization",
  "cookie",
  "set-cookie",
  "host",
  "content-length",
  "content-type",
  "connection",
  "transfer-encoding",
  "upgrade",
  "x-api-key",
  "api-key",
  "x-goog-api-key",
]);

/**
 * Apply sanitized custom headers to a target header object, in place.
 * Auth/generated headers are set elsewhere; reserved names are refused so a
 * connection cannot silently override them via the custom-header field.
 */
export function applyCustomHeaders(target, customHeaders) {
  if (!customHeaders || typeof customHeaders !== "object" || Array.isArray(customHeaders)) return target;
  let applied = 0;
  for (const [k, v] of Object.entries(customHeaders)) {
    if (applied >= MAX_HEADERS) break;
    const name = String(k).trim().toLowerCase();
    const val = v == null ? "" : String(v);
    if (!name || name.length > MAX_NAME_LEN) continue;
    if (!TOKEN_RE.test(name)) continue;
    if (/[\r\n]/.test(val)) continue;
    if (RESERVED_CUSTOM_HEADERS.has(name)) continue;
    target[name] = val.slice(0, MAX_VALUE_LEN);
    applied++;
  }
  return target;
}

/**
 * Apply per-provider header overrides (settings.providerOverrides[provider]) to
 * a ready request-header object, in place. Uses the same sanitizer as per-
 * connection custom headers, so reserved auth/host names can never be
 * overridden. Preserves the override's original header-name casing when it
 * replaces an existing header (e.g. registry "User-Agent").
 */
export function applyProviderOverrides(target, providerOverrides) {
  const headers = providerOverrides?.headers ?? providerOverrides;
  if (!headers || typeof headers !== "object" || Array.isArray(headers)) return target;
  const sanitized = applyCustomHeaders({}, headers);
  const originalNames = new Map();
  for (const key of Object.keys(headers)) {
    originalNames.set(String(key).trim().toLowerCase(), String(key).trim());
  }
  for (const [lowerName, value] of Object.entries(sanitized)) {
    const name = originalNames.get(lowerName) || lowerName;
    for (const existing of Object.keys(target)) {
      if (existing !== name && existing.toLowerCase() === lowerName) delete target[existing];
    }
    target[name] = value;
  }
  return target;
}
