// Wave A (ui-fix plan): tokens and contrast, findings F1, F13, F14.
// F1  code/log surfaces stay dark in BOTH themes, so text on them must use a
//     paired foreground token (--color-code-fg / --color-code-muted), never the
//     theme text color (light text on light theme = carbon-900 on carbon-900, 1:1).
// F13 text-white on bg-primary measures 1.74:1 in dark; use --color-on-primary.
// F14 light --color-text-subtle (carbon-400) measures 2.90:1 on canvas.
// Every ratio below is computed from the real token values in globals.css.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const root = new URL("../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");
const css = read("src/app/globals.css");

// ---- token resolution (Warm Relay: :root light, .dark/.code-surface/.log-surface dark) ----
function stripComments(input) {
  return input.replace(/\/\*[\s\S]*?\*\//g, "");
}
function parseBlocks(source) {
  const blocks = [];
  const clean = stripComments(source).replace(/@(?:import|custom-variant)[^;]*;\s*/g, "");
  for (const m of clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    blocks.push({ selectors: m[1].trim().split(",").map((s) => s.trim()), body: m[2] });
  }
  return blocks;
}
function parseVars(body) {
  const vars = {};
  for (const m of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) vars[m[1]] = m[2].trim();
  return vars;
}
const blocks = parseBlocks(css);
function scopeVars(selector) {
  const vars = {};
  for (const b of blocks) if (b.selectors.includes(selector)) Object.assign(vars, parseVars(b.body));
  return vars;
}
const rootVars = scopeVars(":root");
const themes = {
  light: { ...rootVars },
  dark: { ...rootVars, ...scopeVars(".dark") },
  code: { ...rootVars, ...scopeVars(".code-surface") },
  log: { ...rootVars, ...scopeVars(".log-surface") },
};

function splitTopLevel(input) {
  const parts = [];
  let depth = 0;
  let current = "";
  for (const ch of input) {
    if (ch === "(") depth += 1;
    if (ch === ")") depth -= 1;
    if (ch === "," && depth === 0) { parts.push(current.trim()); current = ""; }
    else current += ch;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}
function parseHexColor(value) {
  let h = value.slice(1);
  if (h.length === 3 || h.length === 4) h = h.split("").map((c) => c + c).join("");
  return {
    r: parseInt(h.slice(0, 2), 16),
    g: parseInt(h.slice(2, 4), 16),
    b: parseInt(h.slice(4, 6), 16),
    a: h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1,
  };
}
function parseRgbColor(value) {
  const inner = value.slice(value.indexOf("(") + 1, value.lastIndexOf(")")).trim();
  let channels;
  let alphaStr;
  if (inner.includes(",")) {
    const parts = inner.split(",").map((s) => s.trim());
    channels = parts.slice(0, 3);
    alphaStr = parts[3];
  } else {
    const [rgbPart, alphaPart] = inner.split("/").map((s) => s.trim());
    channels = rgbPart.split(/\s+/).slice(0, 3);
    alphaStr = alphaPart;
  }
  const channel = (v) => (v.endsWith("%") ? (parseFloat(v) / 100) * 255 : parseFloat(v));
  const alpha = (v) => (v === undefined ? 1 : v.endsWith("%") ? parseFloat(v) / 100 : parseFloat(v));
  return { r: channel(channels[0]), g: channel(channels[1]), b: channel(channels[2]), a: alpha(alphaStr) };
}
function colorResolver(vars, label) {
  const cache = new Map();
  const active = new Set();
  function resolve(name) {
    if (cache.has(name)) return cache.get(name);
    if (!(name in vars)) throw new Error(`${label}: unknown token ${name}`);
    if (active.has(name)) throw new Error(`${label}: var loop at ${name}`);
    active.add(name);
    const color = parseValue(vars[name]);
    active.delete(name);
    cache.set(name, color);
    return color;
  }
  function parseMixPart(part) {
    let text = part.trim();
    let percent;
    const trailing = text.match(/^(.*?)\s+(\d+(?:\.\d+)?)%$/);
    const leading = text.match(/^(\d+(?:\.\d+)?)%\s+(.*)$/);
    if (trailing) { text = trailing[1].trim(); percent = parseFloat(trailing[2]); }
    else if (leading) { percent = parseFloat(leading[1]); text = leading[2].trim(); }
    return { color: parseValue(text), percent };
  }
  function parseColorMix(value) {
    const inner = value.slice(value.indexOf("(") + 1, value.lastIndexOf(")"));
    const parts = splitTopLevel(inner);
    if (parts.length < 3 || !/^in\s+srgb$/i.test(parts[0])) throw new Error(`${label}: unsupported color-mix ${value}`);
    const first = parseMixPart(parts[1]);
    const second = parseMixPart(parts[2]);
    let p1 = first.percent;
    let p2 = second.percent;
    if (p1 === undefined && p2 === undefined) { p1 = 50; p2 = 50; }
    else if (p1 === undefined) p1 = 100 - p2;
    else if (p2 === undefined) p2 = 100 - p1;
    const total = p1 + p2;
    const w1 = p1 / total;
    const w2 = p2 / total;
    const c1 = first.color;
    const c2 = second.color;
    const a = c1.a * w1 + c2.a * w2;
    if (a === 0) return { r: 0, g: 0, b: 0, a: 0 };
    const channel = (key) => (c1[key] * c1.a * w1 + c2[key] * c2.a * w2) / a;
    return { r: channel("r"), g: channel("g"), b: channel("b"), a };
  }
  function parseValue(raw) {
    const value = raw.trim().replace(/\s*!important\s*$/i, "");
    const ref = value.match(/^var\((--[\w-]+)\)$/);
    if (ref) return resolve(ref[1]);
    if (/^#[0-9a-f]{3,8}$/i.test(value)) return parseHexColor(value);
    if (/^rgba?\(/i.test(value)) return parseRgbColor(value);
    if (value.toLowerCase() === "transparent") return { r: 0, g: 0, b: 0, a: 0 };
    if (/^color-mix\(/i.test(value)) return parseColorMix(value);
    throw new Error(`${label}: unresolved token value ${raw}`);
  }
  return resolve;
}
const resolvers = Object.fromEntries(Object.entries(themes).map(([name, vars]) => [name, colorResolver(vars, name)]));

function luminance(color) {
  const lin = (v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(color.r) + 0.7152 * lin(color.g) + 0.0722 * lin(color.b);
}
function contrast(theme, fg, bg) {
  const resolve = resolvers[theme];
  if (!resolve) throw new Error(`unknown theme ${theme}`);
  const fgColor = resolve(fg);
  const bgColor = resolve(bg);
  if (bgColor.a < 1) throw new Error(`${theme}: ${bg} background must be opaque`);
  const solidFg = fgColor.a < 1
    ? {
        r: fgColor.r * fgColor.a + bgColor.r * (1 - fgColor.a),
        g: fgColor.g * fgColor.a + bgColor.g * (1 - fgColor.a),
        b: fgColor.b * fgColor.a + bgColor.b * (1 - fgColor.a),
        a: 1,
      }
    : fgColor;
  const [hi, lo] = [luminance(solidFg), luminance(bgColor)].sort((x, y) => y - x);
  return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
}

// ---- source helpers ---------------------------------------------------------
function stringLiterals(source) {
  return [...source.matchAll(/(["'`])((?:\\.|(?!\1)[\s\S])*?)\1/g)].map((m) => m[2]);
}
const dash = "src/app/(dashboard)/dashboard/";
const CODE_FILES = [
  `${dash}console-log/ConsoleLogClient.js`,
  `${dash}cli-tools/components/SetupWizardCard.js`,
  `${dash}cli-tools/components/KRouter9ToolCard.js`,
  `${dash}token-saver/TokenSaverClient.js`,
  `${dash}pxpipe/PxpipeClient.js`,
  "src/app/docs/page.js",
];
const F13_FILES = [
  `${dash}endpoint/components/ManageKeyModal.js`,
  `${dash}cli-tools/components/CoworkToolCard.js`,
  "src/shared/components/PricingModal.js",
  "src/shared/components/ModelSelectModal.js",
  "src/shared/components/McpMarketplaceModal.js",
  "src/shared/components/UsageStats.js",
  "src/shared/components/NineRemotePromoModal.js",
];

describe("F1: code surfaces carry a paired foreground token", () => {
  for (const theme of ["light", "dark"]) {
    it(`${theme}: code-fg on code-bg >= 7:1`, () => {
      expect(contrast(theme, "--code-fg", "--code-bg")).toBeGreaterThanOrEqual(7);
    });
    it(`${theme}: code-muted on code-bg >= 4.5:1`, () => {
      expect(contrast(theme, "--code-muted", "--code-bg")).toBeGreaterThanOrEqual(4.5);
    });
    it(`${theme}: code/log surfaces keep status tokens on code-bg >= 4.5:1`, () => {
      // .code-surface and .log-surface reuse the full dark scope in both themes.
      for (const scope of ["code", "log"]) {
        for (const t of ["--danger", "--warning", "--info"]) {
          expect(contrast(scope, t, "--code-bg"), `${scope} ${t}`).toBeGreaterThanOrEqual(4.5);
        }
      }
    });
  }

  it("defines Warm Relay code-fg and code-muted semantic tokens", () => {
    expect(css).toMatch(/--code-fg:/);
    expect(css).toMatch(/--code-muted:/);
  });

  it("every code-bg class string also sets code-fg and never theme text colors", () => {
    const offenders = [];
    for (const file of CODE_FILES) {
      for (const s of stringLiterals(read(file))) {
        if (!/--(?:color-)?code-bg\b|\bbg-code-bg\b/.test(s)) continue;
        const paired = /--(?:color-)?code-(?:fg|muted)\b|\btext-code-(?:fg|muted)\b/.test(s);
        const themeText = /var\(--(?:color-)?text(?:-(?:main|muted|subtle|primary|secondary))?\)|text-text-(muted|primary|secondary)/.test(s);
        if (!paired || themeText) offenders.push(`${file}: ${s.slice(0, 90)}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("no raw carbon palette text inside docs code examples", () => {
    expect(read("src/app/docs/page.js")).not.toMatch(/text-\[var\(--p-carbon-/);
  });

  it("console-log level styles use code-surface tokens", () => {
    const src = read(`${dash}console-log/ConsoleLogClient.js`);
    const levels = src.slice(src.indexOf("const LEVEL_STYLES"), src.indexOf("};", src.indexOf("const LEVEL_STYLES")));
    expect(levels).not.toMatch(/text-(danger|warning|info|text-secondary|text-muted)"/);
    for (const token of ["--danger", "--warning", "--info", "--code-fg", "--code-muted"]) {
      expect(levels, token).toContain(`var(${token})`);
    }
  });

  // console-log time/source columns use code-muted on the dark code surface.
  const consoleLogSrc = read(`${dash}console-log/ConsoleLogClient.js`);
  for (const theme of ["light", "dark"]) {
    it(`${theme}: code-muted on code-bg >= 4.5:1 (console-log time/source columns)`, () => {
      expect(consoleLogSrc).not.toMatch(/text-\[var\(--(?:color-)?rail-muted\)\]/);
      expect(consoleLogSrc).toMatch(/log-row__time[^"]*text-\[var\(--(?:color-)?code-muted\)\]/);
      expect(consoleLogSrc).toMatch(/log-row__sep[^"]*text-\[var\(--(?:color-)?code-muted\)\]/);
      expect(contrast(theme, "--code-muted", "--code-bg")).toBeGreaterThanOrEqual(4.5);
    });
  }

  it("markdown code rules in globals.css set code-fg", () => {
    const rules = [...css.matchAll(/([^{}]+)\{([^}]*background(?:-color)?:\s*var\(--(?:color-)?code-bg\)[^}]*)\}/g)];
    expect(rules.length).toBeGreaterThan(0);
    for (const [, sel, body] of rules) expect(body, sel.trim()).toMatch(/(^|[;\s])color:\s*var\(--(?:color-)?code-fg\)/);
  });

  it("scrollable <pre> code blocks are keyboard-focusable and named", () => {
    const offenders = [];
    for (const file of CODE_FILES) {
      for (const [tag] of read(file).matchAll(/<pre\b[\s\S]*?>/g)) {
        if (!/overflow-(x-)?auto/.test(tag)) continue;
        if (!/tabIndex=\{0\}/.test(tag) || !/aria-label=/.test(tag)) offenders.push(`${file}: ${tag.slice(0, 80)}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe("F13: text on primary uses the on-accent token", () => {
  for (const theme of ["light", "dark"]) {
    it(`${theme}: on-accent on accent/accent-hover >= 4.5:1`, () => {
      expect(contrast(theme, "--on-accent", "--accent")).toBeGreaterThanOrEqual(4.5);
      expect(contrast(theme, "--on-accent", "--accent-hover")).toBeGreaterThanOrEqual(4.5);
    });
  }

  it("no class string pairs an accent background with text-white in A-owned files", () => {
    const offenders = [];
    for (const file of F13_FILES) {
      for (const s of stringLiterals(read(file))) {
        if (/\bbg-primary\b|bg-\[var\(--(?:color-)?primary\)\]|bg-\[var\(--accent\)\]/.test(s) && /\btext-white\b/.test(s)) {
          offenders.push(`${file}: ${s.slice(0, 90)}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it("Avatar fallback initials on the accent fill use on-accent, not inherited text-white", () => {
    const src = read("src/shared/components/Avatar.js");
    expect(src).toMatch(/return "bg-\[var\(--accent\)\] text-\[var\(--on-accent\)\]"/);
    expect(src).not.toMatch(/text-white/);
  });
});

describe("F14: subtle text reaches 4.5:1", () => {
  for (const theme of ["light", "dark"]) {
    for (const bg of ["--bg", "--surface", "--surface-raised"]) {
      it(`${theme}: text-subtle on ${bg} >= 4.5:1`, () => {
        expect(contrast(theme, "--text-subtle", bg)).toBeGreaterThanOrEqual(4.5);
      });
      it(`${theme}: text-muted on ${bg} >= 4.5:1`, () => {
        expect(contrast(theme, "--text-muted", bg)).toBeGreaterThanOrEqual(4.5);
      });
    }
  }

  it("rejects unknown token pairs instead of silently passing", () => {
    expect(() => contrast("light", "--text", "--not-a-token")).toThrow();
    expect(() => contrast("dark", "--not-a-token", "--surface")).toThrow();
  });
});
