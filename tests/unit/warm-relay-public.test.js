import { readFileSync, existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
describe("Warm Relay public surfaces", () => {
  it("uses one landing h1, truthful copy, and real hero image asset reference", () => {
    const hero = read("src/app/landing/components/HeroSection.js");
    expect(hero).toMatch(/<h1/);
    expect(hero).toMatch(/text-display|hero-title/);
    expect(hero).toContain("route-console.png");
    expect(hero).toMatch(/fetchpriority="high"|fetchPriority="high"/);
    expect(hero).toContain("landing-hero__clients");
    expect(hero).toContain("landing-hero__caption");
    expect(read("src/app/landing/page.js")).toContain("data-landing-root");
  });
  it("keeps landing free of legacy slop patterns and legacy hex palette", () => {
    for (const f of ["page.js","components/HeroSection.js","components/Navigation.js","components/Features.js","components/HowItWorks.js","components/GetStarted.js","components/Footer.js"]) {
      const s = read(`src/app/landing/${f}`);
      expect(s, f).not.toMatch(/#f97815|#181411|animate-blob|animate-ping|animate-pulse|linear-gradient|radial-gradient|font-black/i);
    }
  });
  it("hides only the desktop landing CTA below md and keeps the mobile menu CTA", () => {
    const nav = read("src/app/landing/components/Navigation.js");
    const css = read("src/app/globals.css");
    expect(nav).toMatch(/className="landing-nav__cta btn-primary hidden md:inline-flex"/);
    expect(nav).toContain('className="btn-primary mt-2 inline-flex w-full"');
    expect(css).toContain(".landing-nav .landing-nav__cta { display: none; }");
    expect(css).toMatch(/@media \(min-width: 768px\)\s*\{\s*\.landing-nav \.landing-nav__cta \{ display: inline-flex; \}\s*\}/);
    expect(css).not.toMatch(/\.landing-nav \.btn-primary\s*\{/);
    expect(nav).toContain("landing-nav__inner");
    expect(nav).toContain("landing-nav__brand");
    expect(nav).toContain("landing-nav__links");
    expect(nav).toContain("landing-nav__actions");
  });
  it("login, docs, callback use Warm Relay page titles and rebuild the public composition", () => {
    for (const f of ["src/app/login/page.js","src/app/docs/page.js","src/app/callback/page.js","src/app/not-found.js"]) {
      expect(read(f), f).toMatch(/page-title|PageHeader/);
    }
    const login = read("src/app/login/page.js");
    expect(login).toContain("Secure access");
    expect(login).toContain("auth-panel__top");
    expect(login).toContain("auth-panel__body");
    expect(login).toContain("auth-panel__footer");
    expect(login).toContain("auth-sso");
    const docs = read("src/app/docs/page.js");
    expect(docs).not.toContain("text-xl font-semibold");
    expect(docs).toContain("docs-intro");
    expect(docs).toContain("docs-endpoint");
    expect(docs).toContain("docs-note__facts");
    const callback = read("src/app/callback/page.js");
    expect(callback).toContain("status-panel");
    expect(callback).toContain("status-panel__actions");
    expect(callback).not.toMatch(/console\.log/);
  });
  // route-console.png is captured remotely after dashboard builds; keep this check per brief.
  it("has the captured hero asset when execution reaches public QA", () => {
    expect(existsSync(new URL("../../public/landing/route-console.png", import.meta.url))).toBe(true);
  });
});
