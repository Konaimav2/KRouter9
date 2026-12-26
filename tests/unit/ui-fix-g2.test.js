// Wave G2 (ui-fix r3 leftovers, RESULTS.md (e) table + landing axe nodes).
//  C1  landing "How KRouter9 Works": the section paints an opaque dark surface
//      (a translucent one composites to #b5b3ac over the light canvas, 1.23:1)
//      and every text colour in it meets 4.5:1 on that surface.
//  C2  landing footer bottom row: >= 4.5:1 on #120f0d (was gray-600, 2.52:1).
//  C3  landing sweep: no text-bearing element sits on a translucent hex
//      surface, and every text colour used in landing/** meets 4.5:1 on the
//      darkest-and-lightest opaque landing surfaces it can land on.
//  T1  every (e)-table control in G2's files reaches 44px: breadcrumb links,
//      "Open settings" links, provider "Get API Key"/not-found back link,
//      thinking-level select, selection checkboxes (44px input box, 16px visual),
//      CLI copy buttons, MITM base URL/key inputs, combo model-picker chips and
//      search, landing logo, docs nav links, basic-chat composer.
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

const SRC = new URL("../../src/", import.meta.url);
const read = (file) => readFileSync(new URL(file, SRC), "utf8");
const DASH = "app/(dashboard)/dashboard/";

// ---- token contrast (Warm Relay: :root light, .dark/.code-surface/.log-surface dark) ----
const css = read("app/globals.css");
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
const lum = (color) => {
  const [r, g, b] = [color.r, color.g, color.b].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
function tokenRatio(theme, fg, bg) {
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
  const [hi, lo] = [lum(solidFg), lum(bgColor)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
const walkSrc = (dir, out = []) => {
  for (const e of readdirSync(new URL(dir, SRC), { withFileTypes: true })) {
    const relPath = `${dir}${e.name}${e.isDirectory() ? "/" : ""}`;
    if (e.isDirectory()) walkSrc(relPath, out);
    else if (/\.(js|jsx)$/.test(e.name)) out.push(relPath);
  }
  return out;
};
const LANDING_FILES = walkSrc("app/landing/").filter((f) => !f.endsWith("AnimatedBackground.js"));

describe("G2 C1: How routing works contrast", () => {
  const src = read("app/landing/components/HowItWorks.js");

  it("the section uses token surfaces and borders, not raw hex", () => {
    expect(src).toMatch(/<section[^>]*className="[^"]*border-b border-\[var\(--border\)\][^"]*"/);
    expect(src).toMatch(/bg-\[var\(--surface\)\]/);
    expect(src).not.toMatch(/bg-\[#|text-\[#|border-\[#/);
  });

  for (const theme of ["dark", "light"]) {
    it(`${theme}: section text, muted copy and primary indices >= 4.5:1`, () => {
      const pairs = [
        ["--text", "--surface"],
        ["--text-muted", "--surface"],
        ["--text-subtle", "--surface"],
        ["--text-subtle", "--surface-raised"],
        ["--text", "--bg"],
        ["--text-muted", "--bg"],
        ["--accent", "--bg"],
        ["--accent", "--surface-raised"],
      ];
      for (const [fg, bg] of pairs) expect(tokenRatio(theme, fg, bg), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    });
  }

  it("describes Fallback, Round robin and Fusion with their cost", () => {
    for (const text of ["Fallback", "Round robin", "Fusion", "Try each model in order", "Rotate the starting model", "Run the panel in parallel", "Panel calls + judge call"]) {
      expect(src).toContain(text);
    }
  });
});

describe("G2 C2: landing footer contrast", () => {
  const src = read("app/landing/components/Footer.js");

  it("uses token surfaces and text tokens, with no raw gray or hex", () => {
    expect(src).toMatch(/<footer[^>]*bg-\[var\(--surface\)\]/);
    expect(src).not.toMatch(/(?<![\w:-])text-gray-|#120f0d|bg-\[#/);
  });

  for (const theme of ["dark", "light"]) {
    it(`${theme}: footer text, muted and primary links >= 4.5:1`, () => {
      for (const [fg, bg] of [["--text", "--surface"], ["--text-muted", "--surface"], ["--text-subtle", "--surface"], ["--accent", "--surface"]]) {
        expect(tokenRatio(theme, fg, bg), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
      }
    });
  }
});

describe("G2 C3: landing sweep", () => {
  it("no raw hex colour or translucent surface tint appears in rendered landing files", () => {
    for (const f of LANDING_FILES) {
      const s = read(f);
      expect(s, f).not.toMatch(/\b(?:bg|text|border)-\[#[0-9a-fA-F]{3,8}\]/);
      expect(s, f).not.toMatch(/\b(?:bg|text|border)-\[var\(--[^\]\s]+\)\]\/\d+/);
    }
  });

  it("every explicit landing text colour uses a checked token pair", () => {
    const ALIASES = {
      "--color-text": "--text",
      "--color-text-muted": "--text-muted",
      "--color-text-subtle": "--text-subtle",
      "--color-primary": "--accent",
      "--color-on-primary": "--on-accent",
      "--color-code-fg": "--code-fg",
      "--color-code-muted": "--code-muted",
    };
    const ALLOWED = new Set([
      "--text", "--text-muted", "--text-subtle", "--accent", "--on-accent", "--code-fg", "--code-muted",
      ...Object.keys(ALIASES),
    ]);
    const SURFACES = ["--bg", "--surface", "--surface-raised", "--surface-muted", "--surface-hover"];
    for (const f of LANDING_FILES) {
      const s = read(f);
      for (const m of s.matchAll(/text-\[var\((--[\w-]+)\)\]/g)) {
        const token = m[1];
        expect(ALLOWED.has(token), `${f}: ${token}`).toBe(true);
        const semantic = ALIASES[token] || token;
        const backgrounds = semantic === "--on-accent"
          ? ["--accent"]
          : semantic.startsWith("--code")
            ? ["--code-bg"]
            : SURFACES;
        for (const theme of ["dark", "light"]) {
          for (const bg of backgrounds) {
            expect(tokenRatio(theme, token, bg), `${f}: ${theme} ${token} on ${bg}`).toBeGreaterThanOrEqual(4.5);
          }
        }
      }
    }
  });
});

// ---- 44px targets ----------------------------------------------------------------
const TALL = /(?<![\w:-])(min-h-11|h-11|size-11|min-h-12|h-12|size-12|hit-target)(?![\w-])/;
function classOf(src, anchor) {
  const at = src.indexOf(anchor);
  if (at < 0) throw new Error(`anchor not found: ${anchor}`);
  const open = src.lastIndexOf("<", at);
  const cn = src.indexOf("className=", open);
  if (cn < 0) return "";
  const rest = src.slice(cn + "className=".length);
  if (rest.startsWith('"')) return rest.slice(1, rest.indexOf('"', 1));
  if (rest.startsWith("{`")) return rest.slice(2, rest.indexOf("`}"));
  return "";
}

describe("G2 T1: (e) table controls reach 44px", () => {
  it("#1/#2 endpoint keeps one 44px 'Open settings' action in the SecurityWarning banner", () => {
    const page = read(`${DASH}endpoint/EndpointPageClient.js`);
    expect(page.match(/Open settings/g) || []).toHaveLength(1);
    expect(page.match(/href:\s*"\/dashboard\/profile"/g) || []).toHaveLength(1);
    expect(classOf(read(`${DASH}endpoint/components/SecurityWarning.js`), "href={action.href}")).toMatch(TALL);
  });

  it("#3 landing brand link", () => {
    const nav = read("app/landing/components/Navigation.js");
    expect(classOf(nav, 'href="/landing"')).toMatch(TALL);
    expect(nav).toMatch(/<Link\b[^>]*href="\/landing"[^>]*>[\s\S]*?KRouter9/);
    expect(nav).not.toMatch(/<h[1-6]\b/);
  });

  it("#4/#5 docs header nav links (Dashboard, OpenAPI YAML)", () => {
    const src = read("app/docs/page.js");
    expect(classOf(src, 'href="/dashboard" className')).toMatch(TALL);
    expect(classOf(src, 'href="/api/docs/openapi.yaml"')).toMatch(TALL);
  });

  it("#6 basic-chat composer textarea is comfortably multi-line (>=96px), not a single 44px line", () => {
    // Owner complaint: a 44px composer "doesn't qualify as a Playground".
    // The textarea must present several visible lines even when empty, on
    // both mobile and desktop, while still clearing the 44px effective
    // touch-target floor (96px exceeds it).
    const cls = classOf(read(`${DASH}basic-chat/BasicChatPageClient.js`), 'id="playground-composer"');
    expect(cls).toMatch(/\bmin-h-\[96px\]/);
    expect(cls).not.toMatch(/\bmin-h-11\b/);
  });

  it("#14/#15 MITM base URL input, key select and sudo field", () => {
    const src = read(`${DASH}cli-tools/components/MitmServerCard.js`);
    const controls = [...src.matchAll(/<(input|select)\b[\s\S]*?className="([^"]*)"/g)].filter((m) => /flex-1 min-w-0/.test(m[2]));
    expect(controls.length).toBeGreaterThanOrEqual(2);
    for (const m of controls) expect(m[2], m[0].slice(0, 80)).toMatch(TALL);
  });

  it("#16 breadcrumb links in the shared header", () => {
    const src = read("shared/components/Header.js");
    expect(classOf(src, "<Link href={crumb.href}")).toMatch(TALL);
  });

  it("#17/#20/#21 provider detail: Get API Key, Service status, thinking select, not-found back link", () => {
    const src = read(`${DASH}providers/[id]/page.js`);
    expect(classOf(src, "href={providerInfo.notice?.apiKeyUrl || providerInfo.notice?.signupUrl || providerInfo.website}")).toMatch(TALL);
    expect(classOf(src, 'href="https://status.cursor.com"')).toMatch(TALL);
    expect(classOf(src, 'aria-label="Thinking level suffix for copied model names"')).toMatch(TALL);
    const notFound = src.slice(src.indexOf("Provider not found"));
    expect(classOf(notFound, 'href="/dashboard/providers"')).toMatch(TALL);
  });

  it("#18/#19 selection checkboxes: the input box fills the 44px label, a 16px mark stays the visual", () => {
    const src = read(`${DASH}providers/[id]/page.js`);
    const consts = Object.fromEntries([...src.matchAll(/const (\w+) = "([^"]*)";/g)].map((m) => [m[1], m[2]]));
    const inputs = [...src.matchAll(/<input\s+type="checkbox"[\s\S]*?className=(?:"([^"]*)"|\{(\w+)\})/g)].map((m) => m[1] ?? consts[m[2]]);
    expect(inputs.length).toBeGreaterThanOrEqual(2);
    for (const cls of inputs) {
      expect(typeof cls, "resolved checkbox class").toBe("string");
      // the input itself is positioned over its label: the label must be relative and 44px
      expect(src).toMatch(/<label className="relative flex min-h-11[^"]*">\s*<input\s+type="checkbox"/);
      expect(cls).not.toMatch(/\bh-(3\.5|4)\b|\bw-(3\.5|4)\b/);
      expect(cls).toMatch(/\babsolute\b/);
      expect(cls).toMatch(/\binset-0\b/);
      expect(cls).toMatch(/\bopacity-0\b/);
      expect(cls).toMatch(/\bpeer\b/);
    }
    expect(src).toMatch(/peer-checked:/);
    expect(src).toMatch(/peer-focus-visible:/);
  });

  it("#22/#23 CLI setup copy buttons", () => {
    const src = read(`${DASH}cli-tools/[toolId]/ToolDetailClient.js`);
    expect(classOf(src, "onClick={copy}")).toMatch(TALL);
  });

  it("#30-35 combo model picker: chips and search input", () => {
    const src = read("shared/components/ModelSelectModal.js");
    const searchTag = src.match(/<input\b[\s\S]*?aria-label="Search models"[\s\S]*?\/>/)?.[0] || "";
    expect(searchTag).toBeTruthy();
    const searchClass = searchTag.match(/className="([^"]*)"/)?.[1] || "";
    expect(searchClass).toMatch(TALL);

    const chipBase = src.match(/const chipBase = "([^"]*)";/)?.[1] || "";
    expect(chipBase).toMatch(TALL);
    expect(chipBase).toMatch(/rounded-\[var\(--radius-control\)\]/);
    expect(chipBase).toMatch(/text-xs font-medium/);
    const chipActive = src.match(/const chipActive = "([^"]*)";/)?.[1] || "";
    const chipIdle = src.match(/const chipIdle = "([^"]*)";/)?.[1] || "";
    expect(chipActive).toMatch(/--accent-pill-bg/);
    expect(chipIdle).toMatch(/--border-strong/);
    const chips = [...src.matchAll(/className=\{`([\s\S]*?)`\}/g)].map((m) => m[1]).filter((c) => /chipBase/.test(c));
    expect(chips.length).toBe(2);
    for (const c of chips) {
      expect(c).not.toMatch(/\bpy-1\b(?!\.)/);
    }
  });
});
