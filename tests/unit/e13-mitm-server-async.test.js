import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, "../..");
const serverSrc = fs.readFileSync(path.join(root, "src/mitm/server.js"), "utf8");
const { isUpstreamResolutionError, sendMitmError } = require(path.join(root, "src/mitm/serverErrors.js"));

function mockRes() {
  return {
    headersSent: false,
    writableEnded: false,
    destroyed: false,
    status: null,
    headers: null,
    body: null,
    writeHead(status, headers) { this.status = status; this.headers = headers; },
    end(chunk) { this.writableEnded = true; this.body = chunk; },
  };
}

describe("MITM async request listener error handling (E13)", () => {
  it("awaits passthrough and handler intercept promises inside the try/catch", () => {
    // Every passthrough/intercept return must be awaited so rejections reach catch.
    expect(serverSrc).not.toMatch(/return\s+(?!await\b)passthrough\(/);
    expect(serverSrc).not.toMatch(/return\s+(?!await\b)handlers\[/);
    expect(serverSrc).toMatch(/return await passthrough\(req, res, bodyBuffer\)/);
    expect(serverSrc).toMatch(/return await handlers\[tool\]\.intercept\(/);
  });

  it("handles DNS resolution rejections with 502 Bad Gateway", () => {
    expect(isUpstreamResolutionError(Object.assign(new Error("queryA ENOTFOUND"), { code: "ENOTFOUND" }))).toBe(true);
    const res = mockRes();
    expect(sendMitmError(res, Object.assign(new Error("getaddrinfo ENOTFOUND host"), { code: "ENOTFOUND" }))).toBe(502);
    expect(res.status).toBe(502);
    expect(res.body).toBe("Bad Gateway");
  });

  it("keeps non-network listener errors as 500 JSON and never writes twice", () => {
    const res = mockRes();
    expect(sendMitmError(res, new Error("boom"))).toBe(500);
    expect(res.status).toBe(500);
    expect(JSON.parse(res.body).error.message).toBe("boom");
    // Second call must not throw or overwrite an ended response.
    expect(sendMitmError(res, new Error("late"))).toBe(500);
  });

  it("passthrough helpers do not reject on resolveTargetIP failure", () => {
    expect(serverSrc).toMatch(/passthroughHttp2[\s\S]*?try\s*\{\s*targetIP = await resolveTargetIP\(targetHost\)[\s\S]*?sendMitmError\(res, e\)/);
    expect(serverSrc).toMatch(/passthroughHttps[\s\S]*?try\s*\{\s*targetIP = await resolveTargetIP\(targetHost\)[\s\S]*?sendMitmError\(res, e\)/);
  });
});
