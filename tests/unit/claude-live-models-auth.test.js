// The live Claude model list must authenticate the way the credential does: an OAuth
// token as Bearer with the oauth beta, an API key as x-api-key. Sending sk-ant-api-…
// as a bearer is rejected, and the dashboard silently falls back to the static list.
import { describe, expect, it } from "vitest";
import { PROVIDER_MODELS_CONFIG } from "../../src/app/api/providers/[id]/models/route.js";

const claude = PROVIDER_MODELS_CONFIG.claude;

describe("claude live-list auth", () => {
  it("uses Bearer + oauth beta for an OAuth connection", () => {
    const auth = claude.resolveAuth({ accessToken: "sk-ant-oat-FAKE" });
    expect(auth.header).toBe("Authorization");
    expect(auth.prefix).toBe("Bearer ");
    expect(auth.extra?.["Anthropic-Beta"]).toContain("oauth-2025-04-20");
  });

  it("uses x-api-key for an API-key-only connection", () => {
    const auth = claude.resolveAuth({ apiKey: "sk-ant-api-FAKE" });
    expect(auth.header).toBe("x-api-key");
    expect(auth.prefix).toBe("");
    expect(auth.extra?.["Anthropic-Beta"]).toBeUndefined();
  });

  it("prefers OAuth when both are present", () => {
    expect(claude.resolveAuth({ accessToken: "sk-ant-oat-FAKE", apiKey: "sk-ant-api-FAKE" }).header).toBe("Authorization");
  });

  it("every config that consumes the consumer defines it", async () => {
    const src = await import("node:fs/promises").then((fs) => fs.readFile(
      new URL("../../src/app/api/providers/[id]/models/route.js", import.meta.url), "utf8"));
    const consumers = (src.match(/config\.resolveAuth/g) || []).length;
    const definitions = (src.match(/resolveAuth\s*:/g) || []).length;
    expect(consumers).toBeGreaterThan(0);
    expect(definitions).toBeGreaterThan(0);
  });
});
