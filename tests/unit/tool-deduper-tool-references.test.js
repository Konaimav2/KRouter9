// Claude Code's deferred tool loading returns `tool_reference` blocks inside a
// tool_result. When dedupeTools strips a tool the model already loaded, a surviving
// reference names a tool no longer in the request and strict Claude-compatible
// upstreams reject the whole request over it (z.ai 400 code 1210). The reference is
// removed; when nothing remains, a text note stands in — an empty content array is
// itself invalid.
import { describe, expect, it } from "vitest";
import { dedupeTools } from "../../open-sse/utils/toolDeduper.js";
import { CLAUDE_BLOCK } from "../../open-sse/translator/schema/blocks.js";

const tool = (name) => ({ name, description: name, input_schema: { type: "object", properties: {} } });
const exaTools = [tool("mcp__exa__web_search_exa"), tool("mcp__exa__web_fetch_exa")];
const ref = (name) => ({ type: CLAUDE_BLOCK.TOOL_REFERENCE, tool_name: name });
const toolResult = (content) => ({ role: "user", content: [{ type: CLAUDE_BLOCK.TOOL_RESULT, tool_use_id: "t1", content }] });

describe("dedupeTools — tool_reference cleanup", () => {
  it("drops a reference to a stripped tool and keeps the rest of the result", () => {
    const messages = [toolResult([ref("WebSearch"), { type: CLAUDE_BLOCK.TEXT, text: "kept" }])];
    const { stripped } = dedupeTools([...exaTools, tool("WebSearch")], {
      clientTool: "claude", model: "claude-sonnet-4.6", messages,
    });
    expect(stripped).toContain("WebSearch");
    expect(messages[0].content[0].content).toEqual([{ type: CLAUDE_BLOCK.TEXT, text: "kept" }]);
  });

  it("replaces a result that only held stripped references with a text note", () => {
    const messages = [toolResult([ref("WebSearch"), ref("WebFetch")])];
    dedupeTools([...exaTools, tool("WebSearch"), tool("WebFetch")], {
      clientTool: "claude", model: "claude-sonnet-4.6", messages,
    });
    const content = messages[0].content[0].content;
    expect(content).toHaveLength(1);
    expect(content[0].type).toBe(CLAUDE_BLOCK.TEXT);
    expect(content[0].text).toContain("WebSearch");
    expect(content[0].text).toContain("WebFetch");
  });

  it("leaves references to surviving tools alone", () => {
    const kept = ref("mcp__exa__web_search_exa");
    const messages = [toolResult([kept])];
    dedupeTools([...exaTools, tool("WebSearch")], { clientTool: "claude", model: "claude-sonnet-4.6", messages });
    expect(messages[0].content[0].content).toEqual([kept]);
  });

  it("does not touch messages when nothing is stripped", () => {
    const messages = [toolResult([ref("WebSearch")])];
    const before = JSON.stringify(messages);
    const { stripped } = dedupeTools([tool("WebSearch")], { clientTool: "claude", model: "x", messages });
    expect(stripped).toEqual([]);
    expect(JSON.stringify(messages)).toBe(before);
  });

  it("survives a missing messages array", () => {
    expect(() => dedupeTools([...exaTools, tool("WebSearch")], { clientTool: "claude", model: "claude-sonnet-4.6" })).not.toThrow();
  });

  it("leaves references alone when a duplicate tool is dropped (the name still exists)", () => {
    // DeepSeek's same-name dedupe drops the second copy, but a reference by name still
    // resolves to the surviving first copy — only *stripped* names need rewriting.
    const kept = ref("WebSearch");
    const messages = [toolResult([kept])];
    const { stripped } = dedupeTools([tool("WebSearch"), tool("WebSearch")], {
      clientTool: "claude", model: "deepseek-v4.1-flash", messages,
    });
    expect(stripped).toContain("WebSearch");
    expect(messages[0].content[0].content).toEqual([kept]);
  });

  it("ignores non-tool_result blocks and string content", () => {
    const messages = [
      { role: "user", content: "plain" },
      { role: "assistant", content: [{ type: CLAUDE_BLOCK.TEXT, text: ref("WebSearch").tool_name }] },
      { role: "user", content: [{ type: CLAUDE_BLOCK.TOOL_RESULT, tool_use_id: "t1", content: "string content" }] },
    ];
    expect(() => dedupeTools([...exaTools, tool("WebSearch")], { clientTool: "claude", model: "x", messages })).not.toThrow();
    expect(typeof messages[2].content[0].content).toBe("string");
  });
});
