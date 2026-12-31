// AUDIT-002 regression: daily usage buckets must never persist or return a raw
// API key (neither as a byApiKey object key nor in entry metadata), including
// legacy rows already stored with raw keys.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";

const originalDataDir = process.env.DATA_DIR;
let tempDir;
let db;
let adapter;

function localDateKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

beforeAll(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "kr9-usage-mask-"));
  process.env.DATA_DIR = tempDir;
  vi.resetModules();
  db = await import("@/lib/db/index.js");
  await db.initDb();
  const driver = await import("@/lib/db/driver.js");
  adapter = await driver.getAdapter();
});

afterAll(() => {
  if (tempDir) fs.rmSync(tempDir, { recursive: true, force: true });
  if (originalDataDir === undefined) delete process.env.DATA_DIR;
  else process.env.DATA_DIR = originalDataDir;
});

describe("daily usage stats API-key masking (AUDIT-002)", () => {
  it("masks byApiKey keys/metadata for 24h, 7d, 30d, 60d, all and custom ranges and never persists the raw key", async () => {
    const raw = "sk-live-secret-ABCDEF1234567890";
    const masked = "sk-live-***";
    await db.saveRequestUsage({
      provider: "openai",
      model: "gpt-test",
      connectionId: "c-mask",
      apiKey: raw,
      tokens: { prompt_tokens: 10, completion_tokens: 5 },
      endpoint: "/v1/chat/completions",
      status: "ok",
    });

    const dailyRows = adapter.all(`SELECT dateKey, data FROM usageDaily`);
    expect(dailyRows.length).toBe(1);
    expect(JSON.stringify(dailyRows)).not.toContain(raw);
    expect(dailyRows[0].data).toContain(masked);
    expect(dailyRows[0].data).toContain(`${masked}|gpt-test|openai`);

    const now = Date.now();
    const periods = [
      "24h", "7d", "30d", "60d", "all",
      { period: "all", startDate: new Date(now - 2 * 86400000).toISOString(), endDate: new Date(now + 2 * 86400000).toISOString() },
    ];
    for (const period of periods) {
      const stats = await db.getUsageStats(period);
      const keys = Object.keys(stats.byApiKey);
      expect(keys.length, `${JSON.stringify(period)} has byApiKey entries`).toBeGreaterThan(0);
      expect(keys.some((k) => k.includes(raw)), `${JSON.stringify(period)} key leaks raw`).toBe(false);
      expect(keys.every((k) => k.startsWith(`${masked}|`)), `${JSON.stringify(period)} key uses masked prefix`).toBe(true);
      expect(keys).toContain(`${masked}|gpt-test|openai`);
      expect(JSON.stringify(stats)).not.toContain(raw);
      for (const entry of Object.values(stats.byApiKey)) {
        expect(entry.apiKeyMasked).toBe(masked);
        expect(entry.apiKeyKey).toBe(masked);
        expect(entry.apiKey).toBeUndefined();
      }
    }
  });

  it("sanitizes legacy daily rows (raw key as object key + meta) at read time and on rewrite", async () => {
    adapter.run(`DELETE FROM usageDaily`);
    adapter.run(`DELETE FROM usageHistory`);

    const raw = "sk-legacy-secret-ZZZZ987654321";
    const masked = "sk-legac***";
    const dateKey = localDateKey();
    const legacyDay = {
      requests: 1,
      promptTokens: 10,
      completionTokens: 5,
      cost: 0,
      byProvider: { openai: { requests: 1, promptTokens: 10, completionTokens: 5, cachedTokens: 0, cost: 0 } },
      byModel: {
        "gpt-legacy|openai": {
          requests: 1, promptTokens: 10, completionTokens: 5, cachedTokens: 0, cost: 0,
          rawModel: "gpt-legacy", provider: "openai",
        },
      },
      byAccount: {},
      byApiKey: {
        [`${raw}|gpt-legacy|openai`]: {
          requests: 1, promptTokens: 10, completionTokens: 5, cachedTokens: 0, cost: 0,
          rawModel: "gpt-legacy", provider: "openai", apiKey: raw,
        },
      },
      byEndpoint: {},
    };
    adapter.run(
      `INSERT INTO usageDaily(dateKey, data) VALUES(?, ?) ON CONFLICT(dateKey) DO UPDATE SET data = excluded.data`,
      [dateKey, JSON.stringify(legacyDay)]
    );

    const now = Date.now();
    const periods = [
      "7d", "30d", "60d", "all",
      { period: "all", startDate: new Date(now - 2 * 86400000).toISOString(), endDate: new Date(now + 2 * 86400000).toISOString() },
    ];
    for (const period of periods) {
      const stats = await db.getUsageStats(period);
      const keys = Object.keys(stats.byApiKey);
      expect(keys).toContain(`${masked}|gpt-legacy|openai`);
      expect(keys.some((k) => k.includes(raw)), `${JSON.stringify(period)} legacy raw key leaked`).toBe(false);
      expect(JSON.stringify(stats)).not.toContain(raw);
      const entry = stats.byApiKey[`${masked}|gpt-legacy|openai`];
      expect(entry.requests).toBe(1);
      expect(entry.apiKeyMasked).toBe(masked);
      expect(entry).not.toHaveProperty("apiKey");
    }

    // A new write to that legacy day rewrites the row without the old raw key.
    await db.saveRequestUsage({
      provider: "openai",
      model: "gpt-fresh",
      connectionId: "c-fresh",
      apiKey: "sk-fresh-secret-ABCDEF1234567890",
      tokens: { prompt_tokens: 1, completion_tokens: 1 },
      endpoint: "/v1/chat/completions",
      status: "ok",
    });
    const stored = adapter.get(`SELECT data FROM usageDaily WHERE dateKey = ?`, [dateKey]);
    expect(stored.data).not.toContain(raw);
    expect(stored.data).not.toContain("sk-fresh-secret-ABCDEF1234567890");
    expect(stored.data).toContain(masked);
    expect(stored.data).toContain("sk-fresh***");
  });
});
