import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  _resetCommandCodeModelsCache,
  resolveCommandCodeModels,
} from "../../open-sse/services/commandcodeModels.js";

const CATALOG = {
  data: [
    {
      id: "claude-sonnet-5-5",
      name: "Claude Sonnet 5.5",
      context_length: 1000000,
      inputModalities: ["text", "image"],
      reasoningEfforts: ["high"],
      display: { label: "Claude Sonnet 5.5" },
    },
  ],
};

beforeEach(() => {
  _resetCommandCodeModelsCache();
});

describe("CommandCode live catalog resolver hardening", () => {
  it("passes an AbortSignal and returns null when the upstream stalls", async () => {
    let seenSignal = null;
    const fetchImpl = vi.fn((_url, options) => new Promise((_resolve, reject) => {
      seenSignal = options?.signal;
      options.signal.addEventListener("abort", () => reject(options.signal.reason || new Error("aborted")), { once: true });
    }));

    const result = await resolveCommandCodeModels(fetchImpl, { timeoutMs: 15 });
    expect(result).toBeNull();
    expect(seenSignal).toBeInstanceOf(AbortSignal);
    expect(seenSignal.aborted).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("caches a successful catalog briefly and coalesces concurrent misses", async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify(CATALOG), { status: 200 }));

    const first = await resolveCommandCodeModels(fetchImpl);
    const second = await resolveCommandCodeModels(fetchImpl);
    expect(first.models.map((m) => m.id)).toEqual(["claude-sonnet-5-5"]);
    expect(second).toEqual(first);
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    let release;
    const slowFetch = vi.fn(() => new Promise((resolve) => {
      release = () => resolve(new Response(JSON.stringify(CATALOG), { status: 200 }));
    }));
    const pendingA = resolveCommandCodeModels(slowFetch);
    const pendingB = resolveCommandCodeModels(slowFetch);
    expect(slowFetch).toHaveBeenCalledTimes(1);
    release();
    const [a, b] = await Promise.all([pendingA, pendingB]);
    expect(a.models[0].id).toBe("claude-sonnet-5-5");
    expect(b).toEqual(a);
  });

  it("rejects malformed and oversized bodies", async () => {
    const malformed = vi.fn(async () => new Response("not json", { status: 200 }));
    expect(await resolveCommandCodeModels(malformed)).toBeNull();

    const noModels = vi.fn(async () => new Response(JSON.stringify({ data: [] }), { status: 200 }));
    expect(await resolveCommandCodeModels(noModels)).toBeNull();

    const huge = {
      data: [{ id: "big", display: { label: "x".repeat(4096) } }],
    };
    const oversized = vi.fn(async () => new Response(JSON.stringify(huge), { status: 200 }));
    expect(await resolveCommandCodeModels(oversized, { maxBodyBytes: 256 })).toBeNull();
  });

  it("cancels the response body on a non-OK answer", async () => {
    let cancelled = false;
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode("upstream failure"));
      },
      cancel() {
        cancelled = true;
      },
    });
    const fetchImpl = vi.fn(async () => new Response(stream, { status: 503 }));

    expect(await resolveCommandCodeModels(fetchImpl)).toBeNull();
    expect(cancelled).toBe(true);
  });

  it("keeps caches isolated per injected fetch implementation", async () => {
    const fetchA = vi.fn(async () => new Response(JSON.stringify(CATALOG), { status: 200 }));
    const fetchB = vi.fn(async () => new Response(JSON.stringify(CATALOG), { status: 200 }));
    await resolveCommandCodeModels(fetchA);
    await resolveCommandCodeModels(fetchB);
    expect(fetchA).toHaveBeenCalledTimes(1);
    expect(fetchB).toHaveBeenCalledTimes(1);
  });
});
