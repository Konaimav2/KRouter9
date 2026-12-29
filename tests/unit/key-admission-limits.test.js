import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const origDir = process.env.DATA_DIR;
let tmp;
let db;
let driver;
let limits;

beforeAll(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "kr9-key-limits-"));
  process.env.DATA_DIR = tmp;
  vi.resetModules();
  db = await import("@/lib/db/index.js");
  driver = await import("@/lib/db/driver.js");
  limits = await import("@/lib/keyLimits.js");
  await db.initDb();
});

afterAll(() => {
  if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
  if (origDir === undefined) delete process.env.DATA_DIR;
  else process.env.DATA_DIR = origDir;
});

beforeEach(() => {
  limits.resetConcurrencySlots();
});

describe("per-key rolling admission limits", () => {
  it("persists and validates the new key limit fields", async () => {
    const key = await db.createApiKey("limits-key", "machine-abc");
    const updated = await db.updateApiKey(key.id, {
      perHourLimit: 10,
      perDayLimit: 100,
      concurrencyLimit: 3,
      perDayTokenLimit: 5000,
    });
    expect(updated.perHourLimit).toBe(10);
    expect(updated.perDayLimit).toBe(100);
    expect(updated.concurrencyLimit).toBe(3);
    expect(updated.perDayTokenLimit).toBe(5000);
    const stored = await db.getApiKeyById(key.id);
    expect(stored.perHourLimit).toBe(10);
    expect(stored.concurrencyLimit).toBe(3);
    await expect(db.updateApiKey(key.id, { perHourLimit: -1 })).rejects.toThrow(/perHourLimit/);
    await expect(db.updateApiKey(key.id, { perDayTokenLimit: "10" })).rejects.toThrow(/perDayTokenLimit/);
    await db.deleteApiKey(key.id);
  });

  it("blocks when the hourly admission cap is reached", async () => {
    const key = await db.createApiKey("hour-key", "machine-abc");
    await db.updateApiKey(key.id, { perHourLimit: 2 });
    const row = await db.getApiKeyById(key.id);
    expect((await limits.checkKeyAdmissionLimits(row)).ok).toBe(true);
    await limits.recordKeyAdmission(key.id);
    await limits.recordKeyAdmission(key.id);
    const denied = await limits.checkKeyAdmissionLimits(row);
    expect(denied.ok).toBe(false);
    expect(denied.message).toMatch(/hourly request limit/i);
    await db.deleteApiKey(key.id);
  });

  it("blocks when the daily admission cap is reached", async () => {
    const key = await db.createApiKey("day-key", "machine-abc");
    await db.updateApiKey(key.id, { perDayLimit: 1 });
    const row = await db.getApiKeyById(key.id);
    await limits.recordKeyAdmission(key.id);
    const denied = await limits.checkKeyAdmissionLimits(row);
    expect(denied.ok).toBe(false);
    expect(denied.message).toMatch(/daily request limit/i);
    await db.deleteApiKey(key.id);
  });

  it("blocks when the rolling 24h token cap is reached", async () => {
    const key = await db.createApiKey("tokens-key", "machine-abc");
    await db.updateApiKey(key.id, { perDayTokenLimit: 100 });
    const adapter = await driver.getAdapter();
    adapter.run(
      `INSERT INTO usageHistory(timestamp, provider, model, connectionId, apiKey, endpoint, promptTokens, completionTokens, cost, status, tokens, meta) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,
      [new Date().toISOString(), "openai", "gpt-4o-mini", null, key.key, "/v1/chat/completions", 60, 40, 0, "ok", "{}", "{}"]
    );
    const row = await db.getApiKeyById(key.id);
    const denied = await limits.checkKeyAdmissionLimits(row);
    expect(denied.ok).toBe(false);
    expect(denied.message).toMatch(/daily token limit/i);
    await db.deleteApiKey(key.id);
  });

  it("enforces in-flight concurrency slots and releases idempotently", () => {
    const first = limits.acquireConcurrencySlot("key-1", 1);
    expect(first.ok).toBe(true);
    const second = limits.acquireConcurrencySlot("key-1", 1);
    expect(second.ok).toBe(false);
    first.release();
    first.release();
    const third = limits.acquireConcurrencySlot("key-1", 1);
    expect(third.ok).toBe(true);
    third.release();
    expect(limits.acquireConcurrencySlot("key-1", 0).ok).toBe(true);
  });

  it("holds a concurrency slot until a response body finishes", async () => {
    let released = 0;
    const response = new Response("hello", { status: 200, headers: { "content-type": "text/plain" } });
    const wrapped = limits.attachReleaseToResponse(response, () => { released += 1; });
    expect(released).toBe(0);
    expect(await wrapped.text()).toBe("hello");
    expect(released).toBe(1);
    const empty = limits.attachReleaseToResponse(new Response(null, { status: 204 }), () => { released += 1; });
    expect(empty.status).toBe(204);
    expect(released).toBe(2);
  });
});
