import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// `/v1/messages` must reserve the request's token budget on the API key exactly
// like `/v1/chat/completions`: a budget that cannot fit the remaining quota is
// refused before any upstream call and charges nothing. Port of upstream e8b306b92.
const origDir = process.env.DATA_DIR;
let tmp;
let db;
let POST;

beforeAll(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "kr9-msg-budget-"));
  process.env.DATA_DIR = tmp;
  vi.resetModules();
  db = await import("@/lib/db/index.js");
  await db.initDb();
  const route = await import("../../src/app/api/v1/messages/route.js");
  POST = route.POST;
});

afterAll(() => {
  if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
  if (origDir === undefined) delete process.env.DATA_DIR;
  else process.env.DATA_DIR = origDir;
});

function messagesRequest(apiKey, body) {
  return new Request("http://localhost/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "anthropic-version": "2023-06-01",
      "Authorization": `Bearer ${apiKey}`,
    },
    body: JSON.stringify(body),
  });
}

describe("messages route reserves the token budget", () => {
  it("rejects a max_tokens budget that exceeds the remaining quota before touching the upstream", async () => {
    const key = await db.createApiKey("messages quota", "machine-budget");
    await db.updateApiKey(key.id, { quotaLimit: 5000 });

    const res = await POST(messagesRequest(key.key, {
      model: "opencode-go/deepseek-v4.1-flash",
      max_tokens: 8192,
      messages: [{ role: "user", content: "Hello" }],
      stream: false,
    }));

    expect(res.status).toBe(429);
    const body = await res.json();
    expect(body.error.message).toMatch(/token quota/i);

    const stored = await db.getApiKeyById(key.id);
    expect(stored.usageTokens).toBe(0);
    expect(stored.usageCost).toBe(0);
    await db.deleteApiKey(key.id);
  });

  it("reserves the default 4096-token budget when max_tokens is absent", async () => {
    const key = await db.createApiKey("messages default budget", "machine-budget");
    await db.updateApiKey(key.id, { quotaLimit: 3000 });

    const res = await POST(messagesRequest(key.key, {
      model: "opencode-go/deepseek-v4.1-flash",
      messages: [{ role: "user", content: "Hello" }],
      stream: false,
    }));

    expect(res.status).toBe(429);
    const stored = await db.getApiKeyById(key.id);
    expect(stored.usageTokens).toBe(0);
    await db.deleteApiKey(key.id);
  });

  it("allows a budget that fits the remaining quota to pass admission", async () => {
    const key = await db.createApiKey("messages budget fits", "machine-budget");
    await db.updateApiKey(key.id, { quotaLimit: 100_000 });

    // Admission succeeds and the prepaid estimate is recorded; whatever happens
    // later (no provider fixture here) the request is not rejected on budget.
    const res = await POST(messagesRequest(key.key, {
      model: "opencode-go/deepseek-v4.1-flash",
      max_tokens: 8192,
      messages: [{ role: "user", content: "Hello" }],
      stream: false,
    }));

    expect(res.status).not.toBe(429);
    const stored = await db.getApiKeyById(key.id);
    expect(stored.usageTokens).toBeGreaterThanOrEqual(8192);
    await db.deleteApiKey(key.id);
  });
});
