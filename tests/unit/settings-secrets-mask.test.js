// Regression coverage for BH-APP-01: management GET routes must mask stored
// secrets and never echo them raw; masked echoes on write must preserve the
// stored secret.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/server", () => ({
  NextResponse: {
    json: (body, init) =>
      new Response(JSON.stringify(body), {
        status: init?.status ?? 200,
        headers: { "content-type": "application/json", ...(init?.headers || {}) },
      }),
  },
}));

const origDir = process.env.DATA_DIR;
let tmp;
let localDb;
let cliToken;

const SECRETS = {
  ammail_api_key: "sk-ammail-SECRET-123",
  ammail_webhook_secret: "whsec-AMMAIL-SECRET-456",
  codebuddy_2captcha_api_key: "2captcha-SECRET-789",
  webhookDispatcher: JSON.stringify({
    url: "https://hooks.example.test/x",
    secret: "webhook-SECRET-abc",
    events: ["quota"],
  }),
};

function patchRequest(body) {
  return new Request("http://localhost/api/settings", {
    method: "PATCH",
    headers: { "content-type": "application/json", "x-9r-cli-token": cliToken },
    body: JSON.stringify(body),
  });
}

function settingsRequest() {
  return new Request("http://localhost/api/settings", {
    headers: { "x-9r-cli-token": cliToken },
  });
}

function postRequest(body) {
  return new Request("http://localhost/api/test", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeAll(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "kr9-secrets-mask-"));
  process.env.DATA_DIR = tmp;
  vi.resetModules();
  localDb = await import("@/lib/localDb");
  await localDb.getSettings();
  await localDb.updateSettings({ ...SECRETS });
  const { getConsistentMachineId } = await import("@/shared/utils/machineId");
  cliToken = await getConsistentMachineId("9r-cli-auth");
});

afterAll(() => {
  if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
  if (origDir === undefined) delete process.env.DATA_DIR;
  else process.env.DATA_DIR = origDir;
});

describe("bughunt APP-01: settings GET/PATCH secret masking", () => {
  it("GET /api/settings masks all stored secrets and sends no-store", async () => {
    const { GET } = await import("../../src/app/api/settings/route.js");
    const res = await GET(settingsRequest());
    const text = await res.text();
    for (const secret of [SECRETS.ammail_api_key, SECRETS.ammail_webhook_secret, SECRETS.codebuddy_2captcha_api_key, "webhook-SECRET-abc"]) {
      expect(text).not.toContain(secret);
    }
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = JSON.parse(text);
    expect(body.ammail_api_key).toBe("***");
    expect(body.ammail_webhook_secret).toBe("***");
    expect(body.codebuddy_2captcha_api_key).toBe("***");
    expect(JSON.parse(body.webhookDispatcher).secret).toBe("***");
    expect(body.hasAmmailApiKey).toBe(true);
    expect(body.hasAmmailWebhookSecret).toBe(true);
    expect(body.hasCodebuddy2captchaApiKey).toBe(true);
    expect(body.hasWebhookDispatcherSecret).toBe(true);
  });

  it("PATCH /api/settings keeps stored secrets when masked values are echoed back", async () => {
    const { PATCH } = await import("../../src/app/api/settings/route.js");
    const res = await PATCH(patchRequest({
      ammail_api_key: "***",
      ammail_webhook_secret: "***",
      codebuddy_2captcha_api_key: "***",
      webhookDispatcher: JSON.stringify({ url: "https://hooks.example.test/x", secret: "***", events: ["quota"] }),
      theme: "dark",
    }));
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).not.toContain(SECRETS.ammail_api_key);
    const stored = await localDb.getSettings();
    expect(stored.ammail_api_key).toBe(SECRETS.ammail_api_key);
    expect(stored.ammail_webhook_secret).toBe(SECRETS.ammail_webhook_secret);
    expect(stored.codebuddy_2captcha_api_key).toBe(SECRETS.codebuddy_2captcha_api_key);
    expect(JSON.parse(stored.webhookDispatcher).secret).toBe("webhook-SECRET-abc");
    expect(stored.theme).toBe("dark");
  });

  it("PATCH /api/settings accepts a real new secret value", async () => {
    const { PATCH } = await import("../../src/app/api/settings/route.js");
    const res = await PATCH(patchRequest({ ammail_api_key: "sk-new-REAL-key" }));
    expect(res.status).toBe(200);
    const stored = await localDb.getSettings();
    expect(stored.ammail_api_key).toBe("sk-new-REAL-key");
    // Restore for subsequent suites
    await localDb.updateSettings({ ammail_api_key: SECRETS.ammail_api_key });
  });
});

describe("bughunt APP-01: /api/automation/ammail masking", () => {
  it("GET masks api_key/webhook_secret and sends no-store", async () => {
    const { GET } = await import("../../src/app/api/automation/ammail/route.js");
    const res = await GET();
    const text = await res.text();
    expect(text).not.toContain(SECRETS.ammail_api_key);
    expect(text).not.toContain(SECRETS.ammail_webhook_secret);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = JSON.parse(text);
    expect(body.settings.api_key).toBe("***");
    expect(body.settings.webhook_secret).toBe("***");
    expect(body.settings.has_api_key).toBe(true);
    expect(body.settings.has_webhook_secret).toBe(true);
  });

  it("POST settings keeps stored secrets when masked and updates on real values", async () => {
    const { POST } = await import("../../src/app/api/automation/ammail/route.js");
    await POST(postRequest({ action: "settings", ammail_api_key: "***", ammail_webhook_secret: "***" }));
    let stored = await localDb.getSettings();
    expect(stored.ammail_api_key).toBe(SECRETS.ammail_api_key);
    expect(stored.ammail_webhook_secret).toBe(SECRETS.ammail_webhook_secret);

    await POST(postRequest({ action: "settings", ammail_webhook_secret: "whsec-NEW" }));
    stored = await localDb.getSettings();
    expect(stored.ammail_webhook_secret).toBe("whsec-NEW");
    expect(stored.ammail_api_key).toBe(SECRETS.ammail_api_key);
    await localDb.updateSettings({ ammail_webhook_secret: SECRETS.ammail_webhook_secret });
  });
});

describe("bughunt APP-01: /api/webhooks masking", () => {
  it("GET masks config.secret and sends no-store", async () => {
    const { GET } = await import("../../src/app/api/webhooks/route.js");
    const res = await GET();
    const text = await res.text();
    expect(text).not.toContain("webhook-SECRET-abc");
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = JSON.parse(text);
    expect(body.config.secret).toBe("***");
    expect(body.hasSecret).toBe(true);
  });

  it("POST keeps stored secret when masked and updates on real values", async () => {
    const { POST } = await import("../../src/app/api/webhooks/route.js");
    await POST(postRequest({
      url: "https://hooks.example.test/x",
      secret: "***",
      events: ["quota"],
    }));
    let stored = await localDb.getSettings();
    expect(JSON.parse(stored.webhookDispatcher).secret).toBe("webhook-SECRET-abc");

    await POST(postRequest({
      url: "https://hooks.example.test/x",
      secret: "webhook-NEW",
      events: ["quota"],
    }));
    stored = await localDb.getSettings();
    expect(JSON.parse(stored.webhookDispatcher).secret).toBe("webhook-NEW");
    await localDb.updateSettings({ webhookDispatcher: SECRETS.webhookDispatcher });
  });
});

describe("bughunt APP-01: /api/automation/codebuddy masking", () => {
  const ACCOUNT_KEY = "cb-account-APIKEY-1234567890";

  it("GET masks accounts[].api_key and settings 2captcha key with no-store", async () => {
    const db = await import("@/lib/db/index.js");
    await db.initDb();
    const id = await db.insertCodeBuddyAccount("mask@example.test", "pw", "/tmp/profile", "google", "", "codebuddy");
    await db.markCodeBuddySuccess(id, ACCOUNT_KEY);

    const { GET } = await import("../../src/app/api/automation/codebuddy/route.js");
    const res = await GET({});
    const text = await res.text();
    expect(text).not.toContain(ACCOUNT_KEY);
    expect(text).not.toContain(SECRETS.codebuddy_2captcha_api_key);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = JSON.parse(text);
    const account = body.accounts.find((a) => a.email === "mask@example.test");
    expect(account).toBeDefined();
    expect(account.api_key).not.toBe(ACCOUNT_KEY);
    expect(account.has_api_key).toBe(true);
    expect(body.settings.codebuddy_2captcha_api_key).toBe("***");
    expect(body.settings.has_codebuddy_2captcha_api_key).toBe(true);
  });

  it("settings action keeps stored 2captcha key when masked and updates on real values", async () => {
    const { POST_handler } = await import("../../src/app/api/automation/codebuddy/route.js");
    const makeRes = () => {
      const out = {};
      return {
        out,
        status(code) { out.status = code; return this; },
        json(obj) { out.body = obj; return new Response(JSON.stringify(obj), { status: out.status || 200 }); },
      };
    };

    const maskedRes = makeRes();
    await POST_handler({ body: { action: "settings", codebuddy_2captcha_api_key: "***" } }, maskedRes);
    expect(maskedRes.out.body.ok).toBe(true);
    let stored = await localDb.getSettings();
    expect(stored.codebuddy_2captcha_api_key).toBe(SECRETS.codebuddy_2captcha_api_key);

    const realRes = makeRes();
    await POST_handler({ body: { action: "settings", codebuddy_2captcha_api_key: "2captcha-NEW" } }, realRes);
    stored = await localDb.getSettings();
    expect(stored.codebuddy_2captcha_api_key).toBe("2captcha-NEW");
    await localDb.updateSettings({ codebuddy_2captcha_api_key: SECRETS.codebuddy_2captcha_api_key });
  });
});
