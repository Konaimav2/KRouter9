// Antigravity rejects (a) adjacent turns sharing a role, (b) turns whose parts are all
// empty, (c) a conversation that starts with the model, and (d) one that ends with it.
// The executor and the OpenAI->Gemini translator share one normalizer for all four.
import { describe, it, expect } from "vitest";
import { normalizeGeminiContents, sanitizeFunctionResponsePayload } from "../../open-sse/translator/formats/gemini.js";
import { openaiToGeminiRequest } from "../../open-sse/translator/request/openai-to-gemini.js";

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


describe("functionResponse `$ref` sanitization", () => {
  const schemaResult = {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    $ref: "#/$defs/Config",
    $defs: { Config: { properties: { a: { $ref: "#/$defs/A" } } } },
    list: [{ $ref: "#/$defs/B" }, "plain", 5, null]
  };

  it("renames `$ref` keys recursively and leaves other values untouched", () => {
    const out = sanitizeFunctionResponsePayload(schemaResult);
    expect(out.$ref).toBeUndefined();
    expect(out._ref).toBe("#/$defs/Config");
    expect(out.$defs.Config.properties.a._ref).toBe("#/$defs/A");
    expect(out.list).toEqual([{ _ref: "#/$defs/B" }, "plain", 5, null]);
    expect(out.$schema).toBe(schemaResult.$schema);
    expect(sanitizeFunctionResponsePayload("str")).toBe("str");
    expect(sanitizeFunctionResponsePayload(null)).toBeNull();
  });

  it("normalizeGeminiContents sanitizes functionResponse without mutating input", () => {
    const contents = [
      { role: "user", parts: [{ text: "go" }] },
      { role: "model", parts: [{ functionCall: { id: "c1", name: "webfetch", args: {} } }] },
      { role: "user", parts: [{ functionResponse: { id: "c1", name: "webfetch", response: { result: schemaResult } } }] }
    ];
    const out = normalizeGeminiContents(contents);
    const resp = out[2].parts[0].functionResponse.response;
    expect(JSON.stringify(resp)).not.toContain('"$ref"');
    expect(resp.result._ref).toBe("#/$defs/Config");
    expect(contents[2].parts[0].functionResponse.response.result.$ref).toBe("#/$defs/Config");
  });

  it("openai -> gemini translation of a JSON-schema tool result carries no `$ref` key", () => {
    const body = {
      messages: [
        { role: "user", content: "fetch it" },
        {
          role: "assistant",
          content: null,
          tool_calls: [{ id: "call_1", type: "function", function: { name: "webfetch", arguments: "{}" } }]
        },
        { role: "tool", tool_call_id: "call_1", content: JSON.stringify(schemaResult) },
        { role: "user", content: "thanks" }
      ]
    };
    const out = openaiToGeminiRequest("gemini-3-flash", body, true);
    const frs = out.contents.flatMap(c => c.parts).filter(p => p.functionResponse);
    expect(frs).toHaveLength(1);
    expect(JSON.stringify(frs[0].functionResponse.response)).not.toContain('"$ref"');
    expect(frs[0].functionResponse.response._ref).toBe("#/$defs/Config");
    expect(frs[0].functionResponse.response.$defs.Config.properties.a._ref).toBe("#/$defs/A");
  });
});
