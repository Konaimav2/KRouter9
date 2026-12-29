import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const origDir = process.env.DATA_DIR;
let tmp;
let db;
let driver;
let share;
let origin;

beforeAll(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "kr9-share-links-"));
  process.env.DATA_DIR = tmp;
  vi.resetModules();
  db = await import("@/lib/db/index.js");
  driver = await import("@/lib/db/driver.js");
  share = await import("@/lib/shareLinks.js");
  origin = await import("@/lib/publicOrigin.js");
  await db.initDb();
});

afterAll(() => {
  if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
  if (origDir === undefined) delete process.env.DATA_DIR;
  else process.env.DATA_DIR = origDir;
});

describe("share links", () => {
  it("hashes tokens deterministically and hides them from lookup rows", () => {
    const token = share.generateShareToken();
    expect(token.length).toBeGreaterThanOrEqual(40);
    expect(share.hashShareToken(token)).toBe(share.hashShareToken(token));
    expect(share.hashShareToken(token)).not.toBe(token);
  });

  it("creates, resolves and updates a share link with note/expiry", async () => {
    const key = await db.createApiKey("Share Key", "machine-abc");
    await db.updateApiKey(key.id, { rpmLimit: 30, perHourLimit: 5, modelPolicy: "whitelist", allowedModels: ["openai/gpt-4o"] });
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const link = await share.createOrUpdateShareLink(key.id, { note: "for staging", expiresAt });
    expect(link.token).toBeTruthy();
    expect(link.note).toBe("for staging");
    expect(link.expiresAt).toBe(expiresAt);

    const resolved = await share.resolveShareToken(link.token);
    expect(resolved.ok).toBe(true);
    expect(resolved.key.id).toBe(key.id);

    const page = await share.getSharePageData(link.token, "https://router.example.com/");
    expect(page.ok).toBe(true);
    expect(page.data.key).toBe(key.key);
    expect(page.data.baseUrl).toBe("https://router.example.com/v1");
    expect(page.data.allowedModels).toEqual(["openai/gpt-4o"]);
    expect(page.data.limits.rpmLimit).toBe(30);
    expect(page.data.limits.perHourLimit).toBe(5);

    const updated = await share.createOrUpdateShareLink(key.id, { note: "updated" });
    expect(updated.id).toBe(link.id);
    expect(updated.token).toBe(link.token);
    expect(updated.note).toBe("updated");

    const regenerated = await share.createOrUpdateShareLink(key.id, { regenerate: true });
    expect(regenerated.token).not.toBe(link.token);
    expect((await share.resolveShareToken(link.token)).ok).toBe(false);
    expect((await share.resolveShareToken(regenerated.token)).ok).toBe(true);

    await share.revokeShareLinksForKey(key.id);
    expect((await share.resolveShareToken(regenerated.token)).ok).toBe(false);
    await db.deleteApiKey(key.id);
  });

  it("refuses inactive, expired and revoked share links", async () => {
    const key = await db.createApiKey("State Key", "machine-abc");
    const link = await share.createOrUpdateShareLink(key.id, { note: null });
    await db.updateApiKey(key.id, { isActive: false });
    expect((await share.resolveShareToken(link.token)).code).toBe("disabled");
    await db.updateApiKey(key.id, { isActive: true });

    const adapter = await driver.getAdapter();
    adapter.run(`UPDATE shareLinks SET expiresAt = ? WHERE id = ?`, [new Date(Date.now() - 1000).toISOString(), link.id]);
    expect((await share.resolveShareToken(link.token)).code).toBe("expired");
    await db.deleteApiKey(key.id);
  });

  it("rejects past or malformed expiry values", async () => {
    const key = await db.createApiKey("Bad Expiry Key", "machine-abc");
    await expect(share.createOrUpdateShareLink(key.id, { expiresAt: "not-a-date" })).rejects.toThrow(/expiresAt/);
    await expect(share.createOrUpdateShareLink(key.id, { expiresAt: new Date(Date.now() - 5000).toISOString() })).rejects.toThrow(/expiresAt/);
    await db.deleteApiKey(key.id);
  });
});

describe("public origin helper", () => {
  const makeReq = (headers = {}, url = "http://internal:20127/api/keys/x/share") => ({ headers: new Headers(headers), url });

  it("prefers forwarded host/proto and handles lists", () => {
    expect(origin.getRequestOrigin(makeReq({ "x-forwarded-host": "router.example.com, proxy.local", "x-forwarded-proto": "https" }))).toBe("https://router.example.com");
  });

  it("sanitizes bind-all hosts and rejects malformed hosts", () => {
    expect(origin.getRequestOrigin(makeReq({ host: "0.0.0.0:20128" }))).toBe("http://localhost:20128");
    expect(origin.getRequestOrigin(makeReq({ host: "[::]:20128" }))).toBe("http://localhost:20128");
    expect(origin.getRequestOrigin(makeReq({ host: "bad host" }))).toBe("http://internal:20127");
  });
});
