import { describe, expect, it } from "vitest";

import { isStateGatedProvider } from "../../src/lib/oauth/statePolicy.js";

describe("OAuth state gate policy", () => {
  it("gates providers that round-trip a state", () => {
    for (const provider of ["codex", "xai", "kiro", "claude", "gemini", "iflow", "gitlab"]) {
      expect(isStateGatedProvider(provider)).toBe(true);
    }
  });

  it("exempts providers whose callbacks cannot echo a state", () => {
    for (const provider of ["cline", "clinepass", "kimchi"]) {
      expect(isStateGatedProvider(provider)).toBe(false);
    }
  });
});
