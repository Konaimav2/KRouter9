#!/usr/bin/env node
/**
 * Warm Relay deterministic QA fixture seeder.
 *
 * Usage:
 *   BASE_URL=http://127.0.0.1:20128 QA_PASSWORD=... DATA_DIR=/path/to/data \
 *     ENABLE_TRANSLATOR=true node scripts/qa/seed-warm-relay-fixture.mjs
 *
 * Contract (DESIGN.md sections 8.1 and 12.6):
 * - logs in with QA_PASSWORD, never stores or prints credentials;
 * - idempotent by unique display names;
 * - creates providers/connections with healthy and error rows, the
 *   "Warm-Relay-Media-Combo" (kind "webSearch"), at least two LLM combos,
 *   endpoint keys, a quota pool entry, and optionally usage rows,
 *   requestDetails rows and quota snapshots when DATA_DIR is supplied;
 * - enables enableTranslator in settings;
 * - makes no production network calls and contains no real secrets.
 *
 * Exports are safe to import from tests and from the audit/visual scripts.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const WARM_RELAY_FIXTURE = Object.freeze({
  node: Object.freeze({
    name: "Warm Relay QA Node",
    prefix: "warmrelayqa",
    apiType: "chat",
    baseUrl: "https://qa-warm-relay.invalid/v1",
    type: "openai-compatible",
  }),
  connections: Object.freeze({
    healthy: Object.freeze({
      name: "Warm Relay QA Healthy",
      apiKeyPlaceholder: "qa-warm-relay-placeholder-healthy",
      priority: 1,
      testStatus: "active",
      lastError: "",
    }),
    error: Object.freeze({
      name: "Warm Relay QA Error",
      apiKeyPlaceholder: "qa-warm-relay-placeholder-error",
      priority: 2,
      testStatus: "error",
      lastError: "QA fixture upstream error (HTTP 401)",
    }),
    quota: Object.freeze({
      name: "Warm Relay QA Quota Account",
      provider: "opencode-zen",
      apiKeyPlaceholder: "qa-warm-relay-placeholder-zen",
      priority: 1,
      testStatus: "active",
      lastError: "",
    }),
  }),
  combos: Object.freeze({
    media: Object.freeze({
      name: "Warm-Relay-Media-Combo",
      kind: "webSearch",
      models: Object.freeze([]),
    }),
    primary: Object.freeze({
      name: "Warm-Relay-QA-Combo",
      kind: "llm",
      models: Object.freeze(["warmrelayqa/qa-model-one", "warmrelayqa/qa-model-two"]),
    }),
    backup: Object.freeze({
      name: "Warm-Relay-QA-Backup",
      kind: "llm",
      models: Object.freeze(["warmrelayqa/qa-model-two", "warmrelayqa/qa-model-one"]),
    }),
  }),
  keys: Object.freeze([
    Object.freeze({
      name: "Warm Relay QA Dashboard Key",
      creditLimit: 25,
      rateLimit: 60,
      quotaLimit: 500000,
    }),
    Object.freeze({
      name: "Warm Relay QA CLI Key",
      creditLimit: 10,
      rateLimit: 30,
      quotaLimit: 250000,
    }),
  ]),
  quotaPool: Object.freeze({
    name: "Warm Relay QA Quota Pool",
    description: "Deterministic QA fixture pool",
    budgetTokens: 200000,
  }),
  settings: Object.freeze({ enableTranslator: true }),
  usage: Object.freeze({
    marker: "warmRelayQa",
    models: Object.freeze(["warmrelayqa/qa-model-one", "warmrelayqa/qa-model-two"]),
    requestDetailsIds: Object.freeze([
      "warm-relay-qa-rd-1",
      "warm-relay-qa-rd-2",
      "warm-relay-qa-rd-3",
    ]),
  }),
});

const SECRET_PATTERNS = [
  /sk-[A-Za-z0-9_-]{8,}/,
  /Bearer\s+[A-Za-z0-9._-]{8,}/i,
  /ya29\.[A-Za-z0-9._-]{8,}/,
  /AIza[0-9A-Za-z_-]{20,}/,
  /ghp_[A-Za-z0-9]{20,}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /access_token=[A-Za-z0-9._-]{8,}/i,
];

const DASH_RE = /[\u2013\u2014]/;

/** Replace en/em dashes with a plain hyphen so fixtures never carry them. */
export function sanitizeFixtureText(value) {
  if (typeof value !== "string") return value;
  return value.replace(/[\u2013\u2014]/g, "-");
}

/** Recursively collect sanitization contract violations (dashes and secrets). */
export function findFixtureViolations(value, trail = "$") {
  const violations = [];
  if (typeof value === "string") {
    if (DASH_RE.test(value)) {
      violations.push({ path: trail, kind: "dash", sample: value.slice(0, 80) });
    }
    for (const pattern of SECRET_PATTERNS) {
      if (pattern.test(value)) {
        violations.push({ path: trail, kind: "secret-pattern", pattern: String(pattern), sample: "[redacted]" });
      }
    }
    return violations;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => {
      violations.push(...findFixtureViolations(item, `${trail}[${index}]`));
    });
    return violations;
  }
  if (value && typeof value === "object") {
    for (const [key, item] of Object.entries(value)) {
      violations.push(...findFixtureViolations(item, `${trail}.${key}`));
    }
  }
  return violations;
}

export function assertFixtureClean(value) {
  const violations = findFixtureViolations(value);
  if (violations.length > 0) {
    throw new Error(`Fixture contract violation: ${JSON.stringify(violations.slice(0, 5))}`);
  }
  return true;
}

function normalizeBaseUrl(baseUrl) {
  return String(baseUrl || "http://127.0.0.1:20128").replace(/\/+$/, "");
}

function createHttpClient(baseUrl) {
  const root = normalizeBaseUrl(baseUrl);
  let cookieJar = "";

  function absorbCookies(response) {
    let cookies = [];
    try {
      if (typeof response.headers.getSetCookie === "function") {
        cookies = response.headers.getSetCookie();
      } else {
        const single = response.headers.get("set-cookie");
        if (single) cookies = [single];
      }
    } catch {
      cookies = [];
    }
    for (const raw of cookies) {
      const pair = String(raw).split(";")[0].trim();
      if (!pair || !pair.includes("=")) continue;
      const name = pair.slice(0, pair.indexOf("="));
      const parts = cookieJar
        .split(";")
        .map((item) => item.trim())
        .filter((item) => item && !item.startsWith(`${name}=`));
      parts.push(pair);
      cookieJar = parts.join("; ");
    }
  }

  async function request(routePath, { method = "GET", body, headers = {}, auth = true } = {}) {
    const target = new URL(routePath, `${root}/`).href;
    const requestHeaders = { ...headers };
    if (auth && cookieJar) requestHeaders.Cookie = cookieJar;
    if (body !== undefined) requestHeaders["Content-Type"] = "application/json";
    let response;
    try {
      response = await fetch(target, {
        method,
        headers: requestHeaders,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        redirect: "manual",
      });
    } catch (error) {
      throw new Error(`Request ${method} ${routePath} failed: ${error.message}`);
    }
    absorbCookies(response);
    const text = await response.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    return { status: response.status, ok: response.ok, data, text, headers: response.headers };
  }

  return { request, root };
}

/** POST /api/auth/login with the QA password and return an authenticated client. */
export async function loginDashboard(baseUrl, password) {
  if (!password) {
    throw new Error("QA_PASSWORD is required. Export it from the approved secret store; never commit it.");
  }
  const client = createHttpClient(baseUrl);
  const response = await client.request("/api/auth/login", {
    method: "POST",
    body: { password },
    auth: false,
  });
  if (!response.ok) {
    const message = sanitizeFixtureText(String(response.data?.error || response.text || "login failed"));
    throw new Error(`Dashboard login failed (HTTP ${response.status}): ${message.slice(0, 180)}`);
  }
  return client;
}

function asArray(payload, key) {
  if (Array.isArray(payload)) return payload;
  if (payload && Array.isArray(payload[key])) return payload[key];
  return [];
}

async function ensureProviderNode(client, summary, warnings) {
  const listed = await client.request("/api/provider-nodes");
  if (!listed.ok) throw new Error(`Provider nodes read failed (HTTP ${listed.status})`);
  const nodes = asArray(listed.data, "nodes");
  let node = nodes.find((item) => item.name === WARM_RELAY_FIXTURE.node.name);
  if (!node) {
    const created = await client.request("/api/provider-nodes", {
      method: "POST",
      body: {
        name: WARM_RELAY_FIXTURE.node.name,
        prefix: WARM_RELAY_FIXTURE.node.prefix,
        apiType: WARM_RELAY_FIXTURE.node.apiType,
        baseUrl: WARM_RELAY_FIXTURE.node.baseUrl,
        type: WARM_RELAY_FIXTURE.node.type,
      },
    });
    if (!created.ok) {
      throw new Error(`Provider node create failed (HTTP ${created.status}): ${created.data?.error || created.text}`);
    }
    node = created.data?.node || created.data;
    summary.created.nodes += 1;
  } else {
    summary.existing.nodes += 1;
  }
  if (!node?.id) throw new Error("Provider node response did not include an id");
  if (!String(node.id).startsWith("openai-compatible-")) {
    warnings.push(`Provider node id ${node.id} does not use the openai-compatible prefix`);
  }
  return node;
}

async function listConnections(client) {
  const response = await client.request("/api/providers?mode=full");
  if (!response.ok) throw new Error(`Providers read failed (HTTP ${response.status})`);
  return asArray(response.data, "connections");
}

async function ensureConnection(client, spec, { provider, apiKeyPlaceholder }, summary) {
  let connections = await listConnections(client);
  let connection = connections.find((item) => item.name === spec.name);
  let created = false;
  if (!connection) {
    const createdResponse = await client.request("/api/providers", {
      method: "POST",
      body: {
        provider,
        apiKey: apiKeyPlaceholder,
        name: spec.name,
        priority: spec.priority,
        testStatus: spec.testStatus,
      },
    });
    if (!createdResponse.ok) {
      throw new Error(`Connection create for ${spec.name} failed (HTTP ${createdResponse.status}): ${createdResponse.data?.error || createdResponse.text}`);
    }
    connection = createdResponse.data?.connection || createdResponse.data;
    created = true;
    summary.created.connections += 1;
  } else {
    summary.existing.connections += 1;
  }
  if (!connection?.id) throw new Error(`Connection ${spec.name} did not return an id`);

  const updates = {
    name: spec.name,
    priority: spec.priority,
    testStatus: spec.testStatus,
    isActive: true,
  };
  if (spec.testStatus === "error") {
    updates.lastError = spec.lastError;
    updates.lastErrorAt = new Date().toISOString();
  } else if (spec.lastError === "") {
    updates.lastError = "";
  }
  const updated = await client.request(`/api/providers/${connection.id}`, {
    method: "PUT",
    body: updates,
  });
  if (!updated.ok) {
    throw new Error(`Connection update for ${spec.name} failed (HTTP ${updated.status}): ${updated.data?.error || updated.text}`);
  }
  return { ...connection, ...(updated.data?.connection || updated.data || {}), created };
}

async function ensureCombo(client, spec, summary) {
  const listed = await client.request("/api/combos");
  if (!listed.ok) throw new Error(`Combos read failed (HTTP ${listed.status})`);
  const combos = asArray(listed.data, "combos");
  let combo = combos.find((item) => item.name === spec.name);
  const desired = {
    name: spec.name,
    kind: spec.kind,
    models: Array.from(spec.models || []),
  };
  if (!combo) {
    const created = await client.request("/api/combos", { method: "POST", body: desired });
    if (!created.ok) {
      throw new Error(`Combo create for ${spec.name} failed (HTTP ${created.status}): ${created.data?.error || created.text}`);
    }
    combo = created.data?.combo || created.data;
    summary.created.combos += 1;
  } else {
    summary.existing.combos += 1;
    const currentModels = JSON.stringify(combo.models || []);
    if (combo.kind !== desired.kind || currentModels !== JSON.stringify(desired.models)) {
      const updated = await client.request(`/api/combos/${combo.id}`, { method: "PUT", body: desired });
      if (!updated.ok) {
        throw new Error(`Combo update for ${spec.name} failed (HTTP ${updated.status}): ${updated.data?.error || updated.text}`);
      }
      combo = updated.data?.combo || updated.data || combo;
    }
  }
  if (!combo?.id) throw new Error(`Combo ${spec.name} did not return an id`);
  return combo;
}

async function ensureKey(client, spec, summary, warnings) {
  const listed = await client.request("/api/keys");
  if (!listed.ok) throw new Error(`Keys read failed (HTTP ${listed.status})`);
  const keys = asArray(listed.data, "keys");
  let key = keys.find((item) => item.name === spec.name);
  if (!key) {
    const created = await client.request("/api/keys", { method: "POST", body: { name: spec.name } });
    if (!created.ok) {
      throw new Error(`Key create for ${spec.name} failed (HTTP ${created.status}): ${created.data?.error || created.text}`);
    }
    key = created.data?.key && typeof created.data.key === "object" ? created.data.key : created.data;
    if (!key?.id && created.data?.id) key = created.data;
    summary.created.keys += 1;
    if (!key?.id) throw new Error(`Key ${spec.name} did not return an id`);
  } else {
    summary.existing.keys += 1;
  }
  if (!key?.id) throw new Error(`Key ${spec.name} is missing an id`);

  const credit = await client.request(`/api/keys/${key.id}/credit`);
  if (!credit.ok) {
    warnings.push(`Credit read for ${spec.name} failed (HTTP ${credit.status})`);
    return key;
  }
  const currentLimit = Number(credit.data?.creditLimit || 0);
  if (currentLimit <= 0) {
    const patched = await client.request(`/api/keys/${key.id}/credit`, {
      method: "POST",
      body: {
        amount: spec.creditLimit,
        rateLimit: spec.rateLimit,
        quotaLimit: spec.quotaLimit,
      },
    });
    if (!patched.ok) {
      warnings.push(`Credit update for ${spec.name} failed (HTTP ${patched.status})`);
    }
  }
  return key;
}

async function ensureQuotaPool(client, summary) {
  const listed = await client.request("/api/quota-pools");
  if (!listed.ok) throw new Error(`Quota pools read failed (HTTP ${listed.status})`);
  const pools = asArray(listed.data, "pools");
  let pool = pools.find((item) => item.name === WARM_RELAY_FIXTURE.quotaPool.name);
  if (!pool) {
    const created = await client.request("/api/quota-pools", {
      method: "POST",
      body: {
        name: WARM_RELAY_FIXTURE.quotaPool.name,
        description: WARM_RELAY_FIXTURE.quotaPool.description,
        budgetTokens: WARM_RELAY_FIXTURE.quotaPool.budgetTokens,
      },
    });
    if (!created.ok) {
      throw new Error(`Quota pool create failed (HTTP ${created.status}): ${created.data?.error || created.text}`);
    }
    pool = created.data?.pool || created.data;
    summary.created.quotaPools += 1;
  } else {
    summary.existing.quotaPools += 1;
  }
  return pool;
}

async function openSqlite(dbFile) {
  try {
    const sqlite = await import("node:sqlite");
    const db = new sqlite.DatabaseSync(dbFile);
    db.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;");
    return {
      driver: "node:sqlite",
      run: (sql, params = []) => {
        const result = db.prepare(sql).run(...params);
        return { changes: Number(result.changes ?? 0) };
      },
      get: (sql, params = []) => db.prepare(sql).get(...params),
      all: (sql, params = []) => db.prepare(sql).all(...params),
      exec: (sql) => db.exec(sql),
      transaction: (fn) => {
        db.exec("BEGIN");
        try {
          const result = fn();
          db.exec("COMMIT");
          return result;
        } catch (error) {
          try { db.exec("ROLLBACK"); } catch { /* ignore */ }
          throw error;
        }
      },
      close: () => {
        try { db.exec("PRAGMA wal_checkpoint(TRUNCATE)"); } catch { /* ignore */ }
        try { db.close(); } catch { /* ignore */ }
      },
    };
  } catch (primaryError) {
    try {
      const mod = await import("better-sqlite3");
      const Database = mod.default;
      const db = new Database(dbFile);
      db.pragma("journal_mode = WAL");
      db.pragma("busy_timeout = 5000");
      return {
        driver: "better-sqlite3",
        run: (sql, params = []) => {
          const result = db.prepare(sql).run(...params);
          return { changes: Number(result.changes ?? 0) };
        },
        get: (sql, params = []) => db.prepare(sql).get(...params),
        all: (sql, params = []) => db.prepare(sql).all(...params),
        exec: (sql) => db.exec(sql),
        transaction: (fn) => {
          db.exec("BEGIN");
          try {
            const result = fn();
            db.exec("COMMIT");
            return result;
          } catch (error) {
            try { db.exec("ROLLBACK"); } catch { /* ignore */ }
            throw error;
          }
        },
        close: () => { try { db.close(); } catch { /* ignore */ } },
      };
    } catch {
      throw new Error(`No sync SQLite driver available for DATA_DIR seeding (${primaryError.message})`);
    }
  }
}

function localDateKey(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function emptyDay() {
  return {
    requests: 0,
    promptTokens: 0,
    completionTokens: 0,
    cachedTokens: 0,
    cost: 0,
    byProvider: {},
    byModel: {},
    byAccount: {},
    byApiKey: {},
    byEndpoint: {},
  };
}

function addCounter(target, key, values, sign) {
  if (!target[key]) {
    if (sign < 0) return;
    target[key] = { requests: 0, promptTokens: 0, completionTokens: 0, cachedTokens: 0, cost: 0 };
  }
  const entry = target[key];
  entry.requests = Math.max(0, (entry.requests || 0) + sign * (values.requests || 0));
  entry.promptTokens = Math.max(0, (entry.promptTokens || 0) + sign * (values.promptTokens || 0));
  entry.completionTokens = Math.max(0, (entry.completionTokens || 0) + sign * (values.completionTokens || 0));
  entry.cachedTokens = Math.max(0, (entry.cachedTokens || 0) + sign * (values.cachedTokens || 0));
  entry.cost = Math.max(0, Number(((entry.cost || 0) + sign * (values.cost || 0)).toFixed(6)));
  if (values.meta) Object.assign(entry, values.meta);
  const total = entry.requests + entry.promptTokens + entry.completionTokens + entry.cachedTokens + entry.cost;
  if (sign < 0 && total <= 0) delete target[key];
}

function adjustDay(day, contribution, sign) {
  for (const field of ["requests", "promptTokens", "completionTokens", "cachedTokens", "cost"]) {
    const delta = contribution[field] || 0;
    day[field] = Math.max(0, Number(((day[field] || 0) + sign * delta).toFixed(6)));
  }
  for (const mapName of ["byProvider", "byModel", "byAccount", "byApiKey", "byEndpoint"]) {
    day[mapName] ||= {};
    const source = contribution[mapName] || {};
    for (const [key, values] of Object.entries(source)) {
      addCounter(day[mapName], key, values, sign);
    }
  }
}

function aggregateUsageRows(rows, connectionId) {
  const contribution = emptyDay();
  for (const row of rows) {
    const promptTokens = row.promptTokens || 0;
    const completionTokens = row.completionTokens || 0;
    const cost = row.cost || 0;
    const provider = row.provider || "unknown";
    const model = row.model;
    const endpoint = row.endpoint || "/v1/chat/completions";
    const vals = { requests: 1, promptTokens, completionTokens, cachedTokens: 0, cost };
    contribution.requests += 1;
    contribution.promptTokens += promptTokens;
    contribution.completionTokens += completionTokens;
    contribution.cost = Number((contribution.cost + cost).toFixed(6));
    addCounter(contribution.byProvider, provider, vals, 1);
    addCounter(contribution.byModel, `${model}|${provider}`, {
      ...vals,
      meta: { rawModel: model, provider },
    }, 1);
    if (connectionId) {
      addCounter(contribution.byAccount, connectionId, {
        ...vals,
        meta: { rawModel: model, provider },
      }, 1);
    }
    addCounter(contribution.byApiKey, `local-no-key|${model}|${provider}`, {
      ...vals,
      meta: { rawModel: model, provider, apiKey: null, apiKeyMasked: null },
    }, 1);
    addCounter(contribution.byEndpoint, `${endpoint}|${model}|${provider}`, {
      ...vals,
      meta: { endpoint, rawModel: model, provider },
    }, 1);
  }
  return contribution;
}

async function seedDb({ dataDir, node, healthyConnection, quotaConnection, summary, warnings, log }) {
  const dir = dataDir || process.env.DATA_DIR;
  if (!dir) {
    summary.dbSeeded = false;
    warnings.push("DATA_DIR is not set: skipped usageHistory, requestDetails, usageDaily and quotaSnapshot seeding.");
    return;
  }
  const dbFile = path.join(dir, "db", "data.sqlite");
  if (!fs.existsSync(dbFile)) {
    summary.dbSeeded = false;
    warnings.push(`DATA_DIR/db/data.sqlite not found at ${dbFile}: skipped usage DB seeding.`);
    return;
  }
  const db = await openSqlite(dbFile);
  try {
    // Idempotent SQLite fixture: once the deterministic marker rows exist,
    // keep their timestamps instead of rewriting them on every audit/diff run.
    // Stable timestamps keep usage charts/time-ago labels deterministic.
    const existingDetails = WARM_RELAY_FIXTURE.usage.requestDetailsIds.filter((id) => db.get("SELECT id FROM requestDetails WHERE id = ?", [id]));
    const existingUsage = db.all("SELECT id, meta FROM usageHistory WHERE meta IS NOT NULL AND meta LIKE '%warmRelayQa%'")
      .filter((row) => {
        try { return JSON.parse(row.meta)?.warmRelayQa === true; } catch { return false; }
      });
    if (existingDetails.length === WARM_RELAY_FIXTURE.usage.requestDetailsIds.length && existingUsage.length > 0) {
      summary.usageRows = existingUsage.length;
      summary.requestDetails = existingDetails.length;
      let existingQuotes = 0;
      for (const cid of [healthyConnection.id, quotaConnection.id]) {
        const row = db.get("SELECT data FROM providerConnections WHERE id = ?", [cid]);
        if (!row) continue;
        try {
          if (JSON.parse(row.data || "{}")?.quotaSnapshot) existingQuotes += 1;
        } catch { /* ignore */ }
      }
      summary.quotaSnapshots = existingQuotes;
      summary.dbSeeded = true;
      if (log) log(`[warm-relay-fixture] SQLite fixture already seeded; keeping timestamps (${db.driver}): ${dbFile}`);
      return;
    }
    const now = Date.now();
    const hour = 3600000;
    const day = 86400000;
    const iso = (ms) => new Date(ms).toISOString();
    const provider = node.id;
    const connectionId = healthyConnection.id;
    const models = WARM_RELAY_FIXTURE.usage.models;

    const usageRows = [
      { ms: now - 2 * hour, model: models[0], status: "ok", prompt: 1200, completion: 420, cost: 0.012 },
      { ms: now - 5 * hour, model: models[1], status: "ok", prompt: 800, completion: 260, cost: 0.008 },
      { ms: now - 1 * day - hour, model: models[0], status: "ok", prompt: 2400, completion: 900, cost: 0.024 },
      { ms: now - 2 * day - 2 * hour, model: models[1], status: "error:429", prompt: 0, completion: 0, cost: 0 },
      { ms: now - 3 * day - 3 * hour, model: models[0], status: "ok", prompt: 1600, completion: 500, cost: 0.016 },
    ];

    db.transaction(() => {
      // Remove only rows carrying this fixture's marker.
      const oldRows = db.all("SELECT id, meta FROM usageHistory WHERE meta IS NOT NULL AND meta LIKE '%warmRelayQa%'");
      for (const row of oldRows) {
        try {
          if (JSON.parse(row.meta)?.warmRelayQa === true) {
            db.run("DELETE FROM usageHistory WHERE id = ?", [row.id]);
          }
        } catch { /* ignore malformed legacy meta */ }
      }
      for (const id of WARM_RELAY_FIXTURE.usage.requestDetailsIds) {
        db.run("DELETE FROM requestDetails WHERE id = ?", [id]);
      }

      for (const row of usageRows) {
        const tokens = row.prompt + row.completion > 0
          ? { prompt_tokens: row.prompt, completion_tokens: row.completion }
          : {};
        db.run(
          `INSERT INTO usageHistory(timestamp, provider, model, connectionId, apiKey, endpoint, promptTokens, completionTokens, cost, status, tokens, meta)
           VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            iso(row.ms), provider, row.model, connectionId, null, "/v1/chat/completions",
            row.prompt, row.completion, row.cost, row.status, JSON.stringify(tokens),
            JSON.stringify({ warmRelayQa: true }),
          ],
        );
      }
      summary.usageRows = usageRows.length;

      // Rebuild the fixture contribution inside usageDaily without disturbing
      // any non-fixture buckets.
      const dailyRows = db.all("SELECT dateKey, data FROM usageDaily");
      const dayMap = new Map();
      for (const row of dailyRows) {
        try {
          const parsed = JSON.parse(row.data);
          dayMap.set(row.dateKey, parsed && typeof parsed === "object" ? parsed : null);
        } catch {
          dayMap.set(row.dateKey, null);
        }
      }
      for (const [dateKey, value] of [...dayMap.entries()]) {
        if (value && value.__warmRelayQa) {
          adjustDay(value, value.__warmRelayQa, -1);
          delete value.__warmRelayQa;
          const empty = !value.requests && !value.promptTokens && !value.completionTokens && !value.cost
            && Object.values(value.byProvider || {}).length === 0
            && Object.values(value.byModel || {}).length === 0
            && Object.values(value.byAccount || {}).length === 0
            && Object.values(value.byApiKey || {}).length === 0
            && Object.values(value.byEndpoint || {}).length === 0;
          dayMap.set(dateKey, empty ? undefined : value);
        }
      }
      const grouped = new Map();
      for (const row of usageRows) {
        const key = localDateKey(row.ms);
        if (!grouped.has(key)) grouped.set(key, []);
        grouped.get(key).push({
          provider,
          model: row.model,
          endpoint: "/v1/chat/completions",
          promptTokens: row.prompt,
          completionTokens: row.completion,
          cost: row.cost,
        });
      }
      for (const [dateKey, rows] of grouped.entries()) {
        const contribution = aggregateUsageRows(rows, connectionId);
        const existing = dayMap.get(dateKey) && dayMap.get(dateKey) !== undefined
          ? dayMap.get(dateKey)
          : emptyDay();
        adjustDay(existing, contribution, 1);
        existing.__warmRelayQa = contribution;
        dayMap.set(dateKey, existing);
      }
      for (const [dateKey, value] of dayMap.entries()) {
        if (value === undefined) {
          db.run("DELETE FROM usageDaily WHERE dateKey = ?", [dateKey]);
        } else if (value !== null) {
          db.run(
            "INSERT INTO usageDaily(dateKey, data) VALUES(?, ?) ON CONFLICT(dateKey) DO UPDATE SET data = excluded.data",
            [dateKey, JSON.stringify(value)],
          );
        }
      }

      const details = [
        {
          id: WARM_RELAY_FIXTURE.usage.requestDetailsIds[0],
          ms: now - 2 * hour,
          status: "ok",
          model: models[0],
          prompt: 1200,
          completion: 420,
          cost: 0.012,
          code: 200,
        },
        {
          id: WARM_RELAY_FIXTURE.usage.requestDetailsIds[1],
          ms: now - 5 * hour,
          status: "ok",
          model: models[1],
          prompt: 800,
          completion: 260,
          cost: 0.008,
          code: 200,
        },
        {
          id: WARM_RELAY_FIXTURE.usage.requestDetailsIds[2],
          ms: now - 2 * day - 2 * hour,
          status: "error:429",
          model: models[1],
          prompt: 0,
          completion: 0,
          cost: 0,
          code: 429,
        },
      ];
      for (const detail of details) {
        const blob = {
          id: detail.id,
          timestamp: iso(detail.ms),
          provider,
          model: detail.model,
          connectionId,
          status: detail.status,
          latency: { totalMs: 140 },
          tokens: { prompt_tokens: detail.prompt, completion_tokens: detail.completion },
          apiKeyMasked: null,
          keyName: null,
          request: { _truncated: true, _originalSize: 2048, _preview: "{\"messages\":[...] warm relay qa fixture}" },
          providerRequest: { model: detail.model },
          providerResponse: { status: detail.code, body: detail.code === 200 ? "ok" : undefined, error: detail.code === 200 ? undefined : "upstream rate limited" },
          response: { status: detail.code, body: detail.code === 200 ? "ok" : undefined, error: detail.code === 200 ? undefined : "upstream rate limited" },
          cost: detail.cost,
          warmRelayQa: true,
        };
        db.run(
          `INSERT INTO requestDetails(id, timestamp, provider, model, connectionId, status, data)
           VALUES(?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET timestamp=excluded.timestamp, provider=excluded.provider,
             model=excluded.model, connectionId=excluded.connectionId, status=excluded.status, data=excluded.data`,
          [detail.id, iso(detail.ms), provider, detail.model, connectionId, detail.status, JSON.stringify(blob)],
        );
      }
      summary.requestDetails = details.length;

      const snapshots = new Map([
        [healthyConnection.id, {
          plan: "QA Pro",
          quotas: {
            "qa-model-one": {
              used: 1200,
              total: 5000,
              resetAt: iso(now + 6 * hour),
              remainingPercentage: 76,
              unlimited: false,
              displayName: "QA Model One",
            },
            "qa-model-two": {
              used: 300,
              total: 2000,
              resetAt: iso(now + day),
              remainingPercentage: 85,
              unlimited: false,
              displayName: "QA Model Two",
            },
          },
        }],
        [quotaConnection.id, {
          plan: "QA Zen",
          quotas: {
            "qa-zen": {
              used: 100,
              total: 1000,
              resetAt: iso(now + 4 * hour),
              remainingPercentage: 90,
              unlimited: false,
              displayName: "QA Zen",
            },
          },
        }],
      ]);
      let quotaSnapshots = 0;
      for (const [connectionIdValue, snapshot] of snapshots.entries()) {
        const row = db.get("SELECT id, data FROM providerConnections WHERE id = ?", [connectionIdValue]);
        if (!row) continue;
        let data = {};
        try { data = JSON.parse(row.data) || {}; } catch { data = {}; }
        data.quotaSnapshot = snapshot;
        db.run("UPDATE providerConnections SET data = ?, updatedAt = ? WHERE id = ?", [
          JSON.stringify(data), new Date().toISOString(), connectionIdValue,
        ]);
        quotaSnapshots += 1;
      }
      summary.quotaSnapshots = quotaSnapshots;
    });
    summary.dbSeeded = true;
    if (log) log(`[warm-relay-fixture] SQLite fixture seeded (${db.driver}): ${dbFile}`);
  } finally {
    db.close();
  }
}

/**
 * Ensure the complete Warm Relay QA fixture exists. Idempotent: safe to call
 * from the audit, the visual diff and standalone.
 */
export async function ensureWarmRelayFixture({
  baseUrl = process.env.BASE_URL,
  password = process.env.QA_PASSWORD,
  dataDir = process.env.DATA_DIR,
  seedDatabase = true,
  log = null,
} = {}) {
  assertFixtureClean(WARM_RELAY_FIXTURE);
  const summary = {
    baseUrl: normalizeBaseUrl(baseUrl),
    created: { nodes: 0, connections: 0, combos: 0, keys: 0, quotaPools: 0 },
    existing: { nodes: 0, connections: 0, combos: 0, keys: 0, quotaPools: 0 },
    mediaComboId: null,
    connectionIds: {},
    keyIds: {},
    quotaPoolId: null,
    enableTranslator: { patched: false, reported: null },
    usageRows: 0,
    requestDetails: 0,
    quotaSnapshots: 0,
    dbSeeded: false,
    warnings: [],
  };
  const warnings = summary.warnings;
  const client = await loginDashboard(baseUrl, password);

  const settingsPatch = await client.request("/api/settings", {
    method: "PATCH",
    body: { enableTranslator: true },
  });
  if (!settingsPatch.ok) {
    warnings.push(`Settings PATCH failed (HTTP ${settingsPatch.status}); enableTranslator may not be set.`);
  } else {
    summary.enableTranslator.patched = true;
  }
  const settingsRead = await client.request("/api/settings");
  if (settingsRead.ok) {
    summary.enableTranslator.reported = settingsRead.data?.enableTranslator === true;
    if (summary.enableTranslator.reported !== true) {
      warnings.push("GET /api/settings still reports enableTranslator false. Start the QA server with ENABLE_TRANSLATOR=true (the route mirrors that env flag).");
    }
  } else {
    warnings.push(`Settings read failed (HTTP ${settingsRead.status}).`);
  }

  const node = await ensureProviderNode(client, summary, warnings);
  const healthyConnection = await ensureConnection(
    client,
    WARM_RELAY_FIXTURE.connections.healthy,
    { provider: node.id, apiKeyPlaceholder: WARM_RELAY_FIXTURE.connections.healthy.apiKeyPlaceholder },
    summary,
  );
  const errorConnection = await ensureConnection(
    client,
    WARM_RELAY_FIXTURE.connections.error,
    { provider: node.id, apiKeyPlaceholder: WARM_RELAY_FIXTURE.connections.error.apiKeyPlaceholder },
    summary,
  );
  const quotaConnection = await ensureConnection(
    client,
    WARM_RELAY_FIXTURE.connections.quota,
    {
      provider: WARM_RELAY_FIXTURE.connections.quota.provider,
      apiKeyPlaceholder: WARM_RELAY_FIXTURE.connections.quota.apiKeyPlaceholder,
    },
    summary,
  );
  summary.connectionIds = {
    healthy: healthyConnection.id,
    error: errorConnection.id,
    quota: quotaConnection.id,
  };

  const mediaCombo = await ensureCombo(client, WARM_RELAY_FIXTURE.combos.media, summary);
  await ensureCombo(client, WARM_RELAY_FIXTURE.combos.primary, summary);
  await ensureCombo(client, WARM_RELAY_FIXTURE.combos.backup, summary);
  summary.mediaComboId = mediaCombo.id;

  for (const keySpec of WARM_RELAY_FIXTURE.keys) {
    const key = await ensureKey(client, keySpec, summary, warnings);
    summary.keyIds[keySpec.name] = key.id;
  }
  const pool = await ensureQuotaPool(client, summary);
  summary.quotaPoolId = pool?.id || null;

  if (seedDatabase) {
    await seedDb({
      dataDir,
      node,
      healthyConnection,
      quotaConnection,
      summary,
      warnings,
      log,
    });
  } else {
    warnings.push("SQLite fixture seeding skipped for this shard; shard 0 owns DB seeding.");
  }

  summary.ok = true;
  summary.complete = summary.dbSeeded && summary.enableTranslator.reported === true;
  return summary;
}

function isMainModule() {
  try {
    return Boolean(process.argv[1]) && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
  } catch {
    return false;
  }
}

async function main() {
  const summary = await ensureWarmRelayFixture({ log: (line) => console.log(line) });
  console.log(JSON.stringify(summary, null, 2));
  if (!summary.dbSeeded) {
    console.error("[warm-relay-fixture] WARNING: usage/quota DB rows were not seeded. Export DATA_DIR pointing at the running app's data directory for the complete fixture.");
  }
}

if (isMainModule()) {
  main().catch((error) => {
    console.error(`[warm-relay-fixture] FAILED: ${error.message}`);
    process.exit(1);
  });
}
