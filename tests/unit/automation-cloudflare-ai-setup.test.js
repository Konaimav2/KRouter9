// Regression: Cloudflare Workers AI setup success path used undefined `res.json`,
// turning a successful token creation into a 500 and causing duplicate tokens on retry.
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  connections: [],
  created: [],
  updated: [],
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

vi.mock("@/lib/db/index.js", () => ({
  getProviderConnections: vi.fn(async () => mocks.connections),
  createProviderConnection: vi.fn(async (data) => {
    mocks.created.push(data);
    return { id: "conn-created", ...data };
  }),
  updateProviderConnection: vi.fn(async (id, data) => {
    mocks.updated.push({ id, data });
    return { id, ...data };
  }),
}));

beforeEach(() => {
  mocks.connections = [];
  mocks.created.length = 0;
  mocks.updated.length = 0;
  vi.unstubAllGlobals();
});

describe("APP-06: POST /api/automation/cloudflare-ai/setup success path", () => {
  it("returns 200 with connection info and creates exactly one token", async () => {
    const calls = [];
    vi.stubGlobal("fetch", vi.fn(async (url, init) => {
      const s = String(url);
      calls.push({ url: s, method: init?.method || "GET" });
      let result = { success: true, result: {} };
      if (s.includes("/accounts?per_page=1")) {
        result = { success: true, result: [{ id: "acc1", name: "Acct" }] };
      } else if (s.includes("/tokens/permission_groups")) {
        result = {
          success: true,
          result: [
            { id: "pg-read", name: "Workers AI Read" },
            { id: "pg-edit", name: "Workers AI Edit" },
          ],
        };
      } else if (s.includes("/user/tokens")) {
        result = { success: true, result: { value: "cf-new-token", id: "tok-1" } };
      }
      return new Response(JSON.stringify(result), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }));

    const { POST } = await import("../../src/app/api/automation/cloudflare-ai/route.js");
    const res = await POST(new Request("http://localhost/api/automation/cloudflare-ai/setup", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ globalApiKey: "cf-key", email: "u@example.test" }),
    }));
    const body = await res.json();

    expect(res.status, JSON.stringify(body)).toBe(200);
    expect(body).toMatchObject({
      ok: true,
      accountId: "acc1",
      accountName: "Acct",
      tokenId: "tok-1",
      connectionId: "conn-created",
    });
    const tokenPosts = calls.filter((c) => c.url.endsWith("/user/tokens"));
    expect(tokenPosts.length).toBe(1);
    expect(tokenPosts[0].method).toBe("POST");
    expect(mocks.created.length).toBe(1);
    expect(mocks.created[0]).toMatchObject({
      provider: "cloudflare-ai",
      authType: "apikey",
      apiKey: "cf-new-token",
      providerSpecificData: { accountId: "acc1" },
    });
  });

  it("updates the existing cloudflare-ai connection instead of creating another", async () => {
    mocks.connections = [{
      id: "conn-existing",
      name: "Cloudflare (Old)",
      providerSpecificData: { accountId: "old-acc" },
    }];
    vi.stubGlobal("fetch", vi.fn(async (url) => {
      const s = String(url);
      let result = { success: true, result: {} };
      if (s.includes("/accounts?per_page=1")) result = { success: true, result: [{ id: "acc2", name: "Acct2" }] };
      else if (s.includes("/tokens/permission_groups")) {
        result = {
          success: true,
          result: [
            { id: "pg-read", name: "Workers AI Read" },
            { id: "pg-edit", name: "Workers AI Edit" },
          ],
        };
      } else if (s.includes("/user/tokens")) {
        result = { success: true, result: { value: "cf-updated-token", id: "tok-2" } };
      }
      return new Response(JSON.stringify(result), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }));

    const { POST } = await import("../../src/app/api/automation/cloudflare-ai/route.js");
    const res = await POST(new Request("http://localhost/api/automation/cloudflare-ai/setup", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ globalApiKey: "cf-key", email: "u@example.test" }),
    }));
    const body = await res.json();
    expect(res.status, JSON.stringify(body)).toBe(200);
    expect(body.ok).toBe(true);
    expect(mocks.created.length).toBe(0);
    expect(mocks.updated.length).toBe(1);
    expect(mocks.updated[0].id).toBe("conn-existing");
    expect(mocks.updated[0].data.apiKey).toBe("cf-updated-token");
  });
});
