// B1 regression: a tool parameter literally named `properties` (and other
// keyword-named params such as format/title/default) must survive every schema
// cleaning phase. The parent's `properties` map is not itself a schema node.
import { describe, it, expect } from "vitest";
import { cleanJSONSchemaForAntigravity } from "../../open-sse/translator/formats/gemini.js";
import { openaiToGeminiRequest } from "../../open-sse/translator/request/openai-to-gemini.js";

function baseSchema() {
  return {
    type: "object",
    properties: {
      properties: {
        type: "object",
        description: "props",
        properties: { a: { type: "string" } },
        required: ["a"],
      },
      format: { type: "string", description: "formatting mode" },
      title: { type: "string", description: "a title" },
      default: { type: "string", description: "a default value" },
      other: { type: "string" },
    },
    required: ["properties", "format", "title", "default", "other"],
  };
}

describe("Gemini schema cleaner preserves literal `properties` tool parameter (B1)", () => {
  it("cleanJSONSchemaForAntigravity keeps the properties param and its nested schema", () => {
    const out = cleanJSONSchemaForAntigravity(structuredClone(baseSchema()));
    expect(out.properties.properties).toBeDefined();
    expect(out.properties.properties.type).toBe("object");
    expect(out.properties.properties.properties.a.type).toBe("string");
    expect(out.properties.properties.required).toEqual(["a"]);
    expect(out.required).toEqual(["properties", "format", "title", "default", "other"]);
  });

  it("does not inject a phantom type parameter into the properties map", () => {
    const out = cleanJSONSchemaForAntigravity(structuredClone(baseSchema()));
    expect(Object.keys(out.properties)).not.toContain("type");
    expect(out.properties.type).toBeUndefined();
  });

  it("keeps params literally named format, title and default", () => {
    const out = cleanJSONSchemaForAntigravity(structuredClone(baseSchema()));
    expect(out.properties.format).toEqual({ type: "string", description: "formatting mode" });
    expect(out.properties.title).toEqual({ type: "string", description: "a title" });
    expect(out.properties.default).toEqual({ type: "string", description: "a default value" });
    expect(out.properties.other).toEqual({ type: "string" });
  });

  it("preserves nested literal properties parameter through openai -> gemini tools", () => {
    const body = {
      messages: [{ role: "user", content: "call the tool" }],
      tools: [{
        type: "function",
        function: { name: "inspect", description: "Inspect a document", parameters: baseSchema() },
      }],
    };
    const out = openaiToGeminiRequest("gemini-2.5-pro", body, false);
    const params = out.tools[0].functionDeclarations[0].parameters;
    expect(params.properties.properties).toBeDefined();
    expect(params.properties.properties.type).toBe("object");
    expect(params.properties.properties.properties.a.type).toBe("string");
    expect(params.properties.format).toBeDefined();
    expect(params.properties.title).toBeDefined();
    expect(params.properties.default).toBeDefined();
    expect(params.required).toEqual(["properties", "format", "title", "default", "other"]);
    expect(Object.keys(params.properties)).not.toContain("type");
  });
});
