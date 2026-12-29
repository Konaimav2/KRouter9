import { v4 as uuidv4 } from "uuid";
import { getAdapter } from "../driver.js";

function rowToKey(row) {
  if (!row) return null;
  return {
    id: row.id,
    key: row.key,
    name: row.name,
    machineId: row.machineId,
    isActive: row.isActive === 1 || row.isActive === true,
    createdAt: row.createdAt,
    expiresAt: row.expiresAt ?? null,
    rpmLimit: row.rpmLimit ?? 0,
    tpmLimit: row.tpmLimit ?? 0,
    modelPolicy: row.modelPolicy || "off",
    allowedModels: row.allowedModels ?? null,
    blockedModels: row.blockedModels ?? null,
    // Credit/quota accounting (ported from srouter). 0 = unlimited.
    creditLimit: row.creditLimit ?? 0,
    usageCost: row.usageCost ?? 0,
    usageTokens: row.usageTokens ?? 0,
    quotaLimit: row.quotaLimit ?? 0,
    perHourLimit: row.perHourLimit ?? 0,
    perDayLimit: row.perDayLimit ?? 0,
    concurrencyLimit: row.concurrencyLimit ?? 0,
    perDayTokenLimit: row.perDayTokenLimit ?? 0,
    rateLimit: row.rateLimit ?? 0,
  };
}

export function rowToKeyPublic(row) {
  return sanitizeApiKeyRow(rowToKey(row));
}

// Server-side mask for gateway key strings. List/detail responses carry
// maskedKey only; the raw secret leaves the server solely through the
// guarded single-record reveal endpoint (or one-time create/rotate reads).
export function maskGatewayKey(key) {
  if (!key || typeof key !== "string") return "";
  if (key.length <= 10) return "????????";
  return `${key.slice(0, 6)}${"•".repeat(Math.max(4, key.length - 10))}${key.slice(-4)}`;
}

// Strip the raw `key` secret, keep all metadata, attach server mask.
export function sanitizeApiKeyRow(row) {
  if (!row) return null;
  const { key, ...meta } = row;
  return { ...meta, maskedKey: maskGatewayKey(key) };
}

export async function getApiKeys() {
  const db = await getAdapter();
  const rows = db.all(`SELECT * FROM apiKeys ORDER BY createdAt ASC`);
  return rows.map(rowToKey);
}

export async function getApiKeyById(id) {
  const db = await getAdapter();
  const row = db.get(`SELECT * FROM apiKeys WHERE id = ?`, [id]);
  return rowToKey(row);
}

export async function getApiKeyByKey(key) {
  const db = await getAdapter();
  const row = db.get(`SELECT * FROM apiKeys WHERE key = ?`, [key]);
  return rowToKey(row);
}

export function normalizeApiKeyExpiry(expiresAt) {
  if (expiresAt === undefined || expiresAt === null) return null;
  if (typeof expiresAt !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(expiresAt)) {
    throw new Error("expiresAt must be a future ISO datetime with a timezone");
  }
  const expiry = Date.parse(expiresAt);
  if (!Number.isFinite(expiry) || expiry <= Date.now()) {
    throw new Error("expiresAt must be a future ISO datetime with a timezone");
  }
  return new Date(expiry).toISOString();
}

export async function createApiKey(name, machineId, expiresAt = null) {
  const normalizedExpiry = normalizeApiKeyExpiry(expiresAt);
  if (!machineId) throw new Error("machineId is required");
  const db = await getAdapter();
  const { generateApiKeyWithMachine } = await import("@/shared/utils/apiKey");
  const result = generateApiKeyWithMachine(machineId);
  const apiKey = {
    id: uuidv4(),
    name,
    key: result.key,
    machineId,
    isActive: true,
    createdAt: new Date().toISOString(),
    expiresAt: normalizedExpiry,
  };
  db.run(
    `INSERT INTO apiKeys(id, key, name, machineId, isActive, createdAt, expiresAt) VALUES(?, ?, ?, ?, ?, ?, ?)`,
    [apiKey.id, apiKey.key, apiKey.name, apiKey.machineId, 1, apiKey.createdAt, apiKey.expiresAt]
  );
  return {
    ...apiKey,
    rpmLimit: 0,
    tpmLimit: 0,
    modelPolicy: "off",
    allowedModels: null,
    blockedModels: null,
    creditLimit: 0,
    usageCost: 0,
    usageTokens: 0,
    quotaLimit: 0,
    perHourLimit: 0,
    perDayLimit: 0,
    concurrencyLimit: 0,
    perDayTokenLimit: 0,
    rateLimit: 0,
  };
}

const MANAGEABLE_FIELDS = [
  "name", "machineId", "isActive", "rpmLimit", "tpmLimit", "modelPolicy",
  "allowedModels", "blockedModels", "creditLimit", "quotaLimit",
  "perHourLimit", "perDayLimit", "concurrencyLimit", "perDayTokenLimit",
];

export const API_KEY_LIMIT_MAX = 1_000_000_000;
export const API_KEY_MODEL_LIST_MAX = 500;
export const API_KEY_MODEL_ID_MAX = 256;

const LIMIT_FIELDS = [
  "rpmLimit", "tpmLimit", "creditLimit", "quotaLimit",
  "perHourLimit", "perDayLimit", "concurrencyLimit", "perDayTokenLimit",
];
const MODEL_LIST_FIELDS = ["allowedModels", "blockedModels"];

function isValidLimit(v) {
  return typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= API_KEY_LIMIT_MAX;
}

// Returns an error string when the patch violates the bounds; null when valid.
export function validateApiKeyUpdate(data = {}) {
  if (!data || typeof data !== "object" || Array.isArray(data)) return "Invalid update payload";
  for (const field of LIMIT_FIELDS) {
    if (data[field] !== undefined && !isValidLimit(data[field])) {
      return `${field} must be a finite number between 0 and ${API_KEY_LIMIT_MAX}`;
    }
  }
  for (const field of MODEL_LIST_FIELDS) {
    if (data[field] === undefined) continue;
    let list = data[field];
    if (list === null) continue;
    if (typeof list === "string") {
      try {
        list = JSON.parse(list);
      } catch {
        return `${field} must be an array of model-id strings`;
      }
    }
    if (!Array.isArray(list)) return `${field} must be an array of model-id strings`;
    if (list.length > API_KEY_MODEL_LIST_MAX) {
      return `${field} has too many entries (max ${API_KEY_MODEL_LIST_MAX})`;
    }
    for (const item of list) {
      if (typeof item !== "string") return `${field} entries must be strings`;
      if (item.length > API_KEY_MODEL_ID_MAX) {
        return `${field} entry too long (max ${API_KEY_MODEL_ID_MAX})`;
      }
      if (!item.trim()) return `${field} entries must be non-empty strings`;
      if (/[\x00-\x1f\x7f]/.test(item)) return `${field} entries must not contain control characters`;
    }
  }
  return null;
}

function normalizeModelList(v) {
  if (v === null || v === undefined) return null;
  let list = v;
  if (typeof list === "string") list = JSON.parse(list);
  if (!Array.isArray(list)) return null;
  return JSON.stringify(list.map((item) => item.trim()));
}

export async function updateApiKey(id, data) {
  const validationError = validateApiKeyUpdate(data);
  if (validationError) throw new Error(validationError);
  const db = await getAdapter();
  let result = null;
  db.transaction(() => {
    const row = db.get(`SELECT * FROM apiKeys WHERE id = ?`, [id]);
    if (!row) return;
    const patch = {};
    for (const f of MANAGEABLE_FIELDS) {
      if (data[f] !== undefined) patch[f] = data[f];
    }
    if (patch.allowedModels !== undefined) patch.allowedModels = normalizeModelList(patch.allowedModels);
    if (patch.blockedModels !== undefined) patch.blockedModels = normalizeModelList(patch.blockedModels);
    if (patch.modelPolicy !== undefined && !["off", "whitelist", "blacklist"].includes(patch.modelPolicy)) {
      patch.modelPolicy = "off";
    }
    const merged = { ...rowToKey(row), ...patch };
    db.run(
      `UPDATE apiKeys SET name = ?, machineId = ?, isActive = ?, rpmLimit = ?, tpmLimit = ?, modelPolicy = ?, allowedModels = ?, blockedModels = ?, creditLimit = ?, quotaLimit = ?, perHourLimit = ?, perDayLimit = ?, concurrencyLimit = ?, perDayTokenLimit = ? WHERE id = ?`,
      [
        merged.name, merged.machineId, merged.isActive ? 1 : 0,
        merged.rpmLimit || 0, merged.tpmLimit || 0, merged.modelPolicy || "off",
        merged.allowedModels, merged.blockedModels,
        merged.creditLimit || 0, merged.quotaLimit || 0,
        merged.perHourLimit || 0, merged.perDayLimit || 0,
        merged.concurrencyLimit || 0, merged.perDayTokenLimit || 0,
        id,
      ]
    );
    result = merged;
  });
  return result;
}

// Rotate/regenerate: issue a fresh key string for the same id (old string dies
// immediately). Keeps the record (id, name, limits, usage) in place; the fresh
// secret is returned once and the old one stops resolving on the next request.
export async function rotateApiKey(id) {
  const db = await getAdapter();
  const { generateApiKeyWithMachine } = await import("@/shared/utils/apiKey");
  let updated = null;
  db.transaction(() => {
    const row = db.get(`SELECT * FROM apiKeys WHERE id = ?`, [id]);
    if (!row) return;
    const machineId = row.machineId || "rotated";
    let key = row.key;
    for (let attempt = 0; attempt < 4 && key === row.key; attempt++) {
      ({ key } = generateApiKeyWithMachine(machineId));
    }
    db.run(`UPDATE apiKeys SET key = ? WHERE id = ?`, [key, id]);
    updated = rowToKey({ ...row, key });
  });
  return updated;
}

export async function deleteApiKey(id) {
  const db = await getAdapter();
  const res = db.run(`DELETE FROM apiKeys WHERE id = ?`, [id]);
  return (res?.changes ?? 0) > 0;
}

// SQL predicate for statuses that represent a billed, successful request.
// Keep in sync with isSuccessfulStatus() in usageRepo.js.
const SUCCESSFUL_LOG_STATUS = `(
  status IS NULL
  OR TRIM(CAST(status AS TEXT)) = ''
  OR LOWER(TRIM(CAST(status AS TEXT))) IN ('ok', 'success', 'completed', '200', '200 ok')
)`;

/**
 * Raises each key's usage to the totals its own request log already records,
 * and never lowers a stored value.
 *
 * A key served by a route that billed nothing kept usage_tokens at zero while
 * usageHistory held its tokens; the boot repair reconciles those counters.
 * Only successful rows count, and the raise is one-way: a key holding more
 * than its log proves was billed by an older path, and reducing it would
 * silently refund quota already consumed. The cost comparison carries a float
 * tolerance so cents-level rounding does not rewrite a key's spend on every
 * boot. Returns how many keys it raised.
 */
export async function reconcileUsageFromLogs(adapter = null) {
  const db = adapter || await getAdapter();
  const rows = db.all(
    `SELECT apiKey AS apiKey,
            SUM(COALESCE(promptTokens, 0) + COALESCE(completionTokens, 0)) AS tokens,
            SUM(COALESCE(cost, 0)) AS cost
     FROM usageHistory
     WHERE apiKey IS NOT NULL AND apiKey != '' AND ${SUCCESSFUL_LOG_STATUS}
     GROUP BY apiKey`
  );
  if (!rows || rows.length === 0) return 0;

  const totals = new Map();
  for (const row of rows) {
    totals.set(row.apiKey, {
      tokens: Number(row.tokens) || 0,
      cost: Number(row.cost) || 0,
    });
  }

  let raised = 0;
  db.transaction(() => {
    const keys = db.all(`SELECT id, key, usageTokens, usageCost FROM apiKeys`);
    for (const key of keys) {
      const logged = totals.get(key.key);
      if (!logged) continue;
      const storedTokens = Number(key.usageTokens) || 0;
      const storedCost = Number(key.usageCost) || 0;
      const tokensBehind = storedTokens < logged.tokens;
      const costBehind = storedCost + 0.000000001 < logged.cost;
      if (!tokensBehind && !costBehind) continue;
      db.run(
        `UPDATE apiKeys SET usageTokens = MAX(COALESCE(usageTokens, 0), ?), usageCost = MAX(COALESCE(usageCost, 0), ?) WHERE id = ?`,
        [logged.tokens, logged.cost, key.id]
      );
      raised += 1;
    }
  });
  return raised;
}

export async function validateApiKey(key) {
  const db = await getAdapter();
  const row = db.get(`SELECT isActive, expiresAt FROM apiKeys WHERE key = ?`, [key]);
  if (!row) return false;
  if (row.expiresAt !== null && row.expiresAt !== undefined) {
    const expiry = typeof row.expiresAt === "string" ? Date.parse(row.expiresAt) : NaN;
    if (!Number.isFinite(expiry) || expiry <= Date.now()) return false;
  }
  return row.isActive === 1 || row.isActive === true;
}
