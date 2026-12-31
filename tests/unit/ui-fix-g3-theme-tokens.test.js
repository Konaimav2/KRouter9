// Wave G3 (ui-fix): Tailwind utilities named after tokens that the @theme block
// in src/app/globals.css never declares (and Tailwind's defaults do not know)
// compile to NO CSS — e.g. bg-surface-active, border-border-strong, bg-background,
// text-text-primary. This suite fails on any such utility in src/.
// Scanner: tests/helpers/tailwindTokenScan.mjs; one-off report:
// node tests/scripts/scan-unknown-tailwind-tokens.mjs [--tailwind]
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { classifyUtility, loadTheme, repoRoot, scanRepo, scanSource } from "../helpers/tailwindTokenScan.mjs";

const css = readFileSync(join(repoRoot, "src/app/globals.css"), "utf8");
const theme = loadTheme(css);

// Documented exceptions: `file:line token` strings that may stay unknown.
// Each entry MUST carry a comment saying why it is not a defect. Empty today.
const ALLOW = new Set([]);

// ---- contrast helpers (Warm Relay: :root light, .dark/.code-surface/.log-surface dark) ----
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
function resolveRaw(vars, name, depth = 0) {
  if (depth > 12) throw new Error(`var loop at ${name}`);
  const raw = vars[name];
  if (raw === undefined) return undefined;
  const ref = raw.match(/^var\((--[\w-]+)\)$/);
  return ref ? resolveRaw(vars, ref[1], depth + 1) : raw;
}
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
function contrast(mode, fg, bg) {
  const resolve = resolvers[mode];
  if (!resolve) throw new Error(`unknown theme ${mode}`);
  const fgColor = resolve(fg);
  const bgColor = resolve(bg);
  if (bgColor.a < 1) throw new Error(`${mode}: ${bg} background must be opaque`);
  const solidFg = fgColor.a < 1
    ? {
        r: fgColor.r * fgColor.a + bgColor.r * (1 - fgColor.a),
        g: fgColor.g * fgColor.a + bgColor.g * (1 - fgColor.a),
        b: fgColor.b * fgColor.a + bgColor.b * (1 - fgColor.a),
        a: 1,
      }
    : fgColor;
  const [hi, lo] = [luminance(solidFg), luminance(bgColor)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe("G3 scanner self-check", () => {
  it("flags custom names that @theme does not declare", () => {
    for (const u of ["bg-surface-active", "bg-background", "text-text-primary", "bg-bg-subtle/30", "ring-surface-dark", "rounded-pill", "font-ui", "z-modal", "shadow-tray", "from-glacier"]) {
      expect(classifyUtility(u, theme), u).not.toBeNull();
    }
  });

  it("accepts Tailwind defaults, Warm Relay @theme names, keywords and arbitrary values", () => {
    for (const u of ["text-data", "text-sm", "text-center", "border-t-2", "border-dashed",
      "ring-2", "ring-offset-2", "bg-black/5", "bg-white/[0.03]", "text-amber-500", "rounded-t-lg", "rounded-full",
      "font-mono", "font-semibold", "z-50", "shadow-sm", "bg-[var(--surface)]", "text-[var(--text)]", "text-[length:var(--x)]", "bg-(--x)", "divide-y", "outline-none", "from-10%"]) {
      expect(classifyUtility(u, theme), u).toBeNull();
    }
  });

  it("reads className strings, ternaries inside template literals and skips prose and dynamic fragments", () => {
    const src = [
      'const a = <div className="p-2 bg-surface-active">x</div>;',
      "const b = <div className={`p-2 ${on ? \"bg-bg-subtle/30\" : \"\"}`} />;",
      'const c = { strategy: "fill-first", note: "e.g. voyage-3, text-embedding-3-small" };',
      "const d = `bg-${tone}-500 text-sm`;",
      "// border-border-strong in a comment",
    ].join("\n");
    expect(scanSource(src, theme).map((h) => `${h.line} ${h.token}`)).toEqual(["1 bg-surface-active", "2 bg-bg-subtle/30"]);
  });
});

describe("G3: no utility in src/ names an undeclared theme token", () => {
  it("every colour/radius/font/z utility resolves to a Tailwind default or an @theme token", () => {
    const unknown = scanRepo({ theme })
      .map((h) => `${h.file}:${h.line} ${h.token}`)
      .filter((key) => !ALLOW.has(key));
    expect(unknown).toEqual([]);
  });

  it("every allow-list entry is still needed", () => {
    const live = new Set(scanRepo({ theme }).map((h) => `${h.file}:${h.line} ${h.token}`));
    expect([...ALLOW].filter((key) => !live.has(key))).toEqual([]);
  });
});

describe("G3: Warm Relay semantic tokens and legacy cleanup", () => {
  for (const name of ["border-strong", "surface-hover", "danger-wash", "text-subtle", "text-muted", "surface", "bg", "accent", "danger"]) {
    it(`--${name} is defined in both themes`, () => {
      expect(themes.dark[`--${name}`]).toBeTruthy();
      expect(themes.light[`--${name}`]).toBeTruthy();
    });
  }

  it("removes temporary legacy --color-* alias definitions and the alias bridge", () => {
    expect(css).not.toMatch(/--color-[a-z0-9-]+\s*:/);
    expect(css).not.toMatch(/Temporary legacy Switchboard aliases/);
    expect(css).not.toContain("--allow-legacy-aliases");
  });

  it("@theme inline maps font utilities directly to Warm Relay fonts", () => {
    const inline = css.slice(css.indexOf("@theme inline {"), css.indexOf("}", css.indexOf("@theme inline {")));
    expect(inline).toContain('--font-sans: "Geist Variable"');
    expect(inline).toContain('--font-mono: "Commit Mono"');
  });
});

describe("G3: remapped text and color-mix pills keep >= 4.5:1", () => {
  // Warm Relay surfaces correspond to the former surface/surface-2/canvas aliases.
  for (const mode of ["dark", "light"]) {
    for (const bg of ["--surface", "--surface-muted", "--surface-raised", "--bg"]) {
      it(`${mode}: --text on ${bg}`, () => {
        expect(contrast(mode, "--text", bg)).toBeGreaterThanOrEqual(4.5);
      });
      it(`${mode}: --text-muted on ${bg}`, () => {
        expect(contrast(mode, "--text-muted", bg)).toBeGreaterThanOrEqual(4.5);
      });
      it(`${mode}: --text-subtle on ${bg}`, () => {
        expect(contrast(mode, "--text-subtle", bg)).toBeGreaterThanOrEqual(4.5);
      });
    }
    it(`${mode}: --danger on --surface (text on danger-wash rows)`, () => {
      expect(contrast(mode, "--danger", "--surface")).toBeGreaterThanOrEqual(4.5);
    });
    it(`${mode}: status/accent text on opaque color-mix pill backgrounds`, () => {
      const pills = [
        ["--accent", "--accent-pill-bg"],
        ["--success", "--success-pill-bg"],
        ["--warning", "--warning-pill-bg"],
        ["--danger", "--danger-pill-bg"],
        ["--info", "--info-pill-bg"],
      ];
      for (const [fg, bg] of pills) {
        expect(contrast(mode, fg, bg), `${mode} ${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
      }
    });
    it(`${mode}: Warm Relay text pairs stay >= 4.5:1`, () => {
      for (const bg of ["--surface", "--surface-muted", "--surface-raised", "--bg"]) {
        expect(contrast(mode, "--text", bg), `${mode} --text on ${bg}`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(mode, "--text-muted", bg), `${mode} --text-muted on ${bg}`).toBeGreaterThanOrEqual(4.5);
      }
      expect(contrast(mode, "--danger", "--surface")).toBeGreaterThanOrEqual(4.5);
    });
  }

  it("rejects unknown token pairs instead of silently passing", () => {
    expect(() => contrast("light", "--text", "--not-a-token")).toThrow();
    expect(() => contrast("dark", "--not-a-token", "--surface")).toThrow();
  });
});
