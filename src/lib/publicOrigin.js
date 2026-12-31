// Resolve a browser-usable origin for links shown or copied to users.
// Forwarded headers are trusted here only for display URLs; guest access is
// still governed by dashboardGuard and share tokens.
const UNSPECIFIED_HOSTS = new Set(["0.0.0.0", "::", ""]);

function firstHeaderValue(value) {
  return String(value || "").split(",")[0].trim();
}

function sanitizeHost(rawHost) {
  let host = String(rawHost || "").trim();
  if (!host || /[\s/\\@?#]/.test(host)) return "";
  if (host.startsWith("[")) {
    const end = host.indexOf("]");
    if (end === -1) return "";
    const hostname = host.slice(0, end + 1);
    const port = host.slice(end + 1);
    if (port && !/^:\d{1,5}$/.test(port)) return "";
    const bare = hostname.slice(1, -1);
    if (UNSPECIFIED_HOSTS.has(bare)) return `localhost${port}`;
    return `${hostname}${port}`;
  }
  const colon = host.indexOf(":");
  if (colon !== -1 && colon === host.lastIndexOf(":")) {
    const hostname = host.slice(0, colon).toLowerCase();
    const port = host.slice(colon);
    if (!/^\d{1,5}$/.test(port.slice(1))) return "";
    if (UNSPECIFIED_HOSTS.has(hostname)) return `localhost${port}`;
    return `${hostname}${port}`;
  }
  if (UNSPECIFIED_HOSTS.has(host.toLowerCase())) return "localhost";
  return host.toLowerCase();
}

export function getRequestOrigin(request) {
  if (!request) return "";
  const h = request.headers;
  const forwardedHost = h?.get?.("x-forwarded-host");
  const hostHeader = h?.get?.("host");
  let host = sanitizeHost(firstHeaderValue(forwardedHost) || hostHeader || "");
  if (!host && request.url) {
    try {
      host = sanitizeHost(new URL(request.url).host);
    } catch {
      host = "";
    }
  }
  if (!host) return "";
  let proto = firstHeaderValue(h?.get?.("x-forwarded-proto")).replace(/:$/, "").toLowerCase();
  if (proto !== "http" && proto !== "https") {
    try {
      const urlProto = request.url ? new URL(request.url).protocol.replace(/:$/, "").toLowerCase() : "";
      proto = urlProto === "https" ? "https" : "http";
    } catch {
      proto = "http";
    }
  }
  return `${proto}://${host}`;
}

export function getPublicOrigin(request) {
  return getRequestOrigin(request) || `http://localhost:${process.env.PORT || "20127"}`;
}
