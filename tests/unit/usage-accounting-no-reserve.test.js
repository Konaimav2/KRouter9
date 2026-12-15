import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Port of upstream 04f8ed182: a request that reserved no budget still bills its
// observed usage, a failed/non-200 request settles its reservation to zero, and
// stale counters are repaired one-way from the request log on boot.
const origDir = process.env.DATA_DIR;
let tmp;
let db;
let budget;
let usage;
let driver;
let apiKeysRepo;

beforeAll(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "kr9-usage-accounting-"));
  process.env.DATA_DIR = tmp;
  vi.resetModules();
  db = await import("@/lib/db/index.js");
  await db.initDb();
  budget = await import("@/lib/budget.js");
  usage = await import("@/lib/db/repos/usageRepo.js");
  driver = await import("@/lib/db/driver.js");
  apiKeysRepo = await import("@/lib/db/repos/apiKeysRepo.js");
});

afterAll(() => {
  if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
  if (origDir === undefined) delete process.env.DATA_DIR;
  else process.env.DATA_DIR = origDir;
});

let seq = 0;
function entry(apiKey, overrides = {}) {
  seq += 1;
  return {
    provider: "openai",
    model: "gpt-4o",
    tokens: { prompt_tokens: 100, completion_tokens: 50 },
    timestamp: new Date(Date.UTC(2026, 0, 1, 0, 0, seq)).toISOString(),
    apiKey,
    status: "ok",
    ...overrides,
  };
}

describe("usage accounting without a reservation", () => {
  beforeEach(() => vi.clearAllMocks());

  it("bills observed usage for a key that recorded no prepaid reservation", async () => {
    const k = await db.createApiKey("no-reserve-bill", "m");
    await db.updateApiKey(k.id, { creditLimit: 10, quotaLimit: 100_000 });

    await usage.saveRequestUsage(entry(k.key));

    const stored = await db.getApiKeyById(k.id);
    expect(stored.usageTokens).toBe(150);
    expect(stored.usageCost).toBeGreaterThan(0);
    await db.deleteApiKey(k.id);
  });

  it("releases a failed request's reservation and bills nothing", async () => {
    const k = await db.createApiKey("failed-refund", "m");
    await db.updateApiKey(k.id, { creditLimit: 10, quotaLimit: 100_000 });

    const reserved = await budget.reserveBudget(k, { estCost: 0.5, estTokens: 1000, apiKey: k.key });
    expect(reserved.ok).toBe(true);
    let stored = await db.getApiKeyById(k.id);
    expect(stored.usageCost).toBeCloseTo(0.5, 8);
    expect(stored.usageTokens).toBe(1000);

    await usage.saveRequestUsage(entry(k.key, {
      status: 502,
      tokens: { prompt_tokens: 0, completion_tokens: 0 },
    }));

    stored = await db.getApiKeyById(k.id);
    expect(stored.usageCost).toBeCloseTo(0, 8);
    expect(stored.usageTokens).toBe(0);
    await db.deleteApiKey(k.id);
  });

  it("does not bill tokens observed on a non-200 response", async () => {
    const k = await db.createApiKey("failed-no-bill", "m");
    await db.updateApiKey(k.id, { creditLimit: 10, quotaLimit: 100_000 });

    await budget.reserveBudget(k, { estCost: 0.5, estTokens: 1000, apiKey: k.key });
    await usage.saveRequestUsage(entry(k.key, { status: 500, tokens: { prompt_tokens: 999, completion_tokens: 999 } }));

    const stored = await db.getApiKeyById(k.id);
    expect(stored.usageCost).toBeCloseTo(0, 8);
    expect(stored.usageTokens).toBe(0);
    await db.deleteApiKey(k.id);
  });

  it("settles a successful request that had a reservation to its actual usage", async () => {
    const k = await db.createApiKey("success-settle", "m");
    await db.updateApiKey(k.id, { creditLimit: 10, quotaLimit: 100_000 });

    await budget.reserveBudget(k, { estCost: 0.5, estTokens: 1000, apiKey: k.key });
    await usage.saveRequestUsage(entry(k.key, { status: "success" }));

    const stored = await db.getApiKeyById(k.id);
    expect(stored.usageTokens).toBe(150);
    expect(stored.usageCost).toBeGreaterThan(0);
    expect(stored.usageCost).toBeLessThan(0.5);
    await db.deleteApiKey(k.id);
  });
});

describe("reconcileUsageFromLogs (boot repair)", () => {
  it("raises a behind key from successful log rows only and never lowers an ahead key", async () => {
    const adapter = await driver.getAdapter();
    const behind = await db.createApiKey("behind", "m");
    const ahead = await db.createApiKey("ahead", "m");
    await db.updateApiKey(behind.id, { quotaLimit: 1_000_000 });
    await db.updateApiKey(ahead.id, { quotaLimit: 1_000_000 });

    const insertLog = (apiKey, prompt, completion, cost, status) => {
      adapter.run(
        `INSERT INTO usageHistory(timestamp, provider, model, connectionId, apiKey, endpoint, promptTokens, completionTokens, cost, status, tokens, meta) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          new Date().toISOString(), "openai", "gpt-4o", null, apiKey, "/v1/chat/completions",
          prompt, completion, cost, status, "{}", "{}",
        ]
      );
    };

    insertLog(behind.key, 2, 1, 0.25, "ok");
    insertLog(behind.key, 3, 2, 0.5, "success");
    insertLog(behind.key, 900, 900, 99, 500); // failure must not count

    insertLog(ahead.key, 1, 1, 0.01, "ok");
    adapter.run(`UPDATE apiKeys SET usageTokens = 1000, usageCost = 5 WHERE id = ?`, [ahead.id]);

    const raised = await apiKeyRepoReconcile(adapter);
    expect(raised).toBeGreaterThanOrEqual(1);

    const behindAfter = await db.getApiKeyById(behind.id);
    expect(behindAfter.usageTokens).toBe(8);
    expect(behindAfter.usageCost).toBeCloseTo(0.75, 8);

    const aheadAfter = await db.getApiKeyById(ahead.id);
    expect(aheadAfter.usageTokens).toBe(1000);
    expect(aheadAfter.usageCost).toBe(5);

    // Second run is a no-op (already consistent, and float tolerance holds).
    expect(await apiKeyRepoReconcile(adapter)).toBe(0);
    await db.deleteApiKey(behind.id);
    await db.deleteApiKey(ahead.id);
  });

  it("exports the repair helper from the DB barrel", async () => {
    expect(typeof db.reconcileUsageFromLogs).toBe("function");
  });
});

async function apiKeyRepoReconcile(adapter) {
  return apiKeysRepo.reconcileUsageFromLogs(adapter);
}
