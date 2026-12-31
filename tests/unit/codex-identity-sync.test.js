// The Codex provider impersonates the Codex CLI. Its version used to live in three
// places (registry, clientVersions, image handler) and had already drifted (0.149.1 vs
// 0.167.1). One module is the source now; this guard fails if any layer disagrees.
import { describe, expect, it } from "vitest";
import codex from "../../open-sse/providers/registry/codex.js";
import { CODEX_CLI_VERSION, CODEX_USER_AGENT } from "../../open-sse/config/codexIdentity.js";
import { CODEX_CLI_VERSION as CV_VERSION, CODEX_USER_AGENT as CV_UA } from "../../open-sse/config/clientVersions.js";

describe("Codex CLI identity is single-sourced", () => {
  it("registry transport carries the shared version and UA", () => {
    expect(codex.transport.cliVersion).toBe(CODEX_CLI_VERSION);
    expect(codex.transport.headers["User-Agent"]).toBe(CODEX_USER_AGENT);
  });

  it("clientVersions re-exports the same values", () => {
    expect(CV_VERSION).toBe(CODEX_CLI_VERSION);
    expect(CV_UA).toBe(CODEX_USER_AGENT);
  });

  it("shape matches the Codex CLI fingerprint", () => {
    expect(CODEX_USER_AGENT).toMatch(/^codex_cli_rs\/\d+\.\d+\.\d+$/);
  });

  it("the image handler sends the same identity", async () => {
    const src = await import("node:fs/promises").then((fs) => fs.readFile(
      new URL("../../open-sse/handlers/imageProviders/codex.js", import.meta.url), "utf8"));
    expect(src).toContain('CODEX_USER_AGENT');
    expect(src).not.toContain("codex_cli_rs/${");
  });
});
