import { describe, expect, it } from "vitest";
import { openaiToClaudeResponse } from "../../open-sse/translator/response/openai-to-claude.js";
import { FORMATS } from "../../open-sse/translator/formats.js";

function state() {
  return { model: FORMATS.OPENAI, toolCalls: new Map(), nextBlockIndex: 0 };
}

describe("openai→claude whitespace during an open tool_use block (SRouter)", () => {
  it("does not open a text block for a whitespace-only delta mid tool call", () => {
    const s = state();
    const first = openaiToClaudeResponse({
      model: "m",
      choices: [{ index: 0, delta: { tool_calls: [{ index: 0, id: "call_1", function: { name: "get_weather", arguments: "" } }] }, finish_reason: null }],
    }, s);
    expect(first.some((e) => e.type === "content_block_start" && e.content_block?.type === "tool_use")).toBe(true);

    const ws = openaiToClaudeResponse({
      model: "m",
      choices: [{ index: 0, delta: { content: "\n" }, finish_reason: null }],
    }, s);

    expect((ws ?? []).some((e) => e.type === "content_block_start" && e.content_block?.type === "text")).toBe(false);
  });

  it("still opens a text block for whitespace when no tool block is open", () => {
    const s = state();
    const out = openaiToClaudeResponse({
      model: "m",
      choices: [{ index: 0, delta: { content: " " }, finish_reason: null }],
    }, s);
    expect(out.some((e) => e.type === "content_block_start" && e.content_block?.type === "text")).toBe(true);
  });
});
