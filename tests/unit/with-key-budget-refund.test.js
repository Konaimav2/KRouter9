import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// E12 regression: failed/throwing non-chat billable requests must refund the
// prepaid estimate; successful calls keep the estimate until reconciled.
const origDir = process.env.DATA_DIR;
let tmp;
let db;
let budget;

beforeAll(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "kr9-budget-refund-"));
  process.env.DATA_DIR = tmp;
  vi.resetModules();
  db = await import("@/lib/db/index.js");
  await db.initDb();
  budget = await import("@/lib/budget.js");
});

afterAll(() => {
  if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
  if (origDir === undefined) delete process.env.DATA_DIR;
  else process.env.DATA_DIR = origDir;
});

describe("E12: withKeyBudget refunds failed non-chat requests", () => {
  it("refunds the estimate when fn returns a non-2xx Response", async () => {
    const k = await db.createApiKey("nonchat-502", "m");
    await db.updateApiKey(k.id, { creditLimit: 10, quotaLimit: 100_000 });
    const res = await budget.withKeyBudget(null, k.key, async () => new Response("upstream boom", { status: 502 }), {
      estCost: 0.005,
      estTokens: 500,
    });
    expect(res.status).toBe(502);
    const stored = await db.getApiKeyById(k.id);
    expect(stored.usageTokens).toBe(0);
    expect(stored.usageCost).toBe(0);
    await db.deleteApiKey(k.id);
  });

  it("refunds the estimate and rethrows when fn throws", async () => {
    const k = await db.createApiKey("nonchat-throw", "m");
    await db.updateApiKey(k.id, { creditLimit: 10, quotaLimit: 100_000 });
    await expect(budget.withKeyBudget(null, k.key, async () => {
      throw new Error("boom");
    }, { estCost: 0.005, estTokens: 500 })).rejects.toThrow("boom");
    const stored = await db.getApiKeyById(k.id);
    expect(stored.usageTokens).toBe(0);
    expect(stored.usageCost).toBe(0);
    await db.deleteApiKey(k.id);
  });

  it("refunds a failed {success:false} result", async () => {
    const k = await db.createApiKey("nonchat-success-false", "m");
    await db.updateApiKey(k.id, { creditLimit: 10, quotaLimit: 100_000 });
    await budget.withKeyBudget(null, k.key, async () => ({ success: false, status: 400 }), {
      estCost: 0.005,
      estTokens: 500,
    });
    const stored = await db.getApiKeyById(k.id);
    expect(stored.usageTokens).toBe(0);
    expect(stored.usageCost).toBe(0);
    await db.deleteApiKey(k.id);
  });

  it("keeps the estimate charged when fn succeeds without a usage signal", async () => {
    const k = await db.createApiKey("nonchat-ok", "m");
    await db.updateApiKey(k.id, { creditLimit: 10, quotaLimit: 100_000 });
    const res = await budget.withKeyBudget(null, k.key, async () => new Response("ok", { status: 200 }), {
      estCost: 0.005,
      estTokens: 500,
    });
    expect(res.status).toBe(200);
    const stored = await db.getApiKeyById(k.id);
    expect(stored.usageTokens).toBe(500);
    expect(stored.usageCost).toBeCloseTo(0.005, 8);
    await db.deleteApiKey(k.id);
  });
});
