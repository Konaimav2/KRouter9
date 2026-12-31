import http from "node:http";
import { describe, expect, it, beforeAll, afterAll, beforeEach, afterEach, vi } from "vitest";

const { lookupMock } = vi.hoisted(() => ({ lookupMock: vi.fn() }));
vi.mock("node:dns/promises", () => ({ lookup: lookupMock, default: { lookup: lookupMock } }));

const { urlToBase64 } = await import("../../open-sse/handlers/imageProviders/_base.js");

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const originalFetch = global.fetch;

let server;
let port;
const SECRET = "internal-metadata-secret";

beforeAll(async () => {
  server = http.createServer((req, res) => {
    res.writeHead(200, { "content-type": "text/plain" });
    res.end(SECRET);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  port = server.address().port;
});
afterAll(() => server.close());

beforeEach(() => {
  lookupMock.mockReset();
  lookupMock.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
});
afterEach(() => {
  global.fetch = originalFetch;
});

describe("urlToBase64 hardened provider image fetch", () => {
  it("returns null for loopback/internal provider URLs without fetching", async () => {
    const url = `http://127.0.0.1:${port}/latest/meta-data/`;
    const b64 = await urlToBase64(url);
    expect(b64).toBeNull();
  });

  it("rejects hostnames resolving to private/metadata IPs", async () => {
    lookupMock.mockResolvedValue([{ address: "169.254.169.254", family: 4 }]);
    global.fetch = vi.fn();
    expect(await urlToBase64("http://metadata.example/latest/meta-data/")).toBeNull();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("fetches a validated public image URL with manual redirect and returns base64", async () => {
    global.fetch = vi.fn(async () => new Response(new Uint8Array(PNG), {
      status: 200,
      headers: { "Content-Type": "image/png" },
    }));
    const b64 = await urlToBase64("https://example.com/a.png");
    expect(b64).toBe(PNG.toString("base64"));
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(global.fetch.mock.calls[0][1]).toEqual(expect.objectContaining({ redirect: "manual" }));
  });

  it("rejects non-image payloads and oversized images", async () => {
    global.fetch = vi.fn(async () => new Response("not an image", {
      status: 200,
      headers: { "Content-Type": "image/png" },
    }));
    expect(await urlToBase64("https://example.com/evil.png")).toBeNull();

    global.fetch = vi.fn(async () => new Response(new Uint8Array(PNG), {
      status: 200,
      headers: { "Content-Type": "image/png" },
    }));
    expect(await urlToBase64("https://example.com/big.png", { maxBytes: 4 })).toBeNull();
  });
});
