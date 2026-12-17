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

// ---- token contrast -------------------------------------------------------------
const css = read("app/globals.css");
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
function tokenRatio(theme, fg, bg) {
  const vars = theme === "dark" ? darkVars : lightVars;
  const a = resolve(vars, fg);
  const b = resolve(vars, bg);
  if (!(a || "").startsWith("#") || !(b || "").startsWith("#")) throw new Error(`${theme}: ${fg}=${a} ${bg}=${b} unresolved`);
  const [hi, lo] = [lum(hexRgb(a)), lum(hexRgb(b))].sort((x, y) => y - x);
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
    expect(src).toMatch(/<section[^>]*className="[^"]*border-b border-\[var\(--color-border\)\][^"]*"/);
    expect(src).toMatch(/bg-\[var\(--color-surface\)\]/);
    expect(src).not.toMatch(/bg-\[#|text-\[#|border-\[#/);
  });

  for (const theme of ["dark", "light"]) {
    it(`${theme}: section text, muted copy and primary indices >= 4.5:1`, () => {
      const pairs = [
        ["--color-text", "--color-surface"],
        ["--color-text-muted", "--color-surface"],
        ["--color-text-subtle", "--color-surface"],
        ["--color-text", "--color-canvas"],
        ["--color-text-muted", "--color-canvas"],
        ["--color-primary", "--color-canvas"],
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
    expect(src).toMatch(/<footer[^>]*bg-\[var\(--color-surface\)\]/);
    expect(src).not.toMatch(/(?<![\w:-])text-gray-|#120f0d|bg-\[#/);
  });

  for (const theme of ["dark", "light"]) {
    it(`${theme}: footer text, muted and primary links >= 4.5:1`, () => {
      for (const [fg, bg] of [["--color-text", "--color-surface"], ["--color-text-muted", "--color-surface"], ["--color-text-subtle", "--color-surface"], ["--color-primary", "--color-surface"]]) {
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
      expect(s, f).not.toMatch(/\b(?:bg|text|border)-\[var\(--color-[^\]]+\)\]\/\d+/);
    }
  });

  it("every explicit landing text colour uses a checked token pair", () => {
    const ALLOWED = new Set(["--color-text", "--color-text-muted", "--color-text-subtle", "--color-primary", "--color-on-primary", "--color-code-fg", "--color-code-muted"]);
    const SURFACES = ["--color-canvas", "--color-surface", "--color-surface-raised"];
    for (const f of LANDING_FILES) {
      const s = read(f);
      for (const m of s.matchAll(/text-\[var\((--color-[\w-]+)\)\]/g)) {
        const token = m[1];
        expect(ALLOWED.has(token), `${f}: ${token}`).toBe(true);
        const backgrounds = token === "--color-on-primary" ? ["--color-primary"] : token.startsWith("--color-code") ? ["--color-code-bg"] : SURFACES;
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

  it("#6 basic-chat composer textarea is 44px tall when empty", () => {
    expect(classOf(read(`${DASH}basic-chat/BasicChatPageClient.js`), 'id="playground-composer"')).toMatch(TALL);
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
    const search = src.slice(src.indexOf("<input", src.indexOf('name="search"')));
    expect(search.match(/className="([^"]*)"/)[1]).toMatch(TALL);
    const chips = [...src.matchAll(/className=\{`([\s\S]*?)`\}/g)].map((m) => m[1]).filter((c) => /rounded-xl text-xs font-medium/.test(c));
    expect(chips.length).toBe(2);
    for (const c of chips) {
      expect(c).toMatch(TALL);
      expect(c).not.toMatch(/\bpy-1\b(?!\.)/);
    }
  });
});
