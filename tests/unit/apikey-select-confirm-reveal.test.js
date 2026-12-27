import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// FR-2 — a raw secret is fetched only after the user explicitly clicks
// Reveal. Selecting a key must never auto-reveal it.
//
// Warm Relay v2 rebuild: the dedicated ApiKeySelect.js component is gone;
// the real consumer is ToolDetailClient.js's key picker, built on the
// shared useOnDemandKey hook (src/shared/hooks/useOnDemandKey.js, unchanged
// by the UI rebuild — it documents "Nothing is revealed on mount or on
// selection" and is the one reveal implementation every consumer shares).
const HOOK_SRC = readFileSync(
  resolve(process.cwd(), "src/shared/hooks/useOnDemandKey.js"),
  "utf8"
);
const SRC = readFileSync(
  resolve(
    process.cwd(),
    "src/app/(dashboard)/dashboard/cli-tools/[toolId]/ToolDetailClient.js"
  ),
  "utf8"
);

describe("API key selector reveal contract", () => {
  it("the shared reveal hook documents no mount/selection-time reveal", () => {
    expect(HOOK_SRC).toContain("Nothing is revealed on mount or on selection");
  });

  it("selecting a stored key never calls reveal()", () => {
    const selectHandler = SRC.slice(
      SRC.indexOf("onChange={(event) => {\n                      setKeyId(event.target.value);"),
      SRC.indexOf("}}", SRC.indexOf("setKeyId(event.target.value);"))
    );
    expect(selectHandler).not.toContain("reveal.reveal(");
  });

  it("reveal() is called only from the explicit Reveal key button", () => {
    const calls = [...SRC.matchAll(/reveal\.reveal\(/g)];
    expect(calls).toHaveLength(1);
    const callIndex = calls[0].index;
    const before = SRC.slice(Math.max(0, callIndex - 120), callIndex);
    const after = SRC.slice(callIndex, callIndex + 300);
    expect(before).toContain("onClick=");
    expect(after).toContain("Reveal key");
  });

  it("changing the custom key field resets the reveal state instead of leaking the prior key", () => {
    expect(SRC).toContain("reveal.reset()");
  });

  it("starts with no key selected (placeholder option, not an implicit first id)", () => {
    expect(SRC).toContain('const [keyId, setKeyId] = useState("")');
    expect(SRC).toContain("None selected");
  });
});
