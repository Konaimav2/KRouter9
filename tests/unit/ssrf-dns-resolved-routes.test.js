// Regression coverage for BH-APP-03: routes that fetch user-supplied URLs must
// reject hostnames resolving to loopback/private ranges (DNS-based SSRF) and
// validate redirect hops, while local callers keep self-hosted access.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const { lookupMock } = vi.hoisted(() => ({ lookupMock: vi.fn() }));

vi.mock("node:dns", () => ({
  default: { promises: { lookup: lookupMock } },
  promises: { lookup: lookupMock },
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

const validateRoute = await import("../../src/app/api/provider-nodes/validate/route.js");
const coworkRoute = await import("../../src/app/api/cli-tools/cowork-mcp-tools/route.js");

const origPeerToken = process.env.NINEROUTER_PEER_TOKEN;

function postJson(path, body, headers = {}) {
  return new Request(`http://gateway.example.com${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", host: "gateway.example.com", ...headers },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  lookupMock.mockReset();
  lookupMock.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

afterAll(() => {
  if (origPeerToken === undefined) delete process.env.NINEROUTER_PEER_TOKEN;
  else process.env.NINEROUTER_PEER_TOKEN = origPeerToken;
});

describe("BH-APP-03: DNS-resolved loopback blocked on remote routes", () => {
  it("rejects provider-nodes/validate when hostname resolves to 127.0.0.1 without fetching", async () => {
    lookupMock.mockResolvedValue([{ address: "127.0.0.1", family: 4 }]);
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    const res = await validateRoute.POST(postJson("/api/provider-nodes/validate", {
      baseUrl: "http://rebind.example.test:12345",
      apiKey: "probe-key",
      type: "custom-embedding",
      modelId: "m1",
    }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "URL not allowed" });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("rejects cowork-mcp-tools when hostname resolves to 127.0.0.1 without fetching", async () => {
    lookupMock.mockResolvedValue([{ address: "127.0.0.1", family: 4 }]);
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    const res = await coworkRoute.POST(postJson("/api/cli-tools/cowork-mcp-tools", {
      url: "http://rebind.example.test:12345/mcp",
    }));
    await res.text();
    expect(res.status).toBe(400);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("blocks a redirect from a public host to loopback on provider-nodes/validate", async () => {
    const fetchSpy = vi.fn(async () => new Response(null, {
      status: 302,
      headers: { location: "http://127.0.0.1:9000/secret" },
    }));
    vi.stubGlobal("fetch", fetchSpy);

    const res = await validateRoute.POST(postJson("/api/provider-nodes/validate", {
      baseUrl: "https://public.example.test",
      apiKey: "probe-key",
      type: "openai",
    }));
    expect(res.status).toBe(400);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(await res.json()).toEqual({ valid: false, error: "URL not allowed" });
  });

  it("blocks a redirect from a public host to loopback on cowork-mcp-tools", async () => {
    const fetchSpy = vi.fn(async () => new Response(null, {
      status: 302,
      headers: { location: "http://127.0.0.1:9000/mcp" },
    }));
    vi.stubGlobal("fetch", fetchSpy);

    const res = await coworkRoute.POST(postJson("/api/cli-tools/cowork-mcp-tools", {
      url: "https://public.example.test/mcp",
    }));
    expect(res.status).toBe(400);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(await res.json()).toEqual({ error: "URL not allowed", tools: [] });
  });

  it("does not expose upstream error body excerpts to remote validation callers", async () => {
    const fetchSpy = vi.fn(async () => new Response("INTERNAL STACK TRACE SECRET", {
      status: 500,
      headers: { "content-type": "text/plain" },
    }));
    vi.stubGlobal("fetch", fetchSpy);

    const res = await validateRoute.POST(postJson("/api/provider-nodes/validate", {
      baseUrl: "https://public.example.test",
      apiKey: "probe-key",
      type: "custom-embedding",
      modelId: "m1",
    }));
    const text = await res.text();
    expect(res.status).toBe(200);
    expect(text).not.toContain("INTERNAL STACK TRACE SECRET");
  });
});

describe("BH-APP-03: local callers keep self-hosted access", () => {
  beforeAll(() => {
    process.env.NINEROUTER_PEER_TOKEN = "peer-token-fixture";
  });

  it("allows loopback provider URL from a trusted local caller", async () => {
    const fetchSpy = vi.fn(async () => new Response(JSON.stringify({ data: [] }), {
      status: 200,
      headers: { "content-type": "application/json" },
    }));
    vi.stubGlobal("fetch", fetchSpy);

    const req = new Request("http://localhost:20128/api/provider-nodes/validate", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        host: "localhost:20128",
        "x-9r-peer-token": "peer-token-fixture",
        "x-9r-real-ip": "127.0.0.1",
      },
      body: JSON.stringify({
        baseUrl: "http://127.0.0.1:11434/v1",
        apiKey: "local-key",
        type: "openai",
      }),
    });
    const res = await validateRoute.POST(req);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ valid: true });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});
