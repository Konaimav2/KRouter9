// Regression coverage for ORCH-01: /api/version must resolve the latest app
// release from GitHub Releases (tag_name vX.Y.Z), not npm package `krouter9`.
import { beforeEach, describe, expect, it, vi } from "vitest";

const httpsMock = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("https", () => ({ default: httpsMock }));

const route = await import("../../src/app/api/version/route.js");
const pkg = (await import("../../package.json", { with: { type: "json" } })).default;

const GITHUB_LATEST = "https://api.github.com/repos/Konaimav2/KRouter9/releases/latest";

function mockReleaseResponse({ statusCode = 200, body }) {
  httpsMock.get.mockImplementationOnce((url, options, cb) => {
    const resHandlers = {};
    const res = {
      statusCode,
      resume: vi.fn(),
      on(event, fn) { resHandlers[event] = fn; },
    };
    queueMicrotask(() => {
      cb(res);
      queueMicrotask(() => {
        if (resHandlers.data) resHandlers.data(Buffer.from(body));
        if (resHandlers.end) resHandlers.end();
      });
    });
    return { on: vi.fn(), destroy: vi.fn() };
  });
}

function mockRequestError(message = "offline") {
  httpsMock.get.mockImplementationOnce(() => {
    const handlers = {};
    queueMicrotask(() => {
      if (handlers.error) handlers.error(new Error(message));
    });
    return {
      on(event, fn) { handlers[event] = fn; },
      destroy: vi.fn(),
    };
  });
}

beforeEach(() => {
  httpsMock.get.mockReset();
  route.__test__.resetCache();
});

describe("ORCH-01: /api/version uses GitHub Releases", () => {
  it("fetches the GitHub latest release endpoint and parses tag_name vX.Y.Z", async () => {
    mockReleaseResponse({ body: JSON.stringify({ tag_name: "v9.8.7", name: "Release" }) });
    const res = await route.GET();
    const body = await res.json();
    expect(httpsMock.get).toHaveBeenCalledTimes(1);
    const [url] = httpsMock.get.mock.calls[0];
    expect(url).toBe(GITHUB_LATEST);
    expect(url).not.toContain("registry.npmjs.org");
    expect(body.currentVersion).toBe(pkg.version);
    expect(body.latestVersion).toBe("9.8.7");
    expect(body.hasUpdate).toBe(true);
  });

  it("caches the release lookup for one hour", async () => {
    mockReleaseResponse({ body: JSON.stringify({ tag_name: "v9.8.7" }) });
    await (await route.GET()).json();
    await (await route.GET()).json();
    expect(httpsMock.get).toHaveBeenCalledTimes(1);
  });

  it("returns latestVersion null and hasUpdate false when offline/erroring", async () => {
    mockRequestError();
    const res = await route.GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      currentVersion: pkg.version,
      latestVersion: null,
      hasUpdate: false,
    });
  });

  it("returns null for non-2xx or malformed release responses", async () => {
    mockReleaseResponse({ statusCode: 404, body: JSON.stringify({ message: "Not Found" }) });
    let body = await (await route.GET()).json();
    expect(body.latestVersion).toBeNull();
    expect(body.hasUpdate).toBe(false);

    route.__test__.resetCache();
    mockReleaseResponse({ body: "not json" });
    body = await (await route.GET()).json();
    expect(body.latestVersion).toBeNull();

    route.__test__.resetCache();
    mockReleaseResponse({ body: JSON.stringify({ tag_name: "release-latest" }) });
    body = await (await route.GET()).json();
    expect(body.latestVersion).toBeNull();
  });

  it("extracts strict X.Y.Z versions and compares them numerically", () => {
    expect(route.__test__.extractReleaseVersion("v4.2.1")).toBe("4.2.1");
    expect(route.__test__.extractReleaseVersion("3.4.0")).toBe("3.4.0");
    expect(route.__test__.extractReleaseVersion("v1.2")).toBeNull();
    expect(route.__test__.extractReleaseVersion("not-a-version")).toBeNull();
    expect(route.__test__.compareVersions("4.0.0", "3.4.0")).toBe(1);
    expect(route.__test__.compareVersions("3.4.0", "3.4.0")).toBe(0);
    expect(route.__test__.compareVersions("3.4.0", "3.10.0")).toBe(-1);
  });
});
