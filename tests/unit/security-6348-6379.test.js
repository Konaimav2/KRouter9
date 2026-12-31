import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";

const TEST_CLI_TOKEN = "real-cli-token-fixture-0123456789abcdef";
const TEST_PEER_TOKEN = "peer-token-fixture-6348-6379";

const mocks = vi.hoisted(() => {
  process.env.JWT_SECRET = "test-jwt-secret-for-6348-6379-only-not-published";
  return {
    getSettings: vi.fn(),
    updateSettings: vi.fn(),
    validateApiKey: vi.fn(),
    applyOutboundProxyEnv: vi.fn(),
    resetComboRotation: vi.fn(),
    getApiKeys: vi.fn(),
    createApiKey: vi.fn(),
    getConsistentMachineId: vi.fn(),
  };
});

vi.mock("next/server", () => ({
  NextResponse: {
    next: vi.fn(() => ({ ok: true })),
    json: vi.fn((body, init = {}) => ({
      status: init.status ?? 200,
      headers: init.headers ?? {},
      body,
    })),
    redirect: vi.fn((url) => ({ status: 307, url })),
  },
}));

vi.mock("@/lib/dataDir", () => ({
  DATA_DIR: "/tmp/kr9-security-6348-6379-unused",
}));

vi.mock("@/lib/localDb", () => ({
  getSettings: mocks.getSettings,
  updateSettings: mocks.updateSettings,
  validateApiKey: mocks.validateApiKey,
  getApiKeys: mocks.getApiKeys,
  createApiKey: mocks.createApiKey,
  sanitizeApiKeyRow: (value) => value,
}));

vi.mock("@/shared/utils/machineId", () => ({
  getConsistentMachineId: mocks.getConsistentMachineId,
}));

vi.mock("@/lib/network/outboundProxy", () => ({
  applyOutboundProxyEnv: mocks.applyOutboundProxyEnv,
}));

vi.mock("open-sse/services/combo.js", () => ({
  resetComboRotation: mocks.resetComboRotation,
}));

const { createDashboardAuthToken, hasValidCliToken } = await import(
  "@/lib/auth/dashboardSession"
);
const settingsRoute = await import("@/app/api/settings/route.js");
const keysRoute = await import("@/app/api/keys/route.js");
const resetPasswordRoute = await import("@/app/api/auth/reset-password/route.js");

function makeRequest(headers = {}, body = undefined, cookieValue = undefined) {
  const h = new Headers(headers);
  const jsonSpy = vi.fn(async () => body);
  return {
    headers: h,
    cookies: {
      get: vi.fn((name) => (name === "auth_token" && cookieValue ? { value: cookieValue } : undefined)),
    },
    json: jsonSpy,
  };
}

function localHeaders(extra = {}) {
  return {
    "x-9r-peer-token": TEST_PEER_TOKEN,
    "x-9r-real-ip": "127.0.0.1",
    host: "localhost:20128",
    origin: "http://localhost:20128",
    ...extra,
  };
}

let validSessionToken;

beforeAll(async () => {
  validSessionToken = await createDashboardAuthToken({ role: "admin" });
});

beforeEach(() => {
  vi.clearAllMocks();
  process.env.NINEROUTER_PEER_TOKEN = TEST_PEER_TOKEN;
  mocks.getSettings.mockResolvedValue({ requireLogin: true, password: null });
  mocks.updateSettings.mockResolvedValue({});
  mocks.getApiKeys.mockResolvedValue([]);
  mocks.getConsistentMachineId.mockImplementation(async (salt) =>
    salt === "9r-cli-auth" ? TEST_CLI_TOKEN : "other-salt-token"
  );
});

describe("hasValidCliToken constant-time validation (#6379)", () => {
  it("accepts only the exact CLI token and rejects mismatches without throwing", async () => {
    expect(await hasValidCliToken(makeRequest({ "x-9r-cli-token": TEST_CLI_TOKEN }))).toBe(true);
    expect(await hasValidCliToken(makeRequest({ "x-9r-cli-token": "1" }))).toBe(false);
    expect(await hasValidCliToken(makeRequest({ "x-9r-cli-token": `${TEST_CLI_TOKEN}-extra` }))).toBe(false);
    // Same JS string length as TEST_CLI_TOKEN but different UTF-8 byte length.
    const multiByte = "é".repeat(TEST_CLI_TOKEN.length);
    expect(await hasValidCliToken(makeRequest({ "x-9r-cli-token": multiByte }))).toBe(false);
    expect(await hasValidCliToken(makeRequest({}))).toBe(false);
  });
});

describe("/api/auth/reset-password POST (#6379)", () => {
  it("rejects remote callers even with a valid dashboard session cookie", async () => {
    const res = await resetPasswordRoute.POST(
      makeRequest({
        "x-9r-peer-token": TEST_PEER_TOKEN,
        "x-9r-real-ip": "203.0.113.5",
      }, {}, validSessionToken)
    );
    expect(res.status).toBe(403);
    expect(mocks.updateSettings).not.toHaveBeenCalled();
  });

  it("rejects loopback requests when requireLogin=false and no real JWT is present", async () => {
    mocks.getSettings.mockResolvedValue({ requireLogin: false, password: null });
    const res = await resetPasswordRoute.POST(makeRequest(localHeaders()));
    expect(res.status).toBe(403);
    expect(mocks.updateSettings).not.toHaveBeenCalled();

    const proxied = await resetPasswordRoute.POST(
      makeRequest(localHeaders({ "x-9r-via-proxy": "1" }), {}, validSessionToken)
    );
    expect(proxied.status).toBe(403);
    expect(mocks.updateSettings).not.toHaveBeenCalled();
  });

  it("allows a valid CLI token or a local request carrying a valid dashboard JWT", async () => {
    mocks.getSettings.mockResolvedValue({ requireLogin: false, password: null });

    const cli = await resetPasswordRoute.POST(
      makeRequest({ "x-9r-cli-token": TEST_CLI_TOKEN })
    );
    expect(cli.status).toBe(200);

    const local = await resetPasswordRoute.POST(
      makeRequest(localHeaders(), {}, validSessionToken)
    );
    expect(local.status).toBe(200);
    expect(mocks.updateSettings).toHaveBeenCalledWith({ password: null });
  });
});

describe("/api/settings route-level auth (#6348)", () => {
  it("rejects unauthenticated GET/PATCH when requireLogin=true with no-store", async () => {
    const getRes = await settingsRoute.GET(makeRequest());
    expect(getRes.status).toBe(401);
    expect(getRes.headers["Cache-Control"]).toBe("no-store");

    const patchRes = await settingsRoute.PATCH(makeRequest({}, { theme: "dark" }));
    expect(patchRes.status).toBe(401);
    expect(patchRes.headers["Cache-Control"]).toBe("no-store");
    expect(mocks.updateSettings).not.toHaveBeenCalled();
  });

  it("allows valid session cookie, valid CLI token, and requireLogin=false", async () => {
    const cookieGet = await settingsRoute.GET(
      makeRequest({ cookie: `auth_token=${encodeURIComponent(validSessionToken)}` })
    );
    expect(cookieGet.status).toBe(200);

    const cliGet = await settingsRoute.GET(
      makeRequest({ "x-9r-cli-token": TEST_CLI_TOKEN })
    );
    expect(cliGet.status).toBe(200);

    const cliPatch = await settingsRoute.PATCH(
      makeRequest({ "x-9r-cli-token": TEST_CLI_TOKEN }, { theme: "dark" })
    );
    expect(cliPatch.status).toBe(200);

    mocks.getSettings.mockResolvedValue({ requireLogin: false, password: null });
    const openGet = await settingsRoute.GET(makeRequest());
    expect(openGet.status).toBe(200);
  });
});

describe("/api/keys GET route-level auth (#6348)", () => {
  it("rejects unauthenticated and forged-token reads with no-store", async () => {
    const getRes = await keysRoute.GET(makeRequest());
    expect(getRes.status).toBe(401);
    expect(getRes.headers["Cache-Control"]).toBe("no-store");
    expect(mocks.getApiKeys).not.toHaveBeenCalled();

    const fakeCli = await keysRoute.GET(makeRequest({ "x-9r-cli-token": "fake" }));
    expect(fakeCli.status).toBe(401);
    expect(mocks.getApiKeys).not.toHaveBeenCalled();
  });

  it("allows valid session cookie, valid CLI token, and requireLogin=false", async () => {
    const cookieGet = await keysRoute.GET(
      makeRequest({ cookie: `auth_token=${encodeURIComponent(validSessionToken)}` })
    );
    expect(cookieGet.status).toBe(200);

    const cliGet = await keysRoute.GET(makeRequest({ "x-9r-cli-token": TEST_CLI_TOKEN }));
    expect(cliGet.status).toBe(200);

    mocks.getSettings.mockResolvedValue({ requireLogin: false, password: null });
    const openGet = await keysRoute.GET(makeRequest());
    expect(openGet.status).toBe(200);
  });
});
