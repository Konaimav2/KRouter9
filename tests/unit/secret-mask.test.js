import { afterEach, describe, expect, it } from "vitest";

import {
  isMaskedSecret,
  keepMaskedHeaderMap,
  keepMaskedSecret,
  maskHeaderMap,
  maskSecretValue,
} from "../../src/lib/secretMask.js";
import { sanitizeConnectionForBrowser } from "../../src/lib/proxyMask.js";
import { buildDashboardCsp } from "../../next.config.mjs";

const ORIGINAL_ENV = process.env.NODE_ENV;

afterEach(() => {
  process.env.NODE_ENV = ORIGINAL_ENV;
});

describe("secret mask helpers", () => {
  it("keeps header names and masks every value", () => {
    const masked = maskHeaderMap({ "X-Api-Key": "secret-a", "X-Org": "" });
    expect(masked).toEqual({ "X-Api-Key": "***", "X-Org": "" });
  });

  it("does not mask empty or missing values", () => {
    expect(maskSecretValue("")).toBe("");
    expect(maskSecretValue(null)).toBeNull();
    expect(maskSecretValue(undefined)).toBeUndefined();
    expect(maskSecretValue("value")).toBe("***");
  });

  it("recognises a mask anywhere in the string", () => {
    expect(isMaskedSecret("***")).toBe(true);
    expect(isMaskedSecret("abc***")).toBe(true);
    expect(isMaskedSecret("abc")).toBe(false);
    expect(isMaskedSecret(undefined)).toBe(false);
  });

  it("keeps the stored secret when the incoming value is a mask", () => {
    expect(keepMaskedSecret("***", "stored")).toBe("stored");
    expect(keepMaskedSecret("new", "stored")).toBe("new");
    expect(keepMaskedSecret(undefined, "stored")).toBeUndefined();
  });

  it("merges header maps per name, keeping stored values for masks", () => {
    const merged = keepMaskedHeaderMap(
      { "X-A": "***", "X-B": "fresh" },
      { "X-A": "stored-a", "X-B": "stored-b" },
    );
    expect(merged).toEqual({ "X-A": "stored-a", "X-B": "fresh" });
  });
});

describe("sanitizeConnectionForBrowser", () => {
  const connection = {
    id: "conn-1",
    provider: "openai-compatible-chat-x",
    providerSpecificData: {
      cookie: "SESSION-COOKIE-VALUE",
      customHeaders: { "X-Api-Key": "HEADER-VALUE" },
      connectionProxyUrl: "http://user:pass@proxy.local:8080",
      nodeName: "Logits",
    },
  };

  it("never leaks the cookie, header values or proxy userinfo", () => {
    const out = sanitizeConnectionForBrowser(connection);
    const json = JSON.stringify(out);

    expect(json).not.toContain("SESSION-COOKIE-VALUE");
    expect(json).not.toContain("HEADER-VALUE");
    expect(json).not.toContain("user:pass");
    expect(out.providerSpecificData.cookie).toBe("***");
    expect(out.providerSpecificData.customHeaders).toEqual({ "X-Api-Key": "***" });
    expect(out.providerSpecificData.hasCookie).toBe(true);
    expect(out.providerSpecificData.hasCustomHeaders).toBe(true);
  });

  it("keeps non-secret fields intact", () => {
    const out = sanitizeConnectionForBrowser(connection);
    expect(out.id).toBe("conn-1");
    expect(out.providerSpecificData.nodeName).toBe("Logits");
  });
});

describe("dashboard CSP", () => {
  it("production policy has no unsafe-eval", () => {
    process.env.NODE_ENV = "production";
    const csp = buildDashboardCsp();

    expect(csp).not.toContain("unsafe-eval");
    expect(csp).toContain("'unsafe-inline'");
    expect(csp).toContain("default-src 'self'");
  });

  it("development policy keeps unsafe-eval for HMR", () => {
    process.env.NODE_ENV = "development";
    const csp = buildDashboardCsp();

    expect(csp).toContain("'unsafe-eval'");
  });

  it("keeps every other directive unchanged between modes", () => {
    process.env.NODE_ENV = "production";
    const prod = buildDashboardCsp();
    process.env.NODE_ENV = "development";
    const dev = buildDashboardCsp();

    expect(dev.replace(" 'unsafe-eval'", "")).toBe(prod);
  });
});
