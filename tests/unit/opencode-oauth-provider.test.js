import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

vi.mock("../../open-sse/utils/proxyFetch.js", () => ({
  proxyAwareFetch: (url, options) => globalThis.fetch(url, options),
}));

const { _resetLoginSessions } = await import("../../src/lib/oauth/loginSessionStore.js");

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

beforeEach(() => {
  _resetLoginSessions();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("OpenCode OAuth device provider adapter", () => {
  it("is registered as a device-code provider with the shared console config", async () => {
    const oauth = await import("../../src/lib/oauth/providers/index.js");
    const { OPENCODE_CONFIG, PROVIDERS: ids } = await import("../../src/lib/oauth/constants/oauth.js");
    expect(ids.OPENCODE).toBe("opencode");
    expect(OPENCODE_CONFIG).toMatchObject({
      clientId: "opencode-cli",
      deviceCodeUrl: "https://opencode.ai/console/auth/device/code",
      tokenUrl: "https://opencode.ai/console/auth/device/token",
    });
    expect(oauth.getProvider("opencode")).toMatchObject({
      flowType: "device_code",
      config: OPENCODE_CONFIG,
    });
  });

  it("exposes the OAuth/device marker on the free provider and the modal list", async () => {
    const { FREE_PROVIDERS } = await import("../../src/shared/constants/providers.js");
    expect(FREE_PROVIDERS.opencode.hasOAuth).toBe(true);
    const modal = readFileSync(new URL("../../src/shared/components/OAuthModal.js", import.meta.url), "utf8");
    expect(modal.match(/const deviceCodeProviders = \[([\s\S]*?)\];/)[1]).toContain('"opencode"');
  });

  it("requests a device challenge and polls the server-side session", async () => {
    const oauth = await import("../../src/lib/oauth/providers/index.js");
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(json({
        device_code: "dev-1",
        user_code: "USER-1",
        verification_uri_complete: "https://opencode.ai/console/device?user_code=USER-1",
        expires_in: 600,
        interval: 5,
      }))
      .mockResolvedValueOnce(json({ error: "authorization_pending" }, 400))
      .mockResolvedValueOnce(json({ access_token: "st_1", refresh_token: "rt_1", expires_in: 3600 }))
      .mockResolvedValueOnce(json({ email: "u@example.com" }))
      .mockResolvedValueOnce(json([{ id: "org_1", name: "Org" }]));
    vi.stubGlobal("fetch", fetchMock);

    const challenge = await oauth.requestDeviceCode("opencode");
    expect(challenge).toMatchObject({
      authorize_url: "https://opencode.ai/console/device?user_code=USER-1",
      verification_uri_complete: "https://opencode.ai/console/device?user_code=USER-1",
      user_code: "USER-1",
      expires_in: 600,
      interval: 5,
    });
    expect(challenge.state).toMatch(/^opencode_[0-9a-f]{32}$/);
    expect(challenge.device_code).toBe(challenge.state);

    const pending = await oauth.pollForToken("opencode", challenge.device_code);
    expect(pending).toMatchObject({ success: false, error: "authorization_pending", pending: true });

    const success = await oauth.pollForToken("opencode", challenge.device_code);
    expect(success).toMatchObject({
      success: true,
      tokens: {
        accessToken: "st_1",
        refreshToken: "rt_1",
        expiresIn: 3600,
        email: "u@example.com",
        name: "Org",
        providerSpecificData: {
          authMethod: "device",
          orgId: "org_1",
          orgName: "Org",
          email: "u@example.com",
        },
      },
    });
  });
});
