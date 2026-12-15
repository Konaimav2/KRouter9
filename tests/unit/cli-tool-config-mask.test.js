// F4: masking helper hardening — secret-named containers recurse into every
// leaf string, and raw config text masking catches broader key names and
// inline-table assignments.
import { describe, expect, it } from "vitest";
import {
  maskRawConfigText,
  maskToolConfig,
} from "@/lib/cliToolConfig.js";
import { maskGatewayKey } from "@/lib/db/repos/apiKeysRepo.js";

const RAW = "sk-mask-FAKE-secret-000099";
const RAW2 = "sk-mask-FAKE-secret-000100";

describe("F4: maskToolConfig recurses into secret-named containers", () => {
  it("masks every leaf string in a nested secret object and preserves shape", () => {
    const input = {
      credentials: {
        apiKey: RAW,
        extra: "plain-leaf",
        nested: { value: RAW2 },
      },
      normal: "keep-me",
    };
    const out = maskToolConfig(input);
    expect(out.normal).toBe("keep-me");
    expect(out.credentials).toEqual({
      apiKey: maskGatewayKey(RAW),
      extra: maskGatewayKey("plain-leaf"),
      nested: { value: maskGatewayKey(RAW2) },
    });
    expect(JSON.stringify(out)).not.toContain(RAW);
    expect(JSON.stringify(out)).not.toContain(RAW2);
  });

  it("masks arrays inside secret-named containers preserving array shape", () => {
    const input = {
      token: [RAW, { inner: RAW2 }, 7, null],
    };
    const out = maskToolConfig(input);
    expect(Array.isArray(out.token)).toBe(true);
    expect(out.token).toEqual([
      maskGatewayKey(RAW),
      { inner: maskGatewayKey(RAW2) },
      7,
      null,
    ]);
    expect(JSON.stringify(out)).not.toContain(RAW2);
  });

  it("keeps already-masked values idempotent", () => {
    const masked = maskGatewayKey(RAW);
    const once = maskToolConfig({ credentials: { apiKey: RAW } });
    const twice = maskToolConfig(once);
    expect(once.credentials.apiKey).toBe(masked);
    expect(twice.credentials.apiKey).toBe(masked);
  });
});

describe("F4: maskRawConfigText covers broader keys and inline tables", () => {
  it("masks keys containing token/key/secret/password/authorization", () => {
    const text = [
      `experimental_bearer_token = "${RAW}"`,
      `client_secret = "${RAW2}"`,
      `db_password = "${RAW}"`,
      `x_api_key = "${RAW2}"`,
      `Authorization: Bearer ${RAW}`,
      'model = "cc/a"',
    ].join("\n");
    const out = maskRawConfigText(text);
    expect(out).not.toContain(RAW);
    expect(out).not.toContain(RAW2);
    expect(out).toContain(`experimental_bearer_token = "${maskGatewayKey(RAW)}"`);
    expect(out).toContain(`client_secret = "${maskGatewayKey(RAW2)}"`);
    expect(out).toContain(`Authorization: Bearer ${maskGatewayKey(RAW)}`);
    expect(out).toContain('model = "cc/a"');
  });

  it("masks inline-table http_headers assignments", () => {
    const text = [
      "[model_providers.krouter9]",
      'http_headers = { Authorization = "Bearer ' + RAW + '" }',
      `nested = { api_key = "${RAW2}", other = "ok" }`,
    ].join("\n");
    const out = maskRawConfigText(text);
    expect(out).not.toContain(RAW);
    expect(out).not.toContain(RAW2);
    expect(out).toContain(`Authorization = "Bearer ${maskGatewayKey(RAW)}"`);
    expect(out).toContain(`api_key = "${maskGatewayKey(RAW2)}"`);
    expect(out).toContain('other = "ok"');
  });

  it("is idempotent on already-masked raw text", () => {
    const once = maskRawConfigText(`http_headers = { Authorization = "Bearer ${RAW}" }`);
    const twice = maskRawConfigText(once);
    expect(twice).toBe(once);
  });
});
