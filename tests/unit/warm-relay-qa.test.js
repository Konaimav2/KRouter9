import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const importScript = (p) => import(new URL(`../../${p}`, import.meta.url).href);

describe("Warm Relay QA tooling contract", () => {
  it("defines the 29 routes, 10 required viewports, 8 extra widths and 7 screenshot routes", () => {
    const audit = read("scripts/qa/warm-relay-audit.mjs");
    for (const token of ["/dashboard", "/dashboard/endpoint", "/dashboard/usage", "/dashboard/providers", "/landing", "/login", "/docs", "/callback", "320", "2560", "844x390", "667x375", "dir=\"rtl\"", "forced-colors", "stale", "degraded", "unreachable"]) expect(audit).toContain(token);
    const diff = read("scripts/qa/warm-relay-visual-diff.mjs");
    expect(diff).toContain("tests/visual/baselines/warm-relay");
    expect(diff).toContain("threshold");
  });

  it("delivery checklist names every required gate", () => {
    const checklist = read("labs/ui-redesign/WARM-RELAY-QA.md");
    for (const word of ["verify-design-tokens", "warm-relay-audit", "warm-relay-visual-diff", "axe", "forced-colors", "reduced-motion", "RTL", "pseudo-locale", "error boundaries", "fault"]) expect(checklist.toLowerCase()).toContain(word.toLowerCase());
  });

  it("exports the DESIGN section 12 matrix constants and expected counts", async () => {
    const audit = await importScript("scripts/qa/warm-relay-audit.mjs");
    expect(audit.CANONICAL_ROUTES).toHaveLength(29);
    expect(new Set(audit.CANONICAL_ROUTES).size).toBe(29);
    expect(audit.CANONICAL_ROUTES.filter((route) => route.startsWith("/dashboard"))).toHaveLength(24);
    expect(audit.CANONICAL_ROUTES.filter((route) => !route.startsWith("/dashboard"))).toEqual(
      expect.arrayContaining(["/landing", "/login", "/docs", "/callback", "/"]),
    );

    expect(audit.REQUIRED_VIEWPORTS.map((v) => v.id)).toEqual([
      "360x640", "390x844", "414x896", "768x1024", "820x1180",
      "1024x1366", "1280x800", "1440x900", "1920x1080", "1080x1080",
    ]);
    expect(audit.EXTRA_WIDTHS.map((v) => v.id)).toEqual([
      "320x568", "480x800", "640x900", "1023x800",
      "1100x900", "1366x768", "1600x900", "2560x1440",
    ]);
    expect(audit.LANDSCAPE_VIEWPORTS.map((v) => v.id)).toEqual(["844x390", "667x375"]);
    expect(audit.COARSE_POINTER_VIEWPORT.id).toBe("1024x1366");
    expect(audit.SCREENSHOT_ROUTES).toHaveLength(7);
    expect(audit.SCREENSHOT_ROUTES).toEqual(expect.arrayContaining([
      "/dashboard", "/dashboard/providers", "/dashboard/usage", "/dashboard/combos",
      "/landing", "/login", "/docs",
    ]));
    expect(audit.EXTREME_SCREENSHOT_ROUTES).toHaveLength(2);
    expect(audit.EXTREME_SCREENSHOT_VIEWPORTS.map((v) => v.id)).toEqual(["320x568", "2560x1440"]);
    expect(audit.FAULT_CONDITIONS).toEqual(expect.arrayContaining(["stale", "degraded", "unreachable", "browser-offline"]));
    expect(audit.NOT_FOUND_ROUTE).toBe("/does-not-exist");
    expect(audit.RTL_DIRECTIVE).toBe("dir=\"rtl\"");

    const counts = audit.EXPECTED_COUNTS;
    expect(counts.routes).toBe(29);
    expect(counts.matrixLoads).toBe(1044);
    expect(counts.matrixRequiredLoads).toBe(580);
    expect(counts.matrixExtraLoads).toBe(464);
    expect(counts.matrixRequiredLoads + counts.matrixExtraLoads).toBe(1044);
    expect(counts.additionalChecks).toBe(330);
    const breakdown = counts.additionalBreakdown;
    expect(breakdown.landscape + breakdown.coarsePointer + breakdown.reducedMotion + breakdown.forcedColors + breakdown.notFound + breakdown.pseudoLocale + breakdown.rtl + breakdown.faultInjection + breakdown.errorBoundaries).toBe(330);
    expect(breakdown).toMatchObject({
      landscape: 116,
      coarsePointer: 58,
      reducedMotion: 28,
      forcedColors: 28,
      notFound: 4,
      pseudoLocale: 28,
      rtl: 28,
      faultInjection: 32,
      errorBoundaries: 8,
    });
    expect(counts.screenshots).toBe(148);
    expect(counts.screenshotStandard).toBe(140);
    expect(counts.screenshotExtreme).toBe(8);
    expect(counts.screenshotStandard + counts.screenshotExtreme).toBe(148);

    const resolved = audit.resolveCanonicalRoutes("11111111-2222-3333-4444-555555555555");
    expect(resolved).toHaveLength(29);
    expect(resolved).toContain("/dashboard/media-providers/combo/11111111-2222-3333-4444-555555555555");
    expect(audit.resolveCanonicalRoutes("abc").join("|")).not.toContain("MEDIA_COMBO_ID");
  });

  it("keeps the fixture contract sanitized and complete", async () => {
    const seed = await importScript("scripts/qa/seed-warm-relay-fixture.mjs");
    const fixture = seed.WARM_RELAY_FIXTURE;
    expect(fixture.combos.media).toMatchObject({
      name: "Warm-Relay-Media-Combo",
      kind: "webSearch",
      models: [],
    });
    expect(Object.keys(fixture.combos)).toHaveLength(3);
    expect(fixture.settings).toEqual({ enableTranslator: true });
    expect(fixture.connections.healthy.testStatus).toBe("active");
    expect(fixture.connections.error.testStatus).toBe("error");
    expect(fixture.keys.length).toBeGreaterThanOrEqual(2);
    expect(seed.findFixtureViolations(fixture)).toEqual([]);

    const dirty = "bad \u2014 dash and \u2013 dash";
    expect(seed.sanitizeFixtureText(dirty)).toBe("bad - dash and - dash");
    expect(seed.findFixtureViolations(dirty).map((v) => v.kind)).toEqual(["dash"]);
    const secret = "token sk-live-1234567890 should be rejected";
    expect(seed.findFixtureViolations(secret).some((v) => v.kind === "secret-pattern")).toBe(true);
    expect(() => seed.assertFixtureClean({ note: dirty })).toThrow(/Fixture contract violation/);
    expect(seed.assertFixtureClean({ note: "clean" })).toBe(true);

    const source = read("scripts/qa/seed-warm-relay-fixture.mjs");
    expect(source).toContain("enableTranslator: true");
    expect(source).toContain("webSearch");
  });

  it("visual diff encodes explicit baseline paths, thresholds and explicit update flag", async () => {
    const diff = await importScript("scripts/qa/warm-relay-visual-diff.mjs");
    expect(diff.BASELINE_DIR).toBe("tests/visual/baselines/warm-relay");
    expect(diff.DIFF_OPTIONS).toEqual({ threshold: 0.15, includeAA: false });
    expect(diff.MAX_CHANGED_RATIO).toBe(0.003);
    expect(diff.EXPECTED_SCREENSHOT_COUNT).toBe(148);
    expect(diff.SCREENSHOT_ROUTES).toHaveLength(7);
    expect(diff.THEMES).toEqual(["light", "dark"]);
    expect(diff.baselineRelativePath("dark", "1440x900", "/dashboard"))
      .toBe("tests/visual/baselines/warm-relay/dark/1440x900/dashboard.png");
    expect(diff.baselineRelativePath("light", "320x568", "/landing"))
      .toBe("tests/visual/baselines/warm-relay/light/320x568/landing.png");
    expect(diff.baselineRelativePath("dark", "2560x1440", "/dashboard/providers"))
      .toBe("tests/visual/baselines/warm-relay/dark/2560x1440/dashboard-providers.png");
    const source = read("scripts/qa/warm-relay-visual-diff.mjs");
    expect(source).toContain("--update-baselines");
  });

  it("contains no en or em dash characters in checked-in QA files", () => {
    for (const file of [
      "scripts/qa/warm-relay-audit.mjs",
      "scripts/qa/warm-relay-visual-diff.mjs",
      "scripts/qa/seed-warm-relay-fixture.mjs",
      "labs/ui-redesign/WARM-RELAY-QA.md",
    ]) {
      expect(read(file), file).not.toMatch(/[\u2013\u2014]/);
    }
  });
});
