// MITM listener network policy. Hosts-file entries point intercepted domains at
// 127.0.0.1 (see dns/dnsConfig.js), so the server only needs loopback. Binding
// every interface let any LAN peer reach handlers that forward to the router
// with ROUTER_API_KEY (GHSA-qxg2-rm3h-4cxp).
const MITM_BIND_HOST = "127.0.0.1";

function isLoopbackAddress(address) {
  if (typeof address !== "string" || address === "") return false;
  let addr = address.trim().toLowerCase();
  if (addr.startsWith("::ffff:")) addr = addr.slice(7);
  if (addr === "::1" || addr === "0:0:0:0:0:0:0:1") return true;
  const parts = addr.split(".");
  if (parts.length !== 4 || parts[0] !== "127") return false;
  return parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) <= 255);
}

// Defense in depth: drop non-loopback TCP peers before the TLS handshake.
function rejectNonLoopback(socket) {
  if (isLoopbackAddress(socket.remoteAddress)) return true;
  socket.destroy();
  return false;
}

module.exports = { MITM_BIND_HOST, isLoopbackAddress, rejectNonLoopback };
