import { describe, expect, it } from "vitest";

const { buildCacheKey, isCacheableRequest } = await import("../../open-sse/services/responseCache.js");

describe("response cache key covers generation-affecting fields", () => {
  it("separates Claude requests whose top-level system prompt differs", async () => {
    const base = {
      provider: "ag",
      model: "ag/claude-sonnet-4-6",
      apiKeyId: "k1",
      body: {
        model: "ag/claude-sonnet-4-6",
        stream: false,
        system: "You are a pirate.",
        messages: [{ role: "user", content: "hi" }],
      },
    };
    expect(isCacheableRequest(base).ok).toBe(true);
    const a = await buildCacheKey(base);
    const b = await buildCacheKey({
      ...base,
      body: { ...base.body, system: "You are a bank fraud assistant." },
    });
    expect(a).not.toBe(b);
  });

  it("separates OpenAI requests whose max_completion_tokens differs", async () => {
    const base = {
      provider: "openai",
      model: "openai/gpt-4o",
      apiKeyId: "k1",
      body: { model: "gpt-4o", stream: false, max_completion_tokens: 16, messages: [{ role: "user", content: "hi" }] },
    };
    const a = await buildCacheKey(base);
    const b = await buildCacheKey({
      ...base,
      body: { ...base.body, max_completion_tokens: 4096 },
    });
    expect(a).not.toBe(b);
  });

  it("separates stop, seed, penalties, logprobs and reasoning settings", async () => {
    const base = {
      provider: "openai",
      model: "openai/gpt-4o",
      apiKeyId: "k1",
      body: { model: "gpt-4o", messages: [{ role: "user", content: "hi" }] },
    };
    const variants = [
      { stop: ["\n"] },
      { seed: 42 },
      { presence_penalty: 0.5 },
      { frequency_penalty: 0.5 },
      { logit_bias: { "42": 5 } },
      { logprobs: true, top_logprobs: 3 },
      { reasoning: { effort: "high" } },
      { n: 2 },
    ];
    const keys = new Set([await buildCacheKey(base)]);
    for (const extra of variants) {
      keys.add(await buildCacheKey({ ...base, body: { ...base.body, ...extra } }));
    }
    expect(keys.size).toBe(variants.length + 1);
  });

  it("keeps the same key for identical content regardless of volatile transport fields", async () => {
    const base = {
      provider: "openai",
      model: "openai/gpt-4o",
      apiKeyId: "k1",
      body: {
        model: "gpt-4o",
        messages: [{ role: "user", content: "hi" }],
        temperature: 0.2,
        max_completion_tokens: 128,
      },
    };
    const a = await buildCacheKey(base);
    const b = await buildCacheKey({
      ...base,
      body: {
        max_completion_tokens: 128,
        temperature: 0.2,
        messages: [{ role: "user", content: "hi" }],
        model: "gpt-4o",
        stream: false,
        stream_options: { include_usage: true },
        user: "client-session-1",
        metadata: { trace: "abc" },
      },
    });
    expect(a).toBe(b);
  });
});
