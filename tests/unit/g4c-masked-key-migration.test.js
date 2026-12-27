import { describe, it, expect } from "vitest";
import fs from "node:fs";
const read = (p) => fs.readFileSync(p, "utf8");
describe("G4c masked-key migration", () => {
  it("the generic tool settings form selects a stored key by id, resolves via guarded reveal, never raw list key", () => {
    // Warm Relay v2 rebuild: per-tool cards (ApiKeySelect.js, useCliApiKey.js,
    // CodexToolCard.js) were replaced by one generic ToolSettingsForm.js
    // shared by every CLI tool. The same contract holds: the <Select> emits
    // a stored key's id (never its raw value), apply-time reveal goes
    // through useOnDemandKey -> the guarded single-record endpoint, and
    // with nothing selected the form reports an explicit error instead of
    // silently submitting a dummy credential.
    const s = read("src/app/(dashboard)/dashboard/cli-tools/components/ToolSettingsForm.js");
    expect(s).not.toMatch(/apiKeys\[0\]\.key/);
    expect(s).not.toMatch(/\(k\)\s*=>[^;\n]*k\.key/);
    expect(s).toMatch(/maskedKey/);
    expect(s).toMatch(/useOnDemandKey/);
    expect(s).toMatch(/onDemandKey\.withKey\(keyId, async \(rawKey\)/);
    expect(s).toMatch(/Choose a stored API key or enter a key\./);
    expect(s).not.toMatch(/sk_krouter9/);
    expect(read("src/lib/maskedKeyClient.js")).toMatch(/\/api\/keys\/.*\/reveal\?confirm=true/);
  });
  it("terminal cliTools resolves via authenticated reveal, not list raw", () => {
    const s = read("cli/src/cli/menus/cliTools.js");
    expect(s).not.toMatch(/keys\[0\]\.key/);
    expect(s).toMatch(/revealApiKey/);
  });
  it("terminal apiKeys menu never discloses list raw key (masked display + reveal only)", () => {
    const s = read("cli/src/cli/menus/apiKeys.js");
    expect(s).not.toMatch(/Key: \$\{key\.key\}/);
    expect(s).not.toMatch(/Name: \$\{key\.name\}\\nKey: \$\{key\.key\}/);
    expect(s).toMatch(/revealApiKey/);
    expect(s).toMatch(/maskedKey/);
  });
  it("no bulk disclosure restored: keys list route stays masked-only", () => {
    const s = read("src/app/api/keys/route.js");
    expect(s).toMatch(/keys\.map\(sanitizeApiKeyRow\)/);
    // POST create returns the raw key ONCE (one-time read); GET list stays masked.
    expect(s).not.toMatch(/\{ keys: keys \}/);
  });
});
