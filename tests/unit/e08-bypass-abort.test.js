import { PassThrough } from "node:stream";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  netCalls: 0,
  httpsCalls: 0,
  netConnectBehavior: "pending",
  sockets: [],
  requests: [],
  responseFactory: null,
}));

vi.mock("dns", () => {
  class Resolver {
    setServers() {}
    resolve4(host, cb) { cb(null, ["10.9.9.9"]); }
  }
  return { Resolver, default: { Resolver } };
});

vi.mock("net", () => {
  class Socket {
    connect(port, host, cb) {
      state.netCalls += 1;
      this.connectCb = cb;
      state.sockets.push(this);
      if (state.netConnectBehavior === "connect") cb();
      return this;
    }
    on() { return this; }
    setTimeout(ms, cb) {
      this.timeouts = this.timeouts || [];
      this.timeouts.push({ ms, cb });
      return this;
    }
    destroy() {
      this.destroyed = true;
      return this;
    }
  }
  return { Socket, default: { Socket } };
});

vi.mock("https", () => {
  const request = (opts, cb) => {
    state.httpsCalls += 1;
    const req = {
      opts,
      on() { return this; },
      write() {},
      end() {},
      destroy() { this.destroyed = true; },
    };
    state.requests.push(req);
    if (state.responseFactory) {
      const res = state.responseFactory();
      queueMicrotask(() => cb(res));
    }
    return req;
  };
  return { request, default: { request } };
});

const { FETCH_CONNECT_TIMEOUT_MS } = await import("../../open-sse/config/runtimeConfig.js");
const { proxyAwareFetch } = await import("../../open-sse/utils/proxyFetch.js");

async function waitForNetConnect() {
  for (let i = 0; i < 50 && state.netCalls === 0; i++) {
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  expect(state.netCalls).toBe(1);
}

async function waitForHttpsRequest() {
  for (let i = 0; i < 50 && state.httpsCalls === 0; i++) {
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  expect(state.httpsCalls).toBe(1);
}

beforeEach(() => {
  state.netCalls = 0;
  state.httpsCalls = 0;
  state.netConnectBehavior = "pending";
  state.sockets = [];
  state.requests = [];
  state.responseFactory = null;
});

describe("E08 MITM DNS-bypass fetch honors AbortSignal and connect timeout", () => {
  it("rejects an already-aborted signal without opening a socket or request", async () => {
    const ac = new AbortController();
    ac.abort();
    await expect(
      proxyAwareFetch("https://api2.cursor.sh/v1/test", { method: "POST", body: "{}", signal: ac.signal }, null),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(state.netCalls).toBe(0);
    expect(state.httpsCalls).toBe(0);
  });

  it("destroys the connecting socket and rejects when aborted mid-connect", async () => {
    const ac = new AbortController();
    const pending = proxyAwareFetch(
      "https://api2.cursor.sh/v1/test",
      { method: "POST", body: "{}", signal: ac.signal },
      null,
    );
    await waitForNetConnect();
    ac.abort();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(state.sockets[0].destroyed).toBe(true);
    expect(state.httpsCalls).toBe(0);
  });

  it("times out a hung connect instead of hanging forever", async () => {
    const pending = proxyAwareFetch(
      "https://api2.cursor.sh/v1/test",
      { method: "POST", body: "{}" },
      null,
    );
    const expectation = expect(pending).rejects.toMatchObject({ name: "TimeoutError", code: "ETIMEDOUT" });
    await waitForNetConnect();
    const timer = state.sockets[0].timeouts.find((entry) => entry.ms === FETCH_CONNECT_TIMEOUT_MS);
    expect(timer).toBeTruthy();
    timer.cb();
    await expectation;
    expect(state.sockets[0].destroyed).toBe(true);
    expect(state.httpsCalls).toBe(0);
  });

  it("propagates abort into the resolved response body", async () => {
    state.netConnectBehavior = "connect";
    let upstreamRes;
    state.responseFactory = () => {
      const res = new PassThrough();
      res.statusCode = 200;
      res.statusMessage = "OK";
      res.headers = { "content-type": "application/json" };
      upstreamRes = res;
      return res;
    };
    const ac = new AbortController();
    const response = await proxyAwareFetch(
      "https://api2.cursor.sh/v1/test",
      { method: "GET", signal: ac.signal },
      null,
    );
    expect(response.status).toBe(200);
    await waitForHttpsRequest();
    const reader = response.body.getReader();
    ac.abort();
    await expect(reader.read()).rejects.toMatchObject({ name: "AbortError" });
    expect(upstreamRes.destroyed).toBe(true);
  });
});
