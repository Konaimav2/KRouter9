import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import http from "node:http";
import net from "node:net";

const require = createRequire(import.meta.url);
const H2C_MAX_BODY_BYTES = 1024 * 1024;

function loadCustomServer() {
  const originalCreateServer = http.createServer;
  delete require.cache[require.resolve("../../custom-server.js")];
  require("../../custom-server.js");
  return originalCreateServer;
}

function h2cHead(port, extraHeaders, path = "/v1/chat/completions") {
  return [
    `POST ${path} HTTP/1.1`,
    `Host: 127.0.0.1:${port}`,
    "Connection: Upgrade, HTTP2-Settings",
    "Upgrade: h2c",
    "HTTP2-Settings: AAMAAABkAAQAAP__",
    ...extraHeaders,
    "",
    "",
  ].join("\r\n");
}

function waitForResponse(socket, timeoutMs = 2000) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    const timer = setTimeout(() => {
      socket.destroy();
      reject(new Error("h2c response timed out"));
    }, timeoutMs);
    const done = () => {
      clearTimeout(timer);
      resolve(Buffer.concat(chunks).toString("utf8"));
    };
    socket.on("data", (c) => chunks.push(c));
    socket.on("end", done);
    socket.on("close", done);
    socket.on("error", (err) => {
      if (chunks.length) done();
      else {
        clearTimeout(timer);
        reject(err);
      }
    });
  });
}

function listen(server) {
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server.address().port)));
}

describe("E04: custom-server h2c downgrade body buffering is bounded", () => {
  it("rejects a declared Content-Length above the cap immediately", async () => {
    const originalCreateServer = loadCustomServer();
    let handlerCalls = 0;
    let handlerBody = "";
    const server = http.createServer(async (req, res) => {
      handlerCalls += 1;
      const chunks = [];
      for await (const c of req) chunks.push(c);
      handlerBody = Buffer.concat(chunks).toString("utf8");
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
    });
    server.on("upgrade", () => { throw new Error("wrapper should intercept h2c"); });
    try {
      const port = await listen(server);
      const socket = net.connect(port, "127.0.0.1");
      await new Promise((resolve, reject) => { socket.once("connect", resolve); socket.once("error", reject); });
      const responseP = waitForResponse(socket);
      // Declared 30 MB (over the app's 25 MB limit) — no body bytes sent at all.
      socket.write(h2cHead(port, [`Content-Length: ${30 * 1024 * 1024}`, "Content-Type: application/json"]));
      const response = await responseP;
      expect(response).toMatch(/^HTTP\/1\.1 413 /);
      expect(handlerCalls).toBe(0);
      expect(handlerBody).toBe("");
      socket.destroy();
    } finally {
      await new Promise((resolve) => server.close(resolve));
      http.createServer = originalCreateServer;
    }
  });

  it("rejects a chunked h2c body instead of replaying an empty request", async () => {
    const originalCreateServer = loadCustomServer();
    let handlerCalls = 0;
    const server = http.createServer((req, res) => {
      handlerCalls += 1;
      res.writeHead(200, { "content-type": "application/json" });
      res.end("{}");
    });
    server.on("upgrade", () => { throw new Error("wrapper should intercept h2c"); });
    try {
      const port = await listen(server);
      const socket = net.connect(port, "127.0.0.1");
      await new Promise((resolve, reject) => { socket.once("connect", resolve); socket.once("error", reject); });
      const responseP = waitForResponse(socket);
      socket.write(h2cHead(port, ["Transfer-Encoding: chunked", "Content-Type: application/json"]));
      const response = await responseP;
      expect(response).toMatch(/^HTTP\/1\.1 400 /);
      expect(handlerCalls).toBe(0);
      socket.destroy();
    } finally {
      await new Promise((resolve) => server.close(resolve));
      http.createServer = originalCreateServer;
    }
  });

  it("aborts a slow partial body after the read timeout", async () => {
    const originalCreateServer = loadCustomServer();
    const prevTimeout = process.env.H2C_BODY_TIMEOUT_MS;
    // Timeout is captured when custom-server.js is loaded.
    process.env.H2C_BODY_TIMEOUT_MS = "100";
    delete require.cache[require.resolve("../../custom-server.js")];
    require("../../custom-server.js");
    let handlerCalls = 0;
    const server = http.createServer((req, res) => {
      handlerCalls += 1;
      res.end("{}");
    });
    server.on("upgrade", () => { throw new Error("wrapper should intercept h2c"); });
    try {
      const port = await listen(server);
      const socket = net.connect(port, "127.0.0.1");
      await new Promise((resolve, reject) => { socket.once("connect", resolve); socket.once("error", reject); });
      const responseP = waitForResponse(socket, 3000);
      socket.write(h2cHead(port, ["Content-Length: 1000", "Content-Type: application/json"]));
      socket.write("x".repeat(10));
      const response = await responseP;
      expect(response).toMatch(/^HTTP\/1\.1 408 /);
      expect(handlerCalls).toBe(0);
      socket.destroy();
    } finally {
      await new Promise((resolve) => server.close(resolve));
      http.createServer = originalCreateServer;
      if (prevTimeout === undefined) delete process.env.H2C_BODY_TIMEOUT_MS;
      else process.env.H2C_BODY_TIMEOUT_MS = prevTimeout;
    }
  });

  it("still downgrades a small body within the cap", async () => {
    const originalCreateServer = loadCustomServer();
    const seen = {};
    const server = http.createServer(async (req, res) => {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      seen.url = req.url;
      seen.body = Buffer.concat(chunks).toString("utf8");
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ received: seen.body.length }));
    });
    server.on("upgrade", () => { throw new Error("wrapper should intercept h2c"); });
    try {
      const port = await listen(server);
      const body = '{"model":"test"}';
      const socket = net.connect(port, "127.0.0.1");
      await new Promise((resolve, reject) => { socket.once("connect", resolve); socket.once("error", reject); });
      const responseP = waitForResponse(socket);
      socket.write(h2cHead(port, [`Content-Length: ${Buffer.byteLength(body)}`, "Content-Type: application/json"]));
      socket.write(body);
      const response = await responseP;
      expect(response).toMatch(/^HTTP\/1\.1 200 OK/);
      expect(seen.url).toBe("/v1/chat/completions");
      expect(seen.body).toBe(body);
      expect(H2C_MAX_BODY_BYTES).toBe(1024 * 1024);
      socket.destroy();
    } finally {
      await new Promise((resolve) => server.close(resolve));
      http.createServer = originalCreateServer;
    }
  });

  it("rejects a single body chunk larger than the cap before buffering", async () => {
    const originalCreateServer = loadCustomServer();
    let handlerCalls = 0;
    const server = http.createServer((req, res) => {
      handlerCalls += 1;
      res.end("{}");
    });
    server.on("upgrade", () => { throw new Error("wrapper should intercept h2c"); });
    try {
      const port = await listen(server);
      const socket = net.connect(port, "127.0.0.1");
      await new Promise((resolve, reject) => { socket.once("connect", resolve); socket.once("error", reject); });
      const responseP = waitForResponse(socket);
      // Declared small but the first chunk far exceeds it (and the cap).
      socket.write(h2cHead(port, ["Content-Length: 100", "Content-Type: application/json"]));
      socket.write(Buffer.alloc(2 * 1024 * 1024, 0x61));
      const response = await responseP;
      expect(response).toMatch(/^HTTP\/1\.1 400 /);
      expect(handlerCalls).toBe(0);
      socket.destroy();
    } finally {
      await new Promise((resolve) => server.close(resolve));
      http.createServer = originalCreateServer;
    }
  });
});
