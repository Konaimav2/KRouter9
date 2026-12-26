import { describe, it, expect, vi } from "vitest";
import {
  checkFallbackError,
  isClientFault,
  isContentPolicyRefusal,
} from "../../open-sse/services/accountFallback.js";
import { handleComboChat } from "../../open-sse/services/combo.js";

// Real OpenCode free-tier 429 payload: the help URL's `utm_medium=refusal`
// query parameter must not be mistaken for a content-policy refusal.
const OPENCODE_FREE_LIMIT =
  '[429]: {"type":"error","error":{"type":"FreeUsageLimitError","message":"Free usage limit reached. Free models work in OpenCode (https://opencode.ai); subscribe to OpenCode Go to keep going: https://opencode.ai/go?utm_source=gateway&utm_medium=refusal&utm_campaign=free-limit"}}';

describe("OpenCode FreeUsageLimitError is a rate limit, not a content refusal", () => {
  it("is retryable and not classified as a content-policy refusal", () => {
    expect(isContentPolicyRefusal(OPENCODE_FREE_LIMIT)).toBe(false);
    expect(isContentPolicyRefusal({ error: { message: OPENCODE_FREE_LIMIT } })).toBe(false);
    expect(isClientFault(429, OPENCODE_FREE_LIMIT)).toBe(false);
    expect(checkFallbackError(429, OPENCODE_FREE_LIMIT).shouldFallback).toBe(true);
  });

  it("combo continues to the next member after the free vision fallback is rate limited", async () => {
    const calls = [];
    const handleSingleModel = vi.fn(async (_body, modelStr) => {
      calls.push(modelStr);
      if (modelStr === "oc/deepseek-v4.1-flash-free") {
        return Response.json({ error: { message: OPENCODE_FREE_LIMIT } }, { status: 429 });
      }
      return Response.json({ choices: [{ message: { content: "Red" } }] }, { status: 200 });
    });

    const response = await handleComboChat({
      body: { stream: false, messages: [{ role: "user", content: "What color is this image?" }] },
      models: ["oc/deepseek-v4.1-flash-free", "miaw/deepseek-v4.1-flash"],
      handleSingleModel,
      log: { info() {}, warn() {} },
      comboStrategy: "fallback",
    });

    expect(response.status).toBe(200);
    expect(calls).toEqual(["oc/deepseek-v4.1-flash-free", "miaw/deepseek-v4.1-flash"]);
  });
});
