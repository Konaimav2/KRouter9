// MITM server must listen on loopback only and drop non-loopback peers.
// server.js has side effects at require time (kills and binds port 443), so its
// wiring is checked as text (tripwire) and the policy module is exercised on real
// sockets on an OS-assigned port. Runtime proof of server.js itself on :443 is W2.
import { describe, it, expect, vi, afterEach } from "vitest";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, "../..");
const { MITM_BIND_HOST, isLoopbackAddress, rejectNonLoopback } = require(path.join(root, "src/mitm/loopback.js"));
const serverSrc = fs.readFileSync(path.join(root, "src/mitm/server.js"), "utf8");
const dnsSrc = fs.readFileSync(path.join(root, "src/mitm/dns/dnsConfig.js"), "utf8");

describe("server.js wiring tripwire (static; runtime proof in W2)", () => {
  it("binds to 127.0.0.1", () => {
    expect(MITM_BIND_HOST).toBe("127.0.0.1");
  });

  it("passes the bind host to every server.listen call", () => {
    const calls = serverSrc.match(/server\.listen\([^)]*/g) || [];
    expect(calls.length).toBeGreaterThan(0);
    for (const call of calls) expect(call).toMatch(/server\.listen\(LOCAL_PORT,\s*MITM_BIND_HOST\b/);
  });

  it("wires the non-loopback rejection on raw TCP connections", () => {
    expect(serverSrc).toMatch(/server\.on\("connection",\s*rejectNonLoopback\)/);
  });

  it("hosts-file entries still target 127.0.0.1, so loopback bind keeps interception working", () => {
    expect(dnsSrc).toContain("`127.0.0.1 ${h}`");
  });
});

describe("isLoopbackAddress", () => {
  it.each(["127.0.0.1", "127.1.2.3", "::1", "::ffff:127.0.0.1", "0:0:0:0:0:0:0:1"])("accepts %s", (a) => {
    expect(isLoopbackAddress(a)).toBe(true);
  });

  it.each(["192.168.1.5", "10.0.0.2", "::ffff:192.168.1.5", "fe80::1", "0.0.0.0", "128.0.0.1", "127.0.0.256", "", undefined, null])(
    "rejects %s",
    (a) => {
      expect(isLoopbackAddress(a)).toBe(false);
    },
  );
});

describe("rejectNonLoopback", () => {
  it("destroys a LAN peer socket", () => {
    const socket = { remoteAddress: "192.168.1.20", destroy: vi.fn() };
    expect(rejectNonLoopback(socket)).toBe(false);
    expect(socket.destroy).toHaveBeenCalledTimes(1);
  });

  it("keeps a loopback peer socket", () => {
    const socket = { remoteAddress: "::ffff:127.0.0.1", destroy: vi.fn() };
    expect(rejectNonLoopback(socket)).toBe(true);
    expect(socket.destroy).not.toHaveBeenCalled();
  });
});

function firstLanIpv4() {
  for (const addrs of Object.values(os.networkInterfaces())) {
    for (const a of addrs || []) if (a.family === "IPv4" && !a.internal) return a.address;
  }
  return null;
}

describe("loopback policy, live sockets", () => {
  const lanIp = firstLanIpv4();
  if (!lanIp) console.warn("[mitm-bind-loopback] no non-internal IPv4 on this host: LAN cases skipped");
  const servers = [];

  // Echo only on received data: a socket destroyed by rejectNonLoopback never emits
  // "data", so no bytes can come back from a rejected peer.
  async function startServer(host) {
    const server = net.createServer();
    server.on("connection", rejectNonLoopback);
    server.on("connection", (socket) => {
      socket.on("data", (d) => socket.write(d));
      socket.on("error", () => {});
    });
    servers.push(server);
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, host, resolve);
    });
    return server.address().port;
  }

  // Resolves { data, error } once the client socket closes or errors.
  function probe(host, port) {
    return new Promise((resolve) => {
      let data = "";
      let error = null;
      const client = net.connect({ host, port });
      const timer = setTimeout(() => client.destroy(new Error("probe timeout")), 3000);
      client.on("connect", () => client.write("x"));
      client.on("data", (d) => {
        data += d.toString();
        client.end();
      });
      client.on("error", (e) => { error = e; });
      client.on("close", () => {
        clearTimeout(timer);
        resolve({ data, error });
      });
    });
  }

  afterEach(async () => {
    await Promise.all(servers.splice(0).map((s) => new Promise((r) => s.close(() => r()))));
  });

  it("(a) bound to MITM_BIND_HOST: a loopback client gets the echo", async () => {
    const port = await startServer(MITM_BIND_HOST);
    const res = await probe("127.0.0.1", port);
    expect(res.error).toBeNull();
    expect(res.data).toBe("x");
  });

  it.skipIf(!lanIp)("(b) bound to MITM_BIND_HOST: the LAN address is refused", async () => {
    const port = await startServer(MITM_BIND_HOST);
    const res = await probe(lanIp, port);
    expect(res.data).toBe("");
    expect(res.error?.code).toBe("ECONNREFUSED");
  });

  it.skipIf(!lanIp)("(c) bound to 0.0.0.0: rejectNonLoopback drops a LAN peer, loopback still echoes", async () => {
    const port = await startServer("0.0.0.0");
    const lan = await probe(lanIp, port);
    expect(lan.data).toBe("");
    const loop = await probe("127.0.0.1", port);
    expect(loop.error).toBeNull();
    expect(loop.data).toBe("x");
  });
});
