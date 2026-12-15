// Regression coverage for BH-APP-09: published ammail webhook must reject an
// unconfigured (empty) secret, verify HMAC over the raw request bytes, and
// invalidate signatures computed over reserialized JSON.
import crypto from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSettings: vi.fn(),
  insertAmmailOtp: vi.fn(),
  getAmmailClientFromSettings: vi.fn(),
  extractOtp: vi.fn(),
}));

vi.mock("@/lib/localDb.js", () => ({ getSettings: mocks.getSettings }));
vi.mock("@/lib/db/index.js", () => ({ insertAmmailOtp: mocks.insertAmmailOtp }));
vi.mock("@/lib/automation/ammailClient.js", () => ({
  getAmmailClientFromSettings: mocks.getAmmailClientFromSettings,
  extractOtp: mocks.extractOtp,
}));

const route = await import("../../src/app/api/automation/ammail/webhook/route.js");

const SECRET = "whsec-test-fixture";
const RAW_BODY = '{\n  "event": "webhook.test",\n  "data": { "inbox": { "address": "otp@example.test", "alias": "otp" } }\n}';

function sign(body, secret = SECRET) {
  return "sha256=" + crypto.createHmac("sha256", secret).update(body).digest("hex");
}

function postRaw(body, signature, extraHeaders = {}) {
  return new Request("http://gateway.example.com/api/automation/ammail/webhook", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(signature !== undefined ? { "x-tempmail-signature": signature } : {}),
      ...extraHeaders,
    },
    body,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getSettings.mockResolvedValue({ ammail_webhook_secret: SECRET });
  mocks.insertAmmailOtp.mockResolvedValue(undefined);
  mocks.getAmmailClientFromSettings.mockResolvedValue({ configured: false });
});

describe("BH-APP-09: ammail webhook secret + raw-body HMAC", () => {
  it("rejects when no secret is configured, even with a valid-looking signature", async () => {
    mocks.getSettings.mockResolvedValue({ ammail_webhook_secret: "" });
    const res = await route.POST(postRaw(RAW_BODY, sign(RAW_BODY)));
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ ok: false, error: "webhook_not_configured" });
    expect(mocks.insertAmmailOtp).not.toHaveBeenCalled();
  });

  it("rejects when the configured secret is whitespace only", async () => {
    mocks.getSettings.mockResolvedValue({ ammail_webhook_secret: "   " });
    const res = await route.POST(postRaw(RAW_BODY, sign(RAW_BODY, "   ")));
    expect(res.status).toBe(401);
  });

  it("rejects a missing or invalid signature", async () => {
    const missing = await route.POST(postRaw(RAW_BODY, "sha256=deadbeef"));
    expect(missing.status).toBe(401);
    expect(await missing.json()).toMatchObject({ ok: false, error: "invalid_signature" });

    const none = await route.POST(postRaw(RAW_BODY, undefined));
    expect(none.status).toBe(401);
    expect(mocks.insertAmmailOtp).not.toHaveBeenCalled();
  });

  it("accepts a signature computed over the exact raw body (with whitespace)", async () => {
    const res = await route.POST(postRaw(RAW_BODY, sign(RAW_BODY)));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, stored: "test" });
    expect(mocks.insertAmmailOtp).toHaveBeenCalledTimes(1);
    expect(mocks.insertAmmailOtp.mock.calls[0][0].address).toBe("otp@example.test");
  });

  it("rejects a signature computed over reserialized JSON of the same payload", async () => {
    const reserialized = JSON.stringify(JSON.parse(RAW_BODY));
    expect(reserialized).not.toBe(RAW_BODY);
    const res = await route.POST(postRaw(RAW_BODY, sign(reserialized)));
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ ok: false, error: "invalid_signature" });
    expect(mocks.insertAmmailOtp).not.toHaveBeenCalled();
  });
});
