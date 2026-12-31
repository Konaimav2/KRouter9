// m5: the runtime custom-header sanitizer and the provider-overrides API
// route must share one reserved set so legacy rows, provider settings, and
// API payloads cannot set auth/host/hop-by-hop headers.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { applyCustomHeaders, applyProviderOverrides, RESERVED_CUSTOM_HEADERS } from "../../open-sse/utils/customHeaders.js";

const settingsState = vi.hoisted(() => ({ providerOverrides: {} }));
vi.mock("@/lib/localDb", () => ({
  getSettings: vi.fn(async () => ({ providerOverrides: { ...settingsState.providerOverrides } })),
  updateSettings: vi.fn(async (patch) => {
    Object.assign(settingsState, patch);
    return settingsState;
  }),
}));

const overridesRoute = await import("../../src/app/api/providers/[id]/overrides/route.js");

const RESERVED = [
  "authorization",
  "proxy-authorization",
  "cookie",
  "set-cookie",
  "host",
  "content-length",
  "content-type",
  "connection",
  "transfer-encoding",
  "upgrade",
  "x-api-key",
  "api-key",
  "x-goog-api-key",
];

beforeEach(() => {
  settingsState.providerOverrides = {};
});

describe("custom header reserved-set parity (m5)", () => {
  it("shared set contains every reserved header required by the audit", () => {
    for (const name of RESERVED) {
      expect(RESERVED_CUSTOM_HEADERS.has(name)).toBe(true);
    }
  });

  it("runtime sanitizer drops every reserved header (customHeaders + providerOverrides)", () => {
    const input = Object.fromEntries(RESERVED.map((name) => [name, "evil"]));
    input["x-ok"] = "1";
    const applied = applyCustomHeaders({}, input);
    expect(applied["x-ok"]).toBe("1");
    for (const name of RESERVED) {
      expect(applied[name]).toBeUndefined();
    }

    const overridden = applyProviderOverrides({}, { headers: input });
    expect(overridden["x-ok"]).toBe("1");
    for (const name of RESERVED) {
      expect(overridden[name]).toBeUndefined();
    }
  });

  it("overrides API rejects every reserved header with 400 and stores nothing", async () => {
    for (const name of RESERVED) {
      const res = await overridesRoute.PUT(
        { json: async () => ({ headers: { [name]: "sk-override" } }) },
        { params: Promise.resolve({ id: "openai" }) }
      );
      expect(res.status).toBe(400);
      const body = await res.json();
      expect(body.error).toMatch(/cannot be overridden/i);
    }
    expect(settingsState.providerOverrides).toEqual({});
  });
});
