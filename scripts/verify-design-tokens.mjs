#!/usr/bin/env node
/**
 * Warm Relay design-token contrast gate (DESIGN.md section 5.1).
 *
 * Resolves semantic custom properties from src/app/globals.css for :root,
 * .dark, and the scoped .code-surface/.log-surface containers, then asserts
 * every declared WCAG pair (normal text 4.5:1, non-text boundaries/focus 3:1).
 *
 * Usage:
 *   node scripts/verify-design-tokens.mjs
 */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const CSS_PATH = resolve(__dirname, "../src/app/globals.css");
const css = readFileSync(CSS_PATH, "utf8");

const TEXT_MIN = 4.5;
const NON_TEXT_MIN = 3;

// ---------------------------------------------------------------------------
// Minimal CSS custom-property parser
// ---------------------------------------------------------------------------

function stripComments(input) {
  return input.replace(/\/\*[\s\S]*?\*\//g, "");
}

function parseTokenBlocks(source) {
  const clean = stripComments(source).replace(/@(?:import|custom-variant)[^;]*;/g, "");
  const scopes = {
    root: new Map(),
    dark: new Map(),
    code: new Map(),
    log: new Map(),
  };
  const blockRe = /([^{}]+)\{([^{}]*)\}/g;
  let match;
  while ((match = blockRe.exec(clean))) {
    const selectorText = match[1].trim();
    const body = match[2];
    const selectors = selectorText.split(",").map((s) => s.trim());
    const targets = [];
    for (const sel of selectors) {
      if (sel === ":root") targets.push(scopes.root);
      else if (sel === ".dark") targets.push(scopes.dark);
      else if (sel === ".code-surface") targets.push(scopes.code);
      else if (sel === ".log-surface") targets.push(scopes.log);
    }
    if (targets.length === 0) continue;

    const declRe = /(--[A-Za-z0-9_-]+)\s*:\s*([^;]+);/g;
    let decl;
    while ((decl = declRe.exec(body))) {
      const name = decl[1];
      const value = decl[2].trim();
      for (const target of targets) target.set(name, value);
    }
  }
  return scopes;
}

const scopes = parseTokenBlocks(css);

// ---------------------------------------------------------------------------
// Color parsing, resolution, mixing, contrast
// ---------------------------------------------------------------------------

function splitTopLevel(input) {
  const parts = [];
  let depth = 0;
  let current = "";
  for (const ch of input) {
    if (ch === "(") depth += 1;
    if (ch === ")") depth -= 1;
    if (ch === "," && depth === 0) {
      parts.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  if (current.trim().length > 0) parts.push(current.trim());
  return parts;
}

function parseHex(hex) {
  let h = hex.slice(1);
  if (h.length === 3 || h.length === 4) {
    h = h
      .split("")
      .map((c) => c + c)
      .join("");
  }
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
  return { r, g, b, a };
}

function parseRgbFunction(raw) {
  const inner = raw.slice(raw.indexOf("(") + 1, raw.lastIndexOf(")")).trim();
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
  const toChannel = (value) => {
    if (value.endsWith("%")) return (parseFloat(value) / 100) * 255;
    return parseFloat(value);
  };
  const alpha = (value) => {
    if (value === undefined) return 1;
    if (value.endsWith("%")) return parseFloat(value) / 100;
    return parseFloat(value);
  };
  return {
    r: toChannel(channels[0]),
    g: toChannel(channels[1]),
    b: toChannel(channels[2]),
    a: alpha(alphaStr),
  };
}

function createResolver(tokenMap, label) {
  const cache = new Map();
  const resolving = new Set();

  function resolveToken(name) {
    if (cache.has(name)) return cache.get(name);
    if (!tokenMap.has(name)) {
      throw new Error(`[${label}] unknown token ${name}`);
    }
    if (resolving.has(name)) {
      throw new Error(`[${label}] cyclic token reference ${name}`);
    }
    resolving.add(name);
    const color = resolveValue(tokenMap.get(name));
    resolving.delete(name);
    cache.set(name, color);
    return color;
  }

  function resolveValue(rawValue) {
    let value = rawValue.trim().replace(/\s*!important\s*$/i, "");

    const varMatch = value.match(/^var\(\s*(--[A-Za-z0-9_-]+)\s*\)$/);
    if (varMatch) return resolveToken(varMatch[1]);

    if (/^color-mix\(/i.test(value)) return resolveColorMix(value);

    if (/^#[0-9a-f]{3,8}$/i.test(value)) return parseHex(value);

    if (/^rgba?\(/i.test(value)) return parseRgbFunction(value);

    if (value.toLowerCase() === "transparent") return { r: 0, g: 0, b: 0, a: 0 };

    throw new Error(`[${label}] unsupported color value "${rawValue}"`);
  }

  function parseMixPart(part) {
    let text = part.trim();
    let percent;
    const trailing = text.match(/^(.*?)\s+(\d+(?:\.\d+)?)%$/);
    const leading = text.match(/^(\d+(?:\.\d+)?)%\s+(.*)$/);
    if (trailing) {
      text = trailing[1].trim();
      percent = parseFloat(trailing[2]);
    } else if (leading) {
      percent = parseFloat(leading[1]);
      text = leading[2].trim();
    }
    return { color: resolveValue(text), percent };
  }

  function resolveColorMix(rawValue) {
    const inner = rawValue.slice(rawValue.indexOf("(") + 1, rawValue.lastIndexOf(")"));
    const parts = splitTopLevel(inner);
    if (parts.length < 3 || !/^in\s+srgb$/i.test(parts[0].trim())) {
      throw new Error(`[${label}] unsupported color-mix "${rawValue}"`);
    }
    const first = parseMixPart(parts[1]);
    const second = parseMixPart(parts[2]);
    let p1 = first.percent;
    let p2 = second.percent;
    if (p1 === undefined && p2 === undefined) {
      p1 = 50;
      p2 = 50;
    } else if (p1 === undefined) p1 = 100 - p2;
    else if (p2 === undefined) p2 = 100 - p1;
    const total = p1 + p2;
    const w1 = p1 / total;
    const w2 = p2 / total;
    const c1 = first.color;
    const c2 = second.color;
    const alpha = c1.a * w1 + c2.a * w2;
    if (alpha === 0) return { r: 0, g: 0, b: 0, a: 0 };
    // Premultiplied sRGB interpolation, matching CSS color-mix semantics.
    const channel = (key) => (c1[key] * c1.a * w1 + c2[key] * c2.a * w2) / alpha;
    return { r: channel("r"), g: channel("g"), b: channel("b"), a: alpha };
  }

  return { resolveToken, resolveValue };
}

function composite(fg, bg) {
  const alpha = fg.a;
  return {
    r: fg.r * alpha + bg.r * (1 - alpha),
    g: fg.g * alpha + bg.g * (1 - alpha),
    b: fg.b * alpha + bg.b * (1 - alpha),
    a: 1,
  };
}

function relativeLuminance(color) {
  const lin = (channel) => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(color.r) + 0.7152 * lin(color.g) + 0.0722 * lin(color.b);
}

function contrastRatio(a, b) {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}

function hex(value) {
  return parseHex(value);
}

// ---------------------------------------------------------------------------
// Scope resolvers
// ---------------------------------------------------------------------------

const rootResolver = createResolver(scopes.root, ":root");
const darkTokens = new Map([...scopes.root, ...scopes.dark]);
const darkResolver = createResolver(darkTokens, ".dark");
const codeTokens = new Map([...scopes.root, ...scopes.code]);
const codeResolver = createResolver(codeTokens, ".code-surface");
const logTokens = new Map([...scopes.root, ...scopes.log]);
const logResolver = createResolver(logTokens, ".log-surface");

// ---------------------------------------------------------------------------
// Check runner
// ---------------------------------------------------------------------------

const failures = [];
let totalChecks = 0;
const groupMinima = new Map();

function checkPair(group, label, fg, bg, min) {
  totalChecks += 1;
  const ratio = contrastRatio(fg, bg);
  const ok = ratio >= min - 1e-9;
  if (!ok) failures.push({ group, label, ratio, min });
  const current = groupMinima.get(group) ?? Infinity;
  if (ratio < current) groupMinima.set(group, ratio);
  const status = ok ? "PASS" : "FAIL";
  console.log(
    `${status} ${ratio.toFixed(2).padStart(6)}:1 (min ${min.toFixed(2)}) ${group} :: ${label}`
  );
}

function surfaceColor(resolver, name) {
  return resolver.resolveToken(name);
}

function washOver(resolver, washName, surfaceName) {
  const wash = resolver.resolveToken(washName);
  const surface = resolver.resolveToken(surfaceName);
  return composite(wash, surface);
}

function opaque(resolver, name) {
  return resolver.resolveToken(name);
}

// ---------------------------------------------------------------------------
// Assertions per theme
// ---------------------------------------------------------------------------

const SURFACES = ["--bg", "--surface", "--surface-raised", "--surface-muted", "--surface-hover"];
const TEXT_TOKENS = [
  "--text",
  "--text-muted",
  "--text-subtle",
  "--input-placeholder",
  "--accent",
  "--success",
  "--warning",
  "--danger",
  "--info",
];
const STATUS_PAIRS = [
  ["--success", "--success-wash", "--success-pill-bg"],
  ["--warning", "--warning-wash", "--warning-pill-bg"],
  ["--danger", "--danger-wash", "--danger-pill-bg"],
  ["--info", "--info-wash", "--info-pill-bg"],
];

function checkTheme(themeName, resolver) {
  // 1. Text, placeholder, status, and accent tokens on all five surfaces.
  for (const token of TEXT_TOKENS) {
    for (const surface of SURFACES) {
      checkPair(
        `${themeName}/text-on-surfaces`,
        `${token} on ${surface}`,
        resolver.resolveToken(token),
        resolver.resolveToken(surface),
        TEXT_MIN
      );
    }
  }

  // 2. Control boundary on plain surfaces.
  for (const surface of SURFACES) {
    checkPair(
      `${themeName}/border-strong`,
      `--border-strong on ${surface}`,
      resolver.resolveToken("--border-strong"),
      resolver.resolveToken(surface),
      NON_TEXT_MIN
    );
  }

  // 3. Focus ring on all five surfaces.
  for (const surface of SURFACES) {
    checkPair(
      `${themeName}/focus-ring`,
      `--focus-ring-color on ${surface}`,
      resolver.resolveToken("--focus-ring-color"),
      resolver.resolveToken(surface),
      NON_TEXT_MIN
    );
  }

  // 4. Status/accent on their own non-stacked washes over all surfaces.
  for (const surface of SURFACES) {
    checkPair(
      `${themeName}/accent-on-wash`,
      `--accent on --accent-wash over ${surface}`,
      resolver.resolveToken("--accent"),
      washOver(resolver, "--accent-wash", surface),
      TEXT_MIN
    );
    for (const [statusToken, washToken] of STATUS_PAIRS) {
      checkPair(
        `${themeName}/status-on-wash`,
        `${statusToken} on ${washToken} over ${surface}`,
        resolver.resolveToken(statusToken),
        washOver(resolver, washToken, surface),
        TEXT_MIN
      );
    }
  }

  // 5. Status/accent text on opaque pill backgrounds.
  checkPair(
    `${themeName}/pills`,
    `--accent on --accent-pill-bg`,
    resolver.resolveToken("--accent"),
    opaque(resolver, "--accent-pill-bg"),
    TEXT_MIN
  );
  for (const [statusToken, , pillToken] of STATUS_PAIRS) {
    checkPair(
      `${themeName}/pills`,
      `${statusToken} on ${pillToken}`,
      resolver.resolveToken(statusToken),
      opaque(resolver, pillToken),
      TEXT_MIN
    );
  }

  // 6. Wash cross-pairs: --text and --text-muted on every wash over all surfaces.
  const allWashTokens = ["--accent-wash", ...STATUS_PAIRS.map(([, wash]) => wash)];
  for (const washToken of allWashTokens) {
    for (const surface of SURFACES) {
      for (const textToken of ["--text", "--text-muted"]) {
        checkPair(
          `${themeName}/wash-cross`,
          `${textToken} on ${washToken} over ${surface}`,
          resolver.resolveToken(textToken),
          washOver(resolver, washToken, surface),
          TEXT_MIN
        );
      }
    }
  }

  // 7. Text on accent and danger fills, including hover and active states.
  for (const fill of ["--accent", "--accent-hover", "--accent-active"]) {
    checkPair(
      `${themeName}/accent-fills`,
      `--on-accent on ${fill}`,
      resolver.resolveToken("--on-accent"),
      resolver.resolveToken(fill),
      TEXT_MIN
    );
  }
  for (const fill of ["--danger-fill", "--danger-fill-hover", "--danger-fill-active"]) {
    checkPair(
      `${themeName}/danger-fills`,
      `--on-danger on ${fill}`,
      resolver.resolveToken("--on-danger"),
      resolver.resolveToken(fill),
      TEXT_MIN
    );
  }

  // 8. Tooltip pair.
  checkPair(
    `${themeName}/tooltip`,
    `--tooltip-fg on --tooltip-bg`,
    resolver.resolveToken("--tooltip-fg"),
    resolver.resolveToken("--tooltip-bg"),
    TEXT_MIN
  );
}

function checkCodePairs() {
  // Normal dark-scope tokens on both declared code backgrounds.
  const codeBackgrounds = [
    ["light-theme --code-bg", hex("#1B1613")],
    ["dark-theme --code-bg", hex("#0F0C0B")],
  ];
  const codeTextTokens = [
    "--text",
    "--text-muted",
    "--text-subtle",
    "--input-placeholder",
    "--accent",
    "--success",
    "--warning",
    "--danger",
    "--info",
    "--code-fg",
    "--code-muted",
  ];
  for (const [bgLabel, bg] of codeBackgrounds) {
    for (const token of codeTextTokens) {
      checkPair(
        "code-surface/scope-tokens",
        `${token} (dark scope) on ${bgLabel}`,
        darkResolver.resolveToken(token),
        bg,
        TEXT_MIN
      );
    }
    checkPair(
      "code-surface/border-strong",
      `--border-strong (dark scope) on ${bgLabel}`,
      darkResolver.resolveToken("--border-strong"),
      bg,
      NON_TEXT_MIN
    );
    checkPair(
      "code-surface/focus-ring",
      `--focus-ring-color (dark scope) on ${bgLabel}`,
      darkResolver.resolveToken("--focus-ring-color"),
      bg,
      NON_TEXT_MIN
    );
  }

  // Code-surface and log-surface must carry the full dark scope, not a subset.
  const DARK_SCOPE_TOKENS = [
    "--bg",
    "--surface",
    "--surface-raised",
    "--surface-muted",
    "--surface-hover",
    "--border-subtle",
    "--border",
    "--border-strong",
    "--text",
    "--text-muted",
    "--text-subtle",
    "--input-placeholder",
    "--accent",
    "--accent-hover",
    "--accent-active",
    "--on-accent",
    "--accent-wash",
    "--accent-pill-bg",
    "--success",
    "--warning",
    "--danger",
    "--info",
    "--success-wash",
    "--warning-wash",
    "--danger-wash",
    "--info-wash",
    "--success-pill-bg",
    "--warning-pill-bg",
    "--danger-pill-bg",
    "--info-pill-bg",
    "--danger-fill",
    "--danger-fill-hover",
    "--danger-fill-active",
    "--on-danger",
    "--code-bg",
    "--code-fg",
    "--code-muted",
    "--tooltip-bg",
    "--tooltip-fg",
    "--tooltip-border",
    "--overlay",
    "--focus-ring-color",
    "--focus-ring-width",
    "--focus-ring-offset",
    "--shadow-panel",
    "--shadow-menu",
    "--shadow-modal",
  ];
  for (const [scopeName, scopeMap, resolver] of [
    [".code-surface", scopes.code, codeResolver],
    [".log-surface", scopes.log, logResolver],
  ]) {
    for (const token of DARK_SCOPE_TOKENS) {
      totalChecks += 1;
      const darkRaw = scopes.dark.get(token);
      const scopedRaw = scopeMap.get(token);
      const ok = Boolean(darkRaw) && darkRaw === scopedRaw;
      if (!ok) {
        failures.push({
          group: "code-surface/full-dark-scope",
          label: `${scopeName} ${token} must equal .dark (${darkRaw ?? "missing"}) but is ${scopedRaw ?? "missing"}`,
          ratio: NaN,
          min: NaN,
        });
        console.log(
          `FAIL ${scopeName} :: ${token} expected dark "${darkRaw}" but resolved "${scopedRaw}"`
        );
      }
      // Verify resolution also succeeds in the scope.
      try {
        if (token.startsWith("--focus-ring") || token.startsWith("--shadow") || token === "--overlay") {
          // Non-color tokens are validated by raw equality above.
        } else {
          resolver.resolveToken(token);
        }
      } catch (error) {
        failures.push({
          group: "code-surface/full-dark-scope",
          label: error.message,
          ratio: NaN,
          min: NaN,
        });
        console.log(`FAIL ${scopeName} :: ${error.message}`);
      }
    }
  }
}

// Run the full matrix.
for (const [themeName, resolver] of [
  ["light", rootResolver],
  ["dark", darkResolver],
]) {
  checkTheme(themeName, resolver);
}
checkCodePairs();

// ---------------------------------------------------------------------------
// Stale legacy alias guard
// ---------------------------------------------------------------------------

const stalePrimitives = [];
for (const pattern of [/--p-carbon-[A-Za-z0-9_-]+/g, /--p-glacier-[A-Za-z0-9_-]+/g]) {
  for (const match of css.matchAll(pattern)) stalePrimitives.push(match[0]);
}
if (stalePrimitives.length > 0) {
  failures.push({
    group: "legacy-tokens",
    label: `stale primitives present: ${[...new Set(stalePrimitives)].join(", ")}`,
    ratio: NaN,
    min: NaN,
  });
  console.log(`FAIL legacy-tokens :: stale primitives present: ${[...new Set(stalePrimitives)].join(", ")}`);
} else {
  console.log("PASS legacy-tokens :: no stale --p-carbon-* or --p-glacier-* primitives");
}

const OLD_LAYOUT_ALIASES = [
  "--layout-command-spine",
  "--layout-rail-width",
  "--layout-workbar-height",
  "--layout-task-tray",
  "--layout-page-pad-desktop",
  "--layout-page-pad-tablet",
  "--layout-page-pad-mobile",
  "--layout-ribbon-pad",
];
const staleLayout = OLD_LAYOUT_ALIASES.filter((name) =>
  new RegExp(`${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(css)
);
if (staleLayout.length > 0) {
  failures.push({
    group: "legacy-tokens",
    label: `old layout aliases present: ${staleLayout.join(", ")}`,
    ratio: NaN,
    min: NaN,
  });
  console.log(`FAIL legacy-tokens :: old layout aliases present: ${staleLayout.join(", ")}`);
} else {
  console.log("PASS legacy-tokens :: no old layout aliases remain");
}
const colorAliases = [...new Set([...css.matchAll(/(--color-[a-z0-9-]+)\s*:/g)].map((m) => m[1]))];
if (colorAliases.length > 0) {
  failures.push({
    group: "legacy-tokens",
    label: `legacy --color-* aliases present: ${colorAliases.join(", ")}`,
    ratio: NaN,
    min: NaN,
  });
  console.log(`FAIL legacy-tokens :: legacy --color-* aliases present: ${colorAliases.join(", ")}`);
} else {
  console.log("PASS legacy-tokens :: no legacy --color-* aliases remain");
}

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------

console.log("\nMinimum ratios by group:");
for (const [group, min] of [...groupMinima.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
  console.log(`  ${group}: ${min.toFixed(2)}:1`);
}

if (failures.length > 0) {
  console.error(`\n${failures.length} contrast/token check(s) failed out of ${totalChecks}.`);
  for (const failure of failures) {
    console.error(
      `  - ${failure.group} :: ${failure.label}${Number.isNaN(failure.ratio) ? "" : ` (${failure.ratio.toFixed(2)}:1, min ${failure.min}:1)`}`
    );
  }
  process.exit(1);
}

console.log(`\nAll ${totalChecks} Warm Relay token checks passed.`);
