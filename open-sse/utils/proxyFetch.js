import { Readable } from "stream";
import {
  MEMORY_CONFIG,
  FRESH_RETRY_KEEPALIVE_TIMEOUT_MS,
  FETCH_CONNECT_TIMEOUT_MS,
  STALE_SOCKET_ERROR_CODES,
  NON_STALE_SOCKET_ERROR_CODES,
  STALE_SOCKET_ERROR_SUBSTRINGS,
  resolveKeepAliveTimeouts,
  isFreshSocketReplayEnabled,
} from "../config/runtimeConfig.js";
import { dbg } from "./debugLog.js";
import { ensureClaudeCliVersion, applyClaudeCliVersion } from "./claudeCliVersion.js";

const CLAUDE_UA_PROBE = /claude-cli\/\d/;
function hasClaudeCliHeader(headers) {
  if (!headers) return false;
  const values = headers instanceof Headers ? [...headers.values()] : Array.isArray(headers) ? headers.map((h) => h[1]) : Object.values(headers);
  return values.some((v) => typeof v === "string" && CLAUDE_UA_PROBE.test(v));
}

// Max request body for relay egress (Vercel/Cloudflare/Deno edge relays cap
// bodies far below the gateway entry limit; Vercel edge is ~4.5 MB).
export const RELAY_MAX_BODY_BYTES = 4 * 1024 * 1024;

const originalFetch = globalThis.fetch;
const proxyDispatchers = new Map();
const directDispatchers = new Map();

export function resetDirectDispatchersForTests() {
  directDispatchers.clear();
  proxyDispatchers.clear();
}

// A pooled socket that died silently before returning headers looks like one of
// these; DNS/connect/TLS failures are excluded so a real outage is not replayed.
export function isStaleSocketError(error) {
  if (!error || error.name === "AbortError") return false;
  const code = error?.cause?.code || error?.code || "";
  if (NON_STALE_SOCKET_ERROR_CODES.has(code)) return false;
  if (STALE_SOCKET_ERROR_CODES.has(code)) return true;
  const msg = `${error?.message || ""} ${error?.cause?.message || ""}`.toLowerCase();
  return STALE_SOCKET_ERROR_SUBSTRINGS.some((sub) => msg.includes(sub));
}

// Happy eyeballs (RFC 8305): race both address families, fall over in 250ms.
const EYEBALLS_CONNECT = { autoSelectFamily: true, autoSelectFamilyAttemptTimeout: 250 };

function buildConnectOptions() {
  return { ...EYEBALLS_CONNECT };
}

function evictOldest(cacheMap) {
  if (cacheMap.size >= MEMORY_CONFIG.proxyDispatchersMaxSize) {
    cacheMap.delete(cacheMap.keys().next().value);
  }
}

async function getOrCreateDirectAgent(key, keepAliveTimeout, keepAliveMaxTimeout) {
  const cached = directDispatchers.get(key);
  if (cached) return cached;
  const { Agent } = await import("undici");
  evictOldest(directDispatchers);
  const agent = new Agent({
    connect: buildConnectOptions(),
    keepAliveTimeout,
    keepAliveMaxTimeout,
  });
  directDispatchers.set(key, agent);
  return agent;
}

/**
 * Shared direct dispatcher with a capped keep-alive TTL, so idle sockets that
 * upstream edges dropped without a TCP RST are not reused.
 */
export function getDirectDispatcher() {
  const { keepAliveTimeout, keepAliveMaxTimeout } = resolveKeepAliveTimeouts();
  const key = `direct::${keepAliveTimeout}::${keepAliveMaxTimeout}`;
  return getOrCreateDirectAgent(key, keepAliveTimeout, keepAliveMaxTimeout);
}

/**
 * No-keep-alive retry dispatcher (`keepAliveTimeout: 1ms`) — guarantees a fresh
 * TCP/TLS connection after a poisoned pooled socket or a connect timeout.
 */
export function getFreshRetryDispatcher() {
  return getOrCreateDirectAgent(
    "fresh",
    FRESH_RETRY_KEEPALIVE_TIMEOUT_MS,
    FRESH_RETRY_KEEPALIVE_TIMEOUT_MS,
  );
}

function isBodyReplaySafe(body) {
  return !(body && typeof body.getReader === "function" && body.locked);
}

function strictProxyFailure(proxyOptions, proxyUrl, cause) {
  let safeProxy = "configured proxy";
  try {
    const parsed = new URL(proxyUrl);
    safeProxy = `${parsed.protocol}//${parsed.hostname}${parsed.port ? `:${parsed.port}` : ""}`;
  } catch {
    // keep the generic label when the URL cannot be parsed
  }
  const pool = proxyOptions?.connectionProxyPoolName || proxyOptions?.connectionProxyPoolId || "bound pool";
  const err = new Error(
    `Egress is bound to proxy pool "${pool}" (${safeProxy}) but the proxy failed: ${cause?.message || String(cause)}. Refusing direct egress.`
  );
  err.code = "PROXY_STRICT_FAILED";
  err.status = 503;
  return err;
}

// ─── TLS fingerprinting via got-scraping (browser-like JA3) ───────────────
// Disabled: not in use. Kept commented for future re-enable.
// Restore the original block to re-enable per-host JA3 spoofing.
/*
let _gotScraping = null;
let _gotScrapingChecked = false;
const _gotScrapingLoggedHosts = new Set();

async function getGotScraping() {
  if (_gotScrapingChecked) return _gotScraping;
  _gotScrapingChecked = true;
  try {
    const mod = await import("got-scraping");
    _gotScraping = typeof mod.gotScraping === "function" ? mod.gotScraping : null;
    if (_gotScraping) dbg("TLS", "got-scraping loaded (browser-like JA3 enabled)");
  } catch (e) {
    console.warn(`[ProxyFetch] got-scraping unavailable, falling back to native fetch: ${e.message}`);
    _gotScraping = null;
  }
  return _gotScraping;
}

async function gotScrapingFetch(url, options) {
  const gs = await getGotScraping();
  if (!gs) return null;

  const method = (options.method || "GET").toUpperCase();
  const headersInit = options.headers || {};
  const headers = headersInit instanceof Headers
    ? Object.fromEntries(headersInit.entries())
    : { ...headersInit };

  return new Promise((resolve, reject) => {
    let settled = false;
    const stream = gs.stream({
      url,
      method,
      headers,
      body: method === "GET" || method === "HEAD" ? undefined : options.body,
      throwHttpErrors: false,
      retry: { limit: 0 },
      timeout: { request: undefined },
      followRedirect: false,
      decompress: true,
    });

    if (options.signal) {
      const onAbort = () => { try { stream.destroy(new Error("aborted")); } catch { } };
      if (options.signal.aborted) onAbort();
      else options.signal.addEventListener("abort", onAbort, { once: true });
    }

    stream.once("response", (res) => {
      if (settled) return;
      settled = true;
      const resHeaders = new Headers();
      for (const [k, v] of Object.entries(res.headers || {})) {
        if (Array.isArray(v)) v.forEach((x) => resHeaders.append(k, String(x)));
        else if (v != null) resHeaders.set(k, String(v));
      }
      const body = Readable.toWeb(stream);
      resolve(new Response(body, { status: res.statusCode, statusText: res.statusMessage || "", headers: resHeaders }));
    });

    stream.once("error", (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

async function tryGotScrapingFetch(url, options) {
  try {
    const res = await gotScrapingFetch(url, options);
    if (res) {
      try {
        const host = new URL(typeof url === "string" ? url : url.toString()).hostname;
        if (!_gotScrapingLoggedHosts.has(host)) {
          _gotScrapingLoggedHosts.add(host);
          dbg("TLS", `using got-scraping for ${host}`);
        }
      } catch { }
    }
    return res;
  } catch (e) {
    console.warn(`[ProxyFetch] got-scraping request failed, fallback to native fetch: ${e.message}`);
    return null;
  }
}
*/

// DNS cache — use Map to avoid prototype pollution via malformed hostnames
const DNS_CACHE = new Map();
const MITM_BYPASS_HOSTS = [
  "cloudcode-pa.googleapis.com",
  "daily-cloudcode-pa.googleapis.com",
  "api.individual.githubcopilot.com",
  "q.us-east-1.amazonaws.com",
  "codewhisperer.us-east-1.amazonaws.com",
  "api2.cursor.sh",
];
const GOOGLE_DNS_SERVERS = ["8.8.8.8", "8.8.4.4"];
const HTTPS_PORT = 443;
const HTTP_SUCCESS_MIN = 200;
const HTTP_SUCCESS_MAX = 300;

function normalizeString(value) {
  if (value === undefined || value === null) return "";
  return String(value).trim();
}

/**
 * Resolve real IP using Google DNS (bypass system DNS)
 */
async function resolveRealIP(hostname) {
  const cached = DNS_CACHE.get(hostname);
  if (cached && Date.now() < cached.expiry) return cached.ip;

  try {
    const dns = await import("dns");
    const { promisify } = await import("util");
    const resolver = new dns.Resolver();
    resolver.setServers(GOOGLE_DNS_SERVERS);
    const resolve4 = promisify(resolver.resolve4.bind(resolver));
    const addresses = await resolve4(hostname);
    DNS_CACHE.set(hostname, { ip: addresses[0], expiry: Date.now() + MEMORY_CONFIG.dnsCacheTtlMs });
    return addresses[0];
  } catch (error) {
    console.warn(`[ProxyFetch] DNS resolve failed for ${hostname}:`, error.message);
    return null;
  }
}

/**
 * Check if request should bypass MITM DNS redirect
 */
function shouldBypassMitmDns(url) {
  try {
    const hostname = new URL(url).hostname;
    return MITM_BYPASS_HOSTS.some(host => hostname.includes(host));
  } catch { return false; }
}

function shouldBypassByNoProxy(targetUrl, noProxyValue) {
  const noProxy = normalizeString(noProxyValue);
  if (!noProxy) return false;

  let hostname;
  try { hostname = new URL(targetUrl).hostname.toLowerCase(); } catch { return false; }
  const patterns = noProxy.split(",").map((p) => p.trim().toLowerCase()).filter(Boolean);

  return patterns.some((pattern) => {
    if (pattern === "*") return true;
    if (pattern.startsWith(".")) return hostname.endsWith(pattern) || hostname === pattern.slice(1);
    return hostname === pattern || hostname.endsWith(`.${pattern}`);
  });
}

/**
 * Get proxy URL from environment
 */
function getEnvProxyUrl(targetUrl) {
  const noProxy = process.env.NO_PROXY || process.env.no_proxy;
  if (shouldBypassByNoProxy(targetUrl, noProxy)) return null;

  let protocol;
  try { protocol = new URL(targetUrl).protocol; } catch { return null; }

  if (protocol === "https:") {
    return process.env.HTTPS_PROXY || process.env.https_proxy ||
      process.env.ALL_PROXY || process.env.all_proxy;
  }

  return process.env.HTTP_PROXY || process.env.http_proxy ||
    process.env.ALL_PROXY || process.env.all_proxy;
}

/**
 * Normalize proxy URL (allow host:port)
 */
function normalizeProxyUrl(proxyUrl) {
  const normalizedInput = normalizeString(proxyUrl);
  if (!normalizedInput) return null;

  try {

    new URL(normalizedInput);
    return normalizedInput;
  } catch {
    // Allow "127.0.0.1:7890" style values
    return `http://${normalizedInput}`;
  }
}

function resolveConnectionProxyUrl(targetUrl, proxyOptions) {
  const enabled = proxyOptions?.enabled === true || proxyOptions?.connectionProxyEnabled === true;
  if (!enabled) return null;

  const proxyUrlRaw = normalizeString(proxyOptions?.url ?? proxyOptions?.connectionProxyUrl);
  if (!proxyUrlRaw) return null;

  const noProxy = normalizeString(proxyOptions?.noProxy ?? proxyOptions?.connectionNoProxy);
  if (noProxy && shouldBypassByNoProxy(targetUrl, noProxy)) return null;

  return normalizeProxyUrl(proxyUrlRaw);
}

/**
 * Create proxy dispatcher lazily (undici-compatible)
 */
async function getDispatcher(proxyUrl, forceFreshSocket = false) {
  const normalized = normalizeProxyUrl(proxyUrl);
  if (!normalized) {
    return forceFreshSocket ? getFreshRetryDispatcher() : getDirectDispatcher();
  }

  if (!proxyDispatchers.has(normalized)) {
    // Evict oldest entry if max size reached
    if (proxyDispatchers.size >= MEMORY_CONFIG.proxyDispatchersMaxSize) {
      proxyDispatchers.delete(proxyDispatchers.keys().next().value);
    }
    const { ProxyAgent } = await import("undici");
    proxyDispatchers.set(normalized, new ProxyAgent({ uri: normalized, connect: EYEBALLS_CONNECT }));
  }

  return proxyDispatchers.get(normalized);
}

/**
 * Run the fetch, replaying once on a fresh socket when a pooled keep-alive socket
 * died silently. Direct path only: a proxy connection's socket lifecycle belongs
 * to the proxy agent, and a replay would double-send.
 */
async function fetchWithKeepAliveRecovery(url, options, proxyUrl, forceFreshSocket = false) {
  try {
    const dispatcher = await getDispatcher(proxyUrl, forceFreshSocket && !proxyUrl);
    return await originalFetch(url, { ...options, dispatcher });
  } catch (err) {
    if (
      !proxyUrl
      && !forceFreshSocket
      && !options.signal?.aborted
      && isBodyReplaySafe(options.body)
      && isFreshSocketReplayEnabled()
      && isStaleSocketError(err)
    ) {
      dbg("FETCH", `stale keep-alive socket (${err.cause?.code || err.code || err.message}), retrying fresh: ${url}`);
      return fetchWithKeepAliveRecovery(url, options, proxyUrl, true);
    }
    throw err;
  }
}

function makeAbortError(signal) {
  const reason = signal?.reason;
  if (reason && typeof reason === "object" && reason.name === "AbortError") return reason;
  const err = new Error("The operation was aborted");
  err.name = "AbortError";
  if (reason !== undefined) err.cause = reason;
  return err;
}

function isBypassFatalError(error, signal) {
  return signal?.aborted
    || error?.name === "AbortError"
    || error?.name === "TimeoutError"
    || error?.code === "ETIMEDOUT";
}

/**
 * Create HTTPS request with manual socket connection (bypass DNS).
 * Honors options.signal (rejects upfront if aborted, destroys socket/request
 * on abort, propagates abort into the response body) and enforces a connect
 * timeout so a hung target can never pin the request forever.
 */
async function createBypassRequest(parsedUrl, realIP, options) {
  const signal = options?.signal;
  if (signal?.aborted) throw makeAbortError(signal);

  const httpsModule = await import("https");
  const netModule = await import("net");
  // CJS modules expose exports via .default in ESM dynamic import context
  const https = httpsModule.default ?? httpsModule;
  const net = netModule.default ?? netModule;

  return new Promise((resolve, reject) => {
    let settled = false;
    let socket = null;
    let req = null;
    let res = null;
    let connectTimer = null;

    const removeAbortListener = () => {
      try { signal?.removeEventListener?.("abort", onAbort); } catch { /* noop */ }
    };
    const destroyAll = (err) => {
      try { req?.destroy?.(err); } catch { /* noop */ }
      try { res?.destroy?.(err); } catch { /* noop */ }
      try { socket?.destroy?.(); } catch { /* noop */ }
    };
    const clearConnectTimer = () => {
      if (connectTimer) clearTimeout(connectTimer);
      connectTimer = null;
    };
    const fail = (err) => {
      if (settled) {
        // Response already handed to the caller: propagate the failure into
        // the in-flight body stream.
        destroyAll(err);
        return;
      }
      settled = true;
      clearConnectTimer();
      removeAbortListener();
      destroyAll(err);
      reject(err);
    };
    const onAbort = () => {
      fail(makeAbortError(signal));
    };
    const onConnectTimeout = () => {
      const err = new Error(`MITM bypass connect timed out after ${FETCH_CONNECT_TIMEOUT_MS}ms`);
      err.name = "TimeoutError";
      err.code = "ETIMEDOUT";
      fail(err);
    };

    if (signal) {
      if (signal.aborted) {
        fail(makeAbortError(signal));
        return;
      }
      signal.addEventListener?.("abort", onAbort, { once: true });
    }

    connectTimer = setTimeout(onConnectTimeout, FETCH_CONNECT_TIMEOUT_MS);
    connectTimer?.unref?.();

    socket = new net.Socket();
    if (typeof socket.setTimeout === "function") {
      socket.setTimeout(FETCH_CONNECT_TIMEOUT_MS, onConnectTimeout);
    }

    socket.connect(HTTPS_PORT, realIP, () => {
      if (settled) {
        try { socket.destroy(); } catch { /* noop */ }
        return;
      }
      clearConnectTimer();
      if (typeof socket.setTimeout === "function") socket.setTimeout(0);

      const reqOptions = {
        socket,
        // SNI + cert hostname are validated against the hostname the caller
        // asked for, not the IP we connected to. This keeps the DNS-bypass
        // (avoiding /etc/hosts MITM) while still rejecting on-path attackers
        // that present a different cert. The MITM_BYPASS_HOSTS targets are
        // all public-CA-issued (Google / GitHub / AWS / Cursor) so default
        // verification works without any extra trust store.
        servername: parsedUrl.hostname,
        path: parsedUrl.pathname + parsedUrl.search,
        method: options.method || "POST",
        headers: {
          ...options.headers,
          Host: parsedUrl.hostname,
        },
      };

      try {
        req = https.request(reqOptions, (incoming) => {
          if (settled) {
            try { incoming.destroy?.(); } catch { /* noop */ }
            return;
          }
          res = incoming;
          const cleanupBodyAbort = () => removeAbortListener();
          try { res.once?.("close", cleanupBodyAbort); } catch { /* noop */ }
          try { res.once?.("end", cleanupBodyAbort); } catch { /* noop */ }
          if (signal?.aborted) {
            fail(makeAbortError(signal));
            return;
          }
          settled = true;
          const response = {
            ok: res.statusCode >= HTTP_SUCCESS_MIN && res.statusCode < HTTP_SUCCESS_MAX,
            status: res.statusCode,
            statusText: res.statusMessage,
            headers: new Map(Object.entries(res.headers)),
            body: Readable.toWeb(res),
            text: async () => {
              const chunks = [];
              for await (const chunk of res) chunks.push(chunk);
              return Buffer.concat(chunks).toString();
            },
            json: async () => JSON.parse(await response.text()),
          };
          resolve(response);
        });
      } catch (err) {
        fail(err);
        return;
      }

      req.on("error", fail);
      if (options.body) {
        req.write(typeof options.body === "string" ? options.body : JSON.stringify(options.body));
      }
      req.end();
    });

    socket.on("error", fail);
  });
}

export async function proxyAwareFetch(url, options = {}, proxyOptions = null) {
  // Keep the spoofed Claude Code version current (new models require a minimum CLI
  // version). Refresh in the background: the request uses the version already known, so
  // an unreachable npm registry can never add latency to the chat path.
  if (hasClaudeCliHeader(options?.headers)) {
    void ensureClaudeCliVersion(originalFetch);
    options = { ...options, headers: applyClaudeCliVersion(options.headers) };
  }
  const targetUrl = typeof url === "string" ? url : url.toString();

  // Vercel relay: forward request via relay headers
  const vercelRelayUrl = normalizeString(proxyOptions?.vercelRelayUrl);
  if (vercelRelayUrl) {
    // Edge relays cap request bodies far below our entry limit (~4.5 MB on
    // Vercel). Fail fast with a clear 413 instead of burning quota on a hop
    // that is guaranteed to reject.
    const relayBody = options.body;
    const relayBytes = typeof relayBody === "string"
      ? Buffer.byteLength(relayBody, "utf8")
      : relayBody?.byteLength ?? relayBody?.length ?? 0;
    if (relayBytes > RELAY_MAX_BODY_BYTES) {
      const err = new Error(
        `Request body too large for relay egress: ${relayBytes} bytes (relay limit ${RELAY_MAX_BODY_BYTES} bytes)`
      );
      err.code = "RELAY_PAYLOAD_TOO_LARGE";
      err.status = 413;
      throw err;
    }
    const parsed = new URL(targetUrl);
    const relayHeaders = {
      ...options.headers,
      "x-relay-target": `${parsed.protocol}//${parsed.host}`,
      "x-relay-path": `${parsed.pathname}${parsed.search}`,
    };
    return originalFetch(vercelRelayUrl, { ...options, headers: relayHeaders });
  }

  const connectionProxyUrl = resolveConnectionProxyUrl(targetUrl, proxyOptions);
  const envProxyUrl = connectionProxyUrl ? null : normalizeProxyUrl(getEnvProxyUrl(targetUrl));
  const proxyUrl = connectionProxyUrl || envProxyUrl;
  const forceFreshSocket = proxyOptions?.forceFreshSocket === true || options?.forceFreshSocket === true;

  // MITM DNS bypass: for known MITM-intercepted hosts, resolve real IP to avoid DNS spoof
  if (shouldBypassMitmDns(targetUrl)) {
    if (proxyUrl) {
      // Proxy resolves DNS externally (not affected by /etc/hosts) — use proxy directly
      try {
        return await fetchWithKeepAliveRecovery(url, options, proxyUrl, forceFreshSocket);
      } catch (proxyError) {
        if (proxyOptions?.strictProxy === true) {
          throw strictProxyFailure(proxyOptions, proxyUrl, proxyError);
        }
        console.warn(`[ProxyFetch] Proxy failed, falling back to direct bypass: ${proxyError.message}`);
      }
    }
    // No proxy — manually resolve real IP to bypass DNS spoof
    try {
      if (options?.signal?.aborted) throw makeAbortError(options.signal);
      const parsedUrl = new URL(targetUrl);
      const realIP = await resolveRealIP(parsedUrl.hostname);
      if (realIP) return await createBypassRequest(parsedUrl, realIP, options);
    } catch (error) {
      // Aborts and connect timeouts must surface to the caller instead of
      // silently retrying via the native fetch path.
      if (isBypassFatalError(error, options?.signal)) throw error;
      console.warn(`[ProxyFetch] MITM bypass failed: ${error.message}`);
    }
  }

  if (proxyUrl) {
    try {
      return await fetchWithKeepAliveRecovery(url, options, proxyUrl, forceFreshSocket);
    } catch (proxyError) {
      // If strictProxy is enabled, fail hard instead of falling back to direct
      if (proxyOptions?.strictProxy === true) {
        throw strictProxyFailure(proxyOptions, proxyUrl, proxyError);
      }
      console.warn(`[ProxyFetch] Proxy failed, falling back to direct: ${proxyError.message}`);
      return fetchWithKeepAliveRecovery(url, options, null, forceFreshSocket);
    }
  }

  // got-scraping disabled — use native fetch directly
  // (Re-enable per-host by wrapping with tryGotScrapingFetch when needed)
  return fetchWithKeepAliveRecovery(url, options, null, forceFreshSocket);
}

/**
 * Patched global fetch with env-proxy support and MITM DNS bypass
 */
async function patchedFetch(url, options = {}) {
  return proxyAwareFetch(url, options, null);
}

// Idempotency guard — only patch once to avoid wrapping multiple times
if (globalThis.fetch !== patchedFetch) {
  globalThis.fetch = patchedFetch;
}

export default patchedFetch;
