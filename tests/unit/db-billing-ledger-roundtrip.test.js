// Regression coverage for BH-APP-04: backup export/import must preserve API key
// credit/quota/rate billing ledger fields, with legacy defaults when absent.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const origDir = process.env.DATA_DIR;
let tmp;
let db;
let getAdapter;

beforeAll(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "kr9-billing-ledger-"));
  process.env.DATA_DIR = tmp;
  vi.resetModules();
  db = await import("@/lib/db/index.js");
  ({ getAdapter } = await import("@/lib/db/driver.js"));
  await db.initDb();
});

afterAll(() => {
  if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
  if (origDir === undefined) delete process.env.DATA_DIR;
  else process.env.DATA_DIR = origDir;
});

describe("BH-APP-04: apiKeys billing ledger export/import roundtrip", () => {
  it("exportDb snapshot + importDb restore preserves credit/quota/rate/usage ledger", async () => {
    const k = await db.createApiKey("billing-key", "machine-x");
    await db.updateApiKey(k.id, { creditLimit: 5.5, quotaLimit: 10000 });
    const adapter = await getAdapter();
    adapter.run(
      `UPDATE apiKeys SET rateLimit = ?, usageCost = ?, usageTokens = ?, reservedCost = ?, reservedTokens = ? WHERE id = ?`,
      [60, 4.25, 777, 1.5, 42, k.id]
    );

    const snap = await db.exportDb();
    const exported = snap.apiKeys.find((x) => x.id === k.id);
    expect(exported.creditLimit).toBe(5.5);
    expect(exported.quotaLimit).toBe(10000);
    expect(exported.rateLimit).toBe(60);
    expect(exported.usageCost).toBe(4.25);
    expect(exported.usageTokens).toBe(777);
    expect(exported.reservedCost).toBe(1.5);
    expect(exported.reservedTokens).toBe(42);

    await db.importDb(snap);
    const restored = await db.getApiKeyById(k.id);
    expect(restored.creditLimit).toBe(5.5);
    expect(restored.quotaLimit).toBe(10000);
    expect(restored.rateLimit).toBe(60);
    expect(restored.usageCost).toBe(4.25);
    expect(restored.usageTokens).toBe(777);
    const row = adapter.get(`SELECT * FROM apiKeys WHERE id = ?`, [k.id]);
    expect(row.reservedCost).toBe(1.5);
    expect(row.reservedTokens).toBe(42);
    await db.deleteApiKey(k.id);
  });

  it("legacy payloads missing billing fields default to 0", async () => {
    const snap = await db.exportDb();
    const legacyKey = {
      id: "legacy-ledger-id",
      key: "sk-legacyledger1234567890abcdef",
      name: "legacy-ledger",
      machineId: "m-legacy",
      isActive: true,
      createdAt: new Date().toISOString(),
    };
    const payload = { ...snap, apiKeys: [...snap.apiKeys, legacyKey] };
    await db.importDb(payload);
    const restored = await db.getApiKeyById("legacy-ledger-id");
    expect(restored).toBeDefined();
    expect(restored.creditLimit).toBe(0);
    expect(restored.quotaLimit).toBe(0);
    expect(restored.rateLimit).toBe(0);
    expect(restored.usageCost).toBe(0);
    expect(restored.usageTokens).toBe(0);
    await db.deleteApiKey("legacy-ledger-id");
  });
});
