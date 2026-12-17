// W4 public landing: Switchboard Ledger recomposition contract.
// Covers rendered landing source, heading order, copy truth, token palette,
// required sections, docs jump targets and em dash hygiene on public pages.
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

const PAGE = "src/app/landing/page.js";
const NAV = "src/app/landing/components/Navigation.js";
const HERO = "src/app/landing/components/HeroSection.js";
const ROUTE = "src/app/landing/components/RouteLedger.js";
const FLOW = "src/app/landing/components/FlowAnimation.js";
const FEATURES = "src/app/landing/components/Features.js";
const HOW = "src/app/landing/components/HowItWorks.js";
const GET_STARTED = "src/app/landing/components/GetStarted.js";
const FOOTER = "src/app/landing/components/Footer.js";
const ANIMATED_BG = "src/app/landing/components/AnimatedBackground.js";

function walkLanding(dir, out = []) {
  const abs = join(ROOT, dir);
  for (const entry of readdirSync(abs, { withFileTypes: true })) {
    const relPath = `${dir}/${entry.name}`;
    if (entry.isDirectory()) walkLanding(relPath, out);
    else if (/\.(js|jsx)$/.test(entry.name)) out.push(relPath);
  }
  return out;
}

const LANDING_FILES = walkLanding("src/app/landing").filter((f) => !f.endsWith("AnimatedBackground.js"));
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

describe("W4 landing palette and slop removal", () => {
  it("contains no old orange/dark palette or generic accent hex values", () => {
    for (const f of [PAGE, ...LANDING_FILES]) {
      const source = read(f);
      expect(source, f).not.toMatch(/#f97815|#181411|#f59e0b|#6366f1/i);
      expect(source, f).not.toMatch(/(?<![\\w:-])text-gray-\d+|(?<![\\w:-])bg-gray-\d+/i);
    }
  });

  it("removes slop animation classes, glow, blur, grid overlays and off-scale type", () => {
    for (const f of LANDING_FILES) {
      const source = read(f);
      expect(source, f).not.toMatch(/\banimate-/);
      expect(source, f).not.toMatch(/\banimate-blob\b|\banimate-ping\b|\banimate-pulse\b|\banimate-\[(?:float|dash)/);
      expect(source, f).not.toMatch(/blur-\[|backdrop-blur|shadow-\[/);
      expect(source, f).not.toMatch(/dot-grid-bg|landing-grid|bg-hero-gradient|grid-pattern|backgroundImage|linear-gradient|radial-gradient/);
      expect(source, f).not.toMatch(/\bfont-black\b|\btext-(?:5xl|6xl|7xl)\b/);
      expect(source, f).not.toMatch(/\bsetInterval\b|\bsetTimeout\b|@keyframes/);
      expect(source, f).not.toMatch(/\btransition-all\b|\btransition-transform\b/);
    }
  });

  it("uses colour transitions only and leaves the global reduced-motion guard intact", () => {
    for (const f of LANDING_FILES) {
      for (const match of read(f).matchAll(/\btransition-\w+/g)) expect(match[0], f).toBe("transition-colors");
    }
    const css = read("src/app/globals.css");
    expect(css).toMatch(/@media \(prefers-reduced-motion:reduce\)\s*\{[\s\S]*?animation:none!important[\s\S]*?transition:none!important/);
  });

  it("keeps the unused AnimatedBackground component out of imports", () => {
    const all = landingSource();
    expect(all).not.toMatch(/AnimatedBackground/);
    expect(read(ANIMATED_BG)).toContain("AnimatedBackground");
    expect(read(FLOW)).not.toMatch(/setInterval|animate-|ProviderIcon/);
  });
});

describe("W4 landing root and theme tokens", () => {
  it("uses data-landing-root, min-h-dvh and token canvas/text classes", () => {
    const page = read(PAGE);
    const root = page.match(/<div\b[^>]*data-landing-root[^>]*>/)?.[0] || "";
    expect(root).toBeTruthy();
    expect(root).toMatch(/(?<![\w:-])min-h-dvh(?![\w-])/);
    expect(root).toMatch(/bg-\[var\(--color-canvas\)\]/);
    expect(root).toMatch(/text-\[var\(--color-text\)\]/);
    expect(page).not.toMatch(/html:has\(\[data-landing-root\]\)|<style/);
  });

  it("uses shared token scale variables instead of raw colour names", () => {
    for (const f of LANDING_FILES) {
      const source = read(f);
      if (!/className=/.test(source)) continue;
      expect(source, f).toMatch(/var\(--color-/);
      expect(source, f).not.toMatch(/\b(?:text|bg)-(?:white|black)\b/);
    }
  });
});

describe("W4 landing headings and hierarchy", () => {
  it("has exactly one h1 in the hero on the fluid text-display scale", () => {
    const all = landingSource();
    expect((all.match(/<h1\b/g) || []).length).toBe(1);
    const hero = read(HERO);
    const open = hero.match(/<h1\b[^>]*>/)?.[0] || "";
    expect(open).toMatch(/\btext-display\b/);
    expect(open).not.toMatch(/\btext-2xl\b|\bsm:text-3xl\b/);
    expect(open).toMatch(/\bfont-bold\b/);
    expect(open).not.toMatch(/font-black|font-extrabold/);
    const text = hero.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/)?.[1].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
    expect(text).toBe("One endpoint for all AI providers");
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
    expect(levels(ROUTE)).toEqual([]);
    expect(read(NAV)).not.toMatch(/<h[1-6]\b/);
    expect(read(FOOTER)).not.toMatch(/<h[1-6]\b/);
  });
});

describe("W4 landing copy is truthful", () => {
  it("has no banned marketing phrases or stale version claims", () => {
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
    ]) {
      expect(all, String(banned)).not.toMatch(banned);
    }
  });

  it("keeps the hero specific to the self-hosted gateway, /v1 and named clients", () => {
    const hero = read(HERO);
    for (const phrase of ["self-hosted", "/v1", "Claude Code", "Codex CLI", "Cursor", "Cline", "OpenCode", "40+ providers"]) {
      expect(hero, phrase).toContain(phrase);
    }
  });
});

describe("W4 landing sections and navigation", () => {
  it("renders sections in order and keeps the brand as a link, not a heading", () => {
    const page = read(PAGE);
    const order = ["<Navigation />", "<HeroSection />", "<Features />", "<HowItWorks />", "<GetStarted />", "<Footer />"].map((token) => page.indexOf(token));
    for (const index of order) expect(index).toBeGreaterThan(-1);
    expect([...order].sort((a, b) => a - b)).toEqual(order);

    const nav = read(NAV);
    expect(nav).toMatch(/<nav[^>]*sticky[^>]*border-b border-\[var\(--color-border\)\][^>]*bg-\[var\(--color-surface\)\]/);
    expect(nav).not.toMatch(/backdrop-blur|blur-/);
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
  });

  it("gives every nav and footer link a 44px minimum height", () => {
    let total = 0;
    for (const file of [NAV, FOOTER]) {
      const links = jsxElements(file).filter((el) => el.tag === "a" || el.tag === "Link");
      expect(links.length, file).toBeGreaterThan(0);
      total += links.length;
      for (const link of links) {
        const cls = link.attrs.className || "";
        expect(cls, `${file}: ${link.tag}`).toMatch(/\b(?:min-h-11|h-11|size-11)\b/);
      }
    }
    expect(total).toBeGreaterThan(5);
  });

  it("hero includes the static route ledger figure and dual CTAs", () => {
    const hero = read(HERO);
    expect(hero).toContain("Open dashboard");
    expect(hero).toContain("Read docs");
    expect(hero).toContain('href="/dashboard"');
    expect(hero).toContain('href="/docs"');
    const ledger = read(ROUTE);
    expect(ledger).toMatch(/<figure\b[^>]*border border-\[var\(--color-border\)\][^>]*bg-\[var\(--color-surface\)\]/);
    expect(ledger).toContain("Route ledger");
    expect(ledger).toContain("Example route");
    expect(ledger).toContain("Clients");
    expect(ledger).toContain("KRouter9");
    expect(ledger).toContain("/v1");
    expect(ledger).toMatch(/<ol\b/);
    expect(ledger).toContain('"01"');
    expect(ledger).toContain('"02"');
    expect(ledger).toContain('"03"');
    expect(ledger).toMatch(/data-text|font-mono/);
    expect(ledger).toContain("illustrative configuration");
    expect(ledger).not.toMatch(/animate-|setInterval|status:\s*"(?:live|active)"|>Live</i);
  });

  it("features section lists six distinct capabilities with mapped monochrome icons", () => {
    const source = read(FEATURES);
    expect(source).toContain('id="features"');
    expect(source).not.toMatch(/grid-cols-1 sm:grid-cols-2 lg:grid-cols-4|Powerful Features/);
    const iconMap = read("src/shared/components/Icon.js");
    const icons = [...source.matchAll(/icon:\s*"(\w+)"/g)].map((m) => m[1]);
    expect(icons).toEqual(["api", "route", "query_stats", "shield_lock", "terminal", "key"]);
    for (const icon of icons) expect(iconMap).toMatch(new RegExp(`\\b${icon}:`));
    for (const title of ["Unified endpoint", "Ordered fallback routes", "Usage and spend ledger", "Quota and account health", "CLI tools and proxy pools", "Secret-safe dashboard"]) {
      expect(source).toContain(title);
    }
    const Features = compileDefault(FEATURES, {
      "@/shared/components/Icon": { __esModule: true, default: ({ name }) => React.createElement("span", { "data-icon": name }) },
    });
    const html = renderToStaticMarkup(React.createElement(Features));
    expect((html.match(/<h3\b/g) || []).length).toBe(6);
    expect((html.match(/data-icon=/g) || []).length).toBe(6);
    expect(html).not.toMatch(/<h4\b/);
  });

  it("how routing works models Fallback, Round robin and Fusion as ledger rows, not icon cards", () => {
    const source = read(HOW);
    expect(source).toContain('id="how-it-works"');
    expect(source).not.toMatch(/grid-cols-3|<Icon\b/);
    for (const text of ["Fallback", "Round robin", "Fusion", "Try each model in order until one succeeds.", "Rotate the starting model across requests.", "Run the panel in parallel, then ask a judge to synthesize.", "Panel calls + judge call", "One successful call"]) {
      expect(source).toContain(text);
    }
    expect(source).toMatch(/<ol\b/);
    for (const step of ['"01"', '"02"', '"03"']) expect(source).toContain(step);
    const HowItWorks = compileDefault(HOW);
    const html = renderToStaticMarkup(React.createElement(HowItWorks));
    expect((html.match(/<h3\b/g) || []).length).toBe(3);
  });

  it("quickstart uses a flat code panel with a working copy button and three steps", () => {
    const source = read(GET_STARTED);
    expect(source).toContain('id="quickstart"');
    expect(source).toContain("Connect a client");
    expect(source).toContain("npx krouter9");
    expect(source).toContain("getGatewayOrigin");
    expect(source).toContain("useCopyToClipboard");
    expect(source).toMatch(/bg-\[var\(--color-code-bg\)\][^"]*text-\[var\(--color-code-fg\)\]/);
    expect(source).toContain("font-mono");
    expect(source).toMatch(/<button\b/);
    expect(source).toContain("aria-label={copiedCommand ? \"Copied\" : \"Copy command\"}");
    expect(source).toMatch(/className="[^"]*min-h-11[^"]*"/);
    expect(source).toContain("Copied");
    expect(source).not.toMatch(/bg-red-500|bg-yellow-500|bg-green-500|traffic-lights|Starting KRouter9|Ready to route|Server running on/);
    expect((source.match(/title: "/g) || []).length).toBe(3);
    expect(source).toMatch(/<h3\b/);
    expect(source).toContain("/dashboard");
    expect(source).toContain("/v1");
  });

  it("final CTA is specific and offers dashboard plus docs", () => {
    const page = read(PAGE);
    expect(page).toContain("Point your coding agents at one gateway.");
    expect(page).not.toMatch(/Ready to Simplify/);
    expect(page).toContain("Open dashboard");
    expect(page).toContain("Read docs");
  });

  it("footer uses token surfaces, named link groups, a named GitHub icon link and 2026", () => {
    const source = read(FOOTER);
    expect(source).toMatch(/<footer[^>]*bg-\[var\(--color-surface\)\]/);
    expect(source).toMatch(/<nav\b[^>]*aria-label=/);
    expect(source).toContain("Product");
    expect(source).toContain("Project");
    expect(source).toContain("© 2026 KRouter9");
    expect(source).toContain('aria-label="KRouter9 on GitHub (opens in a new tab)"');
    expect(source).toMatch(/<Icon name="code"/);
    expect(source).not.toMatch(/grid-cols-4|lg:grid-cols-5/);
    expect((source.match(/<h[1-6]\b/g) || []).length).toBe(0);
  });
});

describe("W4 public touch targets and text hygiene", () => {
  it("docs jump menu buttons and select reach 44px minimum height", () => {
    const elements = jsxElements("src/app/docs/DocsJumpMenu.js");
    const button = elements.find((el) => el.tag === "button");
    const select = elements.find((el) => el.tag === "select");
    expect(button, "jump button").toBeTruthy();
    expect(select, "jump select").toBeTruthy();
    expect(button.attrs.className || "").toMatch(/\bmin-h-11\b/);
    expect(select.attrs.className || "").toMatch(/\bmin-h-11\b/);
  });

  it("has no U+2014 em dash in landing, docs, login or callback UI strings", () => {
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
    for (const file of files) {
      const source = read(file);
      if (!source.includes("\u2014")) continue;
      const ast = parseSync(source, {
        filename: file,
        presets: [[presetReact, { runtime: "classic" }]],
        babelrc: false,
        configFile: false,
      });
      const report = (node, value) => {
        if (value.includes("\u2014")) hits.push(`${relative(ROOT, join(ROOT, file))}:${node.loc?.start.line || "?"}`);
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
