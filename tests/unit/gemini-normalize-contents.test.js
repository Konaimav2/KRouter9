// Antigravity rejects (a) adjacent turns sharing a role, (b) turns whose parts are all
// empty, (c) a conversation that starts with the model, and (d) one that ends with it.
// The executor and the OpenAI->Gemini translator share one normalizer for all four.
import { describe, it, expect } from "vitest";
import { normalizeGeminiContents } from "../../open-sse/translator/formats/gemini.js";

describe("normalizeGeminiContents", () => {
  it("merges adjacent same-role turns", () => {
    const out = normalizeGeminiContents([
      { role: "user", parts: [{ text: "a" }] },
      { role: "user", parts: [{ text: "b" }] },
      { role: "model", parts: [{ text: "c" }] },
    ]);
    // the merged model tail is then closed with a user turn
    expect(out.map((c) => c.role)).toEqual(["user", "model", "user"]);
    expect(out[0].parts.map((p) => p.text)).toEqual(["a", "b"]);
  });

  it("drops turns whose parts are all empty objects", () => {
    const out = normalizeGeminiContents([
      { role: "user", parts: [{ text: "a" }] },
      { role: "model", parts: [{}, {}] },
      { role: "user", parts: [{ text: "b" }] },
    ]);
    // the model turn vanished, so the two user turns collapse into one
    expect(out.map((c) => c.role)).toEqual(["user"]);
    expect(out[0].parts.map((p) => p.text)).toEqual(["a", "b"]);
  });

  it("prepends a user turn when the conversation starts with the model", () => {
    const out = normalizeGeminiContents([
      { role: "model", parts: [{ text: "prefill" }] },
      { role: "user", parts: [{ text: "q" }] },
    ]);
    expect(out[0].role).toBe("user");
    expect(out[1].role).toBe("model");
  });

  it("closes a conversation that ends on the model", () => {
    const out = normalizeGeminiContents([
      { role: "user", parts: [{ text: "q" }] },
      { role: "model", parts: [{ text: "a" }] },
    ]);
    expect(out.at(-1).role).toBe("user");
  });

  it("does not touch a well-formed conversation", () => {
    const input = [
      { role: "user", parts: [{ text: "q" }] },
      { role: "model", parts: [{ text: "a" }] },
      { role: "user", parts: [{ text: "q2" }] },
    ];
    expect(normalizeGeminiContents(input).map((c) => c.role)).toEqual(["user", "model", "user"]);
  });

  it("tolerates null and malformed entries", () => {
    expect(normalizeGeminiContents(null)).toEqual([]);
    expect(normalizeGeminiContents([null, {}, { role: "user" }, { role: "user", parts: [] }])).toEqual([]);
  });

  it("does not mutate the caller's arrays", () => {
    const parts = [{ text: "a" }];
    const input = [{ role: "user", parts }];
    const out = normalizeGeminiContents(input);
    out[0].parts.push({ text: "b" });
    expect(parts).toHaveLength(1);
  });
});
