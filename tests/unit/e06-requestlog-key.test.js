import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const REQUEST_LOG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "kr9-e06-reqlog-"));
const origLogs = process.env.ENABLE_REQUEST_LOGS;
const origDir = process.env.REQUEST_LOG_DIR;
let requestLogger;

beforeAll(async () => {
  process.env.ENABLE_REQUEST_LOGS = "true";
  process.env.REQUEST_LOG_DIR = REQUEST_LOG_DIR;
  vi.resetModules();
  requestLogger = await import("../../open-sse/utils/requestLogger.js");
});

afterAll(() => {
  fs.rmSync(REQUEST_LOG_DIR, { recursive: true, force: true });
  if (origLogs === undefined) delete process.env.ENABLE_REQUEST_LOGS; else process.env.ENABLE_REQUEST_LOGS = origLogs;
  if (origDir === undefined) delete process.env.REQUEST_LOG_DIR; else process.env.REQUEST_LOG_DIR = origDir;
});

function walk(dir) {
  let out = "";
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out += walk(p);
    else if (e.isFile()) out += fs.readFileSync(p, "utf8");
  }
  return out;
}

describe("E06 provider URL credentials in request logs and error ledger", () => {
  it("logTargetRequest strips ?key= and userinfo but keeps host/path for diagnostics", async () => {
    const logger = await requestLogger.createRequestLogger("openai", "gemini", "gemini-2.5-pro");
    logger.logTargetRequest(
      "https://aiplatform.googleapis.com/v1/publishers/google/models/gemini-2.5-pro:generateContent?key=AIzaSECRETKEY123",
      { authorization: "Bearer top" },
      { messages: [] },
    );
    const compatLogger = await requestLogger.createRequestLogger("openai", "openai-compatible", "compat-model");
    compatLogger.logTargetRequest(
      "https://user:super-secret-pass@compat.example/v1/chat/completions?api_key=LEAKME",
      {},
      { messages: [] },
    );
    const all = walk(REQUEST_LOG_DIR);
    expect(all).not.toContain("AIzaSECRETKEY123");
    expect(all).not.toContain("super-secret-pass");
    expect(all).not.toContain("LEAKME");
    expect(all).toContain("aiplatform.googleapis.com");
    expect(all).toContain("models/gemini-2.5-pro:generateContent");
    expect(all).toContain("compat.example/v1/chat/completions");
  });

  it("logError writes the sanitized URL to errors.jsonl and 6_error.json", async () => {
    const logger = await requestLogger.createRequestLogger("claude", "vertex", "claude-x");
    logger.logError(new Error("HTTP 403: denied"), null, {
      reason: "HTTP_403",
      provider: "vertex",
      model: "claude-x",
      statusCode: 403,
      url: "https://user:pass@aiplatform.googleapis.com/v1/projects/p/locations/us/models/m:generateContent?key=AIzaSECRETKEY456&alt=sse",
    });
    await requestLogger._flushLedger();
    const all = walk(REQUEST_LOG_DIR);
    expect(all).not.toContain("AIzaSECRETKEY456");
    expect(all).not.toContain("user:pass");
    expect(all).toContain("aiplatform.googleapis.com");
    const ledger = path.join(REQUEST_LOG_DIR, "errors.jsonl");
    const records = fs.readFileSync(ledger, "utf8").trim().split("\n").map((line) => JSON.parse(line));
    const record = records.find((r) => r.error === "HTTP 403: denied");
    expect(record.url).toBe("https://aiplatform.googleapis.com/v1/projects/p/locations/us/models/m:generateContent");
  });
});
