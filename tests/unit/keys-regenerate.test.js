import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Port of upstream c9ea7ca2b: regenerating a key replaces its secret in place
// (same id/name/limits/usage), returns the new secret once, and the old secret
// stops authenticating immediately. Strict auth + no-store + masked metadata.
const state = vi.hoisted(() => ({
  sessionOk: false,
  cliToken: null,
  machineId: "machine-id",
  rlOk: true,
  retryAfterSec: 30,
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
  checkRevealRateLimit: vi.fn(() => (state.rlOk ? { ok: true } : { ok: false, retryAfterSec: state.retryAfterSec })),
}));

const origDir = process.env.DATA_DIR;
let tmp;
let db;
let POST;

beforeAll(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "kr9-keys-regenerate-"));
  process.env.DATA_DIR = tmp;
  vi.resetModules();
  db = await import("@/lib/db/index.js");
  await db.initDb();
  const route = await import("@/app/api/keys/[id]/regenerate/route.js");
  POST = route.POST;
});

afterAll(() => {
  if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
  if (origDir === undefined) delete process.env.DATA_DIR;
  else process.env.DATA_DIR = origDir;
});

beforeEach(() => {
  state.sessionOk = false;
  state.cliToken = null;
  state.rlOk = true;
  state.machineId = "machine-id";
});

function req(cliToken = null) {
  return {
    headers: {
      get: (k) => (String(k).toLowerCase() === "x-9r-cli-token" ? cliToken : null),
    },
    url: "http://localhost/api/keys/x/regenerate",
  };
}

async function seedKey(name = "Rotating Key") {
  const key = await db.createApiKey(name, "machine-abc");
  await db.updateApiKey(key.id, { quotaLimit: 5000, creditLimit: 25 });
  return key;
}

const ctx = (id) => ({ params: Promise.resolve({ id }) });

describe("POST /api/keys/[id]/regenerate", () => {
  it("creates key ids as UUID v4", async () => {
    const key = await seedKey("uuid shape");
    expect(key.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    await db.deleteApiKey(key.id);
  });

  it("rotates the secret in place and returns the new secret once", async () => {
    const key = await seedKey();
    const res = await POST(req("machine-id"), ctx(key.id));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const body = await res.json();

    expect(body.regenerated).toBe(true);
    expect(body.id).toBe(key.id);
    expect(body.name).toBe("Rotating Key");
    expect(body.quotaLimit).toBe(5000);
    expect(body.creditLimit).toBe(25);
    expect(body.keyPrefix).toBe(body.key.slice(0, 8));
    expect(body.key).not.toBe(key.key);
    expect(body.maskedKey).toContain("•");
    expect(body.maskedKey).not.toBe(body.key);

    // Old secret stops authenticating; the new one resolves to the same record.
    expect(await db.validateApiKey(key.key)).toBe(false);
    expect(await db.validateApiKey(body.key)).toBe(true);
    const stored = await db.getApiKeyById(key.id);
    expect(stored.key).toBe(body.key);
    expect(stored.name).toBe("Rotating Key");
    await db.deleteApiKey(key.id);
  });

  it("allows dashboard session auth and rejects anonymous callers with no-store", async () => {
    const key = await seedKey("Session Key");

    const denied = await POST(req(), ctx(key.id));
    expect(denied.status).toBe(401);
    expect(denied.headers.get("Cache-Control")).toBe("no-store");
    expect(await db.validateApiKey(key.key)).toBe(true);

    state.sessionOk = true;
    const allowed = await POST(req(), ctx(key.id));
    expect(allowed.status).toBe(200);
    const body = await allowed.json();
    expect(await db.validateApiKey(key.key)).toBe(false);
    expect(await db.validateApiKey(body.key)).toBe(true);
    await db.deleteApiKey(key.id);
  });

  it("returns 404 for a missing key or invalid id with no-store", async () => {
    state.sessionOk = true;
    const missing = await POST(req(), ctx("00000000-0000-4000-8000-000000000000"));
    expect(missing.status).toBe(404);
    expect(missing.headers.get("Cache-Control")).toBe("no-store");

    const invalid = await POST(req(), ctx("../escape"));
    expect(invalid.status).toBe(404);
    expect(invalid.headers.get("Cache-Control")).toBe("no-store");
  });

  it("rate-limits regeneration with 429 + Retry-After + no-store without rotating", async () => {
    const key = await seedKey("Throttled Key");
    state.sessionOk = true;
    state.rlOk = false;
    const res = await POST(req(), ctx(key.id));
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("30");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await db.validateApiKey(key.key)).toBe(true);
    await db.deleteApiKey(key.id);
  });
});
