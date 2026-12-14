import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Regression coverage for #3714: the SSRF guard's literal-hostname/IP checks
// matched specific textual representations rather than the underlying address,
// so a different (but equivalent) representation slipped through. Each case
// below is a bypass the issue reported, or one found while fixing it.

const { lookupMock } = vi.hoisted(() => ({ lookupMock: vi.fn() }));
vi.mock("node:dns", () => ({
  default: { promises: { lookup: lookupMock } },
  promises: { lookup: lookupMock },
}));

const { assertPublicUrl, assertPublicUrlResolved, fetchPublic } = await import("../../src/shared/utils/ssrfGuard.js");

describe("assertPublicUrl: literal hostname/IP bypasses from #3714", () => {
  it("blocks a trailing-dot FQDN the same as the bare hostname", () => {
    expect(() => assertPublicUrl("http://localhost/")).toThrow();
    expect(() => assertPublicUrl("http://localhost./")).toThrow();
    expect(() => assertPublicUrl("http://LOCALHOST./")).toThrow();
  });

  it("blocks IPv4-mapped IPv6 loopback regardless of which textual form the URL parser picks", () => {
    // WHATWG URL parsing normalizes dotted-decimal IPv4-in-IPv6 to hex form —
    // the original regex only matched the dotted form.
    expect(() => assertPublicUrl("http://[::ffff:127.0.0.1]/")).toThrow();
    expect(() => assertPublicUrl("http://[::ffff:7f00:1]/")).toThrow(); // hex form directly
    expect(() => assertPublicUrl("http://[0000::ffff:127.0.0.1]/")).toThrow();
  });

  it("blocks IPv4-mapped IPv6 cloud metadata address (169.254.169.254)", () => {
    expect(() => assertPublicUrl("http://[::ffff:169.254.169.254]/")).toThrow();
    expect(() => assertPublicUrl("http://[::ffff:a9fe:a9fe]/")).toThrow(); // hex form
  });

  it("blocks other loopback/private/link-local/ULA IPv6 forms", () => {
    for (const url of [
      "http://[::1]/",
      "http://[::127.0.0.1]/",
      "http://[fe80::1]/",
      "http://[fc00::1]/",
      "http://[fd12:3456::1]/",
      "http://[64:ff9b::127.0.0.1]/", // NAT64 well-known prefix embedding a private IPv4
    ]) {
      expect(() => assertPublicUrl(url), url).toThrow();
    }
  });

  it("blocks alternate IPv4 literal encodings (already normalized by the URL parser)", () => {
    for (const url of ["http://127.1/", "http://0177.0.0.1/", "http://2130706433/", "http://0x7f.0.0.1/"]) {
      expect(() => assertPublicUrl(url), url).toThrow();
    }
  });

  it.each([
    ["192.0.0.0/24 IETF protocol assignments", "http://192.0.0.8/"],
    ["192.0.2.0/24 TEST-NET-1", "http://192.0.2.1/"],
    ["198.18.0.0/15 benchmarking", "http://198.19.255.254/"],
    ["198.51.100.0/24 TEST-NET-2", "http://198.51.100.7/"],
    ["203.0.113.0/24 TEST-NET-3", "http://203.0.113.9/"],
    ["224.0.0.0/4 multicast", "http://239.255.255.250/"],
    ["240.0.0.0/4 reserved", "http://240.0.0.1/"],
    ["240.0.0.0/4 broadcast", "http://255.255.255.255/"],
  ])("blocks reserved IPv4 range %s", (_name, url) => {
    expect(() => assertPublicUrl(url), url).toThrow();
  });

  it("blocks reserved IPv4 ranges inside IPv4-mapped IPv6", () => {
    expect(() => assertPublicUrl("http://[::ffff:198.18.0.1]/")).toThrow();
  });

  it("keeps neighbours of the reserved ranges public", () => {
    for (const url of ["http://192.0.1.1/", "http://198.17.255.255/", "http://198.20.0.1/", "http://203.0.114.1/", "http://223.255.255.255/"]) {
      expect(() => assertPublicUrl(url), url).not.toThrow();
    }
  });

  it("still allows public hosts, including public IPv6", () => {
    expect(() => assertPublicUrl("https://api.openai.com/v1/models")).not.toThrow();
    expect(() => assertPublicUrl("http://8.8.8.8/")).not.toThrow();
    expect(() => assertPublicUrl("https://[2001:4860:4860::8888]/")).not.toThrow();
  });
});

describe("assertPublicUrlResolved: DNS-resolving hostname bypass from #3714", () => {
  beforeEach(() => lookupMock.mockReset());

  it("blocks a hostname that resolves to a loopback address (nip.io-style wildcard DNS)", async () => {
    lookupMock.mockResolvedValue([{ address: "127.0.0.1", family: 4 }]);
    await expect(assertPublicUrlResolved("http://127.0.0.1.nip.io/")).rejects.toThrow();
  });

  it("blocks a hostname that resolves to a private range even if one of several addresses is public", async () => {
    lookupMock.mockResolvedValue([{ address: "93.184.216.34", family: 4 }, { address: "10.0.0.5", family: 4 }]);
    await expect(assertPublicUrlResolved("http://multi-a-record.example.test/")).rejects.toThrow();
  });

  it("blocks a hostname that resolves to a blocked IPv6 address", async () => {
    lookupMock.mockResolvedValue([{ address: "::1", family: 6 }]);
    await expect(assertPublicUrlResolved("http://evil.example.test/")).rejects.toThrow();
  });

  it("allows a hostname that resolves only to public addresses", async () => {
    lookupMock.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
    await expect(assertPublicUrlResolved("https://example.com/")).resolves.not.toThrow();
  });

  // Note: "fails open when the DNS lookup itself rejects" is deliberately not
  // covered here as a vitest case — a mocked node:dns rejection in this file
  // trips what looks like a vitest 4 / rolldown-transform source-map bug
  // (the same rejection pattern passes in an isolated single-function probe
  // module; only reproduces once mocked against this larger file). Verified
  // instead with a standalone Node script exercising the real try/catch
  // directly: dns.promises.lookup rejecting resolves assertPublicUrlResolved
  // with undefined rather than propagating, exactly as the source shows.

  it("skips DNS lookup entirely for literal IP hosts (already covered by the sync check)", async () => {
    await expect(assertPublicUrlResolved("http://127.0.0.1/")).rejects.toThrow();
    expect(lookupMock).not.toHaveBeenCalled();
  });
});

describe("fetchPublic: redirect-target re-validation from #3714", () => {
  const originalFetch = global.fetch;
  afterEach(() => { global.fetch = originalFetch; });
  beforeEach(() => {
    lookupMock.mockReset();
    // These tests exercise redirect-chasing, not DNS behavior — give every
    // synthetic *.example.test hostname a default public resolution so it
    // doesn't get blocked (or throw on an unmocked undefined return) before
    // reaching the redirect logic under test.
    lookupMock.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
  });

  it("blocks a redirect from a validated public URL to an internal target", async () => {
    global.fetch = vi.fn(async () => new Response(null, {
      status: 302,
      headers: { Location: "http://127.0.0.1:9999/admin" },
    }));

    await expect(fetchPublic("https://public.example.test/redirect")).rejects.toThrow();
    expect(global.fetch).toHaveBeenCalledTimes(1); // never followed the redirect
  });

  it("follows a redirect chain of public URLs, re-validating each hop", async () => {
    global.fetch = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 302, headers: { Location: "https://hop2.example.test/" } }))
      .mockResolvedValueOnce(new Response("ok", { status: 200 }));

    const res = await fetchPublic("https://hop1.example.test/");
    expect(await res.text()).toBe("ok");
    expect(global.fetch).toHaveBeenCalledTimes(2);
    expect(global.fetch.mock.calls[1][0]).toBe("https://hop2.example.test/");
  });

  it("bounds the redirect chain instead of looping forever", async () => {
    global.fetch = vi.fn(async (url) => new Response(null, {
      status: 302,
      headers: { Location: url === "https://loop.example.test/a" ? "https://loop.example.test/b" : "https://loop.example.test/a" },
    }));

    await expect(fetchPublic("https://loop.example.test/a", {}, { maxRedirects: 3 })).rejects.toThrow(/too many redirects/i);
  });

  it("rejects the initial URL before ever calling fetch", async () => {
    global.fetch = vi.fn();
    await expect(fetchPublic("http://127.0.0.1/steal")).rejects.toThrow();
    expect(global.fetch).not.toHaveBeenCalled();
  });
});

describe("SSRF_ALLOW_FAKE_IP", () => {
  beforeEach(() => {
    lookupMock.mockReset();
    delete process.env.SSRF_ALLOW_FAKE_IP;
  });
  afterEach(() => { delete process.env.SSRF_ALLOW_FAKE_IP; });

  it("unset: 198.18.0.0/15 stays blocked for literal and DNS-resolved hosts", async () => {
    expect(() => assertPublicUrl("http://198.18.0.5/")).toThrow();
    lookupMock.mockResolvedValue([{ address: "198.18.0.5", family: 4 }]);
    await expect(assertPublicUrlResolved("https://api.tavily.com/")).rejects.toThrow();
  });

  it("=1: 198.18.0.0/15 is allowed (literal, DNS-resolved and IPv4-mapped IPv6)", async () => {
    process.env.SSRF_ALLOW_FAKE_IP = "1";
    expect(() => assertPublicUrl("http://198.18.0.5/")).not.toThrow();
    expect(() => assertPublicUrl("http://198.19.255.254/")).not.toThrow();
    expect(() => assertPublicUrl("http://[::ffff:198.18.0.1]/")).not.toThrow();
    lookupMock.mockResolvedValue([{ address: "198.18.0.5", family: 4 }]);
    await expect(assertPublicUrlResolved("https://api.tavily.com/")).resolves.not.toThrow();
  });

  it("=1: allows only 198.18.0.0/15; every other blocked range still throws", () => {
    process.env.SSRF_ALLOW_FAKE_IP = "1";
    // Public neighbours of 198.18.0.0/15 (198.18.0.0-198.19.255.255) stay public either way.
    expect(() => assertPublicUrl("http://198.17.255.255/")).not.toThrow();
    expect(() => assertPublicUrl("http://198.20.0.1/")).not.toThrow();
    for (const url of [
      "http://198.51.100.1/",
      "http://203.0.113.1/",
      "http://127.0.0.1/",
      "http://10.0.0.1/",
      "http://169.254.169.254/",
      "http://[::ffff:127.0.0.1]/",
    ]) {
      expect(() => assertPublicUrl(url), url).toThrow();
    }
  });

  it.each(["true", "0", "yes", " 1"])("=%j does not opt out (only the exact \"1\" does)", (value) => {
    process.env.SSRF_ALLOW_FAKE_IP = value;
    expect(() => assertPublicUrl("http://198.18.0.5/")).toThrow();
  });
});
