// m6: gateway-key PUT bounds numeric limits and validates model-policy lists
// (reject invalid shapes instead of coercing).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  sessionOk: true,
  machineId: "machine-id",
  rlOk: true,
}));

vi.mock("@/lib/proxyRevealGuard.js", () => ({
  hasValidDashboardSession: vi.fn(async () => state.sessionOk),
  REVEAL_NO_STORE_HEADERS: { "Cache-Control": "no-store" },
}));
vi.mock("@/shared/utils/machineId", () => ({
  getConsistentMachineId: vi.fn(async () => state.machineId),
}));
vi.mock("@/lib/auth/loginLimiter.js", () => ({
  getClientIp: vi.fn(() => "203.0.113.9"),
}));
vi.mock("@/lib/revealRateLimit.js", () => ({
  checkRevealRateLimit: vi.fn(() => (state.rlOk ? { ok: true } : { ok: false, retryAfterSec: 30 })),
}));

const origDir = process.env.DATA_DIR;
let tmp;
let db;
let PUT;

beforeAll(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "kr9-keys-put-"));
  process.env.DATA_DIR = tmp;
  vi.resetModules();
  db = await import("@/lib/db/index.js");
  await db.initDb();
  ({ PUT } = await import("@/app/api/keys/[id]/route.js"));
});

afterAll(() => {
  if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
  if (origDir === undefined) delete process.env.DATA_DIR;
  else process.env.DATA_DIR = origDir;
});

beforeEach(() => {
  state.sessionOk = true;
  state.rlOk = true;
});

function req(body) {
  return {
    json: async () => body,
    headers: { get: () => null },
    url: "http://localhost/api/keys/x",
  };
}
const ctx = (id) => ({ params: Promise.resolve({ id }) });

async function seedKey() {
  return db.createApiKey("Validation Key", "machine-abc");
}

describe("PUT /api/keys/[id] bounds validation (m6)", () => {
  it("accepts valid limits and bounded model arrays", async () => {
    const key = await seedKey();
    const res = await PUT(req({
      name: "Bounded Key",
      rpmLimit: 60,
      tpmLimit: 100000,
      creditLimit: 5.5,
      quotaLimit: 1000,
      modelPolicy: "whitelist",
      allowedModels: ["openai/gpt-4o", "oc/model-a"],
      blockedModels: [],
    }), ctx(key.id));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const body = await res.json();
    expect(body.key.name).toBe("Bounded Key");
    expect(body.key.rpmLimit).toBe(60);
    expect(body.key.tpmLimit).toBe(100000);
    expect(body.key.creditLimit).toBe(5.5);
    expect(body.key.quotaLimit).toBe(1000);
    const stored = await db.getApiKeyById(key.id);
    expect(JSON.parse(stored.allowedModels)).toEqual(["openai/gpt-4o", "oc/model-a"]);
    expect(JSON.parse(stored.blockedModels)).toEqual([]);
    await db.deleteApiKey(key.id);
  });

  it("accepts the 1e9 ceiling and zero", async () => {
    const key = await seedKey();
    const res = await PUT(req({
      rpmLimit: 1_000_000_000,
      tpmLimit: 0,
      creditLimit: 0,
      quotaLimit: 1_000_000_000,
    }), ctx(key.id));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.key.rpmLimit).toBe(1_000_000_000);
    expect(body.key.tpmLimit).toBe(0);
    await db.deleteApiKey(key.id);
  });

  it.each([
    ["rpmLimit", -1],
    ["rpmLimit", 1_000_000_001],
    ["rpmLimit", "60"],
    ["rpmLimit", null],
    ["tpmLimit", Infinity],
    ["tpmLimit", -0.5],
    ["creditLimit", 2e9],
    ["creditLimit", "5.5"],
    ["quotaLimit", -10],
    ["quotaLimit", Number.NaN],
    ["quotaLimit", 1e12],
  ])("rejects invalid %s=%s with 400 and writes nothing", async (field, value) => {
    const key = await seedKey();
    const before = await db.getApiKeyById(key.id);
    const res = await PUT(req({ [field]: value }), ctx(key.id));
    expect(res.status).toBe(400);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const after = await db.getApiKeyById(key.id);
    expect(after).toEqual(before);
    await db.deleteApiKey(key.id);
  });

  it.each([
    ["allowedModels", "openai/gpt-4o"],
    ["allowedModels", 123],
    ["allowedModels", { 0: "a/b" }],
    ["allowedModels", [123]],
    ["allowedModels", [""]],
    ["allowedModels", ["   "]],
    ["allowedModels", ["a".repeat(257)]],
    ["allowedModels", ["bad\nmodel"]],
    ["allowedModels", Array.from({ length: 501 }, (_, i) => `m/${i}`)],
    ["blockedModels", "not-array"],
    ["blockedModels", [null]],
    ["blockedModels", Array.from({ length: 501 }, (_, i) => `b/${i}`)],
  ])("rejects invalid %s payloads with 400 and writes nothing", async (field, value) => {
    const key = await seedKey();
    const before = await db.getApiKeyById(key.id);
    const res = await PUT(req({ [field]: value }), ctx(key.id));
    expect(res.status).toBe(400);
    const after = await db.getApiKeyById(key.id);
    expect(after).toEqual(before);
    await db.deleteApiKey(key.id);
  });

  it("allows clearing policy lists with null", async () => {
    const key = await seedKey();
    const res = await PUT(req({ allowedModels: null, blockedModels: null }), ctx(key.id));
    expect(res.status).toBe(200);
    const stored = await db.getApiKeyById(key.id);
    expect(stored.allowedModels).toBeNull();
    expect(stored.blockedModels).toBeNull();
    await db.deleteApiKey(key.id);
  });
});

describe("apiKeysRepo validates direct updateApiKey calls (m6)", () => {
  it("rejects out-of-range limits and malformed lists", async () => {
    const key = await seedKey();
    await expect(db.updateApiKey(key.id, { rpmLimit: 1_000_000_001 })).rejects.toThrow(/rpmLimit/);
    await expect(db.updateApiKey(key.id, { creditLimit: -1 })).rejects.toThrow(/creditLimit/);
    await expect(db.updateApiKey(key.id, { quotaLimit: "100" })).rejects.toThrow(/quotaLimit/);
    await expect(db.updateApiKey(key.id, { allowedModels: [123] })).rejects.toThrow(/allowedModels/);
    await expect(db.updateApiKey(key.id, { blockedModels: "not-json" })).rejects.toThrow(/blockedModels/);
    await expect(db.updateApiKey(key.id, { blockedModels: ["a".repeat(257)] })).rejects.toThrow(/blockedModels/);
    const unchanged = await db.getApiKeyById(key.id);
    expect(unchanged.rpmLimit).toBe(0);
    await db.deleteApiKey(key.id);
  });

  it("still accepts legacy JSON-encoded model arrays from existing callers", async () => {
    const key = await seedKey();
    const upd = await db.updateApiKey(key.id, {
      allowedModels: JSON.stringify(["oc/model-a"]),
      blockedModels: JSON.stringify(["bad/model"]),
    });
    expect(JSON.parse(upd.allowedModels)).toEqual(["oc/model-a"]);
    expect(JSON.parse(upd.blockedModels)).toEqual(["bad/model"]);
    await db.deleteApiKey(key.id);
  });
});
