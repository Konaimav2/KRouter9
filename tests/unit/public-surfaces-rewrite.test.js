// Public surface rewrite contracts (DESIGN.md sections 5, 8.3, 9, 10).
// Covers the restructured landing, login, docs, callback, 404 and global-error
// surfaces: composition, token usage, truthful copy, logical properties, 44px
// controls and one visible h1 per rendered state.
import { readFileSync, existsSync } from "node:fs";
import { describe, expect, it } from "vitest";

const ROOT = new URL("../../", import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), "utf8");
const css = read("src/app/globals.css");

const LANDING = [
  "src/app/landing/page.js",
  "src/app/landing/components/Navigation.js",
  "src/app/landing/components/HeroSection.js",
  "src/app/landing/components/Features.js",
  "src/app/landing/components/HowItWorks.js",
  "src/app/landing/components/GetStarted.js",
  "src/app/landing/components/Footer.js",
];
const PUBLIC_FILES = [
  ...LANDING,
  "src/app/login/page.js",
  "src/app/docs/page.js",
  "src/app/docs/DocsJumpMenu.js",
  "src/app/docs/CopyButton.js",
  "src/app/callback/page.js",
  "src/app/not-found.js",
  "src/app/global-error.js",
  "src/app/page.js",
];

describe("landing composition (DESIGN.md 8.3)", () => {
  it("keeps the page order: nav, hero, capabilities, routing, quickstart, closing CTA, footer", () => {
    const page = read("src/app/landing/page.js");
    const order = ["<Navigation />", "<HeroSection />", "<Features />", "<HowItWorks />", "<GetStarted />", 'id="open-dashboard"', "<Footer />"]
      .map((token) => page.indexOf(token));
    for (const index of order) expect(index).toBeGreaterThan(-1);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect((page.match(/<h1\b/g) || []).length).toBe(0);
    expect(page).toContain('aria-labelledby="closing-cta-title"');
  });

  it("nav renders brand, centered links, GitHub and primary action as three zones", () => {
    const nav = read("src/app/landing/components/Navigation.js");
    expect(nav).toMatch(/<nav[^>]*aria-label="Primary"[^>]*landing-nav[^>]*sticky top-0/);
    expect(nav).toContain("landing-nav__inner");
    expect(nav).toContain("landing-nav__brand");
    expect(nav).toContain("landing-nav__wordmark");
    expect(nav).toContain("landing-nav__links");
    expect(nav).toContain("landing-nav__actions");
    expect(nav).toContain('href="/dashboard"');
    expect(nav).toContain("Open dashboard");
    expect(nav).toContain("GitHub");
    expect(nav).toMatch(/aria-expanded=\{mobileMenuOpen\}/);
    expect(nav).toMatch(/aria-controls=\{mobileMenuId\}/);
    expect(nav).toContain("landing-nav__panel");
  });

  it("hero has a short headline, a client strip, two actions and the real capture with caption", () => {
    const hero = read("src/app/landing/components/HeroSection.js");
    const h1 = hero.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/)?.[1].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
    expect(h1).toBe("One endpoint, any provider");
    expect(hero).toContain("landing-hero__copy");
    expect(hero).toContain("landing-hero__clients");
    expect(hero).toContain("landing-hero__client-list");
    expect(hero).toContain("landing-hero__visual");
    expect(hero).toContain("landing-hero__figure");
    expect(hero).toContain("landing-hero__caption");
    for (const client of ["Claude Code", "Codex CLI", "Cursor", "Cline", "OpenCode"]) {
      expect(hero).toContain(client);
    }
    const img = hero.match(/<img\b[^>]*>/)?.[0] || "";
    expect(img).toContain('src="/landing/route-console.png"');
    expect(img).toMatch(/width=\{1600\}/);
    expect(img).toMatch(/height=\{1000\}/);
    expect(img).toMatch(/fetchPriority="high"/);
    expect(existsSync(new URL("public/landing/route-console.png", ROOT))).toBe(true);
    const actions = [...hero.matchAll(/<Link\b[^>]*href="(\/[^"]+)"[^>]*className="([^"]+)"/g)].map((m) => [m[1], m[2]]);
    expect(actions).toEqual([
      ["/dashboard", "btn-primary inline-flex"],
      ["/docs", "btn-secondary inline-flex"],
    ]);
    const cssRule = css.match(/\.landing-hero\s*\{([^}]*)\}/)?.[1] || "";
    expect(cssRule).toContain("display: grid");
    expect(cssRule).toContain("gap: clamp(2rem, 4vw, 3rem)");
  });

  it("capabilities render as a numbered editorial ledger with area labels and no cards or icons", () => {
    const features = read("src/app/landing/components/Features.js");
    expect(features).toContain("landing-capabilities__intro");
    expect(features).toMatch(/<ol\b[^>]*className="[^"]*landing-ledger[^"]*"/);
    expect(features).toContain('className="landing-ledger__item"');
    expect([...features.matchAll(/number:\s*"(\d{2})"/g)].map((m) => m[1])).toEqual(["01", "02", "03", "04", "05", "06"]);
    expect(features).toContain("landing-ledger__number");
    expect(features).toContain("landing-ledger__heading");
    expect(features).toContain("landing-ledger__area");
    expect(features).toContain("landing-ledger__copy");
    expect(features).not.toMatch(/<Icon\b|icon:\s*"|@\/shared\/components\/Icon/);
    expect(css).toMatch(/@media \(min-width: 640px\)\s*\{\s*\.landing-ledger__item\s*\{[^}]*grid-template-columns:\s*3\.5rem minmax\(0, 12\.5rem\) minmax\(0, 1fr\)/);
  });

  it("routing panel is asymmetric with strategy rows on the wide side and the request path on the narrow side", () => {
    const how = read("src/app/landing/components/HowItWorks.js");
    expect(how).toMatch(/<section[^>]*id="how-it-works"[^>]*className="[^"]*border-b border-\[var\(--border\)\][^"]*bg-\[var\(--surface\)\]/);
    expect(how).toContain("landing-routing__intro");
    expect(how).toContain("landing-routing__strategies");
    expect(how).toContain("landing-routing__row");
    expect(how).toContain("landing-routing__path");
    expect(how).toContain("landing-routing__steps");
    expect(how).toContain("landing-routing__note");
    for (const title of ["Fallback", "Round robin", "Fusion"]) expect(how).toContain(title);
    expect([...how.matchAll(/title:\s*"(Fallback|Round robin|Fusion)"/g)].map((m) => m[1])).toEqual(["Fallback", "Round robin", "Fusion"]);
    expect(how).toMatch(/<h3 className="landing-routing__title">/);
    expect(css).toMatch(/@media \(min-width: 1024px\)\s*\{\s*\.landing-routing\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1\.45fr\)\s*minmax\(0, 0\.85fr\)/);
    expect(css).toMatch(/\.landing-routing__path\s*\{[^}]*border-inline-start:\s*1px solid var\(--border\)/);
  });

  it("quickstart pairs a dark terminal panel with copy action and three ordered steps", () => {
    const qs = read("src/app/landing/components/GetStarted.js");
    expect(qs).toContain("landing-quickstart__intro");
    expect(qs).toContain("landing-quickstart__grid");
    expect(qs).toContain("code-surface landing-terminal");
    expect(qs).toContain("landing-terminal__bar");
    expect(qs).toContain("landing-terminal__meta");
    expect(qs).toContain("landing-steps");
    expect(qs).toContain("npx krouter9");
    expect(qs).toContain('aria-live="polite"');
    expect((qs.match(/title: "/g) || []).length).toBe(3);
    expect(qs).not.toMatch(/setTimeout|setInterval/);
    expect(qs).toContain("getGatewayOrigin");
  });

  it("closing CTA and footer use the warm band and structured footer", () => {
    const page = read("src/app/landing/page.js");
    expect(page).toContain("landing-closing-band");
    expect(page).toContain("landing-closing__copy");
    expect(page).toContain("landing-closing__actions");
    const footer = read("src/app/landing/components/Footer.js");
    expect(footer).toMatch(/<footer[^>]*border-t border-\[var\(--border\)\][^>]*bg-\[var\(--surface\)\]/);
    expect(footer).toContain("landing-footer__top");
    expect(footer).toContain("landing-footer__brand");
    expect(footer).toContain("landing-footer__links");
    expect(footer).toContain("landing-footer__bottom");
    for (const href of ["#features", "#how-it-works", "#quickstart", "/dashboard", "/docs", "https://github.com/Konaimav2/KRouter9", "CHANGELOG.md", "LICENSE", "npmjs.com/package/krouter9"]) {
      expect(footer).toContain(href);
    }
    expect(footer).not.toMatch(/<h[1-6]\b/);
  });
});

describe("login composition (DESIGN.md 8.3)", () => {
  const login = read("src/app/login/page.js");

  it("renders a centered warm panel with brand, access state and single Secure access h1", () => {
    expect(login).toContain("auth-shell");
    expect(login).toContain("auth-panel");
    expect(login).toContain("auth-panel__top");
    expect(login).toContain("auth-panel__body");
    expect(login).toContain("auth-panel__footer");
    expect(login).toMatch(/<Link href="\/landing" className="auth-brand"/);
    expect((login.match(/<h1\b/g) || []).length).toBe(1);
    expect(login).toMatch(/<h1 id="login-title" className="page-title text-title font-semibold tracking-\[-0\.02em\]">Secure access<\/h1>/);
    expect(login).toContain("auth-state");
    expect(login).toMatch(/auth-state__marker/);
  });

  it("keeps password, OIDC and SAML modes plus the access status contract", () => {
    for (const token of [
      "/api/auth/status",
      "/api/auth/login",
      "/api/settings",
      "mustChangePassword",
      "samlLoginLabel",
      "oidcLoginLabel",
      "/api/auth/saml/start",
      "/api/auth/oidc/start",
      "auth-password-toggle",
      "Show password",
      "Hide password",
      "retryAfter",
      "resetHint",
    ]) {
      expect(login).toContain(token);
    }
    expect(login).toContain("auth-sso");
    expect(login).toContain("auth-modes__label");
    expect(login).toContain("Single sign-on");
  });

  it("exposes helper links and keeps 44px controls in the auth stylesheet", () => {
    expect(login).toMatch(/<Link href="\/docs" className="auth-helper__link">Read the docs<\/Link>/);
    expect(login).toMatch(/<Link href="\/landing" className="auth-helper__link">Back to overview<\/Link>/);
    expect(css).toMatch(/\.auth-panel input\s*\{[^}]*min-height:\s*var\(--touch-min\)/);
    expect(css).toMatch(/\.auth-panel button\s*\{[^}]*min-height:\s*var\(--touch-min\)/);
    expect(css).toMatch(/\.auth-helper__link\s*\{[^}]*min-height:\s*var\(--touch-min\)/);
    expect(css).toMatch(/\.auth-panel\s*\{[^}]*max-width:\s*480px/);
  });
});

describe("docs composition (DESIGN.md 8.3)", () => {
  const docs = read("src/app/docs/page.js");
  const jump = read("src/app/docs/DocsJumpMenu.js");
  const copy = read("src/app/docs/CopyButton.js");

  it("renders a sticky header with brand, API Reference, Dashboard and OpenAPI YAML actions", () => {
    expect(docs).toMatch(/<header className="sticky top-0 z-\[var\(--z-sticky\)\][^"]*"/);
    expect(docs).toContain("docs-header__brand");
    expect(docs).toContain("API Reference");
    expect(docs).toContain('href="/dashboard"');
    expect(docs).toContain('href="/api/docs/openapi.yaml"');
    expect(docs).toMatch(/href="\/dashboard" className="[^"]*min-h-11/);
    expect(docs).toMatch(/href="\/api\/docs\/openapi\.yaml" className="[^"]*min-h-11/);
  });

  it("uses a three-column layout with section nav, reading column and on-page note", () => {
    expect(docs).toContain("docs-layout");
    expect(docs).toMatch(/<aside aria-label="Page sections" className="docs-aside hidden lg:block">/);
    expect(docs).toMatch(/<main id="docs-main"[^>]*className="docs-main min-w-0">/);
    expect(docs).toMatch(/<aside aria-label="On this page" className="docs-aside hidden lg:block">/);
    expect(docs).toContain("docs-note__facts");
    expect(docs).toContain("docs-note__links");
    expect(docs).toContain("docs-intro__facts");
    expect((docs.match(/<h1\b/g) || []).length).toBe(1);
    expect(docs).toMatch(/<h1 className="page-title text-title font-semibold tracking-\[-0\.02em\] text-\[var\(--text\)\]">API Reference<\/h1>/);
  });

  it("renders endpoint panels with dark code blocks, copy buttons and anchored offsets", () => {
    expect(docs).toContain("docs-endpoint");
    expect(docs).toContain("docs-endpoint__head");
    expect(docs).toContain("docs-endpoint__examples");
    expect(docs).toMatch(/<CopyButton[^>]*tone="code"/);
    expect(docs).toContain("code-surface docs-code");
    expect(docs).toContain("SECTION_SCROLL_MARGIN");
    expect(css).toMatch(/\.docs-section\s*\{[^}]*scroll-margin-block-start:\s*calc\(var\(--docs-header-offset\) \+ var\(--space-4\)\)/);
    expect(jump).toContain("docs-jump-list");
    expect(jump).toMatch(/const linkClass = "[^"]*\bmin-h-11\b/);
    expect(jump).toMatch(/docs-jump-control min-h-11/);
    expect(copy).toMatch(/code:\s*"[^"]*text-\[var\(--code-muted\)\]/);
    expect(copy).toMatch(/TONES\[tone\]/);
  });
});

describe("callback, 404, root redirect and global error", () => {
  it("callback renders processing, success and manual states in one warm status card", () => {
    const cb = read("src/app/callback/page.js");
    expect(cb).toContain("status-panel");
    expect(cb).toContain("status-panel__head");
    expect(cb).toContain("status-panel__actions");
    expect(cb).toContain("status-panel__icon--${tone}");
    for (const tone of ["progress", "success", "manual"]) {
      expect(cb).toContain(`tone="${tone}"`);
    }
    expect((cb.match(/<h1\b/g) || []).length).toBe(1);
    expect(cb).toMatch(/role="status" aria-live="polite"/);
    expect(cb).toContain("Copy URL");
    expect(cb).toContain("Open dashboard");
    expect(cb).not.toMatch(/console\.log/);
    for (const token of ["postMessage", "BroadcastChannel", "localStorage.setItem", "http://localhost:1455"]) {
      expect(cb).toContain(token);
    }
  });

  it("not-found uses the warm panel, 404 code, single h1 and Dashboard link", () => {
    const nf = read("src/app/not-found.js");
    expect(nf).toContain("warm-error-shell");
    expect(nf).toContain("warm-error--not-found");
    expect(nf).toContain("warm-error__code");
    expect(nf).toContain("404");
    expect((nf.match(/<h1\b/g) || []).length).toBe(1);
    expect(nf).toMatch(/<Link href="\/dashboard" className="btn-primary min-h-11">/);
    expect(nf).toContain("warm-error__top");
    expect(nf).toContain("warm-error__body");
  });

  it("root route redirects to the dashboard without rendering its own UI", () => {
    const root = read("src/app/page.js");
    expect(root).toMatch(/redirect\(['"]\/dashboard['"]\)/);
    expect(root).not.toMatch(/<div|<main|<h1/);
  });

  it("global-error replaces html/body, imports styles and fonts, and restores persisted theme", () => {
    const ge = read("src/app/global-error.js");
    expect(ge).toContain("globals.css");
    expect(ge).toContain("@fontsource-variable/geist");
    expect(ge).toContain("@fontsource/commit-mono/400.css");
    expect(ge).toContain("@fontsource/commit-mono/500.css");
    expect(ge).toContain("@fontsource/commit-mono/600.css");
    expect(ge).toMatch(/localStorage\.getItem\(["']theme["']\)/);
    expect(ge).toContain("classList.add('dark')");
    expect(ge).toMatch(/document\.documentElement\.classList\.toggle\("dark", isDark\)/);
    expect(ge).toMatch(/<html[\s\S]*<head[\s\S]*<body/);
    expect(ge).toMatch(/onClick=\{\(\) => reset\(\)\}/);
    expect(ge).toContain('href="/dashboard"');
    expect(ge).toMatch(/role="alert"/);
    expect((ge.match(/<h1\b/g) || []).length).toBe(1);
  });
});

describe("public surface hygiene", () => {
  it("has no em dash or en dash in any public surface source string", () => {
    for (const file of PUBLIC_FILES) {
      const source = read(file);
      expect(/[\u2013\u2014]/.test(source), file).toBe(false);
    }
  });

  it("uses no raw hex colours, no banned marketing words and no legacy orange palette", () => {
    for (const file of PUBLIC_FILES) {
      const source = read(file);
      expect(source, file).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(source, file).not.toMatch(/seamless|powerful|unlock|supercharge|One-Click/i);
      expect(source, file).not.toMatch(/--color-|--p-carbon|--p-glacier/i);
    }
  });

  it("uses logical inline properties in the public stylesheet blocks", () => {
    const start = css.indexOf("/* ===== task-7a-landing.css ===== */");
    const end = css.indexOf("/* ===== Shared widgets & overlays (Task 4F) ===== */");
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const block = css.slice(start, end);
    expect(block).not.toMatch(/\b(?:margin|padding|border)-(?:left|right)\b/);
    expect(block).not.toMatch(/text-align:\s*(?:left|right)\b/);
    expect(block).not.toMatch(/(?:^|[;{\s])(?:left|right):/);
    expect(block).toMatch(/padding-inline:/);
    expect(block).toMatch(/margin-inline:/);
    expect(block).toMatch(/border-inline-start:/);
  });
});
