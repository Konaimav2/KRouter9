// Shared masking for secrets that leave the server through management reads.
// A masked value must never be written back over the stored secret: the merge
// helpers below keep the existing value whenever the incoming one is a mask.

export const MASKED_SECRET = "***";

export function isMaskedSecret(value) {
  return typeof value === "string" && value.includes(MASKED_SECRET);
}

export function maskSecretValue(value) {
  if (value === undefined || value === null || value === "") return value;
  return MASKED_SECRET;
}

export function maskHeaderMap(headers) {
  if (!headers || typeof headers !== "object" || Array.isArray(headers)) return headers;
  const out = {};
  for (const [name, value] of Object.entries(headers)) out[name] = maskSecretValue(value);
  return out;
}

// Incoming value wins unless it is a mask; then the stored value is kept.
export function keepMaskedSecret(incoming, existing) {
  if (incoming === undefined) return undefined;
  if (isMaskedSecret(incoming)) return existing;
  return incoming;
}

export function keepMaskedHeaderMap(incoming, existing) {
  if (incoming === undefined) return undefined;
  if (!incoming || typeof incoming !== "object" || Array.isArray(incoming)) return {};
  const out = {};
  for (const [name, value] of Object.entries(incoming)) {
    out[name] = isMaskedSecret(value) && existing && typeof existing === "object"
      ? existing[name]
      : value;
  }
  return out;
}
