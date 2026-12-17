// 3.6 fluid sizing follow-up: bounded clamp tokens for type, gutters,
// landing rhythm, docs columns, search width and overlays, while the shell
// rail/ribbon/touch contracts stay fixed.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const ROOT = new URL("../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, ROOT), "utf8");
const css = read("src/app/globals.css");

describe("fluid clamp token contract", () => {
  it("bounds page padding, title and display scales with clamp", () => {
    expect(css).toMatch(/--layout-page-pad-desktop:clamp\(1\.5rem,0\.6rem \+ 1\.9vw,2rem\)/);
    expect(css).toMatch(/--layout-page-pad-mobile:clamp\(1rem,0\.72rem \+ 1\.2vw,1\.5rem\)/);
    expect(css).toMatch(/--layout-ribbon-pad:clamp\(1rem,0\.45rem \+ 1vw,1\.25rem\)/);
    expect(css).toMatch(/--text-title:clamp\(1\.375rem,1\.282rem \+ 0\.381vw,1\.625rem\)/);
    expect(css).toMatch(/--text-title--line-height:clamp\(1\.75rem,1\.657rem \+ 0\.381vw,2rem\)/);
    expect(css).toMatch(/--text-display:clamp\(1\.75rem,1\.531rem \+ 0\.9vw,2\.25rem\)/);
    expect(css).toMatch(/--text-display--line-height:clamp\(2\.125rem,1\.96rem \+ 0\.67vw,2\.5rem\)/);
  });

  it("adds fluid frame, band, docs grid, search and overlay clamps", () => {
    expect(css).toMatch(/\.fluid-frame\s*\{[^}]*padding-inline:clamp\(1rem,4vw,2rem\)/);
    expect(css).toMatch(/\.fluid-band\s*\{[^}]*padding-block:clamp\(2\.5rem,5vw,4rem\)/);
    expect(css).toMatch(/\.docs-layout\s*\{[^}]*display:grid[^}]*gap:clamp\(1\.5rem,3vw,2rem\)/);
    expect(css).toMatch(/@media \(min-width:1024px\)\s*\{\s*\.docs-layout\s*\{[^}]*clamp\(10rem,15vw,13\.75rem\)/);
    expect(css).toMatch(/\.header-search\s*\{[^}]*flex:0 0 auto;[^}]*width:clamp\(7\.5rem,-2\.2rem \+ 16\.35vw,12\.5rem\)/);
    expect(css).toMatch(/\.route-ribbon\s*\{[^}]*grid-template-columns:minmax\(0,1fr\) auto max-content/);
    expect(css).toMatch(/\.overlay-menu\s*\{[^}]*width:clamp\(240px,28vw,320px\)/);
    expect(css).toMatch(/\.overlay-root\s*\{[^}]*padding:clamp\(0\.75rem,2vw,1rem\)/);
  });

  it("keeps the 240px rail, 56px ribbon/dock and 44px touch contracts fixed", () => {
    expect(css).toMatch(/--layout-command-spine:240px;/);
    expect(css).toMatch(/--layout-route-ribbon:56px;/);
    expect(css).toMatch(/--layout-mobile-dock:56px;/);
    expect(css).toMatch(/--touch-min:2\.75rem;/);
  });

  it("routes page titles through text-title and the landing hero through text-display", () => {
    expect(read("src/app/landing/components/HeroSection.js")).toContain("text-display");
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

  it("uses fluid landing frames and clamp gaps instead of only fixed breakpoint padding", () => {
    for (const file of [
      "src/app/landing/page.js",
      "src/app/landing/components/Navigation.js",
      "src/app/landing/components/HeroSection.js",
      "src/app/landing/components/Features.js",
      "src/app/landing/components/HowItWorks.js",
      "src/app/landing/components/GetStarted.js",
      "src/app/landing/components/Footer.js",
    ]) {
      const source = read(file);
      expect(source, file).toMatch(/\bfluid-frame\b/);
      expect(source, file).not.toMatch(/\bpx-4\s+py-12\b/);
    }
    expect(read("src/app/landing/components/HeroSection.js")).toMatch(/gap-\[clamp\(/);
    expect(read("src/app/docs/page.js")).toContain("docs-layout");
    expect(read("src/shared/components/Header.js")).toContain("header-search");
  });
});
