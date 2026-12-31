import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  startCommandCodeLogin: vi.fn(),
  pollCommandCodeSession: vi.fn(),
  startOpenCodeDeviceFlow: vi.fn(),
  pollOpenCodeDeviceSession: vi.fn(),
}));

vi.mock("@/lib/oauth/commandcodeAuth.js", () => ({
  startCommandCodeLogin: mocks.startCommandCodeLogin,
  pollCommandCodeSession: mocks.pollCommandCodeSession,
}));

vi.mock("@/lib/oauth/opencodeDevice.js", () => ({
  startOpenCodeDeviceFlow: mocks.startOpenCodeDeviceFlow,
  pollOpenCodeDeviceSession: mocks.pollOpenCodeDeviceSession,
}));

import { GET as ccLoginGET } from "../../src/app/api/oauth/commandcode/login/route.js";
import { GET as ccDeviceCodeGET } from "../../src/app/api/oauth/commandcode/device-code/route.js";
import {
  GET as ccPollGET,
  POST as ccPollPOST,
} from "../../src/app/api/oauth/commandcode/poll/route.js";
import { GET as ocDeviceGET } from "../../src/app/api/oauth/opencode/device/route.js";
import { GET as ocDeviceCodeGET } from "../../src/app/api/oauth/opencode/device-code/route.js";
import {
  GET as ocPollGET,
  POST as ocPollPOST,
} from "../../src/app/api/oauth/opencode/poll/route.js";
import {
  OAUTH_POLL_RATE_LIMIT,
  OAUTH_START_RATE_LIMIT,
} from "../../src/lib/oauth/oauthRateLimit.js";
import { resetRevealRateLimits } from "../../src/lib/revealRateLimit.js";

const PEER_TOKEN = "oauth-rate-limit-test-peer-token";

function request(url, ip, init = {}) {
  return new Request(url, {
    ...init,
    headers: {
      "x-9r-peer-token": PEER_TOKEN,
      "x-9r-real-ip": ip,
      ...(init.headers || {}),
    },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  resetRevealRateLimits();
  process.env.NINEROUTER_PEER_TOKEN = PEER_TOKEN;
  mocks.startCommandCodeLogin.mockReturnValue({
    authorize_url: "https://commandcode.ai/studio/auth/cli?state=state-1",
    state: "state-1",
    redirect_uri: "http://localhost/api/oauth/commandcode/callback",
    code_verifier: "",
  });
  mocks.pollCommandCodeSession.mockResolvedValue({ status: "pending" });
  mocks.startOpenCodeDeviceFlow.mockResolvedValue({
    authorize_url: "https://opencode.ai/console/device?user_code=USER-CODE",
    state: "opencode_abcdef",
    user_code: "USER-CODE",
    expires_in: 600,
    interval: 5,
  });
  mocks.pollOpenCodeDeviceSession.mockResolvedValue({ status: "pending" });
});

afterEach(() => {
  delete process.env.NINEROUTER_PEER_TOKEN;
});

const startCases = [
  {
    name: "commandcode login",
    start: (ip) => ccLoginGET(request("http://localhost/api/oauth/commandcode/login", ip)),
  },
  {
    name: "commandcode device-code",
    start: (ip) => ccDeviceCodeGET(request("http://localhost/api/oauth/commandcode/device-code", ip)),
  },
  {
    name: "opencode device",
    start: (ip) => ocDeviceGET(request("http://localhost/api/oauth/opencode/device", ip)),
  },
  {
    name: "opencode device-code",
    start: (ip) => ocDeviceCodeGET(request("http://localhost/api/oauth/opencode/device-code", ip)),
  },
];

describe("OAuth login-start rate limiting (F5)", () => {
  it.each(startCases)("throttles $name per IP with 429 + Retry-After", async ({ start }) => {
    const ip = "203.0.113.10";
    for (let i = 0; i < OAUTH_START_RATE_LIMIT; i += 1) {
      const response = await start(ip);
      expect(response.status, `request ${i + 1}`).toBe(200);
    }

    const blocked = await start(ip);
    expect(blocked.status).toBe(429);
    expect((await blocked.json()).error).toMatch(/Too many sign-in attempts/);
    const retryAfter = Number(blocked.headers.get("retry-after"));
    expect(Number.isInteger(retryAfter)).toBe(true);
    expect(retryAfter).toBeGreaterThanOrEqual(1);

    // A different IP gets its own bucket.
    const other = await start("203.0.113.11");
    expect(other.status).toBe(200);
  });

  it("does not invoke the flow starter after the limit is exceeded", async () => {
    const ip = "203.0.113.20";
    for (let i = 0; i < OAUTH_START_RATE_LIMIT; i += 1) {
      await ccLoginGET(request("http://localhost/api/oauth/commandcode/login", ip));
    }
    const callsBefore = mocks.startCommandCodeLogin.mock.calls.length;
    const blocked = await ccLoginGET(request("http://localhost/api/oauth/commandcode/login", ip));
    expect(blocked.status).toBe(429);
    expect(mocks.startCommandCodeLogin.mock.calls.length).toBe(callsBefore);
  });

  it("allows the same IP again after the limiter is reset", async () => {
    const ip = "203.0.113.30";
    for (let i = 0; i < OAUTH_START_RATE_LIMIT; i += 1) {
      await ccLoginGET(request("http://localhost/api/oauth/commandcode/login", ip));
    }
    expect((await ccLoginGET(request("http://localhost/api/oauth/commandcode/login", ip))).status).toBe(429);

    resetRevealRateLimits();
    expect((await ccLoginGET(request("http://localhost/api/oauth/commandcode/login", ip))).status).toBe(200);
  });
});

describe("OAuth poll rate limiting (F5)", () => {
  it("throttles commandcode poll GET and POST per IP", async () => {
    const ip = "203.0.113.40";
    for (let i = 0; i < OAUTH_POLL_RATE_LIMIT; i += 1) {
      const response = await ccPollGET(
        request("http://localhost/api/oauth/commandcode/poll?state=state-1", ip),
      );
      expect(response.status, `poll ${i + 1}`).toBe(200);
    }
    const blockedGET = await ccPollGET(
      request("http://localhost/api/oauth/commandcode/poll?state=state-1", ip),
    );
    expect(blockedGET.status).toBe(429);
    expect(Number(blockedGET.headers.get("retry-after"))).toBeGreaterThanOrEqual(1);

    const blockedPOST = await ccPollPOST(
      request("http://localhost/api/oauth/commandcode/poll", ip, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ state: "state-1" }),
      }),
    );
    expect(blockedPOST.status).toBe(429);

    const otherIP = await ccPollGET(
      request("http://localhost/api/oauth/commandcode/poll?state=state-1", "203.0.113.41"),
    );
    expect(otherIP.status).toBe(200);
  });

  it("throttles opencode poll GET and POST per IP", async () => {
    const ip = "203.0.113.50";
    for (let i = 0; i < OAUTH_POLL_RATE_LIMIT; i += 1) {
      const response = await ocPollGET(
        request("http://localhost/api/oauth/opencode/poll?state=opencode_abcdef", ip),
      );
      expect(response.status, `poll ${i + 1}`).toBe(200);
    }
    const blockedGET = await ocPollGET(
      request("http://localhost/api/oauth/opencode/poll?state=opencode_abcdef", ip),
    );
    expect(blockedGET.status).toBe(429);
    expect(Number(blockedGET.headers.get("retry-after"))).toBeGreaterThanOrEqual(1);

    const blockedPOST = await ocPollPOST(
      request("http://localhost/api/oauth/opencode/poll", ip, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ state: "opencode_abcdef" }),
      }),
    );
    expect(blockedPOST.status).toBe(429);

    const otherIP = await ocPollGET(
      request("http://localhost/api/oauth/opencode/poll?state=opencode_abcdef", "203.0.113.51"),
    );
    expect(otherIP.status).toBe(200);
  });
});
