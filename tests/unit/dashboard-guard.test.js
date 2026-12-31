import { describe, it, expect, vi, beforeEach } from "vitest";

const mocks = vi.hoisted(() => ({
  nextResponse: Symbol("next"),
  jsonResponse: vi.fn((body, init) => ({
    status: init?.status || 200,
    body,
  })),
  getSettings: vi.fn(),
  validateApiKey: vi.fn(),
  getConsistentMachineId: vi.fn(),
  verifyDashboardAuthToken: vi.fn(),
}));

vi.mock("next/server", () => ({
  NextResponse: {
    next: vi.fn(() => mocks.nextResponse),
    json: mocks.jsonResponse,
    redirect: vi.fn((url) => ({ status: 307, url })),
  },
}));

vi.mock("@/lib/localDb", () => ({
  getSettings: mocks.getSettings,
  validateApiKey: mocks.validateApiKey,
}));

vi.mock("@/shared/utils/machineId", () => ({
  getConsistentMachineId: mocks.getConsistentMachineId,
}));

vi.mock("@/lib/auth/dashboardSession", () => ({
  verifyDashboardAuthToken: mocks.verifyDashboardAuthToken,
}));

const { proxy, __test__ } = await import("../../src/dashboardGuard.js");

const PEER_TOKEN = "peer-token-fixture";

function request(pathname, headers = {}) {
  const normalizedHeaders = new Headers(headers);
  return {
    nextUrl: { pathname, searchParams: new URL(`http://localhost${pathname}`).searchParams },
    headers: normalizedHeaders,
    cookies: { get: vi.fn(() => undefined) },
    url: `http://localhost${pathname}`,
  };
}

// A request that actually came through custom-server.js: peer IP stamped from the TCP
// socket and proven by the per-process secret.
function localRequest(pathname, headers = {}) {
  return request(pathname, { "x-9r-peer-token": PEER_TOKEN, "x-9r-real-ip": "127.0.0.1", ...headers });
}

describe("dashboard guard public LLM API access", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NINEROUTER_PEER_TOKEN = PEER_TOKEN;
    mocks.getSettings.mockResolvedValue({ requireLogin: true });
    mocks.validateApiKey.mockResolvedValue(false);
    mocks.getConsistentMachineId.mockResolvedValue("cli-token");
    mocks.verifyDashboardAuthToken.mockResolvedValue(false);
  });

  it("allows loopback public LLM API without API key", async () => {
    const response = await proxy(localRequest("/v1/chat/completions", { host: "localhost:20128" }));

    expect(response).toBe(mocks.nextResponse);
    expect(mocks.validateApiKey).not.toHaveBeenCalled();
  });

  it("rejects remote Host-spoof when real peer IP is non-loopback", async () => {
    const response = await proxy(localRequest("/v1/chat/completions", {
      host: "localhost",
      "x-9r-real-ip": "10.204.111.34",
    }));

    expect(response.status).toBe(401);
    expect(response.body.error).toBe("API key required for remote API access");
  });

  it("allows loopback peer IP regardless of Host", async () => {
    const response = await proxy(localRequest("/v1/chat/completions", {
      host: "localhost:20128",
      "x-9r-real-ip": "127.0.0.1",
    }));

    expect(response).toBe(mocks.nextResponse);
    expect(mocks.validateApiKey).not.toHaveBeenCalled();
  });

  it("rejects remote rewritten public LLM API without API key", async () => {
    const response = await proxy(request("/api/v1/chat/completions", { host: "router.example.com" }));

    expect(response.status).toBe(401);
    expect(response.body.error).toBe("API key required for remote API access");
  });

  it("allows loopback rewritten public LLM API without API key", async () => {
    const response = await proxy(localRequest("/api/v1/chat/completions", { host: "localhost:20128" }));

    expect(response).toBe(mocks.nextResponse);
    expect(mocks.validateApiKey).not.toHaveBeenCalled();
  });

  it("rejects remote beta public LLM API without API key", async () => {
    const response = await proxy(request("/v1beta/models", { host: "router.example.com" }));

    expect(response.status).toBe(401);
    expect(response.body.error).toBe("API key required for remote API access");
  });

  it("rejects remote rewritten beta public LLM API without API key", async () => {
    const response = await proxy(request("/api/v1beta/models", { host: "router.example.com" }));

    expect(response.status).toBe(401);
    expect(response.body.error).toBe("API key required for remote API access");
  });

  it("rejects remote codex rewrite without API key", async () => {
    const response = await proxy(request("/codex/x", { host: "router.example.com" }));

    expect(response.status).toBe(401);
    expect(response.body.error).toBe("API key required for remote API access");
  });

  it("rejects remote /responses rewrite without API key", async () => {
    const response = await proxy(request("/responses", { host: "router.example.com" }));

    expect(response.status).toBe(401);
    expect(response.body.error).toBe("API key required for remote API access");
  });

  it("allows remote /responses rewrite with a valid API key", async () => {
    mocks.validateApiKey.mockResolvedValue(true);

    const response = await proxy(request("/responses", {
      host: "router.example.com",
      authorization: "Bearer sk-valid",
    }));

    expect(response).toBe(mocks.nextResponse);
    expect(mocks.validateApiKey).toHaveBeenCalledWith("sk-valid");
  });

  it("allows remote codex rewrite with valid API key", async () => {
    mocks.validateApiKey.mockResolvedValue(true);

    const response = await proxy(request("/codex/x", {
      host: "router.example.com",
      authorization: "Bearer sk-valid",
    }));

    expect(response).toBe(mocks.nextResponse);
    expect(mocks.validateApiKey).toHaveBeenCalledWith("sk-valid");
  });

  it("allows remote public LLM API with valid bearer API key", async () => {
    mocks.validateApiKey.mockResolvedValue(true);

    const response = await proxy(request("/api/v1/chat/completions", {
      host: "router.example.com",
      authorization: "Bearer sk-valid",
    }));

    expect(response).toBe(mocks.nextResponse);
    expect(mocks.validateApiKey).toHaveBeenCalledWith("sk-valid");
  });

  it("allows remote public LLM API with valid x-api-key", async () => {
    mocks.validateApiKey.mockResolvedValue(true);

    const response = await proxy(request("/v1/web/fetch", {
      host: "router.example.com",
      "x-api-key": "sk-valid",
    }));

    expect(response).toBe(mocks.nextResponse);
    expect(mocks.validateApiKey).toHaveBeenCalledWith("sk-valid");
  });

  it("allows remote rewritten beta public LLM API with valid API key", async () => {
    mocks.validateApiKey.mockResolvedValue(true);

    const response = await proxy(request("/api/v1beta/models", {
      host: "router.example.com",
      "x-api-key": "sk-valid",
    }));

    expect(response).toBe(mocks.nextResponse);
    expect(mocks.validateApiKey).toHaveBeenCalledWith("sk-valid");
  });

  it("allows remote beta public LLM API with valid Google API key header", async () => {
    mocks.validateApiKey.mockResolvedValue(true);

    const response = await proxy(request("/v1beta/models", {
      host: "router.example.com",
      "x-goog-api-key": "sk-valid",
    }));

    expect(response).toBe(mocks.nextResponse);
    expect(mocks.validateApiKey).toHaveBeenCalledWith("sk-valid");
  });

  it("allows remote beta public LLM API with valid Google key query parameter", async () => {
    mocks.validateApiKey.mockResolvedValue(true);

    const response = await proxy(request("/v1beta/models?key=sk-valid", {
      host: "router.example.com",
    }));

    expect(response).toBe(mocks.nextResponse);
    expect(mocks.validateApiKey).toHaveBeenCalledWith("sk-valid");
  });
});

describe("dashboard guard local-only access", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NINEROUTER_PEER_TOKEN = PEER_TOKEN;
    mocks.getSettings.mockResolvedValue({ requireLogin: true });
    mocks.validateApiKey.mockResolvedValue(false);
    mocks.getConsistentMachineId.mockResolvedValue("cli-token");
    mocks.verifyDashboardAuthToken.mockResolvedValue(false);
  });

  it("rejects local-only route from non-loopback host without CLI token", async () => {
    const response = await proxy(request("/api/mcp/filesystem/sse", {
      host: "router.example.com",
    }));

    expect(response.status).toBe(403);
    expect(response.body.error).toBe("Local only: CLI token required");
  });

  it("rejects local-only route on loopback when requireLogin=true and no JWT", async () => {
    const response = await proxy(localRequest("/api/mcp/filesystem/sse", {
      host: "localhost:20128",
      origin: "http://localhost:20128",
    }));

    expect(response.status).toBe(403);
    expect(response.body.error).toBe("Local only: CLI token required");
  });

  it("allows local-only route on loopback when requireLogin=false", async () => {
    mocks.getSettings.mockResolvedValue({ requireLogin: false });

    const response = await proxy(localRequest("/api/cli-tools/antigravity-mitm", {
      host: "localhost:20128",
      origin: "http://localhost:20128",
    }));

    expect(response).toBe(mocks.nextResponse);
  });

  it("rejects local-only route from tunnel host even when requireLogin=false", async () => {
    mocks.getSettings.mockResolvedValue({ requireLogin: false });

    const response = await proxy(request("/api/cli-tools/antigravity-mitm", {
      host: "router.example.com",
    }));

    expect(response.status).toBe(403);
  });

  it("rejects local-only route when Origin is non-loopback (CSRF block)", async () => {
    mocks.getSettings.mockResolvedValue({ requireLogin: false });

    const response = await proxy(localRequest("/api/cli-tools/antigravity-mitm", {
      host: "localhost:20128",
      origin: "http://evil.example.com",
    }));

    expect(response.status).toBe(403);
  });

  it("allows local-only route with valid CLI token", async () => {
    const response = await proxy(request("/api/mcp/filesystem/sse", {
      host: "router.example.com",
      "x-9r-cli-token": "cli-token",
    }));

    expect(response).toBe(mocks.nextResponse);
  });

  it("rejects reset-password from loopback when requireLogin=false and no JWT", async () => {
    mocks.getSettings.mockResolvedValue({ requireLogin: false });
    const response = await proxy(localRequest("/api/auth/reset-password", {
      host: "localhost:20128",
      origin: "http://localhost:20128",
    }));

    expect(response.status).toBe(403);
    expect(response.body.error).toBe("Local only: CLI token required");
  });

  it("allows reset-password from loopback with a valid dashboard JWT", async () => {
    mocks.getSettings.mockResolvedValue({ requireLogin: false });
    mocks.verifyDashboardAuthToken.mockResolvedValue(true);
    const req = localRequest("/api/auth/reset-password", {
      host: "localhost:20128",
      origin: "http://localhost:20128",
    });
    req.cookies.get = vi.fn(() => ({ value: "session-jwt" }));

    const response = await proxy(req);
    expect(response).toBe(mocks.nextResponse);
  });
});

describe("host-secret auto-import routes are local-only", () => {
  const autoImportPaths = [
    "/api/oauth/cursor/auto-import",
    "/api/oauth/kiro/auto-import",
    "/api/oauth/commandcode/auto-import",
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NINEROUTER_PEER_TOKEN = PEER_TOKEN;
    mocks.getSettings.mockResolvedValue({ requireLogin: true });
    mocks.validateApiKey.mockResolvedValue(false);
    mocks.getConsistentMachineId.mockResolvedValue("cli-token");
    mocks.verifyDashboardAuthToken.mockResolvedValue(false);
  });

  it.each(autoImportPaths)("rejects %s from remote host with no credentials when requireLogin=false", async (pathname) => {
    mocks.getSettings.mockResolvedValue({ requireLogin: false });
    const response = await proxy(request(pathname, { host: "router.example.com" }));

    expect(response.status).toBe(403);
    expect(response.body.error).toBe("Local only: CLI token required");
  });

  it.each(autoImportPaths)("rejects %s from remote host even with a valid JWT", async (pathname) => {
    mocks.verifyDashboardAuthToken.mockResolvedValue(true);
    const req = request(pathname, { host: "router.example.com" });
    req.cookies.get = vi.fn(() => ({ value: "session-jwt" }));
    const response = await proxy(req);

    expect(response.status).toBe(403);
    expect(response.body.error).toBe("Local only: CLI token required");
  });

  it("allows commandcode auto-import on loopback with a valid JWT", async () => {
    mocks.getSettings.mockResolvedValue({ requireLogin: false });
    mocks.verifyDashboardAuthToken.mockResolvedValue(true);
    const req = localRequest("/api/oauth/commandcode/auto-import", {
      host: "localhost:20128",
      origin: "http://localhost:20128",
    });
    req.cookies.get = vi.fn(() => ({ value: "session-jwt" }));
    const response = await proxy(req);

    expect(response).toBe(mocks.nextResponse);
  });
});

describe("Command Code sign-in routes and guards", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NINEROUTER_PEER_TOKEN = PEER_TOKEN;
    mocks.getSettings.mockResolvedValue({ requireLogin: true });
    mocks.validateApiKey.mockResolvedValue(false);
    mocks.getConsistentMachineId.mockResolvedValue("cli-token");
    mocks.verifyDashboardAuthToken.mockResolvedValue(false);
  });

  it.each([
    "/api/oauth/commandcode/callback",
    "/api/oauth/commandcode/relay.mjs",
  ])("allows the public sign-in route %s without a dashboard session", async (pathname) => {
    const response = await proxy(request(pathname, { host: "router.example.com" }));
    expect(response).toBe(mocks.nextResponse);
  });

  it.each([
    "/api/oauth/commandcode/login",
    "/api/oauth/commandcode/poll",
    "/api/oauth/commandcode/token",
    "/api/oauth/commandcode/device-code",
  ])("requires dashboard auth for %s when login is required", async (pathname) => {
    const response = await proxy(request(pathname, { host: "router.example.com" }));
    expect(response.status).toBe(401);
  });

  it("allows protected sign-in routes on loopback with a valid JWT", async () => {
    mocks.verifyDashboardAuthToken.mockResolvedValue(true);
    const req = localRequest("/api/oauth/commandcode/login", {
      host: "localhost:20128",
      origin: "http://localhost:20128",
    });
    req.cookies.get = vi.fn(() => ({ value: "session-jwt" }));
    const response = await proxy(req);
    expect(response).toBe(mocks.nextResponse);
  });

  it("keeps Command Code auto-import local-only after adding public sign-in routes", async () => {
    mocks.getSettings.mockResolvedValue({ requireLogin: false });
    const response = await proxy(request("/api/oauth/commandcode/auto-import", {
      host: "router.example.com",
    }));
    expect(response.status).toBe(403);
    expect(response.body.error).toBe("Local only: CLI token required");
  });
});

describe("OpenCode sign-in routes stay protected under /api/oauth", () => {
  const openCodePaths = [
    "/api/oauth/opencode/device",
    "/api/oauth/opencode/device-code",
    "/api/oauth/opencode/poll",
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NINEROUTER_PEER_TOKEN = PEER_TOKEN;
    mocks.getSettings.mockResolvedValue({ requireLogin: true });
    mocks.validateApiKey.mockResolvedValue(false);
    mocks.getConsistentMachineId.mockResolvedValue("cli-token");
    mocks.verifyDashboardAuthToken.mockResolvedValue(false);
  });

  it.each(openCodePaths)("requires dashboard auth for %s when login is required", async (pathname) => {
    const response = await proxy(request(pathname, { host: "router.example.com" }));
    expect(response.status).toBe(401);
  });

  it.each(openCodePaths)("allows %s with a valid dashboard session", async (pathname) => {
    mocks.verifyDashboardAuthToken.mockResolvedValue(true);
    const req = request(pathname, { host: "router.example.com" });
    req.cookies.get = vi.fn(() => ({ value: "session-jwt" }));
    const response = await proxy(req);
    expect(response).toBe(mocks.nextResponse);
  });

  it("falls through when requireLogin is disabled, like other /api/oauth routes", async () => {
    mocks.getSettings.mockResolvedValue({ requireLogin: false });
    const response = await proxy(request("/api/oauth/opencode/poll", { host: "router.example.com" }));
    expect(response).toBe(mocks.nextResponse);
  });
});

describe("API key regenerate route stays protected", () => {
  const pathname = "/api/keys/key-123/regenerate";

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NINEROUTER_PEER_TOKEN = PEER_TOKEN;
    mocks.getSettings.mockResolvedValue({ requireLogin: true });
    mocks.validateApiKey.mockResolvedValue(false);
    mocks.getConsistentMachineId.mockResolvedValue("cli-token");
    mocks.verifyDashboardAuthToken.mockResolvedValue(false);
  });

  it("rejects unauthenticated requests when login is required", async () => {
    const response = await proxy(request(pathname, { host: "router.example.com" }));
    expect(response.status).toBe(401);
  });

  it("allows the regenerate route with a valid dashboard session", async () => {
    mocks.verifyDashboardAuthToken.mockResolvedValue(true);
    const req = request(pathname, { host: "router.example.com" });
    req.cookies.get = vi.fn(() => ({ value: "session-jwt" }));
    const response = await proxy(req);
    expect(response).toBe(mocks.nextResponse);
  });

  it("allows the regenerate route with a valid CLI token", async () => {
    const response = await proxy(request(pathname, {
      host: "router.example.com",
      "x-9r-cli-token": "cli-token",
    }));
    expect(response).toBe(mocks.nextResponse);
  });

  it("falls through to the route's strict auth when requireLogin is disabled", async () => {
    mocks.getSettings.mockResolvedValue({ requireLogin: false });
    const response = await proxy(request(pathname, { host: "router.example.com" }));
    expect(response).toBe(mocks.nextResponse);
  });
});

describe("dashboard playground is always authenticated (V2)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NINEROUTER_PEER_TOKEN = PEER_TOKEN;
    mocks.validateApiKey.mockResolvedValue(false);
    mocks.getConsistentMachineId.mockResolvedValue("cli-token");
    mocks.verifyDashboardAuthToken.mockResolvedValue(false);
  });

  it("rejects remote playground request even when requireLogin is disabled", async () => {
    // The dangerous config: login disabled. The playground route must still
    // demand a real session/CLI token, or the instance is free inference.
    mocks.getSettings.mockResolvedValue({ requireLogin: false });
    const response = await proxy(request("/api/dashboard/chat/completions", {
      host: "router.example.com",
    }));
    expect(response.status).toBe(401);
  });

  it("allows playground request with a valid dashboard token", async () => {
    mocks.getSettings.mockResolvedValue({ requireLogin: false });
    mocks.verifyDashboardAuthToken.mockResolvedValue(true);
    const req = request("/api/dashboard/chat/completions", { host: "router.example.com" });
    req.cookies.get = vi.fn(() => ({ value: "session-jwt" }));
    const response = await proxy(req);
    expect(response).toBe(mocks.nextResponse);
  });

  it("allows playground request with a valid CLI token", async () => {
    mocks.getSettings.mockResolvedValue({ requireLogin: false });
    const response = await proxy(request("/api/dashboard/chat/completions", {
      host: "router.example.com",
      "x-9r-cli-token": "cli-token",
    }));
    expect(response).toBe(mocks.nextResponse);
  });
});

describe("model/provider inference test routes are always authenticated (M3)", () => {
  const testPaths = [
    "/api/models/test",
    "/api/providers/test-batch",
    "/api/providers/conn-1/test",
    "/api/providers/conn-1/test-models",
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NINEROUTER_PEER_TOKEN = PEER_TOKEN;
    mocks.getSettings.mockResolvedValue({ requireLogin: true });
    mocks.validateApiKey.mockResolvedValue(false);
    mocks.getConsistentMachineId.mockResolvedValue("cli-token");
    mocks.verifyDashboardAuthToken.mockResolvedValue(false);
  });

  it.each(testPaths)("rejects remote %s without credentials even when requireLogin=false", async (pathname) => {
    mocks.getSettings.mockResolvedValue({ requireLogin: false });
    const response = await proxy(request(pathname, { host: "router.example.com" }));
    expect(response.status).toBe(401);
  });

  it.each(testPaths)("rejects loopback %s without a session/CLI token even when requireLogin=false", async (pathname) => {
    mocks.getSettings.mockResolvedValue({ requireLogin: false });
    const response = await proxy(localRequest(pathname, { host: "localhost:20128" }));
    expect(response.status).toBe(401);
  });

  it.each(testPaths)("does not admit %s on a remote API key alone", async (pathname) => {
    mocks.getSettings.mockResolvedValue({ requireLogin: false });
    mocks.validateApiKey.mockResolvedValue(true);
    const response = await proxy(request(pathname, {
      host: "router.example.com",
      authorization: "Bearer sk-valid",
    }));
    expect(response.status).toBe(401);
    expect(mocks.validateApiKey).not.toHaveBeenCalled();
  });

  it.each(testPaths)("allows %s with a valid dashboard session", async (pathname) => {
    mocks.getSettings.mockResolvedValue({ requireLogin: false });
    mocks.verifyDashboardAuthToken.mockResolvedValue(true);
    const req = request(pathname, { host: "router.example.com" });
    req.cookies.get = vi.fn(() => ({ value: "session-jwt" }));
    const response = await proxy(req);
    expect(response).toBe(mocks.nextResponse);
  });

  it.each(testPaths)("allows %s with a valid CLI token", async (pathname) => {
    mocks.getSettings.mockResolvedValue({ requireLogin: false });
    const response = await proxy(request(pathname, {
      host: "router.example.com",
      "x-9r-cli-token": "cli-token",
    }));
    expect(response).toBe(mocks.nextResponse);
  });

  it("matches only exact provider test route segments", () => {
    expect(__test__.isAlwaysProtected("/api/providers/test-batch")).toBe(true);
    expect(__test__.isAlwaysProtected("/api/providers/conn-1/test")).toBe(true);
    expect(__test__.isAlwaysProtected("/api/providers/conn-1/test-models")).toBe(true);
    expect(__test__.isAlwaysProtected("/api/providers/conn-1/testimonials")).toBe(false);
    expect(__test__.isAlwaysProtected("/api/providers/conn-1/test/extra")).toBe(false);
  });
});

describe("spawn-capable routes are local-only (BH-APP-02)", () => {
  const spawnPaths = [
    "/api/headroom/restart",
    "/api/headroom/extras",
    "/api/pxpipe/install",
    "/api/pxpipe/start",
    "/api/pxpipe/restart",
    "/api/automation/codebuddy/test-proxy",
    "/api/automation/codebuddy/1",
    "/api/automation/codebuddy",
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NINEROUTER_PEER_TOKEN = PEER_TOKEN;
    mocks.getSettings.mockResolvedValue({ requireLogin: true });
    mocks.validateApiKey.mockResolvedValue(false);
    mocks.getConsistentMachineId.mockResolvedValue("cli-token");
    mocks.verifyDashboardAuthToken.mockResolvedValue(false);
  });

  it.each(spawnPaths)("blocks remote %s with 403 even when requireLogin=false", async (pathname) => {
    mocks.getSettings.mockResolvedValue({ requireLogin: false });
    const response = await proxy(request(pathname, { host: "router.example.com" }));
    expect(response.status).toBe(403);
    expect(response.body.error).toBe("Local only: CLI token required");
  });

  it.each(spawnPaths)("blocks remote %s even with a valid dashboard JWT", async (pathname) => {
    mocks.getSettings.mockResolvedValue({ requireLogin: false });
    mocks.verifyDashboardAuthToken.mockResolvedValue(true);
    const req = request(pathname, { host: "router.example.com" });
    req.cookies.get = vi.fn(() => ({ value: "session-jwt" }));
    const response = await proxy(req);
    expect(response.status).toBe(403);
  });

  it("keeps loopback access working when requireLogin=false", async () => {
    mocks.getSettings.mockResolvedValue({ requireLogin: false });
    for (const pathname of ["/api/pxpipe/start", "/api/headroom/extras", "/api/automation/codebuddy/test-proxy"]) {
      const response = await proxy(localRequest(pathname, {
        host: "localhost:20128",
        origin: "http://localhost:20128",
      }));
      expect(response, pathname).toBe(mocks.nextResponse);
    }
  });

  it("still allows CLI token from a remote host", async () => {
    const response = await proxy(request("/api/automation/codebuddy/1", {
      host: "router.example.com",
      "x-9r-cli-token": "cli-token",
    }));
    expect(response).toBe(mocks.nextResponse);
  });
});

describe("signed ammail webhook is public at the dashboard guard (BH-APP-09)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NINEROUTER_PEER_TOKEN = PEER_TOKEN;
    mocks.getSettings.mockResolvedValue({ requireLogin: true, ammail_webhook_secret: "whsec" });
    mocks.validateApiKey.mockResolvedValue(false);
    mocks.getConsistentMachineId.mockResolvedValue("cli-token");
    mocks.verifyDashboardAuthToken.mockResolvedValue(false);
  });

  it("lets an external signed webhook POST reach the route even when login is required", async () => {
    const req = request("/api/automation/ammail/webhook", {
      host: "router.example.com",
      "x-tempmail-signature": "sha256=deadbeef",
    });
    const response = await proxy(req);
    expect(response).toBe(mocks.nextResponse);
  });

  it("keeps sibling ammail management routes authenticated", async () => {
    const response = await proxy(request("/api/automation/ammail", { host: "router.example.com" }));
    expect(response.status).toBe(401);
  });
});

describe("dashboard guard helpers", () => {
  it("extracts bearer API keys before x-api-key", () => {
    const apiRequest = request("/v1/chat/completions", {
      authorization: "Bearer bearer-key",
      "x-api-key": "header-key",
    });

    expect(__test__.extractApiKey(apiRequest)).toBe("bearer-key");
  });

  it("extracts Google API keys after x-api-key", () => {
    const apiRequest = request("/v1beta/models?key=query-key", {
      "x-api-key": "header-key",
      "x-goog-api-key": "google-key",
    });

    expect(__test__.extractApiKey(apiRequest)).toBe("header-key");
  });
});
