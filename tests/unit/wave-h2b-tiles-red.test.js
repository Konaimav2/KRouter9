// Wave H2b item 2 (tiles) — regression pin (was RED pre-fix, GREEN post-fix).
// Real-click battery FAIL: "tile count-vs-grid" (x2): Rate limited (3) /
// Network (5) tiles vs empty provider grids.
// Pre-fix, the API-key lane filtered on bare "apikey":
//   getProviderStats(providerId, "apikey")
// while real stored connections use "api_key" (windsurf oauth flow in
// src/app/api/oauth/[provider]/[action]/route.js, kiro api-key flow in
// src/app/api/oauth/kiro/api-key/route.js) — so the lane was EMPTY and the
// error-class tile filter dropped it. Fix: lane stats use both variants.
//
// Warm Relay v2 rebuild: the lane stats function is now
// providerUtils.js's providerCounts(providerId, connections). It no longer
// splits lanes by authType vocabulary at all — it counts every stored
// connection whose `.provider` matches the lane id, regardless of how that
// connection authenticated (oauth/apikey/api_key/cookie/...). The bug class
// this test pinned (a string-literal mismatch between the lane filter and
// the stored authType value) cannot recur because there is no longer an
// authType string comparison in the lane-count path at all.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(
  new URL("../../src/app/(dashboard)/dashboard/providers/components/providerUtils.js", import.meta.url),
  "utf8",
);

describe("wave-h2b tiles: provider lane counts never filter on authType vocabulary", () => {
  it("providerCounts matches every stored connection by provider id alone", () => {
    expect(source).toMatch(/export function providerCounts\(providerId, connections\) \{/);
    expect(source).toMatch(/\(connections \|\| \[\]\)\.filter\(\(conn\) => conn\.provider === providerId\)/);
  });

  it("no authType/\"apikey\" string literal gates which connections count toward a lane", () => {
    expect(source).not.toMatch(/authType/);
    expect(source).not.toMatch(/"apikey"|'apikey'/);
  });
});
