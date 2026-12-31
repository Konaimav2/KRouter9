// Regression: automation spawn must not put secrets in child argv or the
// automation_spawn.log file, and the log must be mode 0600.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { appendSpawnLog, redactSpawnArgs } from "../../src/lib/automation/spawnLog.js";

const mocks = vi.hoisted(() => ({
  account: null,
  accountsList: [],
  settings: {},
  tmpDir: "",
  spawned: [],
}));

vi.mock("next/server", () => ({
  NextResponse: {
    json: (body, init) =>
      new Response(JSON.stringify(body), {
        status: init?.status ?? 200,
        headers: { "content-type": "application/json" },
      }),
  },
}));
vi.mock("@/lib/localDb.js", () => ({
  getSettings: vi.fn(async () => mocks.settings),
  updateSettings: vi.fn(async (p) => Object.assign(mocks.settings, p)),
}));
vi.mock("@/lib/localDb", () => ({
  getSettings: vi.fn(async () => mocks.settings),
  updateSettings: vi.fn(async (p) => Object.assign(mocks.settings, p)),
}));
vi.mock("@/lib/dataDir.js", () => ({ getDataDir: () => mocks.tmpDir }));
vi.mock("@/lib/automation/ammailClient.js", () => ({
  getAmmailClientFromSettings: vi.fn(async () => ({ configured: false, createInbox: vi.fn() })),
}));
vi.mock("@/lib/db/index.js", () => ({
  getCodeBuddyAccount: vi.fn(async () => mocks.account),
  deleteCodeBuddyAccount: vi.fn(async () => {}),
  markCodeBuddyRunning: vi.fn(async () => {}),
  markCodeBuddySuccess: vi.fn(async () => {}),
  markCodeBuddyError: vi.fn(async () => {}),
  markCanvaEnrolled: vi.fn(async () => {}),
  createCodeBuddyJob: vi.fn(async () => {}),
  updateCodeBuddyJobResult: vi.fn(async () => {}),
  updateCodeBuddyJobStatus: vi.fn(async () => {}),
  listCodeBuddyAccounts: vi.fn(async () => mocks.accountsList),
  bulkDeleteCodeBuddyAccounts: vi.fn(async () => []),
  insertCodeBuddyAccount: vi.fn(async () => 1),
  getCodeBuddyJob: vi.fn(async () => null),
  maskGatewayKey: vi.fn((k) => k),
  createProviderConnection: vi.fn(async (d) => ({ id: "conn-1", ...d })),
  deleteProviderConnectionByEmailAndProvider: vi.fn(async () => 1),
}));
vi.mock("child_process", () => ({
  spawn: vi.fn((cmd, args, opts) => {
    const handlers = {};
    mocks.spawned.push({ cmd, args, env: opts?.env });
    return {
      pid: 99999,
      stdout: { on: (ev, cb) => { handlers[`stdout:${ev}`] = cb; } },
      stderr: { on: (ev, cb) => { handlers[`stderr:${ev}`] = cb; } },
      on: (ev, cb) => { handlers[ev] = cb; },
      kill: vi.fn(),
    };
  }),
  exec: vi.fn(),
  execSync: vi.fn(),
  spawnSync: vi.fn(),
}));

function makeRes() {
  return {
    statusCode: 200,
    body: null,
    status(c) { this.statusCode = c; return this; },
    json(o) { this.body = o; return this; },
  };
}

async function waitFor(fn, { tries = 100, delay = 10 } = {}) {
  for (let i = 0; i < tries; i++) {
    if (fn()) return true;
    await new Promise((r) => setTimeout(r, delay));
  }
  return false;
}

const SECRETS = ["SUPER-SECRET-PW", "sk-ammail-LEAK", "2captcha-LEAK", "PROXY-LEAK"];

function assertNoSecretsInArgsOrLog() {
  expect(mocks.spawned.length).toBeGreaterThan(0);
  const { args, env } = mocks.spawned[0];
  const argv = args.join(" ");
  for (const secret of SECRETS) {
    expect(argv).not.toContain(secret);
  }
  expect(env.KR9_AUTOMATION_PASSWORD).toBe("SUPER-SECRET-PW");
  expect(env.KR9_AMMAIL_API_KEY).toBe("sk-ammail-LEAK");
  expect(env.KR9_2CAPTCHA_KEY).toBe("2captcha-LEAK");
  expect(env.KR9_PROXY_PASS).toBe("PROXY-LEAK");
  expect(argv).toContain("--email=c@example.test");

  const logFile = path.join(mocks.tmpDir, "logs", "automation_spawn.log");
  expect(fs.existsSync(logFile)).toBe(true);
  const logText = fs.readFileSync(logFile, "utf8");
  for (const secret of SECRETS) {
    expect(logText).not.toContain(secret);
  }
  expect(fs.statSync(logFile).mode & 0o777).toBe(0o600);
}

function cloudflareSettings() {
  return {
    ammail_base_url: "https://mail.example.test",
    ammail_api_key: "sk-ammail-LEAK",
    ammail_default_domain: "example.test",
    codebuddy_2captcha_api_key: "2captcha-LEAK",
    codebuddy_browser_headless: "0",
    codebuddy_proxy_enabled: "1",
    codebuddy_proxy_pool: JSON.stringify(["http://proxyuser:PROXY-LEAK@203.0.113.10:8080"]),
  };
}

function cloudflareAccount(id = 3) {
  return {
    id, email: "c@example.test", apiKeyStatus: "pending", apiKey: "",
    provider: "cloudflare", password: "SUPER-SECRET-PW", signupMethod: "email",
  };
}

beforeAll(() => {
  mocks.tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "kr9-spawn-secrets-"));
});
afterAll(() => {
  if (mocks.tmpDir) fs.rmSync(mocks.tmpDir, { recursive: true, force: true });
});
beforeEach(() => {
  mocks.spawned.length = 0;
  mocks.settings = cloudflareSettings();
  mocks.account = cloudflareAccount();
  mocks.accountsList = [cloudflareAccount(4)];
  fs.rmSync(path.join(mocks.tmpDir, "logs"), { recursive: true, force: true });
  global._codebuddyState = {
    activeJobId: null,
    stopFlag: false,
    activeProcesses: new Set(),
  };
});

describe("APP-07: automation spawn secret hygiene", () => {
  it("[id] run passes credentials via env, never argv, and logs without secrets", async () => {
    const { POST_handler } = await import("../../src/app/api/automation/codebuddy/[id]/route.js");
    const res = makeRes();
    await POST_handler({ body: { action: "run" } }, res, { params: Promise.resolve({ id: "3" }) });
    expect(res.statusCode, JSON.stringify(res.body)).toBe(200);
    expect(await waitFor(() => mocks.spawned.length > 0)).toBe(true);
    assertNoSecretsInArgsOrLog();
  });

  it("bulk run passes credentials via env, never argv, and logs without secrets", async () => {
    const { POST_handler } = await import("../../src/app/api/automation/codebuddy/route.js");
    const res = makeRes();
    await POST_handler({ body: { action: "run-all", concurrency: 1 } }, res);
    expect(res.statusCode, JSON.stringify(res.body)).toBe(200);
    expect(await waitFor(() => mocks.spawned.length > 0)).toBe(true);
    assertNoSecretsInArgsOrLog();
  });

  it("redactSpawnArgs blanks secret-bearing flags", () => {
    expect(redactSpawnArgs([
      "--password=abc", "--ammail-api-key=def", "--2captcha-key=ghi",
      "--proxy-pass=jkl", "--email=a@example.test",
    ])).toEqual([
      "--password=[REDACTED]", "--ammail-api-key=[REDACTED]", "--2captcha-key=[REDACTED]",
      "--proxy-pass=[REDACTED]", "--email=a@example.test",
    ]);
  });

  it("appendSpawnLog tightens an existing log file to 0600", () => {
    const dir = path.join(mocks.tmpDir, "logs-mode");
    fs.mkdirSync(dir, { recursive: true });
    const logFile = path.join(dir, "automation_spawn.log");
    fs.writeFileSync(logFile, "old line\n", { mode: 0o644 });
    fs.chmodSync(logFile, 0o644);
    appendSpawnLog(dir, "new line");
    expect(fs.statSync(logFile).mode & 0o777).toBe(0o600);
    expect(fs.readFileSync(logFile, "utf8")).toContain("new line");
  });
});
