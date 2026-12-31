// custom-server.js is the only thing that makes x-9r-real-ip trustworthy. Boot a real
// HTTP server through it and confirm a client cannot smuggle its own peer headers in.
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createRequire } from "node:module";
import http from "node:http";
import net from "node:net";
import { __test__ as requestDetails } from "@/lib/db/repos/requestDetailsRepo.js";

const require = createRequire(import.meta.url);

let server;
let baseUrl;
let seenHeaders;

beforeAll(async () => {
  require("../../custom-server.js");
  server = http.createServer((req, res) => {
    seenHeaders = req.headers;
    res.writeHead(200, { "content-type": "text/plain" });
    res.end("ok");
  });
  server.on("upgrade", (_req, socket) => socket.destroy());
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
});

async function get(headers = {}) {
  await fetch(baseUrl, { headers });
  return seenHeaders;
}

describe("custom-server peer header sanitizing", () => {
  it("generates a peer trust token at boot", () => {
    expect(process.env.NINEROUTER_PEER_TOKEN).toMatch(/^[0-9a-f]{48}$/);
  });

  it("replaces a client-supplied x-9r-real-ip with the socket address", async () => {
    const headers = await get({ "x-9r-real-ip": "203.0.113.55" });

    expect(headers["x-9r-real-ip"]).toMatch(/^(::ffff:)?127\.0\.0\.1$/);
  });

  it("stamps the trust token so downstream can tell the wrapper ran", async () => {
    const headers = await get();

    expect(headers["x-9r-peer-token"]).toBe(process.env.NINEROUTER_PEER_TOKEN);
  });

  it("drops a client-supplied peer trust token", async () => {
    const headers = await get({ "x-9r-peer-token": "forged-token" });

    expect(headers["x-9r-peer-token"]).toBe(process.env.NINEROUTER_PEER_TOKEN);
    expect(headers["x-9r-peer-token"]).not.toBe("forged-token");
  });

  it("drops a client-supplied x-9r-via-proxy marker", async () => {
    const headers = await get({ "x-9r-via-proxy": "1" });

    expect(headers["x-9r-via-proxy"]).toBeUndefined();
  });

  it("marks via-proxy and adopts the forwarded IP for a loopback proxy hop", async () => {
    const headers = await get({ "x-forwarded-for": "203.0.113.9, 10.0.0.1" });

    expect(headers["x-9r-via-proxy"]).toBe("1");
    expect(headers["x-9r-real-ip"]).toBe("203.0.113.9");
    expect(headers["x-forwarded-for"]).toBeUndefined();
  });

  it("strips Next.js preview and middleware bypass headers", async () => {
    const headers = await get({
      "x-prerender-revalidate": "forged-preview-id",
      "x-prerender-revalidate-if-generated": "1",
      "x-middleware-subrequest": "middleware:middleware:middleware",
    });

    expect(headers["x-prerender-revalidate"]).toBeUndefined();
    expect(headers["x-prerender-revalidate-if-generated"]).toBeUndefined();
    expect(headers["x-middleware-subrequest"]).toBeUndefined();
  });

  it("keeps the CLI token for a direct loopback request without proxy headers", async () => {
    const headers = await get({ "x-9r-cli-token": "direct-cli-token" });

    expect(headers["x-9r-cli-token"]).toBe("direct-cli-token");
    expect(headers["x-9r-via-proxy"]).toBeUndefined();
  });

  it("strips the CLI token when forwarding headers indicate a proxied caller", async () => {
    const headers = await get({
      "x-9r-cli-token": "direct-cli-token",
      "x-forwarded-for": "203.0.113.42",
    });

    expect(headers["x-9r-cli-token"]).toBeUndefined();
    expect(headers["x-9r-via-proxy"]).toBe("1");
  });

  it("strips the CLI token and bypass headers when the TCP socket peer is non-loopback", () => {
    const wrapped = server.listeners("request")[0];
    const fakeReq = {
      socket: { remoteAddress: "203.0.113.99" },
      headers: {
        "x-9r-cli-token": "direct-cli-token",
        "x-prerender-revalidate": "forged",
        "x-middleware-subrequest": "sub",
      },
    };
    wrapped(fakeReq, { writeHead() {}, end() {} });

    expect(fakeReq.headers["x-9r-cli-token"]).toBeUndefined();
    expect(fakeReq.headers["x-prerender-revalidate"]).toBeUndefined();
    expect(fakeReq.headers["x-middleware-subrequest"]).toBeUndefined();
    expect(fakeReq.headers["x-9r-real-ip"]).toBe("203.0.113.99");
  });

  it("strips bypass headers and proxied CLI token on h2c upgrade replay", async () => {
    const port = server.address().port;
    const response = await new Promise((resolve, reject) => {
      const chunks = [];
      const socket = net.createConnection({ host: "127.0.0.1", port }, () => {
        socket.write([
          "GET /api/settings HTTP/1.1",
          `Host: 127.0.0.1:${port}`,
          "Connection: Upgrade, HTTP2-Settings",
          "Upgrade: h2c",
          "HTTP2-Settings: AAEAAEAAAAIAAAAAAAMAAAAAAAQBAAAAAAUAAEAAAAYABgAA",
          "X-Prerender-Revalidate: forged-h2c",
          "X-Prerender-Revalidate-If-Generated: 1",
          "X-Middleware-Subrequest: middleware:h2c",
          "X-Forwarded-For: 203.0.113.77",
          "X-9r-Cli-Token: h2c-cli-token",
          "",
          "",
        ].join("\r\n"));
      });
      socket.setTimeout(2_000, () => {
        socket.destroy();
        reject(new Error("h2c replay timed out"));
      });
      socket.on("data", (chunk) => chunks.push(chunk));
      socket.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
      socket.on("error", reject);
    });

    expect(response).toMatch(/^HTTP\/1\.1 200 OK\r\n/);
    expect(seenHeaders["x-prerender-revalidate"]).toBeUndefined();
    expect(seenHeaders["x-prerender-revalidate-if-generated"]).toBeUndefined();
    expect(seenHeaders["x-middleware-subrequest"]).toBeUndefined();
    expect(seenHeaders["x-9r-cli-token"]).toBeUndefined();
    expect(seenHeaders["x-9r-via-proxy"]).toBe("1");
  });

  // chat.js snapshots every client header into the request detail. Anything that grants
  // access must not survive into a record the dashboard renders and cloud sync uploads.
  it("keeps the peer token out of persisted request details", () => {
    const sanitized = requestDetails.sanitizeHeaders({
      "x-9r-peer-token": "secret",
      "x-9r-cli-token": "secret",
      "authorization": "Bearer sk-x",
      "x-9r-real-ip": "127.0.0.1",
    });

    expect(sanitized["x-9r-peer-token"]).toBeUndefined();
    expect(sanitized["x-9r-cli-token"]).toBeUndefined();
    expect(sanitized["authorization"]).toBeUndefined();
    expect(sanitized["x-9r-real-ip"]).toBe("127.0.0.1");
  });
});
