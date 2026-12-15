// Shared helpers for CLI tool settings routes: secret masking on reads,
// masked-echo detection on writes, config value validation and 0600 writes.
import fs from "fs/promises";
import { maskGatewayKey } from "@/lib/db/repos/apiKeysRepo.js";

export const NO_STORE_HEADERS = { "Cache-Control": "no-store" };
export const SECRET_FILE_MODE = 0o600;
const MASK_PLACEHOLDER = "????????";
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/;

// A value that looks like a mask produced by maskGatewayKey/maskSecretValue.
// Such echoes must never overwrite the real stored secret.
export function looksMaskedSecret(value) {
  return (
    typeof value === "string" &&
    (value.includes("\u2022") || value.includes("***") || value === MASK_PLACEHOLDER)
  );
}

function normalizeKey(key) {
  return String(key || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function isSecretConfigKey(key) {
  const k = normalizeKey(key);
  if (!k) return false;
  if (k.includes("apikey")) return true;
  if (k === "authorization" || k.endsWith("authorization")) return true;
  if (k.endsWith("token")) return true;
  if (k.includes("secret")) return true;
  if (k.includes("password")) return true;
  if (k.endsWith("credential") || k.endsWith("credentials")) return true;
  if (k === "cookie" || k === "cookies") return true;
  return false;
}

function maskSecretValue(value) {
  if (typeof value !== "string" || !value) return value;
  if (looksMaskedSecret(value)) return value;
  return maskGatewayKey(value);
}

// Mask every string leaf inside a secret-named container while preserving its
// object/array shape (e.g. credentials: { apiKey: "sk-..." }).
function maskAllStringsDeep(value) {
  if (Array.isArray(value)) return value.map((item) => maskAllStringsDeep(item));
  if (value && typeof value === "object") {
    const out = {};
    for (const [key, entry] of Object.entries(value)) {
      out[key] = maskAllStringsDeep(entry);
    }
    return out;
  }
  if (typeof value === "string" && value) {
    return looksMaskedSecret(value) ? value : maskGatewayKey(value);
  }
  return value;
}

const RAW_SECRET_KEY_RE = /key|token|secret|password|authorization/i;

// Best-effort masking of raw config text (e.g. codex TOML config strings) so
// responses cannot carry inline Authorization/api_key values. Catches any
// assignment whose key contains key/token/secret/password/authorization,
// including inline-table entries such as `http_headers = { api_key = "..." }`.
export function maskRawConfigText(text) {
  if (typeof text !== "string" || !text) return text;
  const maskedAssignment = (match, boundary, key, separator, dq, sq, bare) => {
    if (!RAW_SECRET_KEY_RE.test(key)) return match;
    const raw = dq ?? sq ?? bare ?? "";
    const quote = dq !== undefined ? '"' : sq !== undefined ? "'" : "";
    let safe = raw;
    const bearer = /^Bearer\s+/i.exec(raw);
    if (bearer) {
      safe = `${bearer[0]}${maskGatewayKey(raw.slice(bearer[0].length))}`;
    } else if (looksMaskedSecret(raw)) {
      safe = raw;
    } else {
      safe = maskGatewayKey(raw);
    }
    return `${boundary}${key}${separator}${quote}${safe}${quote}`;
  };
  return text.replace(
    /(^|[^A-Za-z0-9_.-])([A-Za-z0-9_.-]+)(\s*[=:]\s*)(?:"([^"\r\n]*)"|'([^'\r\n]*)'|([^\r\n#,\[\]{}]+))/gim,
    maskedAssignment
  );
}

// Recursively mask secret-valued fields in a config object/array returned to
// the browser. Masking is idempotent (already-masked values are left alone).
export function maskToolConfig(value, { key = "" } = {}) {
  if (Array.isArray(value)) return value.map((item) => maskToolConfig(item));
  if (value && typeof value === "object") {
    const out = {};
    for (const [entryKey, entryValue] of Object.entries(value)) {
      if (isSecretConfigKey(entryKey)) {
        out[entryKey] = entryValue && typeof entryValue === "object"
          ? maskAllStringsDeep(entryValue)
          : maskSecretValue(entryValue);
      } else if (normalizeKey(entryKey) === "config" && typeof entryValue === "string") {
        out[entryKey] = maskRawConfigText(entryValue);
      } else {
        out[entryKey] = maskToolConfig(entryValue, { key: entryKey });
      }
    }
    return out;
  }
  if (normalizeKey(key) === "config" && typeof value === "string") {
    return maskRawConfigText(value);
  }
  return value;
}

// Returns a human-readable reason when a config value is unsafe to interpolate
// (non-string or contains control characters), otherwise null.
export function unsafeConfigValueReason(value, field) {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") return `${field} must be a string`;
  if (CONTROL_CHAR_RE.test(value)) return `${field} contains invalid control characters`;
  return null;
}

export function firstUnsafeConfigValue(fields) {
  for (const [field, value] of fields) {
    const reason = unsafeConfigValueReason(value, field);
    if (reason) return reason;
  }
  return null;
}

// Write a config file that may hold credentials: create with 0600 and tighten
// an existing file's mode too (mode only applies on creation).
export async function writeConfigFile(filePath, content, encoding = "utf-8") {
  await fs.writeFile(filePath, content, { encoding, mode: SECRET_FILE_MODE });
  try {
    await fs.chmod(filePath, SECRET_FILE_MODE);
  } catch {
    /* best effort (e.g. Windows) */
  }
}
