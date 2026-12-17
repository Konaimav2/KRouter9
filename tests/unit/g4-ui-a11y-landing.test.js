// Wave G4 (ui-fix QA round 4, shard A + shard C RESULTS.md), landing refresh W4.
//  S1  aria-prohibited-attr: no generic element (div/span/p/...) carries
//      aria-label / aria-labelledby without a role, anywhere in src/.
//  S2  every loading skeleton is a status region: role="status" +
//      aria-busy="true" on the wrapper, a visually hidden text node naming what
//      loads, and decorative bars aria-hidden.
//  M1  pages under (dashboard) never render their own <main>; DashboardLayout's
//      #dashboard-main is the only main landmark.
//  L1  landing uses Switchboard token fg/bg pairs that meet 4.5:1 in dark and
//      light themes, with no raw palette colours.
//  L2  landing root paints the shared token canvas and follows the global theme
//      instead of forcing a dark-only #181411 surface.
//  L3  landing removes animated orbs, grid overlays, blur/glow, looping
//      keyframes and off-scale display type; motion is colour transitions only.
//  L4  nothing on the landing depends on scroll-triggered JS to become visible
//      and the global reduced-motion guard stays in place.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = new URL("../../", import.meta.url).pathname;
const SRC = join(ROOT, "src");
const read = (rel) => readFileSync(join(SRC, rel), "utf8");
const DASH = "app/(dashboard)/dashboard/";

function walk(dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(js|jsx)$/.test(e.name)) out.push(p);
  }
  return out;
}
const rel = (p) => p.slice(SRC.length + 1);

// Opening JSX tags, tolerant of quoted strings and (two-level) {expressions}.
const TAG = /<(div|span|p|i|b|em|strong|small)\b((?:[^>"'{]|"[^"]*"|'[^']*'|\{(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\})*)>/g;

describe("G4 S1: no aria-label on a role-less generic element", () => {
  it("src/ has no div/span/p/... with aria-label(ledby) and no role", () => {
    const offenders = [];
    for (const f of walk(SRC)) {
      const s = readFileSync(f, "utf8");
      for (const m of s.matchAll(TAG)) {
        if (/\baria-label(ledby)?=/.test(m[2]) && !/\brole=/.test(m[2])) {
          offenders.push(`${rel(f)}:${s.slice(0, m.index).split("\n").length} <${m[1]}> ${(m[2].match(/aria-label(?:ledby)?=("[^"]*"|\{[^}]*\})/) || [])[0]}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe("G4 S2: loading skeletons are status regions", () => {
  const SITES = [
    [`${DASH}providers/page.js`, "Loading providers"],
    [`${DASH}endpoint/EndpointPageClient.js`, "Loading endpoint configuration"],
    [`${DASH}combos/page.js`, "Loading routing configuration"],
    [`${DASH}usage/page.js`, "Loading usage"],
    [`${DASH}usage/components/UsageDashboard.js`, "Loading usage"],
    [`${DASH}usage/components/UsageChart.js`, "Loading usage trend"],
    [`${DASH}usage/components/PerKeyUsageSection.js`, "Loading API-key usage"],
    [`${DASH}basic-chat/BasicChatPageClient.js`, "Loading models"],
  ];
  for (const [file, label] of SITES) {
    it(`${file}: "${label}" is sr-only text inside role=status aria-busy=true`, () => {
      const s = read(file);
      const at = s.indexOf(`<span className="sr-only">${label}</span>`);
      expect(at, "sr-only loading text").toBeGreaterThan(-1);
      const open = s.lastIndexOf("<div", at);
      const tag = s.slice(open, s.indexOf(">", open) + 1);
      expect(tag).toMatch(/role="status"/);
      expect(tag).toMatch(/aria-busy="true"/);
      expect(tag).not.toMatch(/aria-label=/);
    });
  }
  it("decorative skeleton bars with animate-pulse are aria-hidden", () => {
    for (const f of [`${DASH}usage/components/UsageDashboard.js`, `${DASH}usage/components/UsageChart.js`, `${DASH}usage/components/PerKeyUsageSection.js`]) {
      for (const m of read(f).matchAll(TAG)) {
        if (/animate-pulse/.test(m[2])) expect(m[2], f).toMatch(/aria-hidden="true"/);
      }
    }
  });
});

describe("G4 M1: one main landmark in the dashboard", () => {
  it("no page or component under (dashboard) renders <main>", () => {
    const offenders = walk(join(SRC, "app/(dashboard)")).filter((f) => /<main[\s>]/.test(readFileSync(f, "utf8"))).map(rel);
    expect(offenders).toEqual([]);
  });
  it("DashboardLayout owns exactly one <main id=dashboard-main>", () => {
    const s = read("shared/components/layouts/DashboardLayout.js");
    expect(s.match(/<main[\s>]/g)).toHaveLength(1);
    expect(s).toMatch(/<main id="dashboard-main"/);
  });
});

// ---- token contrast helpers ----------------------------------------------------
const css = readFileSync(join(SRC, "app/globals.css"), "utf8");
function blockBody(selector) {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`missing block ${selector}`);
  const open = css.indexOf("{", start);
  return css.slice(open + 1, css.indexOf("}", open));
}
function parseVars(body) {
  const vars = {};
  for (const m of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) vars[m[1]] = m[2].trim();
  return vars;
}
const darkVars = parseVars(blockBody(":root"));
const lightVars = { ...darkVars, ...parseVars(blockBody(":root:not(.dark)")) };
function resolve(vars, name, depth = 0) {
  if (depth > 12) throw new Error(`var loop at ${name}`);
  if (name.startsWith("#")) return name;
  const raw = vars[name];
  if (raw === undefined) return undefined;
  const ref = raw.match(/^var\((--[\w-]+)\)$/);
  return ref ? resolve(vars, ref[1], depth + 1) : raw;
}
function hexRgb(hex) {
  let h = hex.replace("#", "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}
const lum = (rgb) => {
  const [r, g, b] = rgb.map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
function tokenRatio(theme, fg, bg) {
  const vars = theme === "dark" ? darkVars : lightVars;
  const a = resolve(vars, fg);
  const b = resolve(vars, bg);
  if (!(a || "").startsWith("#") || !(b || "").startsWith("#")) throw new Error(`${theme}: ${fg}=${a} ${bg}=${b} unresolved`);
  return ratio(hexRgb(a), hexRgb(b));
}

const LANDING_FILES = walk(join(SRC, "app/landing")).filter((f) => !f.endsWith("AnimatedBackground.js"));
const landingSource = (f) => readFileSync(f, "utf8");
const landingFileList = LANDING_FILES.map(rel);

describe("G4 L1: landing uses accessible Switchboard token pairs", () => {
  const PAIRS = [
    ["--color-text", "--color-canvas"],
    ["--color-text", "--color-surface"],
    ["--color-text-muted", "--color-canvas"],
    ["--color-text-muted", "--color-surface"],
    ["--color-text-muted", "--color-surface-raised"],
    ["--color-text-subtle", "--color-canvas"],
    ["--color-text-subtle", "--color-surface"],
    ["--color-primary", "--color-canvas"],
    ["--color-primary", "--color-surface"],
    ["--color-on-primary", "--color-primary"],
    ["--color-on-primary", "--color-primary-hover"],
    ["--color-code-fg", "--color-code-bg"],
    ["--color-code-muted", "--color-code-bg"],
  ];
  for (const theme of ["dark", "light"]) {
    for (const [fg, bg] of PAIRS) {
      it(`${theme}: ${fg} on ${bg} >= 4.5:1`, () => {
        expect(tokenRatio(theme, fg, bg)).toBeGreaterThanOrEqual(4.5);
      });
    }
  }

  it("rendered landing files use token colours, not raw palette or hex classes", () => {
    for (const f of LANDING_FILES) {
      const s = landingSource(f);
      expect(s, rel(f)).not.toMatch(/(?<![\w:-])text-(?:white|black|gray-\d+|slate-\d+|zinc-\d+|neutral-\d+|stone-\d+)\b/);
      expect(s, rel(f)).not.toMatch(/(?<![\w:-])bg-(?:white|black|gray-\d+|slate-\d+|zinc-\d+|neutral-\d+|stone-\d+)\b/);
      expect(s, rel(f)).not.toMatch(/#f97815|#181411|#f59e0b|#6366f1/i);
      expect(s, rel(f)).not.toMatch(/bg-\[#[0-9a-fA-F]{3,8}\]|text-\[#[0-9a-fA-F]{3,8}\]|border-\[#[0-9a-fA-F]{3,8}\]/);
    }
  });

  it("landing components reference the shared token scale", () => {
    expect(landingFileList.length).toBeGreaterThanOrEqual(6);
    for (const f of LANDING_FILES) {
      const s = landingSource(f);
      if (/className=/.test(s)) expect(s, rel(f)).toMatch(/var\(--color-/);
    }
  });
});

describe("G4 L2: landing root uses the shared token canvas", () => {
  const page = read("app/landing/page.js");

  it("the wrapper is marked as the landing root, fills the viewport and paints token canvas/text", () => {
    expect(page).toMatch(/data-landing-root/);
    const root = page.match(/<div\b[^>]*data-landing-root[^>]*>/)?.[0] || "";
    expect(root, "landing root tag").toBeTruthy();
    expect(root).toMatch(/(?<![\w:-])min-h-dvh(?![\w-])/);
    expect(root).toMatch(/bg-\[var\(--color-canvas\)\]/);
    expect(root).toMatch(/text-\[var\(--color-text\)\]/);
  });

  it("does not force the old dark-only canvas or a custom html override", () => {
    expect(page).not.toMatch(/#181411/);
    expect(page).not.toMatch(/html:has\(\[data-landing-root\]\)/);
    expect(page).not.toMatch(/color-scheme:\s*dark/);
    expect(page).not.toMatch(/<style/);
  });

  it("has no fixed decorative background layer", () => {
    expect(page).not.toMatch(/fixed inset-0/);
    expect(page).not.toMatch(/aria-hidden="true" className="fixed/);
  });
});

describe("G4 L3: landing removes slop and looping decoration", () => {
  it("no animated orbs, grid overlays, blur, glow or keyframes in rendered landing files", () => {
    const banned = /\banimate-(?:blob|ping|pulse)\b|\banimate-\[(?:float|dash)[^\]]*\]|blur-\[|backdrop-blur|@keyframes|\bsetInterval\b|\bsetTimeout\b|requestAnimationFrame|dot-grid-bg|landing-grid|bg-hero-gradient|backgroundImage|linear-gradient|radial-gradient|font-black|\btext-(?:5xl|7xl)\b|\bshadow-\[|transition-all|transition-transform|opacity-0\b/;
    for (const f of LANDING_FILES) {
      expect(landingSource(f), rel(f)).not.toMatch(banned);
    }
  });

  it("motion is limited to colour transitions and the global reduced-motion guard remains", () => {
    expect(css).toMatch(/@media \(prefers-reduced-motion:reduce\)\s*\{[\s\S]*?animation:none!important[\s\S]*?transition:none!important/);
    for (const f of LANDING_FILES) {
      const transitions = landingSource(f).match(/\btransition-\w+/g) || [];
      for (const cls of transitions) expect(cls, rel(f)).toBe("transition-colors");
    }
  });
});

describe("G4 L4: landing content needs no scroll-triggered JS to be visible", () => {
  it("no IntersectionObserver / scroll listeners gate visibility", () => {
    for (const f of LANDING_FILES) {
      expect(landingSource(f), rel(f)).not.toMatch(/IntersectionObserver|addEventListener\(\s*["']scroll/);
    }
  });
  it("no opacity-0 hidden content", () => {
    for (const f of LANDING_FILES) {
      expect(landingSource(f), rel(f)).not.toMatch(/(?<![\w:-])opacity-0(?![\w-])/);
    }
  });
  it("focus-visible uses the shared 3px focus ring token", () => {
    expect(css).toMatch(/:focus-visible\s*\{[^}]*box-shadow:var\(--focus-ring\)/);
  });
});
