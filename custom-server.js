const http = require("http");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const { pathToFileURL } = require("url");

const origCreate = http.createServer.bind(http);

// Per-process secret proving x-9r-real-ip was stamped below rather than sent by the client.
// A bare `next start` / `next dev` never loads this file, so it cannot produce a matching
// header even though the env var is inherited by child processes. Named like x-9r-cli-token
// so the request-detail header sanitizer redacts it too.
const PEER_TOKEN = crypto.randomBytes(24).toString("hex");
process.env.NINEROUTER_PEER_TOKEN = PEER_TOKEN;

// h2c downgrade buffers the whole body in memory before the app handler runs.
// Keep that buffer strictly bounded and time-boxed so an unauthenticated peer
// cannot hold sockets open or OOM the process (the app's 25 MB guard runs too late).
const H2C_MAX_BODY_BYTES = 1024 * 1024; // 1 MiB
const H2C_BODY_TIMEOUT_MS = (() => {
  const v = Number(process.env.H2C_BODY_TIMEOUT_MS);
  return Number.isFinite(v) && v > 0 ? v : 10_000;
})();

function rejectH2c(socket, status, message) {
  try {
    socket.on("error", () => {});
    if (!socket.destroyed) {
      const body = JSON.stringify({ error: { message, type: "invalid_request_error" } });
      const reason = http.STATUS_CODES[status] || "Error";
      socket.end(
        `HTTP/1.1 ${status} ${reason}\r\n` +
        `Connection: close\r\n` +
        `Content-Type: application/json\r\n` +
        `Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`
      );
    }
  } catch {
    /* socket already gone */
  }
  const t = setTimeout(() => {
    if (!socket.destroyed) socket.destroy();
  }, 100);
  if (typeof t.unref === "function") t.unref();
}

let backgroundRefreshStarted = false;

function startBackgroundTokenRefreshFromCustomServer() {
  if (backgroundRefreshStarted) return;
  backgroundRefreshStarted = true;
  // Prefer source path (repo / standalone that still has src). Fail-open if missing
  // — initializeApp also starts the same scheduler when the Next app boots.
  const modPath = path.join(__dirname, "src", "sse", "services", "backgroundTokenRefresh.js");
  import(pathToFileURL(modPath).href)
    .then((m) => {
      try {
        m.startBackgroundTokenRefresh();
      } catch (e) {
        console.error("[BackgroundTokenRefresh] start failed:", e && e.message ? e.message : e);
      }
      const stop = () => {
        try {
          m.stopBackgroundTokenRefresh();
        } catch {
          /* ignore */
        }
      };
      process.once("SIGINT", stop);
      process.once("SIGTERM", stop);
    })
    .catch((e) => {
      // Expected in published CLI standalone (src/ not on disk). App bootstrap covers it.
      if (process.env.DEBUG_BACKGROUND_TOKEN_REFRESH) {
        console.error("[BackgroundTokenRefresh] import failed:", e && e.message ? e.message : e);
      }
    });
}

// Wrap Next standalone HTTP server: derive client IP from the TCP socket
// (unspoofable) and strip client-supplied forwarding headers so downstream
// rate-limiting keys on the real peer address instead of attacker-controlled XFF.
http.createServer = (...args) => {
  const handler = args.find((a) => typeof a === "function");
  const rest = args.filter((a) => typeof a !== "function");
  if (!handler) return origCreate(...args);
  const wrapped = (req, res) => {
    const socketIp = req.socket && req.socket.remoteAddress ? req.socket.remoteAddress : "";
    const xff = req.headers["x-forwarded-for"];
    const xRealIp = req.headers["x-real-ip"];
    const viaProxy = !!(xff || xRealIp);
    const isLoopbackProxy = socketIp === "127.0.0.1" || socketIp === "::1" || socketIp === "::ffff:127.0.0.1";
    // Trust forwarding headers only when the TCP peer is a local reverse proxy.
    // Direct/public sockets remain keyed by the unspoofable peer address.
    const proxyIp = xRealIp || (xff ? String(xff).split(",")[0].trim() : "");
    const ip = isLoopbackProxy && proxyIp ? proxyIp : socketIp;
    delete req.headers["x-9r-real-ip"];
    delete req.headers["x-forwarded-for"];
    delete req.headers["x-9r-via-proxy"];
    delete req.headers["x-9r-peer-token"];
    // Strip Next.js internal/preview headers so clients cannot bypass middleware (#6348).
    delete req.headers["x-prerender-revalidate"];
    delete req.headers["x-prerender-revalidate-if-generated"];
    delete req.headers["x-middleware-subrequest"];
    // CLI token is strictly for direct loopback callers, never remote/proxied requests (#6379).
    if (!isLoopbackProxy || viaProxy) {
      delete req.headers["x-9r-cli-token"];
    }
    req.headers["x-9r-real-ip"] = ip;
    req.headers["x-9r-peer-token"] = PEER_TOKEN;
    if (viaProxy) req.headers["x-9r-via-proxy"] = "1";
    return handler(req, res);
  };
  const server = origCreate(...rest, wrapped);
  server.once("listening", () => {
    startBackgroundTokenRefreshFromCustomServer();
  });
  const origEmit = server.emit;
  // JBR 25 sends h2c upgrades that the HTTP/1.1 server would otherwise close.
  server.emit = function (event, ...eventArgs) {
    const [req, socket, head] = eventArgs;
    if (event !== "upgrade" || String(req.headers.upgrade || "").toLowerCase() !== "h2c") {
      return origEmit.call(this, event, ...eventArgs);
    }

    if (req.headers["transfer-encoding"]) {
      rejectH2c(socket, 400, "Chunked h2c upgrade body is not supported");
      return true;
    }
    const hasLengthHeader = req.headers["content-length"] !== undefined;
    const contentLength = hasLengthHeader ? Number(req.headers["content-length"]) : 0;
    if (!Number.isSafeInteger(contentLength) || contentLength < 0) {
      rejectH2c(socket, 400, "Invalid Content-Length");
      return true;
    }
    if (contentLength > H2C_MAX_BODY_BYTES) {
      rejectH2c(socket, 413, `Request body too large: h2c downgrade limit is ${H2C_MAX_BODY_BYTES} bytes`);
      return true;
    }
    const headBuf = Buffer.isBuffer(head) ? head : Buffer.alloc(0);
    if (headBuf.length > contentLength || (!hasLengthHeader && headBuf.length > 0)) {
      rejectH2c(socket, 400, "Unexpected h2c request body bytes");
      return true;
    }

    delete req.headers.upgrade;
    delete req.headers["http2-settings"];
    req.headers.connection = "close";

    const chunks = [];
    let received = 0;
    if (headBuf.length > 0) {
      chunks.push(headBuf);
      received = headBuf.length;
    }
    let settled = false;
    let timer = null;

    const cleanup = () => {
      if (timer) { clearTimeout(timer); timer = null; }
      socket.off("data", onData);
      socket.off("end", onEnd);
      socket.off("error", onError);
      socket.off("close", onClose);
      socket.off("timeout", onTimeout);
      socket.setTimeout(0);
    };
    const fail = (status, message) => {
      if (settled) return;
      settled = true;
      cleanup();
      rejectH2c(socket, status, message);
    };
    const serve = () => {
      if (settled) return;
      settled = true;
      cleanup();
      // Replay the upgraded request through the existing HTTP/1.1 handler.
      const replay = new http.IncomingMessage(socket);
      Object.assign(replay, { method: req.method, url: req.url, headers: req.headers, complete: true });
      if (received) replay.push(Buffer.concat(chunks, received).subarray(0, contentLength));
      replay.push(null);
      const res = new http.ServerResponse(replay);
      res.shouldKeepAlive = false;
      res.assignSocket(socket);
      res.once("finish", () => socket.end());
      Promise.resolve().then(() => wrapped(replay, res)).catch((error) => {
        console.error("Failed to downgrade h2c request", error);
        socket.destroy();
      });
    };
    const onData = (chunk) => {
      if (settled) return;
      if (received + chunk.length > contentLength) {
        fail(400, "h2c request body exceeds Content-Length");
        return;
      }
      if (received + chunk.length > H2C_MAX_BODY_BYTES) {
        fail(413, `Request body too large: h2c downgrade limit is ${H2C_MAX_BODY_BYTES} bytes`);
        return;
      }
      chunks.push(chunk);
      received += chunk.length;
      if (received >= contentLength) serve();
    };
    const onEnd = () => {
      if (!settled) fail(400, "Incomplete h2c request body");
    };
    const onError = () => {
      if (settled) return;
      settled = true;
      cleanup();
      socket.destroy();
    };
    const onClose = () => {
      if (settled) return;
      settled = true;
      cleanup();
    };
    const onTimeout = () => fail(408, "h2c request body timeout");

    if (received >= contentLength) {
      serve();
      return true;
    }
    socket.on("data", onData);
    socket.on("end", onEnd);
    socket.on("error", onError);
    socket.on("close", onClose);
    socket.on("timeout", onTimeout);
    socket.setTimeout(H2C_BODY_TIMEOUT_MS);
    timer = setTimeout(() => {
      if (!settled) fail(408, "h2c request body timeout");
    }, H2C_BODY_TIMEOUT_MS);
    if (typeof timer.unref === "function") timer.unref();
    socket.resume();
    return true;
  };
  return server;
};

if (require.main === module) {
  const standalone = path.join(__dirname, "server.js");
  if (fs.existsSync(standalone)) {
    require(standalone);
  } else {
    // Repo checkout has no standalone build next to us. `next start` builds its HTTP
    // server in-process, so the wrapper above still sanitizes every request.
    const nextBin = require.resolve("next/dist/bin/next");
    process.argv = [process.argv[0], nextBin, "start", ...process.argv.slice(2)];
    require(nextBin);
  }
}
