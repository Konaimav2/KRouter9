// Warm Relay /landing public surface contract (DESIGN.md sections 5, 8.3, 10).
// Covers rendered landing source, heading order, hero capture contract, truthful
// copy, Warm Relay token usage, section order, anchors, containment and text hygiene.
import React from "react";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import { parseSync, traverse, transformSync } from "@babel/core";
import presetReact from "next/dist/compiled/babel/preset-react";
import transformModulesCommonjs from "next/dist/compiled/babel/plugin-transform-modules-commonjs";
import { describe, expect, it } from "vitest";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const read = (path) => readFileSync(join(ROOT, path), "utf8");
const CSS = "src/app/globals.css";

const PAGE = "src/app/landing/page.js";
const NAV = "src/app/landing/components/Navigation.js";
const HERO = "src/app/landing/components/HeroSection.js";
const FEATURES = "src/app/landing/components/Features.js";
const HOW = "src/app/landing/components/HowItWorks.js";
const GET_STARTED = "src/app/landing/components/GetStarted.js";
const FOOTER = "src/app/landing/components/Footer.js";
const ROUTE = "src/app/landing/components/RouteLedger.js";
const FLOW = "src/app/landing/components/FlowAnimation.js";
const ANIMATED_BG = "src/app/landing/components/AnimatedBackground.js";

const LANDING_FILES = [PAGE, NAV, HERO, FEATURES, HOW, GET_STARTED, FOOTER];
const landingSource = () => LANDING_FILES.map((f) => read(f)).join("\n");

function jsxElements(file) {
  const source = read(file);
  const ast = parseSync(source, {
    filename: file,
    presets: [[presetReact, { runtime: "classic" }]],
    babelrc: false,
    configFile: false,
  });
  const out = [];
  traverse(ast, {
    JSXElement(path) {
      const open = path.node.openingElement;
      const name = open.name.type === "JSXIdentifier"
        ? open.name.name
        : open.name.type === "JSXMemberExpression"
          ? `${open.name.object.name}.${open.name.property.name}`
          : "";
      const attrs = {};
      for (const attr of open.attributes) {
        if (attr.type !== "JSXAttribute") continue;
        attrs[attr.name.name] = attr.value ? source.slice(attr.value.start, attr.value.end) : "true";
      }
      out.push({ tag: name, attrs, src: source.slice(path.node.start, path.node.end) });
    },
  });
  return out;
}

function compileDefault(file, mocks = {}) {
  const source = read(file);
  const code = transformSync(source, {
    filename: file,
    presets: [[presetReact, { runtime: "classic" }]],
    plugins: [transformModulesCommonjs],
  }).code;
  const mod = { exports: {} };
  const passthrough = ({ children }) => children ?? null;
  const stub = new Proxy({ __esModule: true, default: passthrough }, { get: (object, key) => object[key] || passthrough });
  new Function("require", "module", "exports", "React", code)((name) => {
    if (name === "react") return React;
    if (name in mocks) return mocks[name];
    return stub;
  }, mod, mod.exports, React);
  return mod.exports.default;
}

describe("Warm Relay landing palette and slop removal", () => {
  it("contains no legacy orange/dark palette, raw hex classes or gray utilities", () => {
    for (const f of LANDING_FILES) {
      const source = read(f);
      expect(source, f).not.toMatch(/#f97815|#181411|#f59e0b|#6366f1/i);
      expect(source, f).not.toMatch(/(?<![\w:-])text-gray-\d+|(?<![\w:-])bg-gray-\d+/i);
      expect(source, f).not.toMatch(/(?:bg|text|border)-\[#[0-9a-f]{3,8}\]/i);
    }
  });

  it("removes slop animation classes, glow, blur, grid overlays and off-scale type", () => {
    for (const f of LANDING_FILES) {
      const source = read(f);
      expect(source, f).not.toMatch(/\banimate-/);
      expect(source, f).not.toMatch(/\banimate-blob\b|\banimate-ping\b|\banimate-pulse\b/);
      expect(source, f).not.toMatch(/blur-\[|backdrop-blur|\bglow\b/);
      expect(source, f).not.toMatch(/dot-grid-bg|landing-grid|bg-hero-gradient|grid-pattern|backgroundImage|linear-gradient|radial-gradient|conic-gradient/);
      expect(source, f).not.toMatch(/\bfont-black\b|\btext-(?:4xl|5xl|6xl|7xl)\b/);
      expect(source, f).not.toMatch(/\bsetInterval\b|\bsetTimeout\b|@keyframes/);
      expect(source, f).not.toMatch(/\btransition-all\b|\btransition-transform\b/);
      const shadows = source.match(/\bshadow-\[[^\]]*\]/g) || [];
      for (const shadow of shadows) expect(shadow, f).toMatch(/^shadow-\[var\(--shadow-(?:panel|menu|modal)\)\]$/);
    }
  });

  it("uses colour transitions only and leaves the global reduced-motion guard intact", () => {
    for (const f of LANDING_FILES) {
      for (const match of read(f).matchAll(/\btransition-\w+/g)) expect(match[0], f).toBe("transition-colors");
    }
    const css = read(CSS);
    expect(css).toMatch(/@media \(prefers-reduced-motion:reduce\)\s*\{[\s\S]*?animation:none!important[\s\S]*?transition:none!important/);
  });

  it("keeps legacy landing decoration out of the Warm Relay surface", () => {
    const all = landingSource();
    expect(all).not.toMatch(/AnimatedBackground|RouteLedger|FlowAnimation/);
    expect(read(ANIMATED_BG)).toContain("AnimatedBackground");
    expect(read(FLOW)).not.toMatch(/setInterval|animate-|ProviderIcon/);
    expect(read(ROUTE)).toContain("RouteLedger");
  });
});

describe("Warm Relay landing root and theme tokens", () => {
  it("uses data-landing-root, landing-root, min-h-dvh and semantic canvas/text tokens", () => {
    const page = read(PAGE);
    const root = page.match(/<div\b[^>]*data-landing-root[^>]*>/)?.[0] || "";
    expect(root).toBeTruthy();
    expect(root).toMatch(/\blanding-root\b/);
    expect(root).toMatch(/(?<![\w:-])min-h-dvh(?![\w-])/);
    expect(root).toMatch(/bg-\[var\(--bg\)\]/);
    expect(root).toMatch(/text-\[var\(--text\)\]/);
    expect(page).not.toMatch(/html:has\(\[data-landing-root\]\)|<style|#181411|color-scheme:\s*dark/);
    expect(page).toMatch(/<a href="#landing-main" className="skip-link">/);
    expect((page.match(/<main\b/g) || []).length).toBe(1);
    expect(page).toMatch(/<main id="landing-main">/);
  });

  it("uses Warm Relay semantic token variables instead of raw colour names or legacy aliases", () => {
    for (const f of LANDING_FILES) {
      const source = read(f);
      if (!/className=/.test(source)) continue;
      expect(source, f).toMatch(/var\(--/);
      expect(source, f).not.toMatch(/var\(--color-|--p-carbon|--p-glacier/);
      expect(source, f).not.toMatch(/\b(?:text|bg)-(?:white|black)\b/);
    }
  });
});

describe("Warm Relay landing headings and hierarchy", () => {
  it("has exactly one h1 in the hero on the 40-64px hero-title/display scale", () => {
    const all = landingSource();
    expect((all.match(/<h1\b/g) || []).length).toBe(1);
    const hero = read(HERO);
    const h1s = jsxElements(HERO).filter((el) => el.tag === "h1");
    expect(h1s).toHaveLength(1);
    const cls = h1s[0].attrs.className || "";
    expect(cls).toMatch(/\b(?:hero-title|text-display)\b/);
    expect(cls).not.toMatch(/\btext-2xl\b|\bsm:text-3xl\b/);
    const text = hero.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/)?.[1].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
    expect(text).toBe("One endpoint, any provider");
    expect(text.split(/\s+/).length).toBeLessThanOrEqual(5);
    const css = read(CSS);
    expect(css).toMatch(/\.hero-title\s*\{[^}]*font-size:\s*clamp\(2\.5rem, 1\.8rem \+ 2\.8vw, 4rem\)/);
    expect(css).toMatch(/\.hero-title\s*\{[^}]*font-weight:\s*650/);
    expect(css).toMatch(/\.hero-title\s*\{[^}]*line-height:\s*1\.1/);
    expect(css).toMatch(/--text-display:clamp\(2\.5rem,1\.8rem \+ 2\.8vw,4rem\)/);
  });

  it("keeps h2 sections and h3 items with no skipped levels and no heading brand", () => {
    const levels = (file) => [...read(file).matchAll(/<h([1-6])\b/g)].map((m) => Number(m[1]));
    const sequence = [HERO, FEATURES, HOW, GET_STARTED, PAGE, FOOTER].flatMap(levels);
    expect(sequence[0]).toBe(1);
    expect(sequence.filter((level) => level === 1)).toHaveLength(1);
    for (let i = 1; i < sequence.length; i += 1) {
      expect(sequence[i], `heading sequence ${sequence.join(",")}`).toBeLessThanOrEqual(sequence[i - 1] + 1);
    }
    expect(sequence.some((level) => level > 3)).toBe(false);
    expect(levels(NAV)).toEqual([]);
    expect(levels(FOOTER)).toEqual([]);
    expect(read(NAV)).not.toMatch(/<h[1-6]\b/);
    expect(read(FOOTER)).not.toMatch(/<h[1-6]\b/);
  });
});

describe("Warm Relay landing copy is truthful", () => {
  it("has no banned marketing phrases, stale version claims or unsupported metrics", () => {
    const all = landingSource();
    for (const banned of [
      /Powerful Features/i,
      /Seamlessly|seamless/i,
      /Get Started in 30 Seconds/i,
      /30 Seconds|30 seconds/i,
      /Ready to Simplify/i,
      /v1\.0 is now live/i,
      /Join developers/i,
      /Start Free/i,
      /One-Click/i,
      /real-time traffic/i,
      /lowest latency/i,
      /\bGet Started\b/,
      /\bpowerful\b|\bunlock\b|\bsupercharge\b/i,
      /\b\d+\+ providers\b|\b99\.\d+%/i,
      /live traffic/i,
    ]) {
      expect(all, String(banned)).not.toMatch(banned);
    }
  });

  it("keeps the hero specific to the self-hosted gateway, /v1 and named clients with a short subtext", () => {
    const hero = read(HERO);
    for (const phrase of ["Self-hosted", "self-hosted", "/v1", "Claude Code", "Codex CLI", "Cursor", "Cline", "OpenCode"]) {
      expect(hero, phrase).toContain(phrase);
    }
    const paragraphs = [...hero.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/g)]
      .map((m) => m[1].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim());
    const subtext = paragraphs.find((p) => p.includes("self-hosted gateway"));
    expect(subtext, "hero subtext").toBeTruthy();
    expect(subtext.split(" ").filter(Boolean).length).toBeLessThanOrEqual(20);
    expect(hero).not.toMatch(/40\+ providers/i);
  });
});

describe("Warm Relay landing sections and navigation", () => {
  it("renders sections in order and keeps the brand as a link, not a heading", () => {
    const page = read(PAGE);
    const order = ["<Navigation />", "<HeroSection />", "<Features />", "<HowItWorks />", "<GetStarted />", "<Footer />"].map((token) => page.indexOf(token));
    for (const index of order) expect(index).toBeGreaterThan(-1);
    expect([...order].sort((a, b) => a - b)).toEqual(order);

    const nav = read(NAV);
    expect(nav).toMatch(/<nav[^>]*landing-nav[^>]*sticky top-0[^>]*border-b border-\[var\(--border\)\][^>]*bg-\[var\(--surface\)\]/);
    expect(nav).not.toMatch(/backdrop-blur|blur-|linear-gradient|radial-gradient/);
    expect(nav).toMatch(/<Link\b[^>]*href="\/landing"[^>]*>[\s\S]*?KRouter9/);
    for (const label of ["Features", "How it works", "Docs", "GitHub"]) expect(nav).toContain(label);
    expect(nav).toMatch(/href:\s*"#features"|href="#features"/);
    expect(nav).toMatch(/href:\s*"#how-it-works"|href="#how-it-works"/);
    expect(nav).toMatch(/href:\s*"\/docs"|href="\/docs"/);
    expect(nav).toContain('href="/dashboard"');
    expect(nav).toContain("Open dashboard");
    expect(nav).toContain("aria-expanded={mobileMenuOpen}");
    expect(nav).toContain("aria-controls={mobileMenuId}");
    expect(nav).toContain('aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}');
    expect(nav).toMatch(/className="[^"]*size-11[^"]*md:hidden/);
    expect(nav).toMatch(/className="[^"]*min-h-11[^"]*min-w-11[^"]*md:hidden/);
  });

  it("nav uses three zones: brand, centered links and action cluster", () => {
    const nav = read(NAV);
    expect(nav).toContain("landing-nav__inner");
    expect(nav).toContain("landing-nav__brand");
    expect(nav).toContain("landing-nav__links");
    expect(nav).toContain("landing-nav__actions");
    expect(nav).toContain("landing-nav__panel");
    expect(nav).toContain("landing-nav__panel-inner");
    const css = read(CSS);
    expect(css).toMatch(/\.landing-nav__inner\s*\{[^}]*display:\s*flex[^}]*min-height:\s*4rem/);
    expect(css).toMatch(/\.landing-nav__links\s*\{[^}]*margin-inline:\s*auto/);
    expect(css).toMatch(/\.landing-nav__actions\s*\{[^}]*margin-inline-start:\s*auto/);
  });

  it("nav and footer anchor links resolve to landing sections", () => {
    expect(read(FEATURES)).toContain('id="features"');
    expect(read(HOW)).toContain('id="how-it-works"');
    expect(read(GET_STARTED)).toContain('id="quickstart"');
    const anchors = read(NAV) + read(FOOTER);
    for (const href of ["#features", "#how-it-works", "#quickstart"]) {
      expect(anchors).toMatch(new RegExp(`["']${href}["']`));
    }
  });

  it("gives every nav and footer link a 44px target via utilities or landing button CSS", () => {
    let total = 0;
    for (const file of [NAV, FOOTER]) {
      const links = jsxElements(file).filter((el) => el.tag === "a" || el.tag === "Link");
      expect(links.length, file).toBeGreaterThan(0);
      total += links.length;
      for (const link of links) {
        const cls = link.attrs.className || "";
        const sized = /\b(?:min-h-11|h-11|size-11)\b/.test(cls);
        const btn = /\b(?:btn-primary|btn-secondary)\b/.test(cls);
        expect(sized || btn, `${file}: ${link.tag} ${cls}`).toBe(true);
      }
    }
    expect(total).toBeGreaterThan(5);
    const css = read(CSS);
    expect(css).toMatch(/--touch-min:2\.75rem;/);
    expect(css).toMatch(/\[data-landing-root\] \.btn-primary,\s*\[data-landing-root\] \.btn-secondary\s*\{[^}]*min-height:\s*var\(--touch-min\)/);
  });

  it("gives nav mobile controls and landing CTAs 44px targets", () => {
    const navButtons = jsxElements(NAV).filter((el) => el.tag === "button");
    expect(navButtons.length).toBeGreaterThan(0);
    for (const button of navButtons) expect(button.attrs.className || "").toMatch(/\b(?:min-h-11|size-11)\b/);
    for (const file of [HERO, PAGE]) {
      const ctaLinks = jsxElements(file).filter((el) => (el.tag === "a" || el.tag === "Link") && /"\/dashboard"|"\/docs"/.test(el.attrs.href || ""));
      expect(ctaLinks.length, file).toBe(2);
      for (const link of ctaLinks) expect(link.attrs.className || "", `${file}: ${link.tag}`).toMatch(/\b(?:btn-primary|btn-secondary)\b/);
    }
  });

  it("hero uses the real route-console capture with reserved dimensions, alt, priority and dual CTAs", () => {
    const hero = read(HERO);
    expect(hero).toContain("Open dashboard");
    expect(hero).toContain("Read docs");
    expect(hero).toContain('href="/dashboard"');
    expect(hero).toContain('href="/docs"');
    const imgs = jsxElements(HERO).filter((el) => el.tag === "img");
    expect(imgs).toHaveLength(1);
    const img = imgs[0];
    expect(img.attrs.src).toBe('"/landing/route-console.png"');
    expect(img.attrs.width).toBe("{1600}");
    expect(img.attrs.height).toBe("{1000}");
    expect(img.attrs.fetchPriority || img.attrs.fetchpriority).toBe('"high"');
    expect(img.attrs.alt || "").toMatch(/^".*KRouter9.*"$/);
    expect(hero).toContain("landing-hero__frame");
    expect(hero).not.toMatch(/RouteLedger|Route ledger/);
    const css = read(CSS);
    expect(css).toMatch(/\.landing-hero__frame img\s*\{[^}]*aspect-ratio:\s*1600 \/ 1000/);
  });

  it("hero composes a copy column, a client strip and a captioned product figure", () => {
    const hero = read(HERO);
    expect(hero).toContain("landing-hero__copy");
    expect(hero).toContain("landing-hero__eyebrow");
    expect(hero).toContain("landing-hero__actions");
    expect(hero).toContain("landing-hero__clients");
    expect(hero).toContain("landing-hero__client-list");
    expect(hero).toContain("landing-hero__visual");
    expect(hero).toContain("landing-hero__figure");
    expect(hero).toContain("landing-hero__caption");
    expect(hero).toMatch(/<figcaption[^>]*>[\s\S]*Endpoint route console/);
    expect(hero).toMatch(/const CLIENTS = \["Claude Code", "Codex CLI", "Cursor", "Cline", "OpenCode"\]/);
    expect(hero).toMatch(/<ul className="landing-hero__client-list">/);
    const css = read(CSS);
    expect(css).toMatch(/\.landing-hero__clients\s*\{[^}]*border-block-start:\s*1px solid var\(--border-subtle\)/);
    expect(css).toMatch(/\.landing-hero__caption\s*\{[^}]*margin-block-start:\s*var\(--space-3\)/);
  });

  it("features section lists six numbered capabilities in an editorial ledger, not icon cards", () => {
    const source = read(FEATURES);
    expect(source).toContain('id="features"');
    expect(source).not.toMatch(/grid-cols-1 sm:grid-cols-2 lg:grid-cols-4|Powerful Features/);
    expect(source).toMatch(/<ol\b[^>]*\blanding-ledger\b/);
    expect(source).toContain("landing-ledger__item");
    expect(source).not.toMatch(/<Icon\b|icon:\s*"|@\/shared\/components\/Icon/);
    const numbers = [...source.matchAll(/number:\s*"(\d{2})"/g)].map((m) => m[1]);
    expect(numbers).toEqual(["01", "02", "03", "04", "05", "06"]);
    for (const title of ["Unified endpoint", "Ordered fallback routes", "Usage and spend ledger", "Quota and account health", "CLI tools and proxy pools", "Secret-safe dashboard"]) {
      expect(source).toContain(title);
    }
    const Features = compileDefault(FEATURES);
    const html = renderToStaticMarkup(React.createElement(Features));
    expect((html.match(/<h3\b/g) || []).length).toBe(6);
    expect((html.match(/landing-ledger__item/g) || []).length).toBe(6);
    expect(html).not.toMatch(/<h4\b/);
    for (const n of ["01", "02", "03", "04", "05", "06"]) expect(html).toContain(n);
    const css = read(CSS);
    expect(css).toMatch(/\.landing-ledger__item\s*\{[^}]*grid-template-columns:\s*2\.5rem minmax\(0, 1fr\)/);
    expect(css).toMatch(/@media \(min-width: 640px\)\s*\{\s*\.landing-ledger__item\s*\{[^}]*grid-template-columns:\s*3\.5rem minmax\(0, 12\.5rem\) minmax\(0, 1fr\)/);
    expect(source).toMatch(/area:\s*"(?:Endpoint|Routing|Usage|Health|Clients|Secrets)"/);
    expect(html).toMatch(/landing-ledger__area/);
    expect(css).toMatch(/\.landing-capabilities\s*\{[^}]*display:\s*grid/);
  });

  it("how routing works models Fallback, Round robin and Fusion in an asymmetric panel, not icon cards", () => {
    const source = read(HOW);
    expect(source).toContain('id="how-it-works"');
    expect(source).not.toMatch(/grid-cols-3|<Icon\b/);
    for (const text of ["Fallback", "Round robin", "Fusion", "Try each model in order until one succeeds.", "Rotate the starting model across requests.", "Run the panel in parallel, then ask a judge to synthesize.", "Panel calls + judge call", "One successful call"]) {
      expect(source).toContain(text);
    }
    expect(source).toMatch(/<ol\b/);
    for (const step of ['"01"', '"02"', '"03"']) expect(source).toContain(step);
    expect(source).toContain("landing-routing");
    expect(source).toContain("landing-routing__path");
    const HowItWorks = compileDefault(HOW);
    const html = renderToStaticMarkup(React.createElement(HowItWorks));
    expect((html.match(/<h3\b/g) || []).length).toBe(3);
    const css = read(CSS);
    expect(css).toMatch(/@media \(min-width: 1024px\)\s*\{\s*\.landing-routing\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1\.45fr\)\s*minmax\(0, 0\.85fr\)/);
    expect(css).toMatch(/\.landing-routing__path\s*\{[^}]*border-inline-start:\s*1px solid var\(--border\)/);
    expect(source).toContain("landing-routing__strategies");
    expect(source).toContain("landing-routing__row-head");
    expect(source).toContain("landing-routing__steps");
    expect(source).toContain("landing-routing__note");
  });

  it("quickstart uses a dark code-surface panel with a 44px copy action and three setup steps", () => {
    const source = read(GET_STARTED);
    expect(source).toContain('id="quickstart"');
    expect(source).toContain("Connect a client");
    expect(source).toContain("npx krouter9");
    expect(source).toContain("getGatewayOrigin");
    expect(source).toContain("useCopyToClipboard");
    expect(source).toMatch(/className="[^"]*\bcode-surface\b[^"]*"/);
    expect(source).toContain("font-mono");
    expect(source).toMatch(/text-\[var\(--code-fg\)\]/);
    expect(source).toMatch(/text-\[var\(--code-muted\)\]/);
    expect(source).toMatch(/<button\b/);
    expect(source).toMatch(/aria-label=\{copiedCommand \? "Copied npx krouter9 command" : "Copy npx krouter9 command"\}/);
    expect(source).toContain("Copied");
    expect(source).toMatch(/className="[^"]*min-h-11[^"]*"/);
    expect(source).toContain('aria-live="polite"');
    expect(source).not.toMatch(/bg-red-500|bg-yellow-500|bg-green-500|traffic-lights|Starting KRouter9|Ready to route|Server running on/);
    expect((source.match(/title: "/g) || []).length).toBe(3);
    expect(source).toMatch(/<h3\b/);
    expect(source).toContain("/dashboard");
    expect(source).toContain("/v1");
    expect(source).toContain("landing-terminal__bar");
    expect(source).toContain("landing-terminal__meta");
    expect(source).toContain("landing-steps");
    const css = read(CSS);
    expect(css).toMatch(/\.code-surface,\s*\.log-surface\s*\{[^}]*background:var\(--code-bg\)/);
    expect(css).toMatch(/\.landing-quickstart__grid\s*\{[^}]*display:\s*grid/);
    expect(css).toMatch(/@media \(min-width: 1024px\)\s*\{\s*\.landing-quickstart__grid\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1\.05fr\) minmax\(0, 0\.95fr\)/);
  });

  it("final CTA is specific and offers dashboard plus docs", () => {
    const page = read(PAGE);
    expect(page).toContain("Point your coding agents at one gateway.");
    expect(page).not.toMatch(/Ready to Simplify/);
    expect(page).toContain("Open dashboard");
    expect(page).toContain("Read docs");
    expect(page).toContain('href="/dashboard"');
    expect(page).toContain('href="/docs"');
    expect(page).toContain("landing-closing-band");
    expect(page).toContain("landing-closing__copy");
    expect(page).toContain("landing-closing__actions");
    const css = read(CSS);
    expect(css).toMatch(/\.landing-closing\s*\{[^}]*display:\s*grid/);
    expect(css).toMatch(/@media \(min-width: 1024px\)\s*\{\s*\.landing-closing\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\) auto/);
  });

  it("footer uses opaque Warm Relay surface, named link groups, named GitHub icon link and 2026", () => {
    const source = read(FOOTER);
    expect(source).toMatch(/<footer[^>]*border-t border-\[var\(--border\)\][^>]*bg-\[var\(--surface\)\]/);
    expect(source).not.toMatch(/backdrop-blur|blur-|linear-gradient|radial-gradient/);
    expect(source).toMatch(/<nav\b[^>]*aria-label=/);
    expect(source).toContain("Product");
    expect(source).toContain("Project");
    expect(source).toContain("© 2026 KRouter9");
    expect(source).toContain('aria-label="KRouter9 on GitHub (opens in a new tab)"');
    expect(source).toMatch(/<Icon name="code"/);
    expect(source).not.toMatch(/grid-cols-4|lg:grid-cols-5/);
    expect((source.match(/<h[1-6]\b/g) || []).length).toBe(0);
    for (const href of ["#features", "#how-it-works", "#quickstart", "/dashboard", "/docs", "https://github.com/Konaimav2/KRouter9", "CHANGELOG.md", "LICENSE", "npmjs.com/package/krouter9"]) {
      expect(source).toContain(href);
    }
    expect(source).toContain("landing-footer__top");
    expect(source).toContain("landing-footer__brand");
    expect(source).toContain("landing-footer__links");
    expect(source).toContain("landing-footer__bottom");
    const css = read(CSS);
    expect(css).toMatch(/\.landing-footer__top\s*\{[^}]*display:\s*grid/);
    expect(css).toMatch(/@media \(min-width: 768px\)\s*\{\s*\.landing-footer__top\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1\.2fr\) repeat\(2, minmax\(0, 0\.8fr\)\)/);
  });

  it("uses contained landing grids and logical inline properties for responsive and RTL layouts", () => {
    const css = read(CSS);
    expect(css).toMatch(/\.landing-hero\s*\{[^}]*display:\s*grid/);
    expect(css).toMatch(/@media \(min-width: 1024px\)\s*\{\s*\.landing-hero\s*\{[^}]*grid-template-columns:\s*minmax\(0, 0\.95fr\)\s*minmax\(0, 1\.05fr\)/);
    expect(css).toMatch(/\.landing-frame\s*\{[^}]*margin-inline:\s*auto/);
    expect(css).toMatch(/\.landing-routing__path\s*\{[^}]*border-inline-start:/);
    const started = read(GET_STARTED);
    expect(started).toContain("break-words");
    expect(started).toContain("break-all");
    expect(started).toMatch(/\bmin-w-0\b/);
    for (const f of LANDING_FILES) {
      expect(read(f), f).not.toMatch(/\b(ml|mr|pl|pr|left|right|text-left|text-right)-[^\s"'`]+/);
    }
  });
});

describe("Warm Relay public touch targets and text hygiene", () => {
  it("docs jump menu buttons and select reach 44px minimum height", () => {
    const source = read("src/app/docs/DocsJumpMenu.js");
    expect(source).toMatch(/const linkClass = "[^"]*\bmin-h-11\b/);
    const elements = jsxElements("src/app/docs/DocsJumpMenu.js");
    const button = elements.find((el) => el.tag === "button");
    const select = elements.find((el) => el.tag === "select");
    expect(button, "jump button").toBeTruthy();
    expect(select, "jump select").toBeTruthy();
    expect(button.attrs.className || "").toMatch(/\b(?:min-h-11|linkClass)\b/);
    expect(select.attrs.className || "").toMatch(/\bmin-h-11\b/);
  });

  it("has no U+2013 en dash or U+2014 em dash in landing, docs, login or callback UI strings", () => {
    const dirs = ["src/app/landing", "src/app/docs", "src/app/login", "src/app/callback"];
    const files = dirs.flatMap((dir) => {
      const abs = join(ROOT, dir);
      const collect = (current, prefix) => readdirSync(current, { withFileTypes: true }).flatMap((entry) => {
        const next = join(current, entry.name);
        const relPath = `${prefix}/${entry.name}`;
        return entry.isDirectory() ? collect(next, relPath) : /\.(js|jsx)$/.test(entry.name) ? [relPath] : [];
      });
      return collect(abs, dir);
    });
    const hits = [];
    const hasDash = (value) => /[\u2013\u2014]/.test(value);
    for (const file of files) {
      const source = read(file);
      if (!hasDash(source)) continue;
      const ast = parseSync(source, {
        filename: file,
        presets: [[presetReact, { runtime: "classic" }]],
        babelrc: false,
        configFile: false,
      });
      const report = (node, value) => {
        if (hasDash(value)) hits.push(`${relative(ROOT, join(ROOT, file))}:${node.loc?.start.line || "?"}`);
      };
      traverse(ast, {
        StringLiteral(path) { report(path.node, path.node.value); },
        TemplateElement(path) { report(path.node, path.node.value.raw); },
        JSXText(path) { report(path.node, path.node.value); },
      });
    }
    expect(hits).toEqual([]);
  });
});
