// Shared MITM request error responder. Upstream DNS/connect failures map to a
// 502 Bad Gateway so a rejected passthrough promise becomes a normal response
// instead of escaping the async server listener as an unhandled rejection.

const UPSTREAM_ERROR_CODES = new Set([
  "ENOTFOUND",
  "EAI_AGAIN",
  "EAI_NODATA",
  "ETIMEDOUT",
  "ECONNREFUSED",
  "ECONNRESET",
  "EHOSTUNREACH",
  "ENETUNREACH",
]);

function isUpstreamResolutionError(error) {
  const code = String(error?.code || "");
  if (UPSTREAM_ERROR_CODES.has(code)) return true;
  const message = String(error?.message || "");
  return /getaddrinfo|ENOTFOUND|EAI_AGAIN|resolve|DNS/i.test(message);
}

function sendBadGateway(res) {
  if (!res.headersSent) res.writeHead(502, { "Content-Type": "text/plain" });
  if (!res.writableEnded && !res.destroyed) res.end("Bad Gateway");
}

function sendMitmError(res, error) {
  const gateway = isUpstreamResolutionError(error);
  const status = gateway ? 502 : 500;
  if (!res.headersSent) {
    if (gateway) res.writeHead(status, { "Content-Type": "text/plain" });
    else res.writeHead(status, { "Content-Type": "application/json" });
  }
  if (!res.writableEnded && !res.destroyed) {
    if (gateway) res.end("Bad Gateway");
    else res.end(JSON.stringify({ error: { message: error?.message || String(error), type: "mitm_error" } }));
  }
  return status;
}

module.exports = { isUpstreamResolutionError, sendBadGateway, sendMitmError };
