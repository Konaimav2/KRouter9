import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { GET } from "../../src/app/api/oauth/commandcode/relay.mjs/route.js";
import { COMMANDCODE_RELAY_SCRIPT } from "../../src/lib/oauth/commandcodeRelayScript.js";

describe("GET /api/oauth/commandcode/relay.mjs", () => {
  it("serves the relay script as JavaScript", async () => {
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/javascript; charset=utf-8");
    expect(response.headers.get("cache-control")).toBe("no-store");
    const body = await response.text();
    expect(body).toContain("127.0.0.1");
    expect(body).toContain('/api/oauth/commandcode/callback');
    expect(body).toContain("5959");
    expect(body).toContain("https://commandcode.ai");
  });

  it("keeps the standalone script file identical to the served source", () => {
    const file = readFileSync(new URL("../../scripts/commandcode-relay.mjs", import.meta.url), "utf8");
    expect(file.trim()).toBe(COMMANDCODE_RELAY_SCRIPT.trim());
  });

  it("wires the hosted-dashboard relay callback and command into the OAuth modal", () => {
    const modal = readFileSync(new URL("../../src/shared/components/OAuthModal.js", import.meta.url), "utf8");
    expect(modal).toContain("http://127.0.0.1:5959/api/oauth/commandcode/callback");
    expect(modal).toContain("/api/oauth/commandcode/relay.mjs | node --input-type=module -");
  });
});
