import { describe, expect, it } from "vitest";

import { needsDoneSentinelForClient } from "../../open-sse/utils/stream.js";
import { FORMATS } from "../../open-sse/translator/formats.js";

// The sentinel is what the client receives, so it follows the CLIENT format.
// Judge finding W4a-R3-3: the previous targetFormat check gave an OpenAI client
// of a Claude provider zero [DONE], and a Gemini client of an OpenAI provider one.
describe("done sentinel decision by client format", () => {
  it("emits for OpenAI chat and Responses clients", () => {
    expect(needsDoneSentinelForClient(FORMATS.OPENAI)).toBe(true);
    expect(needsDoneSentinelForClient(FORMATS.OPENAI_RESPONSES)).toBe(true);
  });

  it("does not emit for Claude, Gemini-family or unknown clients", () => {
    for (const format of [FORMATS.CLAUDE, FORMATS.GEMINI, FORMATS.ANTIGRAVITY, FORMATS.VERTEX, FORMATS.GEMINI_CLI, undefined, null]) {
      expect(needsDoneSentinelForClient(format)).toBe(false);
    }
  });
});
