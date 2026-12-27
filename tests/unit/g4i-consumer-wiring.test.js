import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

// G4I: consumer-side race wiring — loading/keysError threaded into every
// key-availability gate, and a selection change always drops the on-demand
// reveal cache (never a direct revealKeyById call).
//
// Warm Relay v2 rebuild: the four media example cards (mitm excluded — it
// has its own standalone page) no longer each call isRunBlocked() directly;
// they share one hook, useExampleEnv() in exampleShared.js, which calls it
// once with the same loading/keysError threading. Mitm (MitmPageClient.js,
// replacing MitmServerCard.js) and the media combo page keep their own
// direct calls. Same contract, checked against the file that actually owns
// each gate now.
const SRC = new URL("../../src/", import.meta.url).pathname;
const SHARED_HOOK = "app/(dashboard)/dashboard/media-providers/[kind]/[id]/components/exampleShared.js";
const FILES = {
  mitm: "app/(dashboard)/dashboard/mitm/MitmPageClient.js",
  combo: "app/(dashboard)/dashboard/media-providers/components/MediaComboClient.js",
};

const src = (k) => fs.readFileSync(path.join(SRC, FILES[k]), "utf8");
const gateCalls = (s) => s.match(/isRunBlocked\(\{[^}]*\}\)/g) || [];

describe("G4I: loading/keysError threaded into every key gate", () => {
  it("exampleShared's useExampleEnv threads loading + keysError once for all four media cards", () => {
    const calls = gateCalls(fs.readFileSync(path.join(SRC, SHARED_HOOK), "utf8"));
    expect(calls.length).toBeGreaterThan(0);
    for (const c of calls) {
      expect(c).toMatch(/loading/);
      expect(c).toMatch(/keysError/);
    }
  });

  for (const k of Object.keys(FILES)) {
    it(`${k}: isRunBlocked receives loading + keysError`, () => {
      const calls = gateCalls(src(k));
      expect(calls.length).toBeGreaterThan(0);
      for (const c of calls) {
        expect(c).toMatch(/loading/);
        expect(c).toMatch(/keysError/);
      }
    });
  }
});

describe("G4I: selection changes drop the on-demand cache", () => {
  it("exampleShared's selectKey() resets the on-demand cache for all four media cards", () => {
    const s = fs.readFileSync(path.join(SRC, SHARED_HOOK), "utf8");
    expect(s).not.toMatch(/revealKeyById/);
    expect(s).toMatch(/const selectKey = \(id\) => \{\s*setSelectedKeyId\(id\);\s*onDemand\.reset\(\);/);
  });

  for (const k of Object.keys(FILES)) {
    it(`${k}: no direct reveal; selection change calls onDemand.reset()`, () => {
      const s = src(k);
      expect(s).not.toMatch(/revealKeyById/);
      expect(s).toMatch(/onDemand\.reset\(\)/);
    });
  }
});
