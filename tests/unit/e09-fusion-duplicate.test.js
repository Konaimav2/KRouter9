import { describe, expect, it, vi } from "vitest";

const { handleFusionChat } = await import("../../open-sse/services/combo.js");

const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };

describe("fusion combo: single surviving panel answer", () => {
  it("returns the already-fetched panel response without calling the model a second time", async () => {
    const calls = [];
    const handleSingleModel = vi.fn(async (_body, model) => {
      calls.push(model);
      if (model === "good/model") {
        return new Response(JSON.stringify({
          id: "chatcmpl-1",
          object: "chat.completion",
          choices: [{ index: 0, message: { role: "assistant", content: "the only answer" }, finish_reason: "stop" }],
        }), { status: 200, headers: { "content-type": "application/json" } });
      }
      return new Response(JSON.stringify({ error: { message: "boom" } }), {
        status: 502, headers: { "content-type": "application/json" },
      });
    });

    const res = await handleFusionChat({
      body: { model: "fusion-combo", stream: false, messages: [{ role: "user", content: "hi" }] },
      models: ["bad/model", "good/model"],
      handleSingleModel,
      log,
      comboName: "fusion-combo",
    });

    expect(res.ok).toBe(true);
    expect(calls.filter((m) => m === "good/model")).toHaveLength(1);
    expect(calls).toHaveLength(2);
    const json = await res.json();
    expect(json.choices[0].message.content).toBe("the only answer");
  });

  it("invokes reserveCall once per panel and judge upstream call", async () => {
    const reserveCall = vi.fn(async () => ({ ok: true }));
    const handleSingleModel = vi.fn(async (_body, model) => {
      if (model === "p/judge") return new Response(JSON.stringify({ choices: [{ message: { content: "final" } }] }), { status: 200 });
      return new Response(JSON.stringify({ choices: [{ message: { content: `ans-${model}` } }] }), { status: 200 });
    });

    await handleFusionChat({
      body: { messages: [{ role: "user", content: "Q" }] },
      models: ["p/a", "p/b"],
      handleSingleModel,
      log,
      judgeModel: "p/judge",
      reserveCall,
    });

    // 2 panel calls + 1 judge call each reserve before dispatch.
    expect(reserveCall).toHaveBeenCalledTimes(3);
    expect(reserveCall.mock.calls.map(([meta]) => meta.model)).toEqual(["p/a", "p/b", "p/judge"]);
  });

  it("refuses the judge call when its per-call budget reservation is denied", async () => {
    const reserveCall = vi.fn(async ({ isPanel }) => (
      isPanel ? { ok: true } : { ok: false, status: 429, message: "API key token quota exhausted" }
    ));
    const handleSingleModel = vi.fn(async (_body, model) => new Response(
      JSON.stringify({ choices: [{ message: { content: `ans-${model}` } }] }),
      { status: 200 }
    ));

    const res = await handleFusionChat({
      body: { messages: [{ role: "user", content: "Q" }] },
      models: ["p/a", "p/b"],
      handleSingleModel,
      log,
      judgeModel: "p/judge",
      reserveCall,
    });

    expect(res.status).toBe(429);
    expect(handleSingleModel.mock.calls.some(([, m]) => m === "p/judge")).toBe(false);
  });
});
