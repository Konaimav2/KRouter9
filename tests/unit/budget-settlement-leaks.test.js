import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// E02 regression: prepaid reservations must settle on zero/absent-usage success,
// response-cache hits (apiKey must be attached), and early terminal errors.
const origDir = process.env.DATA_DIR;
let tmp;
let db;
let budget;
let usage;
let saveUsageStats;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

beforeAll(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "kr9-budget-settle-"));
  process.env.DATA_DIR = tmp;
  vi.resetModules();
  db = await import("@/lib/db/index.js");
  await db.initDb();
  budget = await import("@/lib/budget.js");
  usage = await import("@/lib/db/repos/usageRepo.js");
  ({ saveUsageStats } = await import("../../open-sse/handlers/chatCore/requestDetail.js"));
});

afterAll(() => {
  if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
  if (origDir === undefined) delete process.env.DATA_DIR;
  else process.env.DATA_DIR = origDir;
});

describe("E02: prepaid reservation settlement", () => {
  it("settles the reservation to zero on success with absent usage tokens", async () => {
    const k = await db.createApiKey("zero-usage", "m");
    await db.updateApiKey(k.id, { creditLimit: 10, quotaLimit: 100_000 });
    await budget.reserveBudget(k, { estTokens: 4096, apiKey: k.key });
    saveUsageStats({ provider: "openai", model: "gpt-4o", tokens: null, apiKey: k.key, endpoint: "/v1/chat/completions", silent: true });
    await sleep(50);
    const stored = await db.getApiKeyById(k.id);
    expect(stored.usageTokens).toBe(0);
    expect(stored.usageCost).toBe(0);
    await db.deleteApiKey(k.id);
  });

  it("settles the reservation to zero on success with zero usage tokens", async () => {
    const k = await db.createApiKey("zero-usage-0", "m");
    await db.updateApiKey(k.id, { creditLimit: 10, quotaLimit: 100_000 });
    await budget.reserveBudget(k, { estTokens: 4096, apiKey: k.key });
    saveUsageStats({
      provider: "openai", model: "gpt-4o",
      tokens: { prompt_tokens: 0, completion_tokens: 0 },
      apiKey: k.key, endpoint: "/v1/chat/completions", silent: true,
    });
    await sleep(50);
    const stored = await db.getApiKeyById(k.id);
    expect(stored.usageTokens).toBe(0);
    expect(stored.usageCost).toBe(0);
    await db.deleteApiKey(k.id);
  });

  it("settles the reservation when a response-cache hit row carries apiKey", async () => {
    const k = await db.createApiKey("cache-hit", "m");
    await db.updateApiKey(k.id, { creditLimit: 10, quotaLimit: 100_000 });
    await budget.reserveBudget(k, { estTokens: 4096, apiKey: k.key });
    await usage.saveRequestUsage({
      provider: "ag", model: "ag/claude-sonnet-4-6",
      tokens: { prompt_tokens: 0, completion_tokens: 0 },
      timestamp: new Date().toISOString(),
      apiKey: k.key,
      endpoint: "/v1/chat/completions",
    });
    const stored = await db.getApiKeyById(k.id);
    expect(stored.usageTokens).toBe(0);
    expect(stored.usageCost).toBe(0);
    await db.deleteApiKey(k.id);
  });

  it("settles an early terminal error (unknown model 404) via saveRequestError", async () => {
    const { handleSingleModelChat } = await import("../../src/sse/handlers/chat.js");
    const k = await db.createApiKey("early-404", "m");
    await db.updateApiKey(k.id, { creditLimit: 10, quotaLimit: 100_000 });
    await budget.reserveBudget(k, { estTokens: 4096, apiKey: k.key });

    const res = await handleSingleModelChat(
      { model: "totally-made-up-model", messages: [{ role: "user", content: "hi" }] },
      "totally-made-up-model",
      null,
      null,
      k.key,
      null,
      null,
    );
    expect(res.status).toBe(404);
    await sleep(50);
    const stored = await db.getApiKeyById(k.id);
    expect(stored.usageTokens).toBe(0);
    expect(stored.usageCost).toBe(0);
    await db.deleteApiKey(k.id);
  });
});
