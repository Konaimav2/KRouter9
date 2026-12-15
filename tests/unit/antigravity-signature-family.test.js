// Antigravity serves Gemini and Claude models behind the same API, and each backend only
// accepts its own thought signatures: a Claude signature replayed to Gemini is rejected
// with 400 "Corrupted thought signature". The store records the producing family and the
// lookup skips a signature from the other family.
import { describe, it, expect } from "vitest";
import {
  storeGeminiThoughtSignature,
  getGeminiThoughtSignature,
  getGeminiThoughtSignatureSync,
  signatureFamily,
} from "../../open-sse/services/thoughtSignatureStore.js";

const uniq = (n) => `call_${n}_${Math.random().toString(36).slice(2, 8)}`;

describe("signatureFamily", () => {
  it("classifies gemini and claude ids, passes anything else through", () => {
    expect(signatureFamily("gemini-3.8-flash")).toBe("gemini");
    expect(signatureFamily("claude-opus-5-5")).toBe("claude");
    expect(signatureFamily("CLAUDE-SONNET-5")).toBe("claude");
    expect(signatureFamily("gpt-5.6")).toBe("gpt-5.6");
    expect(signatureFamily(null)).toBeNull();
    expect(signatureFamily(42)).toBeNull();
  });
});

describe("thought-signature store — family scoping", () => {
  it("returns a gemini signature to a gemini model", () => {
    const id = uniq("same");
    storeGeminiThoughtSignature(id, "sig-gemini", null, "gemini-3.8-flash");
    expect(getGeminiThoughtSignatureSync(id, null, "gemini-2.5-pro")).toBe("sig-gemini");
  });

  it("refuses a gemini signature for a claude model", () => {
    const id = uniq("cross");
    storeGeminiThoughtSignature(id, "sig-gemini", null, "gemini-3.8-flash");
    expect(getGeminiThoughtSignatureSync(id, null, "claude-opus-5-5")).toBeNull();
    expect(getGeminiThoughtSignatureSync(id, null)).toBe("sig-gemini"); // unknown target stays permissive
  });

  it("refuses a claude signature for a gemini model", () => {
    const id = uniq("cross2");
    storeGeminiThoughtSignature(id, "sig-claude", null, "claude-opus-5-5");
    expect(getGeminiThoughtSignatureSync(id, null, "gemini-3.8-flash")).toBeNull();
  });

  it("scopes the session-keyed entry too", () => {
    const id = uniq("sess");
    storeGeminiThoughtSignature(id, "sig-gemini", "session-1", "gemini-3.8-flash");
    expect(getGeminiThoughtSignatureSync(id, "session-1", "claude-opus-5-5")).toBeNull();
    expect(getGeminiThoughtSignatureSync(id, "session-1", "gemini-3.8-flash")).toBe("sig-gemini");
  });

  it("applies the same rule on the async lookup", async () => {
    const id = uniq("async");
    storeGeminiThoughtSignature(id, "sig-gemini", null, "gemini-3.8-flash");
    expect(await getGeminiThoughtSignature(id, null, "claude-opus-5-5")).toBeNull();
    expect(await getGeminiThoughtSignature(id, null, "gemini-3.8-flash")).toBe("sig-gemini");
  });

  it("keeps legacy entries (no family) usable for any model", () => {
    const id = uniq("legacy");
    storeGeminiThoughtSignature(id, "sig-legacy"); // no model → no family
    expect(getGeminiThoughtSignatureSync(id, null, "claude-opus-5-5")).toBe("sig-legacy");
    expect(getGeminiThoughtSignatureSync(id, null, "gemini-3.8-flash")).toBe("sig-legacy");
  });

  it("ignores empty ids or signatures", () => {
    expect(getGeminiThoughtSignatureSync(null)).toBeNull();
    expect(getGeminiThoughtSignatureSync("")).toBeNull();
    expect(() => storeGeminiThoughtSignature("x", "")).not.toThrow();
  });
});
