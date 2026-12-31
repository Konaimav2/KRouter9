// Regression: CodeBuddy automation provider-connection paths must use the real
// DB helpers (dedupe/normalization/field mapping) instead of undefined getAdapter.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  account: null,
  accountsList: [],
  settings: {},
  tmpDir: "",
  spawned: [],
  children: [],
  createCalls: [],
  deleteCalls: [],
  deletedAccounts: [],
  bulkDeleted: [],
  bulkDeleteResult: [],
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
  deleteCodeBuddyAccount: vi.fn(async (id) => { mocks.deletedAccounts.push(id); }),
  markCodeBuddyRunning: vi.fn(async () => {}),
  markCodeBuddySuccess: vi.fn(async () => {}),
  markCodeBuddyError: vi.fn(async () => {}),
  markCanvaEnrolled: vi.fn(async () => {}),
  createCodeBuddyJob: vi.fn(async () => {}),
  updateCodeBuddyJobResult: vi.fn(async () => {}),
  updateCodeBuddyJobStatus: vi.fn(async () => {}),
  listCodeBuddyAccounts: vi.fn(async () => mocks.accountsList),
  bulkDeleteCodeBuddyAccounts: vi.fn(async (statuses, provider) => {
    mocks.bulkDeleted.push({ statuses, provider });
    return mocks.bulkDeleteResult;
  }),
  insertCodeBuddyAccount: vi.fn(async () => 1),
  getCodeBuddyJob: vi.fn(async () => null),
  maskGatewayKey: vi.fn((k) => k),
  createProviderConnection: vi.fn(async (data) => {
    mocks.createCalls.push(data);
    return { id: `conn-${mocks.createCalls.length}`, ...data };
  }),
  deleteProviderConnectionByEmailAndProvider: vi.fn(async (email, provider) => {
    mocks.deleteCalls.push({ email, provider });
    return 1;
  }),
}));

vi.mock("child_process", () => ({
  spawn: vi.fn((cmd, args, opts) => {
    const handlers = {};
    const child = {
      pid: 99999,
      stdout: { on: (ev, cb) => { handlers[`stdout:${ev}`] = cb; } },
      stderr: { on: (ev, cb) => { handlers[`stderr:${ev}`] = cb; } },
      on: (ev, cb) => { handlers[ev] = cb; },
      emit: (ev, payload) => handlers[ev]?.(payload),
      kill: vi.fn(),
    };
    mocks.spawned.push({ cmd, args, env: opts?.env });
    mocks.children.push(child);
    return child;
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

async function waitFor(fn, { tries = 80, delay = 10 } = {}) {
  for (let i = 0; i < tries; i++) {
    if (fn()) return true;
    await new Promise((r) => setTimeout(r, delay));
  }
  return false;
}

beforeAll(() => {
  mocks.tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "kr9-auto-providers-"));
});
afterAll(() => {
  if (mocks.tmpDir) fs.rmSync(mocks.tmpDir, { recursive: true, force: true });
});
beforeEach(() => {
  mocks.account = null;
  mocks.accountsList = [];
  mocks.settings = {};
  mocks.spawned.length = 0;
  mocks.children.length = 0;
  mocks.createCalls.length = 0;
  mocks.deleteCalls.length = 0;
  mocks.deletedAccounts.length = 0;
  mocks.bulkDeleted.length = 0;
  mocks.bulkDeleteResult = [];
  global._codebuddyState = {
    activeJobId: null,
    stopFlag: false,
    activeProcesses: new Set(),
  };
});

describe("APP-05: [id] route provider connection helpers", () => {
  it("add-to-krouter9 passes apiKey payload to createProviderConnection", async () => {
    mocks.account = {
      id: 1, email: "a@example.test", apiKeyStatus: "ready", apiKey: "sk-buddy-1",
      provider: "codebuddy", password: "pw", signupMethod: "email",
    };
    const { POST_handler } = await import("../../src/app/api/automation/codebuddy/[id]/route.js");
    const res = makeRes();
    await POST_handler({ body: { action: "add-to-krouter9" } }, res, { params: Promise.resolve({ id: "1" }) });
    expect(res.statusCode, JSON.stringify(res.body)).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(mocks.createCalls.length).toBe(1);
    const payload = mocks.createCalls[0];
    expect(payload.provider).toBe("codebuddy");
    expect(payload.authType).toBe("apikey");
    expect(payload.apiKey).toBe("sk-buddy-1");
    expect(payload.email).toBe("a@example.test");
    expect(payload.name).toBe("a@example.test");
    expect(payload.isActive).toBe(true);
  });

  it("add-to-krouter9 maps cookie providers to authType cookie + cookie field", async () => {
    mocks.account = {
      id: 2, email: "leo@example.test", apiKeyStatus: "ready", apiKey: "cookie-value",
      provider: "leonardo", password: "pw",
    };
    const { POST_handler } = await import("../../src/app/api/automation/codebuddy/[id]/route.js");
    const res = makeRes();
    await POST_handler({ body: { action: "add-to-krouter9" } }, res, { params: Promise.resolve({ id: "2" }) });
    expect(res.statusCode, JSON.stringify(res.body)).toBe(200);
    expect(mocks.createCalls[0].authType).toBe("cookie");
    expect(mocks.createCalls[0].cookie).toBe("cookie-value");
    expect(mocks.createCalls[0].apiKey).toBeUndefined();
  });

  it("add-to-krouter9 maps oauth/token providers (kimi-coding, qoder)", async () => {
    mocks.account = {
      id: 3, email: "q@example.test", apiKeyStatus: "ready", apiKey: "tok-3",
      provider: "qoder", password: "pw",
    };
    const { POST_handler } = await import("../../src/app/api/automation/codebuddy/[id]/route.js");
    const res = makeRes();
    await POST_handler({ body: { action: "add-to-krouter9" } }, res, { params: Promise.resolve({ id: "3" }) });
    expect(res.statusCode).toBe(200);
    expect(mocks.createCalls[0].accessToken).toBe("tok-3");
    expect(mocks.createCalls[0].providerSpecificData).toEqual({ userId: "q@example.test" });

    mocks.account = {
      id: 4, email: "k@example.test", apiKeyStatus: "ready", apiKey: "tok-4",
      provider: "kimi-coding", password: "pw",
    };
    mocks.createCalls.length = 0;
    const res2 = makeRes();
    await POST_handler({ body: { action: "add-to-krouter9" } }, res2, { params: Promise.resolve({ id: "4" }) });
    expect(res2.statusCode).toBe(200);
    expect(mocks.createCalls[0].authType).toBe("oauth");
    expect(mocks.createCalls[0].accessToken).toBe("tok-4");
  });

  it("delete with deleteFromkrouter9 removes the provider connection and account", async () => {
    mocks.account = {
      id: 5, email: "d@example.test", apiKeyStatus: "ready", apiKey: "sk-d",
      provider: "codebuddy", password: "pw",
    };
    const { POST_handler } = await import("../../src/app/api/automation/codebuddy/[id]/route.js");
    const res = makeRes();
    await POST_handler(
      { body: { action: "delete", deleteFromkrouter9: true } },
      res,
      { params: Promise.resolve({ id: "5" }) }
    );
    expect(res.statusCode, JSON.stringify(res.body)).toBe(200);
    expect(mocks.deleteCalls).toEqual([{ email: "d@example.test", provider: "codebuddy" }]);
    expect(mocks.deletedAccounts).toEqual([5]);
  });

  it("auto-add path after a successful run calls createProviderConnection with the result", async () => {
    mocks.account = {
      id: 6, email: "cf@example.test", apiKeyStatus: "pending", apiKey: "",
      provider: "cloudflare", password: "pw", signupMethod: "email",
    };
    const { POST_handler } = await import("../../src/app/api/automation/codebuddy/[id]/route.js");
    const res = makeRes();
    await POST_handler({ body: { action: "run" } }, res, { params: Promise.resolve({ id: "6" }) });
    expect(res.statusCode, JSON.stringify(res.body)).toBe(200);
    expect(await waitFor(() => mocks.spawned.length > 0)).toBe(true);
    const child = mocks.children[0];
    child.emit("stdout:data", Buffer.from(JSON.stringify({
      status: "success", api_key: "cf-auto-key", account_id: "acc-6", email: "cf@example.test",
    }) + "\n"));
    expect(await waitFor(() => mocks.createCalls.length > 0)).toBe(true);
    const payload = mocks.createCalls[0];
    expect(payload.provider).toBe("cloudflare-ai");
    expect(payload.apiKey).toBe("cf-auto-key");
    expect(payload.providerSpecificData).toEqual({ accountId: "acc-6" });
  });
});

describe("APP-05: bulk route provider connection helpers", () => {
  it("bulk-add-to-krouter9 adds ready accounts with the correct payload", async () => {
    mocks.accountsList = [
      { id: 10, email: "b@example.test", apiKeyStatus: "ready", apiKey: "sk-buddy-2", provider: "codebuddy" },
      { id: 11, email: "leo@example.test", apiKeyStatus: "ready", apiKey: "cookie-2", provider: "weavy" },
    ];
    const { POST_handler } = await import("../../src/app/api/automation/codebuddy/route.js");
    const res = makeRes();
    await POST_handler({ body: { action: "bulk-add-to-krouter9" } }, res);
    expect(res.statusCode).toBe(200);
    expect(res.body.success, JSON.stringify(res.body)).toBe(2);
    expect(res.body.failed).toBe(0);
    expect(mocks.createCalls.length).toBe(2);
    expect(mocks.createCalls[0].apiKey).toBe("sk-buddy-2");
    expect(mocks.createCalls[1].authType).toBe("cookie");
    expect(mocks.createCalls[1].cookie).toBe("cookie-2");
  });

  it("bulk-delete removes provider connections when deleteFromkrouter9 is set", async () => {
    mocks.bulkDeleteResult = [
      { id: 20, email: "x@example.test", provider: "codebuddy" },
      { id: 21, email: "y@example.test", provider: "codebuddy" },
    ];
    const { POST_handler } = await import("../../src/app/api/automation/codebuddy/route.js");
    const res = makeRes();
    await POST_handler({ body: { action: "bulk-delete", statuses: ["failed"], deleteFromkrouter9: true } }, res);
    expect(res.statusCode).toBe(200);
    expect(res.body.deleted).toBe(2);
    expect(mocks.deleteCalls).toEqual([
      { email: "x@example.test", provider: "codebuddy" },
      { email: "y@example.test", provider: "codebuddy" },
    ]);
  });

  it("bulk-delete-ids removes provider connections when deleteFromkrouter9 is set", async () => {
    mocks.account = { id: 31, email: "z@example.test", provider: "codebuddy", profileDir: "" };
    const { POST_handler } = await import("../../src/app/api/automation/codebuddy/route.js");
    const res = makeRes();
    await POST_handler({ body: { action: "bulk-delete-ids", ids: [31], deleteFromkrouter9: true } }, res);
    expect(res.statusCode).toBe(200);
    expect(res.body.deleted).toBe(1);
    expect(mocks.deleteCalls).toEqual([{ email: "z@example.test", provider: "codebuddy" }]);
    expect(mocks.deletedAccounts).toEqual([31]);
  });
});
