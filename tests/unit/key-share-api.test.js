import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  sessionOk: true,
  rlOk: true,
}));

vi.mock("@/lib/proxyRevealGuard.js", () => ({
  hasValidDashboardSession: vi.fn(async () => state.sessionOk),
  REVEAL_NO_STORE_HEADERS: { "Cache-Control": "no-store" },
}));
vi.mock("@/shared/utils/machineId", () => ({
  getConsistentMachineId: vi.fn(async () => "machine-id"),
}));
vi.mock("@/lib/auth/loginLimiter.js", () => ({
  getClientIp: vi.fn(() => "203.0.113.10"),
}));
vi.mock("@/lib/revealRateLimit.js", () => ({
  checkRevealRateLimit: vi.fn(() => (state.rlOk ? { ok: true } : { ok: false, retryAfterSec: 30 })),
}));

const origDir = process.env.DATA_DIR;
let tmp;
let db;
let keyPut;
let shareApi;
let publicShareApi;

beforeAll(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "kr9-key-share-api-"));
  process.env.DATA_DIR = tmp;
  vi.resetModules();
  db = await import("@/lib/db/index.js");
  await db.initDb();
  keyPut = await import("@/app/api/keys/[id]/route.js");
  shareApi = await import("@/app/api/keys/[id]/share/route.js");
  publicShareApi = await import("@/app/api/share/[token]/route.js");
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

function req(body, pathname = "/api/keys/x", headers = {}) {
  return {
    json: async () => body,
    headers: new Headers(headers),
    url: `http://localhost${pathname}`,
  };
}

const ctx = (id) => ({ params: Promise.resolve({ id }) });

describe("key limits PUT API", () => {
  it("accepts and persists rolling/concurrency limits, rejecting bad values", async () => {
    const key = await db.createApiKey("API Limits", "machine-abc");
    const res = await keyPut.PUT(req({
      perHourLimit: 20,
      perDayLimit: 200,
      concurrencyLimit: 4,
      perDayTokenLimit: 100000,
    }), ctx(key.id));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.key.perHourLimit).toBe(20);
    expect(body.key.perDayLimit).toBe(200);
    expect(body.key.concurrencyLimit).toBe(4);
    expect(body.key.perDayTokenLimit).toBe(100000);

    for (const [field, value] of [
      ["perHourLimit", -1],
      ["perDayLimit", "10"],
      ["concurrencyLimit", Number.NaN],
      ["perDayTokenLimit", null],
    ]) {
      const bad = await keyPut.PUT(req({ [field]: value }), ctx(key.id));
      expect(bad.status).toBe(400);
    }
    await db.deleteApiKey(key.id);
  });
});

describe("share link API", () => {
  it("requires strict dashboard auth for owner operations", async () => {
    const key = await db.createApiKey("Auth Share", "machine-abc");
    state.sessionOk = false;
    const unauth = await shareApi.GET(req({}, `/api/keys/${key.id}/share`), ctx(key.id));
    expect(unauth.status).toBe(401);
    expect(unauth.headers.get("Cache-Control")).toBe("no-store");
    state.sessionOk = true;
    await db.deleteApiKey(key.id);
  });

  it("creates, reads, regenerates and revokes a public share link", async () => {
    const key = await db.createApiKey("API Share", "machine-abc");
    const created = await shareApi.POST(
      req({ note: "handoff", expiresAt: new Date(Date.now() + 3600000).toISOString() }, `/api/keys/${key.id}/share`, {
        host: "router.example.test",
        "x-forwarded-proto": "https",
      }),
      ctx(key.id)
    );
    expect(created.status).toBe(200);
    const createdBody = await created.json();
    expect(createdBody.share.url).toContain("https://router.example.test/share/");
    expect(createdBody.share.note).toBe("handoff");

    const token = createdBody.share.token;
    const pub = await publicShareApi.GET(
      { headers: new Headers({ host: "router.example.test", "x-forwarded-proto": "https" }), url: `http://router.example.test/api/share/${token}` },
      { params: Promise.resolve({ token }) }
    );
    expect(pub.status).toBe(200);
    expect(pub.headers.get("Cache-Control")).toBe("no-store");
    const pubBody = await pub.json();
    expect(pubBody.key).toBe(key.key);
    expect(pubBody.baseUrl).toBe("https://router.example.test/v1");
    expect(pubBody.note).toBe("handoff");

    const regenerated = await shareApi.POST(req({ regenerate: true }, `/api/keys/${key.id}/share`), ctx(key.id));
    const regenBody = await regenerated.json();
    expect(regenBody.share.token).not.toBe(token);
    const stale = await publicShareApi.GET(
      { headers: new Headers({ host: "router.example.test" }), url: `http://router.example.test/api/share/${token}` },
      { params: Promise.resolve({ token }) }
    );
    expect(stale.status).toBe(404);

    const revoked = await shareApi.DELETE(req({}, `/api/keys/${key.id}/share`), ctx(key.id));
    expect(revoked.status).toBe(200);
    const after = await publicShareApi.GET(
      { headers: new Headers({ host: "router.example.test" }), url: `http://router.example.test/api/share/${regenBody.share.token}` },
      { params: Promise.resolve({ token: regenBody.share.token }) }
    );
    expect(after.status).toBe(404);
    await db.deleteApiKey(key.id);
  });
});
