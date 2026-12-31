// Key share links (handoff links).
// A share link grants access to one gateway key via an unguessable token.
// Only a SHA-256 hash is used for lookup; the raw token is kept so the owner
// can re-copy an active link from the authenticated dashboard.
import crypto from "node:crypto";
import { v4 as uuidv4 } from "uuid";
import { getAdapter } from "@/lib/db/driver.js";
import { getApiKeyById } from "@/lib/db/repos/apiKeysRepo.js";

const TOKEN_BYTES = 32;
const MIN_TOKEN_LENGTH = 20;
const NOTE_MAX = 300;

export function generateShareToken() {
  return crypto.randomBytes(TOKEN_BYTES).toString("base64url");
}

export function hashShareToken(token) {
  return crypto.createHash("sha256").update(String(token)).digest("hex");
}

function normalizeNote(note) {
  if (note === null || note === undefined) return null;
  if (typeof note !== "string") throw new Error("note must be a string");
  const value = note.trim();
  if (value.length > NOTE_MAX) throw new Error(`note must be ${NOTE_MAX} characters or fewer`);
  return value || null;
}

function normalizeExpiry(expiresAt) {
  if (expiresAt === null || expiresAt === undefined || expiresAt === "") return null;
  if (typeof expiresAt !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(expiresAt)) {
    throw new Error("expiresAt must be a future ISO datetime with a timezone");
  }
  const expiry = Date.parse(expiresAt);
  if (!Number.isFinite(expiry) || expiry <= Date.now()) {
    throw new Error("expiresAt must be a future ISO datetime with a timezone");
  }
  return new Date(expiry).toISOString();
}

function isExpired(link) {
  if (!link?.expiresAt) return false;
  const t = Date.parse(link.expiresAt);
  return Number.isFinite(t) && t <= Date.now();
}

function rowToShareLink(row) {
  if (!row) return null;
  return {
    id: row.id,
    apiKeyId: row.apiKeyId,
    token: row.token,
    tokenHash: row.tokenHash,
    note: row.note ?? null,
    expiresAt: row.expiresAt ?? null,
    isActive: row.isActive === 1 || row.isActive === true,
    createdAt: row.createdAt,
    lastViewedAt: row.lastViewedAt ?? null,
  };
}

function publicShareLink(row) {
  if (!row) return null;
  return {
    id: row.id,
    token: row.token,
    note: row.note,
    expiresAt: row.expiresAt,
    isActive: row.isActive,
    createdAt: row.createdAt,
    lastViewedAt: row.lastViewedAt,
    expired: isExpired(row),
  };
}

export async function getActiveShareLinkForKey(apiKeyId) {
  const db = await getAdapter();
  const row = db.get(
    `SELECT * FROM shareLinks WHERE apiKeyId = ? AND isActive = 1 ORDER BY createdAt DESC LIMIT 1`,
    [apiKeyId]
  );
  return rowToShareLink(row);
}

export async function createOrUpdateShareLink(apiKeyId, { note, expiresAt, regenerate = false } = {}) {
  const db = await getAdapter();
  const existing = await getActiveShareLinkForKey(apiKeyId);
  const nextNote = note === undefined ? (existing?.note ?? null) : normalizeNote(note);
  const nextExpiry = expiresAt === undefined ? (existing?.expiresAt ?? null) : normalizeExpiry(expiresAt);

  if (existing && !regenerate) {
    db.run(
      `UPDATE shareLinks SET note = ?, expiresAt = ? WHERE id = ?`,
      [nextNote, nextExpiry, existing.id]
    );
    return publicShareLink({ ...existing, note: nextNote, expiresAt: nextExpiry });
  }

  db.transaction(() => {
    if (existing) {
      db.run(`UPDATE shareLinks SET isActive = 0 WHERE apiKeyId = ? AND isActive = 1`, [apiKeyId]);
    }
    let token = generateShareToken();
    let tokenHash = hashShareToken(token);
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const clash = db.get(`SELECT id FROM shareLinks WHERE tokenHash = ?`, [tokenHash]);
      if (!clash) break;
      token = generateShareToken();
      tokenHash = hashShareToken(token);
    }
    db.run(
      `INSERT INTO shareLinks(id, apiKeyId, token, tokenHash, note, expiresAt, isActive, createdAt) VALUES(?, ?, ?, ?, ?, ?, 1, ?)`,
      [uuidv4(), apiKeyId, token, tokenHash, nextNote, nextExpiry, new Date().toISOString()]
    );
  });
  return publicShareLink(await getActiveShareLinkForKey(apiKeyId));
}

export async function revokeShareLinksForKey(apiKeyId) {
  const db = await getAdapter();
  const res = db.run(`UPDATE shareLinks SET isActive = 0 WHERE apiKeyId = ? AND isActive = 1`, [apiKeyId]);
  return (res?.changes ?? 0) > 0;
}

export async function resolveShareToken(token) {
  if (!token || typeof token !== "string" || token.length < MIN_TOKEN_LENGTH || token.length > 200) {
    return { ok: false, code: "not_found" };
  }
  const db = await getAdapter();
  const row = rowToShareLink(db.get(
    `SELECT * FROM shareLinks WHERE tokenHash = ? AND isActive = 1 LIMIT 1`,
    [hashShareToken(token)]
  ));
  if (!row) return { ok: false, code: "not_found" };
  if (isExpired(row)) return { ok: false, code: "expired" };
  const key = await getApiKeyById(row.apiKeyId);
  if (!key) return { ok: false, code: "revoked" };
  if (!key.isActive) return { ok: false, code: "disabled" };
  if (key.expiresAt) {
    const expiry = Date.parse(key.expiresAt);
    if (!Number.isFinite(expiry) || expiry <= Date.now()) return { ok: false, code: "expired" };
  }
  return { ok: true, link: row, key };
}

function parseModelList(value) {
  if (!value) return [];
  if (Array.isArray(value)) return value.map(String).filter(Boolean);
  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) return parsed.map(String).filter(Boolean);
  } catch {
    /* plain CSV fallback */
  }
  return String(value).split(",").map((s) => s.trim()).filter(Boolean);
}

export async function getSharePageData(token, origin) {
  const resolved = await resolveShareToken(token);
  if (!resolved.ok) return resolved;
  const { link, key } = resolved;
  try {
    const db = await getAdapter();
    db.run(`UPDATE shareLinks SET lastViewedAt = ? WHERE id = ?`, [new Date().toISOString(), link.id]);
  } catch {
    /* viewed timestamp is best-effort */
  }
  const modelPolicy = key.modelPolicy || "off";
  const allowedModels = modelPolicy === "whitelist" ? parseModelList(key.allowedModels) : null;
  const blockedModels = modelPolicy === "blacklist" ? parseModelList(key.blockedModels) : null;
  const base = String(origin || "").replace(/\/+$/, "");
  return {
    ok: true,
    data: {
      keyName: key.name || "API Key",
      key: key.key,
      note: link.note || null,
      expiresAt: link.expiresAt || null,
      createdAt: link.createdAt,
      lastViewedAt: link.lastViewedAt || null,
      modelPolicy,
      allowedModels,
      blockedModels,
      limits: {
        rpmLimit: key.rpmLimit || 0,
        tpmLimit: key.tpmLimit || 0,
        creditLimit: key.creditLimit || 0,
        quotaLimit: key.quotaLimit || 0,
        perHourLimit: key.perHourLimit || 0,
        perDayLimit: key.perDayLimit || 0,
        concurrencyLimit: key.concurrencyLimit || 0,
        perDayTokenLimit: key.perDayTokenLimit || 0,
      },
      baseUrl: base ? `${base}/v1` : "/v1",
    },
  };
}
