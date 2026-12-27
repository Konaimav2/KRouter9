// Warm Relay fluid sizing and containment: bounded clamp tokens for type,
// gutters, landing rhythm, docs columns, search width and overlays, while the
// shell rail/topbar/dock and 44px touch contracts stay fixed (DESIGN.md 5.2,
// 5.4, 8.3, 10).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const ROOT = new URL("../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, ROOT), "utf8");
const css = read("src/app/globals.css");

describe("fluid clamp token contract", () => {
  it("bounds page padding, title and display scales with clamp tokens", () => {
    expect(css).toMatch(/--layout-page-pad:clamp\(1rem,0\.55rem \+ 1\.8vw,2\.5rem\)/);
    expect(css).toMatch(/--text-title:clamp\(1\.5rem,1\.2rem \+ 0\.8vw,1\.875rem\)/);
    expect(css).toMatch(/--text-title--line-height:1\.2;/);
    expect(css).toMatch(/--text-display:clamp\(2\.5rem,1\.8rem \+ 2\.8vw,4rem\)/);
    expect(css).toMatch(/--text-display--line-height:1\.1;/);
    expect(css).toMatch(/\.text-title\s*\{\s*font-size:clamp\(1\.5rem,1\.2rem \+ 0\.8vw,1\.875rem\);\s*line-height:1\.2;/);
    expect(css).toMatch(/\.text-display\s*\{\s*font-size:clamp\(2\.5rem,1\.8rem \+ 2\.8vw,4rem\);\s*line-height:1\.1;/);
    expect(css).toMatch(/\.hero-title\s*\{[^}]*font-size:\s*clamp\(2\.5rem, 1\.8rem \+ 2\.8vw, 4rem\);[^}]*line-height:\s*1\.1;/);
  });

  it("adds fluid frame, band, landing rhythm, docs grid, search and overlay clamps", () => {
    expect(css).toMatch(/\.fluid-frame\s*\{[^}]*padding-inline:clamp\(1rem,4vw,2rem\)/);
    expect(css).toMatch(/\.fluid-band\s*\{[^}]*padding-block:clamp\(2\.5rem,5vw,4rem\)/);
    expect(css).toMatch(/\.docs-layout\s*\{[^}]*display:grid[^}]*gap:clamp\(1\.5rem,3vw,2rem\)/);
    expect(css).toMatch(/@media \(min-width:1024px\)\s*\{\s*\.docs-layout\s*\{[^}]*clamp\(10rem,15vw,13\.75rem\)[^}]*minmax\(0,var\(--layout-reading-max\)\)[^}]*clamp\(8\.75rem,11vw,11\.25rem\)/);
    expect(css).toMatch(/\.header-search\s*\{[^}]*flex:0 0 auto;[^}]*width:clamp\(7\.5rem,-2\.2rem \+ 16\.35vw,12\.5rem\)/);
    expect(css).toMatch(/\.overlay-menu\s*\{[^}]*width:clamp\(240px,28vw,320px\)/);
    expect(css).toMatch(/\.overlay-root\s*\{[^}]*padding:clamp\(0\.75rem,2vw,1rem\)/);
    expect(css).toMatch(/\.landing-frame\s*\{[^}]*max-width:\s*var\(--layout-public-max\);[^}]*padding-inline:\s*var\(--layout-page-pad\)/);
    expect(css).toMatch(/\.landing-hero\s*\{[^}]*gap:\s*clamp\(2rem, 4vw, 3rem\)/);
    expect(css).toMatch(/\.landing-band\s*\{[^}]*padding-block:\s*clamp\(2\.5rem, 5vw, 4rem\)/);
  });

  it("keeps the Warm Relay shell dimensions and 44px touch contract fixed", () => {
    expect(css).toMatch(/--layout-rail-expanded:236px;/);
    expect(css).toMatch(/--layout-rail-collapsed:72px;/);
    expect(css).toMatch(/--layout-topbar:64px;/);
    expect(css).toMatch(/--layout-mobile-topbar:56px;/);
    expect(css).toMatch(/--layout-mobile-dock:56px;/);
    expect(css).toMatch(/--layout-topbar-compact:48px;/);
    expect(css).toMatch(/--layout-content-max:1400px;/);
    expect(css).toMatch(/--layout-public-max:1240px;/);
    expect(css).toMatch(/--layout-reading-max:46rem;/);
    expect(css).toMatch(/--touch-min:2\.75rem;/);
    expect(css).toContain(".route-shell { --rail-width:var(--layout-rail-expanded); --topbar-height:var(--layout-topbar);");
    expect(css).toContain(".route-shell--collapsed,.route-shell:has(.app-rail.is-collapsed) { --rail-width:var(--layout-rail-collapsed); }");
  });

  it("enforces shell and landing containment across Warm Relay breakpoints", () => {
    expect(css).toMatch(/\.route-shell\s*\{[^}]*height:100dvh;\s*overflow:hidden/);
    expect(css).toMatch(/@media \(max-width:1023px\)\s*\{[\s\S]*?\.route-shell\s*\{[^}]*grid-template-columns:minmax\(0,1fr\)/);
    expect(css).toMatch(/@media \(max-width:1023px\)\s*\{[\s\S]*?\.app-rail\s*\{\s*display:none/);
    expect(css).toMatch(/@media \(max-width:1023px\)\s*\{[\s\S]*?\.mobile-dock\s*\{[^}]*display:flex;[^}]*min-height:var\(--layout-mobile-dock\)/);
    expect(css).toMatch(/@media \(orientation:landscape\) and \(max-height:500px\)\s*\{[\s\S]*?\.mobile-dock\s*\{\s*display:none/);
    expect(css).toMatch(/@media \(min-width:1024px\)\s*\{\s*\.mobile-nav,\.mobile-nav__backdrop\s*\{\s*display:none/);
    expect(css).toMatch(/\.landing-hero\s*\{[^}]*display:\s*grid/);
    expect(css).toMatch(/@media \(min-width: 1024px\)\s*\{\s*\.landing-hero\s*\{[^}]*grid-template-columns:\s*minmax\(0, 0\.95fr\)\s*minmax\(0, 1\.05fr\)/);
    expect(css).toMatch(/\.landing-routing__path\s*\{[^}]*border-inline-start:\s*1px solid var\(--border\)/);
    expect(css).toMatch(/\.topbar\s*\{[^}]*padding-inline:var\(--layout-page-pad\)/);
  });

  it("routes page titles through text-title and the landing hero through hero-title/display", () => {
    expect(read("src/app/landing/components/HeroSection.js")).toMatch(/\b(?:hero-title|text-display)\b/);
    expect(read("src/app/landing/components/HeroSection.js")).not.toMatch(/\btext-2xl\b|\bsm:text-3xl\b/);
    for (const file of [
      "src/app/login/page.js",
      "src/app/docs/page.js",
      "src/app/not-found.js",
      "src/app/callback/page.js",
      "src/app/(dashboard)/dashboard/usage/page.js",
      "src/app/(dashboard)/dashboard/providers/page.js",
    ]) {
      expect(read(file), file).toMatch(/<h1\b[^>]*\btext-title\b/);
    }
  });

  it("uses Warm Relay landing frames and clamp rhythm instead of only fixed breakpoint padding", () => {
    const landingFiles = [
      "src/app/landing/page.js",
      "src/app/landing/components/Navigation.js",
      "src/app/landing/components/HeroSection.js",
      "src/app/landing/components/Features.js",
      "src/app/landing/components/HowItWorks.js",
      "src/app/landing/components/GetStarted.js",
      "src/app/landing/components/Footer.js",
    ];
    for (const file of landingFiles) {
      const source = read(file);
      expect(source, file).toMatch(/\blanding-frame\b/);
      expect(source, file).not.toMatch(/\bpx-4\s+py-12\b/);
    }
    for (const file of [
      "src/app/landing/page.js",
      "src/app/landing/components/HeroSection.js",
      "src/app/landing/components/Features.js",
      "src/app/landing/components/HowItWorks.js",
      "src/app/landing/components/GetStarted.js",
    ]) {
      expect(read(file), file).toMatch(/\blanding-band\b/);
    }
    expect(css).toMatch(/\.landing-frame\s*\{[^}]*max-width:\s*var\(--layout-public-max\)/);
    expect(css).toMatch(/\.landing-frame\s*\{[^}]*padding-inline:\s*var\(--layout-page-pad\)/);
    expect(css).toMatch(/\.landing-band\s*\{[^}]*padding-block:\s*clamp\(2\.5rem, 5vw, 4rem\)/);
    expect(css).toMatch(/\.landing-hero\s*\{[^}]*gap:\s*clamp\(2rem, 4vw, 3rem\)/);
    expect(read("src/app/docs/page.js")).toContain("docs-layout");
  });
});
