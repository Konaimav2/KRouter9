// B5: providerOverrides must be validated at the API boundary and applied on
// every executor path (base, zed, cursor, …) without touching auth headers.
import { describe, it, expect, vi, beforeEach } from "vitest";

const fetchMock = vi.hoisted(() => vi.fn());
vi.mock("../../open-sse/utils/proxyFetch.js", () => ({
  proxyAwareFetch: (...args) => fetchMock(...args),
}));

const zedState = vi.hoisted(() => ({ zedLlmFetch: vi.fn() }));
vi.mock("../../open-sse/shared/zedAuth.js", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    resolveZedModels: vi.fn(async () => ({ rawById: new Map() })),
    zedLlmFetch: (...args) => zedState.zedLlmFetch(...args),
  };
});

const settingsState = vi.hoisted(() => ({ providerOverrides: {} }));
vi.mock("@/lib/localDb", () => ({
  getSettings: vi.fn(async () => ({ providerOverrides: { ...settingsState.providerOverrides } })),
  updateSettings: vi.fn(async (patch) => {
    Object.assign(settingsState, patch);
    return settingsState;
  }),
}));

const { BaseExecutor } = await import("../../open-sse/executors/base.js");
const { default: ZedExecutor } = await import("../../open-sse/executors/zed.js");
const { CursorExecutor } = await import("../../open-sse/executors/cursor.js");
const overridesRoute = await import("../../src/app/api/providers/[id]/overrides/route.js");

function response(status = 200) {
  return { status, headers: { get: () => "" } };
}

beforeEach(() => {
  fetchMock.mockReset();
  zedState.zedLlmFetch.mockReset();
  settingsState.providerOverrides = {};
});

describe("provider overrides route validation", () => {
  async function put(id, headers) {
    return overridesRoute.PUT(
      { json: async () => ({ headers }) },
      { params: Promise.resolve({ id }) }
    );
  }

  it.each(["x-api-key", "api-key", "x-goog-api-key", "Authorization", "Cookie"])(
    "rejects reserved auth header %s with 400",
    async (name) => {
      const res = await put("openai", { [name]: "sk-override" });
      expect(res.status).toBe(400);
      const body = await res.json();
      expect(body.error).toMatch(/cannot be overridden/i);
      expect(settingsState.providerOverrides).toEqual({});
    }
  );

  it("accepts a valid header override and stores it under the canonical provider id", async () => {
    const res = await overridesRoute.PUT(
      { json: async () => ({ headers: { "X-Custom-Trace": "abc", "x-override": "yes" } }) },
      { params: Promise.resolve({ id: "openai" }) }
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.headers).toEqual({ "X-Custom-Trace": "abc", "x-override": "yes" });
    expect(settingsState.providerOverrides.openai).toEqual({
      headers: { "X-Custom-Trace": "abc", "x-override": "yes" },
    });
  });
});

describe("provider overrides executor parity", () => {
  it("BaseExecutor applies providerOverrides and refuses auth-header overrides", async () => {
    const ex = new BaseExecutor("test", { baseUrl: "https://x/api", headers: { "User-Agent": "registry-ua" } });
    fetchMock.mockResolvedValue(response(200));
    await ex.execute({
      model: "m",
      body: {},
      stream: false,
      credentials: { apiKey: "real-key" },
      providerOverrides: {
        headers: {
          "User-Agent": "override-ua",
          "x-override": "yes",
          Authorization: "Bearer evil",
          "x-api-key": "sk-evil",
        },
      },
    });
    const headers = fetchMock.mock.calls[0][1].headers;
    expect(headers["User-Agent"]).toBe("override-ua");
    expect(headers["x-override"]).toBe("yes");
    expect(headers.Authorization).toBe("Bearer real-key");
    expect(headers["x-api-key"]).toBeUndefined();
  });

  it("ZedExecutor applies providerOverrides headers and refuses auth overrides", async () => {
    const executor = new ZedExecutor();
    zedState.zedLlmFetch.mockResolvedValue(new Response(null, { status: 200 }));
    await executor.execute({
      model: "gpt-5",
      body: { messages: [{ role: "user", content: "hi" }] },
      stream: false,
      credentials: { accessToken: "tok" },
      providerOverrides: {
        headers: {
          "x-override": "yes",
          Authorization: "Bearer evil",
          "x-api-key": "sk-evil",
        },
      },
    });
    expect(zedState.zedLlmFetch).toHaveBeenCalledTimes(1);
    const options = zedState.zedLlmFetch.mock.calls[0][2];
    const headers = options.fetchOptions.headers;
    expect(headers["x-override"]).toBe("yes");
    expect(headers.Authorization).toBeUndefined();
    expect(headers.authorization).toBeUndefined();
    expect(headers["x-api-key"]).toBeUndefined();
  });

  it("CursorExecutor applies providerOverrides headers on the fetch path", async () => {
    const executor = new CursorExecutor();
    fetchMock.mockResolvedValue(new Response("err", { status: 500 }));
    const credentials = { accessToken: "tok", providerSpecificData: { machineId: "a".repeat(64) } };
    await executor.execute({
      model: "gpt-5.2",
      body: { messages: [{ role: "user", content: [{ type: "image_url", image_url: { url: "https://example.com/x.png" } }] }] },
      stream: false,
      credentials,
      proxyOptions: { enabled: true },
      providerOverrides: {
        headers: {
          "x-override": "yes",
          authorization: "Bearer evil",
          "x-api-key": "sk-evil",
        },
      },
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const headers = fetchMock.mock.calls[0][1].headers;
    expect(headers["x-override"]).toBe("yes");
    expect(headers.authorization).toBe("Bearer tok");
    expect(headers["x-api-key"]).toBeUndefined();
  });

  it("CursorExecutor applies providerOverrides headers on the AgentService path", async () => {
    const executor = new CursorExecutor();
    let capturedHeaders;
    executor.openAgentHttp2Stream = (_url, headers) => {
      capturedHeaders = headers;
      return {
        responseHeaders: Promise.resolve({ ":status": 500 }),
        write() {},
        end() {},
        close() {},
        async read() { return { value: undefined, done: true }; },
      };
    };
    const credentials = { accessToken: "tok", providerSpecificData: { machineId: "a".repeat(64) } };
    await executor.execute({
      model: "gpt-5.2",
      body: { messages: [{ role: "user", content: "hi" }] },
      stream: false,
      credentials,
      providerOverrides: {
        headers: {
          "x-override": "yes",
          authorization: "Bearer evil",
          "api-key": "sk-evil",
        },
      },
    });
    expect(capturedHeaders["x-override"]).toBe("yes");
    expect(capturedHeaders.authorization).toBe("Bearer tok");
    expect(capturedHeaders["api-key"]).toBeUndefined();
  });
});
