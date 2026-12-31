// Regression: provider connection helpers used by CodeBuddy automation must
// persist cookie/token payloads and delete by email+provider.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const origDir = process.env.DATA_DIR;
let tmp;
let db;

beforeAll(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "kr9-conn-automation-"));
  process.env.DATA_DIR = tmp;
  delete global._dbAdapter;
  vi.resetModules();
  db = await import("@/lib/db/index.js");
  await db.initDb();
});

afterAll(() => {
  try { global._dbAdapter?.instance?.close?.(); } catch {}
  delete global._dbAdapter;
  if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
  if (origDir === undefined) delete process.env.DATA_DIR;
  else process.env.DATA_DIR = origDir;
});

describe("APP-05: db helper support for automation provider connections", () => {
  it("persists cookie and automation metadata fields", async () => {
    const created = await db.createProviderConnection({
      provider: "leonardo",
      authType: "cookie",
      name: "leo@example.test",
      email: "leo@example.test",
      cookie: "cookie-secret",
      priority: 1,
      isActive: true,
      testStatus: "active",
      last_balance: 150,
      cached_jwt: "jwt-value",
      jwt_expires_at: 1234567890,
    });
    const rows = await db.getProviderConnections({ provider: "leonardo" });
    expect(rows.length).toBe(1);
    expect(rows[0].id).toBe(created.id);
    expect(rows[0].cookie).toBe("cookie-secret");
    expect(rows[0].last_balance).toBe(150);
    expect(rows[0].cached_jwt).toBe("jwt-value");
    expect(rows[0].jwt_expires_at).toBe(1234567890);
  });

  it("dedupes apikey connections by provider+name", async () => {
    const first = await db.createProviderConnection({
      provider: "codebuddy", authType: "apikey", name: "dup@example.test",
      email: "dup@example.test", apiKey: "key-1",
    });
    const second = await db.createProviderConnection({
      provider: "codebuddy", authType: "apikey", name: "dup@example.test",
      email: "dup@example.test", apiKey: "key-2",
    });
    expect(second.id).toBe(first.id);
    const rows = await db.getProviderConnections({ provider: "codebuddy" });
    expect(rows.length).toBe(1);
    expect(rows[0].apiKey).toBe("key-2");
  });

  it("deleteProviderConnectionByEmailAndProvider deletes matching rows only and reorders", async () => {
    await db.createProviderConnection({ provider: "weavy", authType: "cookie", name: "a@example.test", email: "a@example.test", cookie: "c-a" });
    await db.createProviderConnection({ provider: "weavy", authType: "cookie", name: "b@example.test", email: "b@example.test", cookie: "c-b" });
    await db.createProviderConnection({ provider: "weavy", authType: "cookie", name: "c@example.test", email: "c@example.test", cookie: "c-c" });
    await db.createProviderConnection({ provider: "other", authType: "cookie", name: "a@example.test", email: "a@example.test", cookie: "c-other" });

    const removed = await db.deleteProviderConnectionByEmailAndProvider("b@example.test", "weavy");
    expect(removed).toBe(1);

    const weavy = await db.getProviderConnections({ provider: "weavy" });
    expect(weavy.map((c) => c.email)).toEqual(["a@example.test", "c@example.test"]);
    expect(weavy.map((c) => c.priority)).toEqual([1, 2]);

    const other = await db.getProviderConnections({ provider: "other" });
    expect(other.length).toBe(1);
  });
});
