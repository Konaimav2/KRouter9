// A cloaked tool name is "<original>_ide". The normal decloak path goes through
// toolNameMap, but the map can be lost across a retry/reconnect while the model still
// answers with the cloaked name. Forwarding "<tool>_ide" to the client makes Claude Code
// reject the call as an unknown tool, so the suffix is stripped as a last resort. Decoy
// names (real CC tool names the model was told to call) must NOT be rewritten — they are
// meant to reach the client unresolved so it sees "tool unavailable".
import { describe, expect, it } from "vitest";
import { cloakClaudeTools, decloakToolNames, decloakStreamChunk } from "../../open-sse/utils/claudeCloaking.js";
import { CLAUDE_TOOL_SUFFIX, CC_DEFAULT_TOOLS } from "../../open-sse/config/appConstants.js";

const toolUse = (name) => ({ type: "tool_use", id: "t1", name, input: {} });

describe("decloakToolNames with a missing toolNameMap", () => {
  it("keeps a suffix-shaped name when the request was never cloaked (null map)", () => {
    const out = decloakToolNames({ content: [toolUse("open_in_ide")] }, null);
    expect(out.content[0].name).toBe("open_in_ide");
  });

  it("strips the cloak suffix when a cloaked request's map missed the name", () => {
    const out = decloakToolNames({ content: [toolUse("Bash_ide")] }, new Map());
    expect(out.content[0].name).toBe("Bash");
  });

  it("prefers the map when it has the name", () => {
    const map = new Map([["read_ide", "Read"]]);
    const out = decloakToolNames({ content: [toolUse("read_ide")] }, map);
    expect(out.content[0].name).toBe("Read");
  });

  it("leaves a name without the suffix alone", () => {
    const out = decloakToolNames({ content: [toolUse("mcp__exa__search")] }, new Map());
    expect(out.content[0].name).toBe("mcp__exa__search");
  });

  it("never rewrites a decoy tool name", () => {
    const decoy = [...CC_DEFAULT_TOOLS][0];
    const out = decloakToolNames({ content: [toolUse(decoy)] }, null);
    expect(out.content[0].name).toBe(decoy);
  });

  it("does not mangle a bare suffix", () => {
    const out = decloakToolNames({ content: [toolUse(CLAUDE_TOOL_SUFFIX)] }, null);
    expect(out.content[0].name).toBe(CLAUDE_TOOL_SUFFIX);
  });

  it("ignores non tool_use blocks and a missing content array", () => {
    const body = { content: [{ type: "text", text: "hi" }] };
    expect(decloakToolNames(body, null)).toEqual(body);
    expect(() => decloakToolNames({}, null)).not.toThrow();
  });
});

describe("decloakStreamChunk with a missing toolNameMap", () => {
  const start = (name) => ({ type: "content_block_start", content_block: { type: "tool_use", id: "t1", name } });

  it("keeps a suffix-shaped name when never cloaked (null map)", () => {
    expect(decloakStreamChunk(start("open_in_ide"), null).content_block.name).toBe("open_in_ide");
  });

  it("strips the suffix on content_block_start for a cloaked request", () => {
    expect(decloakStreamChunk(start("Grep_ide"), new Map()).content_block.name).toBe("Grep");
  });

  it("strips the suffix even when the map is empty", () => {
    expect(decloakStreamChunk(start("Grep_ide"), new Map()).content_block.name).toBe("Grep");
  });

  it("passes unrelated events through untouched", () => {
    const delta = { type: "content_block_delta", delta: { type: "text_delta", text: "x" } };
    expect(decloakStreamChunk(delta, null)).toBe(delta);
  });

  it("never rewrites a decoy name on the stream path either", () => {
    const decoy = [...CC_DEFAULT_TOOLS][0];
    expect(decloakStreamChunk(start(decoy), null).content_block.name).toBe(decoy);
  });

  it("round-trips with cloakClaudeTools, with and without the map", () => {
    const body = {
      model: "claude-opus-5",
      messages: [{ role: "user", content: "hi" }],
      tools: [{ name: "Bash", description: "run", input_schema: { type: "object", properties: {} } }],
    };
    const { body: cloaked, toolNameMap } = cloakClaudeTools(body);
    const cloakedName = cloaked.tools.find((t) => t.name.startsWith("Bash"))?.name;
    expect(cloakedName).toContain(CLAUDE_TOOL_SUFFIX);
    expect(decloakToolNames({ content: [toolUse(cloakedName)] }, toolNameMap).content[0].name).toBe("Bash");
    expect(decloakToolNames({ content: [toolUse(cloakedName)] }, new Map()).content[0].name).toBe("Bash");
    // never cloaked → untouched
    expect(decloakToolNames({ content: [toolUse(cloakedName)] }, null).content[0].name).toBe(cloakedName);
  });
});
