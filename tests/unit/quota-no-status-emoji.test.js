import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it, expect } from "vitest";

// Warm Relay v2 rebuild: the per-tool quota-mini component (old
// ProviderLimits/QuotaProgressBar.js + QuotaTable.js) was merged into a
// single ProviderLimits.js panel on the Usage overview; the shared quota
// math (normalizeQuotas/remainingPercent/quotaTone/...) still lives in the
// quota feature's own quotaUtils.js. Same contract — text/colour status
// only, never an emoji glyph — checked against the real current files.
const FILES = [
  "src/app/(dashboard)/dashboard/usage/components/ProviderLimits.js",
  "src/app/(dashboard)/dashboard/quota/quotaUtils.js",
  "src/app/(dashboard)/dashboard/quota/components/QuotaCard.js",
];

describe("quota status has no emoji (FR-10 grammar)", () => {
  for (const file of FILES) {
    it(`${file} ships text/colour status only`, () => {
      const source = readFileSync(resolve(process.cwd(), file), "utf8");
      expect(source).not.toMatch(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u);
      expect(source).not.toContain("getStatusEmoji");
    });
  }
});
