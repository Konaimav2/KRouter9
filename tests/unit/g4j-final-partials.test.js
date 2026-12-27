import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

// Wave G4J — final partials.
//
// (1) A selection change always drops the stale cached/revealed key (never a
//     stale reveal survives onto a newly selected key).
// (2) Non-OK key-list responses enter error state (never settled-empty);
//     settled-empty requires a selected stored key.
//
// Warm Relay v2 rebuild: the four media example cards share one hook
// (useExampleEnv in exampleShared.js) instead of each reimplementing this
// wiring; there is no longer a manual-paste API key field on those cards
// specifically (the per-card `apiKey`/`manualKey` state from the old
// EmbeddingExampleCard.js is gone) — every media example card now resolves
// strictly from stored gateway keys, with "No API keys yet" + a link to
// create one as the explicit empty state (exampleShared.js: "No API keys
// yet."). That is an architecture simplification, not a dropped guard: the
// real property this test protects — never submit with nothing resolved,
// never silently treat an empty/failed key list as "OK to run" — still
// holds, and Mitm (a standalone flow, not a shared-hook consumer) keeps its
// own manual-entry fallback unchanged.

const SRC = new URL("../../src/", import.meta.url).pathname;
const SHARED_HOOK = "app/(dashboard)/dashboard/media-providers/[kind]/[id]/components/exampleShared.js";
const MITM = "app/(dashboard)/dashboard/mitm/MitmPageClient.js";
const COMBO = "app/(dashboard)/dashboard/media-providers/components/MediaComboClient.js";

const read = (p) => fs.readFileSync(path.join(SRC, p), "utf8");

describe("G4J(1): a selection change always drops the stale reveal cache", () => {
  it("exampleShared: selectKey() resets the on-demand cache before anything else", () => {
    const s = read(SHARED_HOOK);
    expect(s).toMatch(/const selectKey = \(id\) => \{\s*setSelectedKeyId\(id\);\s*onDemand\.reset\(\);\s*\};/);
  });

  it("mitm: a new key list drops the cached/revealed key and clears stale selection", () => {
    const s = read(MITM);
    expect(s).toMatch(/setSelectedKeyId\(pickDefaultKeyId\(keys\) \|\| ""\);\s*onDemand\.reset\(\);/);
  });
});

describe("G4J(2a): non-OK key-list responses enter error state, never settled-empty", () => {
  it("exampleShared: fetchKeys throws on a non-OK response before reading keys, caught into keysError", () => {
    const s = read(SHARED_HOOK);
    const fetchKeysFn = s.slice(s.indexOf("const fetchKeys ="), s.indexOf("const retryKeys ="));
    expect(fetchKeysFn).toMatch(/if \(!res\.ok\) throw new Error/);
    expect(fetchKeysFn).toMatch(/catch \(error\) \{\s*setKeysLoading\(false\);\s*setKeysError\(/);
  });

  it("combo: non-OK key list already enters error state (pinned)", () => {
    const s = read(COMBO);
    expect(s).toMatch(/const keysData = keysRes\.ok \? await keysRes\.json\(\)\.catch\(\(\) => \(\{\}\)\) : null;/);
    expect(s).toMatch(/keysError: keysData \? "" : "API keys could not be loaded\."/);
    expect(s).toMatch(/setKeysError/);
  });
});

describe("G4J(2b): settled-empty requires a resolvable credential", () => {
  it("exampleShared: keyBlocked requires a non-empty key list AND a resolved selection", () => {
    const s = read(SHARED_HOOK);
    const i = s.indexOf("const keyBlocked =");
    expect(i).toBeGreaterThanOrEqual(0);
    const window = s.slice(i, i + 250);
    expect(window).toMatch(/maskedKeys\.length === 0/);
    expect(window).toMatch(/isRunBlocked\(/);
  });

  it("mitm: manual-entry carve-out still exists for the standalone flow", () => {
    const s = read(MITM);
    expect(s).toContain('type="password"');
    expect(s).toMatch(/Enter API key manually/);
  });

  it("every media example card renders an explicit, non-silent empty state with no stored keys", () => {
    const s = read(SHARED_HOOK);
    expect(s).toContain("No API keys yet.");
    expect(s).toContain("Create a key on the Endpoint page");
  });
});
