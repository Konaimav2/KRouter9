import { describe, it, expect, vi } from "vitest";
import fs from "node:fs";
import {
  pickDefaultKeyId,
  revealKeyById,
  labelForMaskedKey,
  isKeyActionBlocked,
} from "@/lib/maskedKeyClient.js";

// Populated masked-list fixture, shaped like GET /api/keys (sanitizeApiKeyRow:
// id/name/maskedKey/isActive, never raw). Poison `key` fields prove the
// resolver never consumes raw material from list payloads.
const MASKED_KEYS = [
  { id: "k2", name: "Old", maskedKey: "sk-ant-...cd34", key: "POISON-RAW-k2", isActive: false },
  { id: "k1", name: "Main", maskedKey: "sk-ant-...ab12", key: "POISON-RAW-k1", isActive: true },
];

function fetchMock({ ok = true, status = 200, body = {} } = {}) {
  const calls = [];
  const fn = vi.fn(async (url, opts) => {
    calls.push([url, opts]);
    return { ok, status, async json() { return body; } };
  });
  return { fn, calls };
}

describe("g4d masked-key resolution (behavioral)", () => {
  it("auto-picks the first ACTIVE key id, skipping inactive entries", () => {
    expect(pickDefaultKeyId(MASKED_KEYS)).toBe("k1");
  });

  it("empty / missing list yields null (caller falls back to manual entry)", () => {
    expect(pickDefaultKeyId([])).toBeNull();
    expect(pickDefaultKeyId(null)).toBeNull();
    expect(pickDefaultKeyId([{ id: "x", isActive: false }])).toBeNull();
  });

  it("resolves ONLY via the guarded single-record reveal URL, never list raw", async () => {
    const { fn, calls } = fetchMock({ body: { key: "live-raw-k1" } });
    const raw = await revealKeyById("k1", fn);
    expect(raw).toBe("live-raw-k1");
    expect(raw).not.toMatch(/POISON/);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(calls[0][0]).toBe("/api/keys/k1/reveal?confirm=true");
    expect(calls[0][1]).toMatchObject({ cache: "no-store" });
  });

  it("reveal failure surfaces the server message and yields no key", async () => {
    const { fn } = fetchMock({ ok: false, status: 403, body: { error: "confirm required" } });
    await expect(revealKeyById("k1", fn)).rejects.toThrow("confirm required");
  });

  it("reveal with no key in body throws instead of returning list poison", async () => {
    const { fn } = fetchMock({ body: {} });
    await expect(revealKeyById("k1", fn)).rejects.toThrow();
  });

  it("missing id throws before any fetch", async () => {
    const { fn } = fetchMock({ body: { key: "live-raw" } });
    await expect(revealKeyById("", fn)).rejects.toThrow();
    expect(fn).not.toHaveBeenCalled();
  });

  it("labels show id/name + masked value, never raw", () => {
    expect(labelForMaskedKey(MASKED_KEYS[1])).toBe("Main (sk-ant-...ab12)");
    expect(labelForMaskedKey({ id: "k9" })).toBe("k9 (masked)");
    for (const k of MASKED_KEYS) {
      expect(labelForMaskedKey(k)).not.toContain("POISON");
    }
  });

  it("gating: blocked while resolving, on error, or while keys await resolution", () => {
    // Still resolving the chosen key -> blocked.
    expect(isKeyActionBlocked({ keys: MASKED_KEYS, rawKey: "", resolving: true, error: "" })).toBe(true);
    // Reveal failed -> blocked (no silent dummy key).
    expect(isKeyActionBlocked({ keys: MASKED_KEYS, rawKey: "", resolving: false, error: "403" })).toBe(true);
    // Keys exist but nothing resolved yet -> blocked.
    expect(isKeyActionBlocked({ keys: MASKED_KEYS, rawKey: "", resolving: false, error: "" })).toBe(true);
    // Resolved -> allowed.
    expect(isKeyActionBlocked({ keys: MASKED_KEYS, rawKey: "live-raw-k1", resolving: false, error: "" })).toBe(false);
    // No keys at all -> nothing to resolve, manual entry allowed.
    expect(isKeyActionBlocked({ keys: [], rawKey: "", resolving: false, error: "" })).toBe(false);
  });
});

const read = (p) => fs.readFileSync(p, "utf8");

// Warm Relay v2 rebuild: the four media example cards (Embedding/Generic/
// Stt/Tts) no longer each duplicate key-loading, reveal, and blocked-gating
// logic — they all share one hook, useExampleEnv() in exampleShared.js,
// which wraps pickDefaultKeyId/useOnDemandKey/isRunBlocked and exposes
// keysError/revealError (surfaced via the shared KeyEndpointControls /
// RevealErrorNotice components, both real role="alert" regions). The exact
// security contract this test pinned (pick by id, never reveal on mount or
// via revealKeyById directly, block Run until resolved, never read a raw
// .key off the masked list) is intact — centralized, not duplicated.
const MEDIA_CARDS = [
  "src/app/(dashboard)/dashboard/media-providers/[kind]/[id]/components/EmbeddingExampleCard.js",
  "src/app/(dashboard)/dashboard/media-providers/[kind]/[id]/components/GenericExampleCard.js",
  "src/app/(dashboard)/dashboard/media-providers/[kind]/[id]/components/SttExampleCard.js",
  "src/app/(dashboard)/dashboard/media-providers/[kind]/[id]/components/TtsExampleCard.js",
];
const SHARED_HOOK = "src/app/(dashboard)/dashboard/media-providers/[kind]/[id]/components/exampleShared.js";

describe("g4f consumer-level masked resolution (shared hook + each consumer)", () => {
  it("useExampleEnv centralizes pick-by-id + on-demand reveal, never revealKeyById directly", () => {
    const s = read(SHARED_HOOK);
    expect(s).toMatch(/pickDefaultKeyId/);
    expect(s).toMatch(/useOnDemandKey/);
    expect(s).not.toMatch(/revealKeyById/);
    expect(s).toMatch(/isRunBlocked/);
  });

  it("useExampleEnv surfaces key-load and reveal errors as role=alert, never an empty swallow", () => {
    const s = read(SHARED_HOOK);
    // The fetchKeys() catch sets real error state; only the secondary,
    // non-blocking tunnel-status probe is allowed to fail open silently.
    const fetchKeysFn = s.slice(s.indexOf("const fetchKeys ="), s.indexOf("const retryKeys ="));
    expect(fetchKeysFn).toMatch(/setKeysError/);
    expect(fetchKeysFn).not.toMatch(/\.catch\(\(\)\s*=>\s*\{\}\)/);
    expect(s).toContain('role="alert"');
  });

  it.each(MEDIA_CARDS)("%s uses the shared env (keyBlocked gating) and never reads raw .key from a list", (file) => {
    const s = read(file);
    expect(s).toMatch(/useExampleEnv/);
    expect(s).toMatch(/hasCredential\s*=\s*!env\.keyBlocked/);
    // Raw list-key grabs: find(...)?.key and apiKeys[0].key patterns.
    expect(s).not.toMatch(/\.find\([^)]*\)\?\.key/);
    expect(s).not.toMatch(/apiKeys\[0\]\.key/);
    expect(s).not.toMatch(/keys\[0\]\.key/);
  });

  it.each(MEDIA_CARDS)("%s surfaces its own request error with role=alert and env's errors via the shared notices", (file) => {
    const s = read(file);
    expect(s).toContain("<KeyEndpointControls env={env} />");
    expect(s).toContain("<RevealErrorNotice env={env} />");
    expect(s).toMatch(/role="alert"/);
  });

  it("media combo [id] page resolves via pickDefaultKeyId + on-demand reveal + blocked gating", () => {
    const s = read("src/app/(dashboard)/dashboard/media-providers/components/MediaComboClient.js");
    expect(s).toMatch(/pickDefaultKeyId/);
    expect(s).toMatch(/useOnDemandKey/);
    expect(s).not.toMatch(/revealKeyById/);
    expect(s).toMatch(/isRunBlocked/);
    expect(s).not.toMatch(/\.find\([^)]*\)\?\.key/);
  });
});
