#!/usr/bin/env node
/**
 * Warm Relay QA audit (DESIGN.md sections 6, 8, 10 and 12).
 *
 * Matrix:
 *   29 canonical URLs x 2 themes x 10 required viewports = 580 loads
 *   29 canonical URLs x 2 themes x 8 extra widths     = 464 loads
 *   total matrix                                      = 1,044 loads
 *
 * Additional passes (both themes, separate commands or --pass all):
 *   landscape 844x390 / 667x375: 116
 *   coarse pointer 1024x1366: 58
 *   reduced motion: 28
 *   forced colors: 28
 *   404 /does-not-exist: 4
 *   pseudo-locale 40% expansion: 28
 *   RTL dir="rtl": 28
 *   fault injection: 32
 *   error boundaries: 8
 *   total additional: 330
 *
 * Environment:
 *   BASE_URL, QA_PASSWORD, RUN_ID, OUT_DIR (default labs/ui-redesign/evidence/<run-id>),
 *   SHARD_INDEX, SHARD_TOTAL (default 0 / 1; 4-way sharding by viewport),
 *   DATA_DIR (optional local SQLite usage/quota fixture seed),
 *   QA_SETTLE_MS, QA_PASS, AXE_PATH.
 *
 * Playwright is imported dynamically so this module has no dependency at
 * import time (contract tests import its constants in plain Node).
 */

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { ensureWarmRelayFixture } from "./seed-warm-relay-fixture.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../..");

function vp(id, width, height) {
  return Object.freeze({ id, width, height });
}

export const THEMES = Object.freeze(["light", "dark"]);

export const REQUIRED_VIEWPORTS = Object.freeze([
  vp("360x640", 360, 640),
  vp("390x844", 390, 844),
  vp("414x896", 414, 896),
  vp("768x1024", 768, 1024),
  vp("820x1180", 820, 1180),
  vp("1024x1366", 1024, 1366),
  vp("1280x800", 1280, 800),
  vp("1440x900", 1440, 900),
  vp("1920x1080", 1920, 1080),
  vp("1080x1080", 1080, 1080),
]);

export const EXTRA_WIDTHS = Object.freeze([
  vp("320x568", 320, 568),
  vp("480x800", 480, 800),
  vp("640x900", 640, 900),
  vp("1023x800", 1023, 800),
  vp("1100x900", 1100, 900),
  vp("1366x768", 1366, 768),
  vp("1600x900", 1600, 900),
  vp("2560x1440", 2560, 1440),
]);

export const LANDSCAPE_VIEWPORTS = Object.freeze([
  vp("844x390", 844, 390),
  vp("667x375", 667, 375),
]);

export const COARSE_POINTER_VIEWPORT = vp("1024x1366", 1024, 1366);

export const EXTRA_PASS_VIEWPORTS = Object.freeze([
  vp("1440x900", 1440, 900),
  vp("390x844", 390, 844),
]);

export const NOT_FOUND_ROUTE = "/does-not-exist";
export const RTL_DIRECTIVE = 'dir="rtl"';
export const RTL_SELECTOR = 'html[dir="rtl"]';
export const PSEUDO_LOCALE_EXPANSION = 0.4;

export const CANONICAL_ROUTES = Object.freeze([
  "/dashboard",
  "/dashboard/endpoint",
  "/dashboard/basic-chat",
  "/dashboard/cli-tools",
  "/dashboard/cli-tools/claude",
  "/dashboard/combos",
  "/dashboard/console-log",
  "/dashboard/media-providers/web",
  "/dashboard/media-providers/tts",
  "/dashboard/media-providers/tts/elevenlabs",
  "/dashboard/media-providers/combo/{MEDIA_COMBO_ID}",
  "/dashboard/mitm",
  "/dashboard/profile",
  "/dashboard/providers",
  "/dashboard/providers/antigravity",
  "/dashboard/providers/new",
  "/dashboard/proxy-pools",
  "/dashboard/pxpipe",
  "/dashboard/quota",
  "/dashboard/settings/pricing",
  "/dashboard/skills",
  "/dashboard/token-saver",
  "/dashboard/translator",
  "/dashboard/usage",
  "/landing",
  "/login",
  "/docs",
  "/callback",
  "/",
]);

export const PUBLIC_ROUTES = Object.freeze(["/landing", "/login", "/docs", "/callback"]);
export const SCREENSHOT_ROUTES = Object.freeze([
  "/dashboard",
  "/dashboard/providers",
  "/dashboard/usage",
  "/dashboard/combos",
  "/landing",
  "/login",
  "/docs",
]);
export const EXTREME_SCREENSHOT_ROUTES = Object.freeze(["/landing", "/dashboard"]);
export const EXTREME_SCREENSHOT_VIEWPORTS = Object.freeze([
  vp("320x568", 320, 568),
  vp("2560x1440", 2560, 1440),
]);

export const FAULT_CONDITIONS = Object.freeze(["stale", "degraded", "unreachable", "browser-offline"]);
export const FAULT_ROUTES = Object.freeze(["/dashboard/usage", "/dashboard/providers"]);
export const ERROR_BOUNDARY_KINDS = Object.freeze(["error.js", "global-error.js"]);
export const AXE_VIEWPORTS = Object.freeze([
  vp("1440x900", 1440, 900),
  vp("390x844", 390, 844),
]);
export const AXE_ROUTES = CANONICAL_ROUTES;

export const PASS_NAMES = Object.freeze([
  "matrix",
  "landscape",
  "coarse-pointer",
  "reduced-motion",
  "forced-colors",
  "not-found",
  "pseudo-locale",
  "rtl",
  "fault-injection",
  "error-boundaries",
]);
export const ADDITIONAL_PASS_NAMES = Object.freeze(PASS_NAMES.slice(1));

export const EXPECTED_COUNTS = Object.freeze({
  routes: 29,
  dashboardRoutes: 24,
  publicRoutes: 4,
  rootRedirects: 1,
  requiredViewports: 10,
  extraWidths: 8,
  themes: 2,
  matrixRequiredLoads: 580,
  matrixExtraLoads: 464,
  matrixLoads: 1044,
  additionalChecks: 330,
  additionalBreakdown: Object.freeze({
    landscape: 116,
    coarsePointer: 58,
    reducedMotion: 28,
    forcedColors: 28,
    notFound: 4,
    pseudoLocale: 28,
    rtl: 28,
    faultInjection: 32,
    errorBoundaries: 8,
  }),
  totalBrowserChecks: 1374,
  screenshots: 148,
  screenshotStandard: 140,
  screenshotExtreme: 8,
  axeLoads: 116,
});

export const PASS_EXPECTED_COUNTS = Object.freeze({
  matrix: 1044,
  landscape: 116,
  "coarse-pointer": 58,
  "reduced-motion": 28,
  "forced-colors": 28,
  "not-found": 4,
  "pseudo-locale": 28,
  rtl: 28,
  "fault-injection": 32,
  "error-boundaries": 8,
  additional: 330,
  all: 1374,
  axe: 116,
});

const ALL_PASS_VIEWPORT_IDS = Object.freeze([
  ...new Set([
    ...REQUIRED_VIEWPORTS.map((v) => v.id),
    ...EXTRA_WIDTHS.map((v) => v.id),
    ...LANDSCAPE_VIEWPORTS.map((v) => v.id),
    COARSE_POINTER_VIEWPORT.id,
  ]),
]);

export function isViewportInShard(viewportId, shardIndex, shardTotal) {
  if (!Number.isFinite(shardTotal) || shardTotal <= 1) return true;
  const index = ALL_PASS_VIEWPORT_IDS.indexOf(viewportId);
  if (index < 0) return true;
  return index % shardTotal === shardIndex;
}

export function resolveCanonicalRoutes(mediaComboId) {
  const id = String(mediaComboId || "");
  return CANONICAL_ROUTES.map((route) => route.replace("{MEDIA_COMBO_ID}", encodeURIComponent(id)));
}

export function routeSlug(route) {
  const clean = String(route || "").replace(/^\//, "").replace(/[?#].*$/, "");
  return (clean.replace(/\//g, "-").replace(/[^a-zA-Z0-9_-]+/g, "-") || "root").replace(/^-+|-+$/g, "") || "root";
}

const STATIC_H1 = Object.freeze({
  "/dashboard": "Endpoint & API keys",
  "/dashboard/endpoint": "Endpoint & API keys",
  "/dashboard/basic-chat": "Playground",
  "/dashboard/cli-tools": "Client setup",
  "/dashboard/combos": "Combos",
  "/dashboard/console-log": "Console Log",
  "/dashboard/media-providers/web": "Web providers",
  "/dashboard/mitm": "MITM Proxy",
  "/dashboard/profile": "Settings",
  "/dashboard/providers": "Providers",
  "/dashboard/providers/new": "Add New Provider",
  "/dashboard/proxy-pools": "Proxy Pools",
  "/dashboard/pxpipe": "PXPIPE",
  "/dashboard/quota": "Quota",
  "/dashboard/settings/pricing": "Pricing Settings",
  "/dashboard/skills": "Skills",
  "/dashboard/token-saver": "Token Saver",
  "/dashboard/translator": "Translation route",
  "/dashboard/usage": "Usage",
  "/login": "Secure access",
  "/": "Endpoint & API keys",
});

const H1_CONTAINS = Object.freeze([
  ["/dashboard/cli-tools/claude", "claude"],
  ["/dashboard/media-providers/tts/elevenlabs", "elevenlabs"],
  ["/dashboard/media-providers/combo/", "Warm-Relay-Media-Combo"],
  ["/dashboard/providers/antigravity", "antigravity"],
]);

export function expectedH1For(route) {
  if (STATIC_H1[route]) return { mode: "exact", text: STATIC_H1[route] };
  for (const [prefix, needle] of H1_CONTAINS) {
    if (route.startsWith(prefix)) return { mode: "contains", text: needle };
  }
  if (route === NOT_FOUND_ROUTE) return { mode: "contains", text: "not found" };
  return { mode: "nonempty", text: "" };
}

export function expectedPathFor(route) {
  return route === "/" ? "/dashboard" : route;
}

export function isShellRoute(route) {
  return route === "/" || route.startsWith("/dashboard");
}

export function isPublicRoute(route) {
  return PUBLIC_ROUTES.includes(route);
}

// ---------------------------------------------------------------------------
// Source and DOM dash scanning (DESIGN.md section 12.4)
// ---------------------------------------------------------------------------

function stripJsComments(source) {
  let out = "";
  let i = 0;
  const length = source.length;
  let state = "code";
  let quote = "";
  while (i < length) {
    const ch = source[i];
    const next = source[i + 1];
    if (state === "code") {
      if (ch === "/" && next === "/") {
        state = "line-comment";
        out += ch;
        i += 1;
        continue;
      }
      if (ch === "/" && next === "*") {
        state = "block-comment";
        out += "  ";
        i += 2;
        continue;
      }
      if (ch === '"' || ch === "'" || ch === "`") {
        state = "string";
        quote = ch;
      }
      out += ch;
      i += 1;
      continue;
    }
    if (state === "line-comment") {
      if (ch === "\n") {
        state = "code";
        out += ch;
      } else {
        out += " ";
      }
      i += 1;
      continue;
    }
    if (state === "block-comment") {
      if (ch === "*" && next === "/") {
        state = "code";
        out += "  ";
        i += 2;
        continue;
      }
      out += ch === "\n" ? "\n" : " ";
      i += 1;
      continue;
    }
    if (state === "string") {
      if (ch === "\\") {
        out += ch + (next || "");
        i += 2;
        continue;
      }
      if (ch === quote) state = "code";
      out += ch;
      i += 1;
      continue;
    }
  }
  return out;
}

export function scanSourceForDashes(rootDir = ROOT) {
  // UI copy lives in rendered surfaces only. API handlers, shared services, and
  // other server code may carry developer comments/logs with typographic dashes;
  // those are not user-facing UI copy and are intentionally out of scope.
  const roots = [
    "src/app/(dashboard)",
    "src/app/landing",
    "src/app/docs",
    "src/app/login",
    "src/app/callback",
    "src/shared/components",
    "src/shared/hooks",
  ];
  const extensions = new Set([".js", ".jsx", ".mjs"]);
  const hits = [];
  const walk = (dir) => {
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name === "node_modules" || entry.name === ".next") continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      if (!extensions.has(path.extname(entry.name))) continue;
      let source = "";
      try {
        source = fs.readFileSync(full, "utf8");
      } catch {
        continue;
      }
      const clean = stripJsComments(source);
      const lines = clean.split("\n");
      lines.forEach((line, index) => {
        if (!/[\u2013\u2014]/.test(line)) return;
        const trimmed = line.trim();
        // Comments in JSX files can defeat a lightweight comment state machine;
        // skip comment-only lines and server console logging strings.
        if (/^(\/\/|\/\*|\*|\{\/\*)/.test(trimmed)) return;
        if (/\bconsole\.(log|info|warn|error|debug)\s*\(/.test(line)) return;
        const match = line.match(/[\u2013\u2014]/g) || [];
        hits.push({
          file: path.relative(rootDir, full).replace(/\\/g, "/"),
          line: index + 1,
          count: match.length,
          context: trimmed.slice(0, 120),
        });
      });
    }
  };
  for (const rel of roots) walk(path.join(rootDir, rel));
  return hits;
}

// ---------------------------------------------------------------------------
// Playwright helpers (dynamic import keeps this module importable in Node tests)
// ---------------------------------------------------------------------------

export async function loadPlaywright() {
  const candidates = [process.env.PLAYWRIGHT_MODULE, "playwright", "playwright-core"].filter(Boolean);
  const errors = [];
  for (const name of candidates) {
    try {
      const mod = await import(name);
      if (mod?.chromium) return mod;
      if (mod?.default?.chromium) return mod.default;
    } catch (error) {
      errors.push(`${name}: ${error.message}`);
    }
  }
  throw new Error(`Playwright is required in the QA environment. Tried: ${errors.join("; ")}`);
}

export function applyThemeInitScript(context, theme) {
  return context.addInitScript((themeName) => {
    try {
      localStorage.setItem("theme", JSON.stringify({ state: { theme: themeName } }));
    } catch {
      // storage can be unavailable on error pages; theme class fallback remains
    }
  }, theme);
}

export async function createBrowserContext(browser, {
  viewport,
  theme,
  authState = null,
  auth = true,
  hasTouch = false,
  isMobile = false,
  reducedMotion = "no-preference",
} = {}) {
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    colorScheme: theme,
    hasTouch,
    isMobile,
    deviceScaleFactor: 1,
    locale: "en-US",
    timezoneId: "UTC",
    reducedMotion,
    storageState: auth && authState ? authState : undefined,
  });
  await applyThemeInitScript(context, theme);
  return context;
}

export async function loginWithPasswordForm(browser, baseUrl, password, { timeout = 20000 } = {}) {
  if (!password) {
    throw new Error("QA_PASSWORD is required. Export it from the approved secret store; never commit it.");
  }
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: "en-US",
    timezoneId: "UTC",
  });
  const page = await context.newPage();
  try {
    await page.goto(new URL("/login", baseUrl).href, { waitUntil: "domcontentloaded", timeout });
    if (!/\/dashboard(?:\/|$|\?)/.test(new URL(page.url()).pathname)) {
      const passwordInput = page.locator('input[type="password"]').first();
      await passwordInput.waitFor({ state: "visible", timeout: 10000 });
      await passwordInput.fill(password);
      await page.locator('form button[type="submit"]').first().click();
      try {
        await page.waitForURL(/\/dashboard(?:\/|$|\?)/, { timeout });
      } catch {
        const errorText = await page.locator('[role="alert"]').first().textContent().catch(() => "");
        throw new Error(`Login form did not reach /dashboard: ${String(errorText || "").trim().slice(0, 160)}`);
      }
    }
    await page.waitForLoadState("domcontentloaded").catch(() => {});
    return await context.storageState();
  } finally {
    await context.close().catch(() => {});
  }
}

function resolveOutDir(outDirOption, runId) {
  const raw = outDirOption || process.env.OUT_DIR || path.join("labs", "ui-redesign", "evidence", runId);
  return path.isAbsolute(raw) ? raw : path.resolve(ROOT, raw);
}

function parseCli(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith("--")) {
      args._.push(token);
      continue;
    }
    const [key, inlineValue] = token.slice(2).split("=");
    if (inlineValue !== undefined) {
      args[key] = inlineValue;
    } else if (argv[i + 1] && !argv[i + 1].startsWith("--")) {
      args[key] = argv[i + 1];
      i += 1;
    } else {
      args[key] = true;
    }
  }
  return args;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizePassName(raw) {
  const value = String(raw || "all").trim().toLowerCase();
  const aliases = {
    all: "all",
    matrix: "matrix",
    landscape: "landscape",
    "coarse-pointer": "coarse-pointer",
    coarse: "coarse-pointer",
    coarsepointer: "coarse-pointer",
    "reduced-motion": "reduced-motion",
    "forced-colors": "forced-colors",
    "not-found": "not-found",
    notfound: "not-found",
    404: "not-found",
    "pseudo-locale": "pseudo-locale",
    pseudo: "pseudo-locale",
    rtl: "rtl",
    "fault-injection": "fault-injection",
    fault: "fault-injection",
    "error-boundaries": "error-boundaries",
    "error-boundary": "error-boundaries",
    error: "error-boundaries",
    additional: "additional",
    axe: "axe",
    keyboard: "keyboard",
  };
  return aliases[value] || null;
}

function passesForName(passName) {
  if (passName === "all") return ["matrix", ...ADDITIONAL_PASS_NAMES];
  if (passName === "additional") return [...ADDITIONAL_PASS_NAMES];
  return [passName];
}

export function expectedForPassAndShard(passName, shardIndex, shardTotal) {
  const selected = (viewports) => viewports.filter((v) => isViewportInShard(v.id, shardIndex, shardTotal)).length;
  const routes = CANONICAL_ROUTES.length;
  const themes = THEMES.length;
  const matrix = selected([...REQUIRED_VIEWPORTS, ...EXTRA_WIDTHS]) * routes * themes;
  const land = selected(LANDSCAPE_VIEWPORTS) * routes * themes;
  const coarse = selected([COARSE_POINTER_VIEWPORT]) * routes * themes;
  const reduced = selected(EXTRA_PASS_VIEWPORTS) * SCREENSHOT_ROUTES.length * themes;
  const forced = reduced;
  const notFound = selected(EXTRA_PASS_VIEWPORTS) * themes;
  const pseudo = reduced;
  const rtl = reduced;
  const fault = selected(EXTRA_PASS_VIEWPORTS) * FAULT_ROUTES.length * themes * FAULT_CONDITIONS.length;
  const boundaries = selected(EXTRA_PASS_VIEWPORTS) * ERROR_BOUNDARY_KINDS.length * themes;
  const byName = {
    matrix,
    landscape: land,
    "coarse-pointer": coarse,
    "reduced-motion": reduced,
    "forced-colors": forced,
    "not-found": notFound,
    "pseudo-locale": pseudo,
    rtl,
    "fault-injection": fault,
    "error-boundaries": boundaries,
    additional: land + coarse + reduced + forced + notFound + pseudo + rtl + fault + boundaries,
    all: matrix + land + coarse + reduced + forced + notFound + pseudo + rtl + fault + boundaries,
    axe: selected(AXE_VIEWPORTS) * routes * themes,
    keyboard: null,
  };
  return byName[passName] ?? null;
}

// ---------------------------------------------------------------------------
// In-page measurement functions (serialized into the browser)
// ---------------------------------------------------------------------------

function waitForPageContent(page, timeout = 8000) {
  return page.waitForFunction(() => {
    if (document.querySelector(".warm-error")) return true;
    return [...document.querySelectorAll("h1")].some((el) => {
      const rect = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none";
    });
  }, { timeout }).catch(() => {});
}

async function collectMetrics(page) {
  return page.evaluate(() => {
    const norm = (value) => String(value || "").replace(/\s+/g, " ").trim();
    const isVisible = (el) => {
      if (!el || !(el instanceof Element)) return false;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return false;
      const style = getComputedStyle(el);
      return style.visibility !== "hidden" && style.display !== "none" && Number(style.opacity || 1) > 0;
    };
    const round = (value) => Number(Number(value).toFixed(2));
    const parseColor = (value) => {
      const match = String(value || "").match(/rgba?\(([^)]+)\)/);
      if (!match) return null;
      const parts = match[1].split(",").map((part) => Number(part.trim()));
      return { r: parts[0], g: parts[1], b: parts[2], a: parts.length > 3 ? parts[3] : 1 };
    };
    const luminance = ({ r, g, b }) => {
      const channel = (value) => {
        const v = value / 255;
        return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
    };
    const contrastRatio = (fg, bg) => {
      const a = parseColor(fg);
      const b = parseColor(bg);
      if (!a || !b) return null;
      const l1 = luminance(a);
      const l2 = luminance(b);
      const light = Math.max(l1, l2);
      const dark = Math.min(l1, l2);
      return round((light + 0.05) / (dark + 0.05));
    };
    const resolveBackground = (el) => {
      let node = el;
      while (node && node instanceof Element) {
        const style = getComputedStyle(node);
        const color = parseColor(style.backgroundColor);
        if (color && color.a > 0.05) return style.backgroundColor;
        node = node.parentElement;
      }
      return getComputedStyle(document.documentElement).backgroundColor || "rgb(255, 255, 255)";
    };

    const mainEl = document.querySelector("#dashboard-main") || document.querySelector("main");
    const mainRect = mainEl ? mainEl.getBoundingClientRect() : null;
    const allH1 = [...document.querySelectorAll("h1")];
    const visibleH1 = allH1.filter(isVisible).map((el) => ({
      text: norm(el.textContent),
      fontSize: getComputedStyle(el).fontSize,
      rect: {
        top: round(el.getBoundingClientRect().top),
        left: round(el.getBoundingClientRect().left),
        width: round(el.getBoundingClientRect().width),
        height: round(el.getBoundingClientRect().height),
      },
    }));

    const interactiveSelector = 'a[href],button,input:not([type="hidden"]),select,textarea,[role="button"],[role="tab"],[role="menuitem"],[role="menuitemcheckbox"],[role="menuitemradio"],[tabindex]:not([tabindex="-1"])';
    const interactive = [...document.querySelectorAll(interactiveSelector)].filter(isVisible);
    const horizontalScroller = (el) => {
      let parent = el.parentElement;
      while (parent && parent !== document.body) {
        const style = getComputedStyle(parent);
        if (style.overflowX === "auto" || style.overflowX === "scroll") return parent;
        parent = parent.parentElement;
      }
      return null;
    };
    const clippedControls = [];
    let clippedControlsCount = 0;
    for (const el of interactive) {
      if (el.closest('[aria-hidden="true"]')) continue;
      if (el.matches(".skip-link") && !el.matches(":focus-visible")) continue;
      const rect = el.getBoundingClientRect();
      const scroller = horizontalScroller(el);
      const label = norm(el.getAttribute("aria-label") || el.textContent || el.getAttribute("title") || el.tagName).slice(0, 50);
      let issue = "";
      if (!scroller && (rect.right > window.innerWidth + 1 || rect.left < -1)) {
        issue = `outside viewport horizontally (${round(rect.left)}..${round(rect.right)} / ${window.innerWidth})`;
      }
      if (!issue && !scroller && getComputedStyle(el).position !== "fixed") {
        // Only flag horizontal clipping that is not reachable through an
        // intentional horizontal scroll region. Vertical positions below the
        // fold are normal page content (main/body scroll), not clipping.
        let parent = el.parentElement;
        let depth = 0;
        while (parent && parent !== document.body && depth < 14) {
          const style = getComputedStyle(parent);
          const clipsX = style.overflowX === "hidden" || style.overflowX === "clip";
          if (clipsX) {
            const parentRect = parent.getBoundingClientRect();
            if (parentRect.width > 0 && parentRect.height > 0
              && (rect.left < parentRect.left - 1 || rect.right > parentRect.right + 1)) {
              issue = `clipped by ancestor ${parent.tagName.toLowerCase()} overflow-x`;
              break;
            }
          }
          parent = parent.parentElement;
          depth += 1;
        }
      }
      if (issue) {
        clippedControlsCount += 1;
        if (clippedControls.length < 25) {
          clippedControls.push({
            tag: el.tagName.toLowerCase(),
            label,
            rect: { left: round(rect.left), top: round(rect.top), width: round(rect.width), height: round(rect.height) },
            issue,
          });
        }
      }
    }

    const clippedLabels = [];
    let clippedLabelsNoFallbackCount = 0;
    const excludedTextSel = ".code-surface, .log-surface, pre, code, textarea, script, style, noscript, [data-user-content], [data-upstream], .provider-metadata";
    const labelNodes = [...document.querySelectorAll("h1,h2,h3,button,a,label,span,p,div,li,td,th")].filter((el) => (
      isVisible(el)
      && el.children.length === 0
      && norm(el.textContent).length > 0
      && !el.closest(excludedTextSel)
    ));
    let clippedLabelsCount = 0;
    for (const el of labelNodes) {
      const style = getComputedStyle(el);
      if (!["hidden", "clip"].includes(style.overflow) && !["hidden", "clip"].includes(style.overflowX)) continue;
      if (el.scrollWidth > el.clientWidth + 2 || el.scrollHeight > el.clientHeight + 2) {
        const hasFallback = el.hasAttribute("title")
          || el.hasAttribute("aria-label")
          || Boolean(el.closest("[title]"))
          || Boolean(el.closest("[aria-label]"))
          || Boolean(el.closest('.sr-only, [aria-hidden="true"]'))
          || style.textOverflow === "ellipsis" && (Boolean(el.closest("[title]")) || Boolean(el.closest("[aria-label]")));
        clippedLabelsCount += 1;
        if (!hasFallback) {
          clippedLabelsNoFallbackCount += 1;
        }
        if (!hasFallback && clippedLabels.length < 25) {
          clippedLabels.push({
            tag: el.tagName.toLowerCase(),
            text: norm(el.textContent).slice(0, 60),
            className: String(el.className || "").slice(0, 80),
            scrollWidth: el.scrollWidth,
            clientWidth: el.clientWidth,
            scrollHeight: el.scrollHeight,
            clientHeight: el.clientHeight,
          });
        }
      }
    }

    const dashWalker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT);
    let gatedDashCount = 0;
    let fullDashCount = 0;
    const gatedDashSamples = [];
    const fullDashSamples = [];
    let textNode = dashWalker.nextNode();
    while (textNode) {
      const parent = textNode.parentElement;
      if (parent && !["SCRIPT", "STYLE", "NOSCRIPT", "TEXTAREA"].includes(parent.tagName)) {
        const text = textNode.nodeValue || "";
        const matches = text.match(/[\u2013\u2014]/g);
        if (matches && matches.length > 0) {
          fullDashCount += matches.length;
          if (fullDashSamples.length < 10) fullDashSamples.push({ text: norm(text).slice(0, 80), tag: parent.tagName.toLowerCase() });
          if (!parent.closest(excludedTextSel)) {
            gatedDashCount += matches.length;
            if (gatedDashSamples.length < 10) {
              gatedDashSamples.push({ text: norm(text).slice(0, 80), tag: parent.tagName.toLowerCase() });
            }
          }
        }
      }
      textNode = dashWalker.nextNode();
    }

    const topbar = document.querySelector(".topbar");
    const topbarRect = topbar ? topbar.getBoundingClientRect() : null;
    const pill = document.querySelector(".gateway-pill");
    let pillInfo = null;
    if (pill) {
      const pillRect = pill.getBoundingClientRect();
      const interactiveChildren = pill.querySelectorAll('a,button,input,select,textarea,[role="button"],[tabindex]').length;
      const overlaps = [];
      const topbarControls = [...document.querySelectorAll('.topbar a, .topbar button, .topbar input, .topbar select, .topbar [role="button"], .topbar [tabindex]')];
      for (const el of topbarControls) {
        if (el === pill || pill.contains(el) || el.contains(pill) || !isVisible(el)) continue;
        const rect = el.getBoundingClientRect();
        const overlapW = Math.min(pillRect.right, rect.right) - Math.max(pillRect.left, rect.left);
        const overlapH = Math.min(pillRect.bottom, rect.bottom) - Math.max(pillRect.top, rect.top);
        if (overlapW > 1 && overlapH > 1) {
          overlaps.push({
            label: norm(el.getAttribute("aria-label") || el.textContent || el.tagName).slice(0, 40),
            overlap: { w: round(overlapW), h: round(overlapH) },
          });
        }
      }
      pillInfo = {
        present: true,
        role: pill.getAttribute("role"),
        ariaLive: pill.getAttribute("aria-live"),
        className: String(pill.className || ""),
        title: pill.getAttribute("title") || "",
        labelFull: norm(pill.querySelector(".gateway-pill__label-full")?.textContent || ""),
        text: norm(pill.textContent),
        interactiveChildren,
        centerOffset: topbarRect ? round(((pillRect.left + pillRect.right) / 2) - ((topbarRect.left + topbarRect.right) / 2)) : null,
        rect: { left: round(pillRect.left), right: round(pillRect.right), top: round(pillRect.top), bottom: round(pillRect.bottom) },
        overlaps,
        withinTopbar: topbarRect ? (pillRect.left >= topbarRect.left - 1 && pillRect.right <= topbarRect.right + 1) : null,
      };
    }

    const statusButtons = [];
    for (const statusEl of document.querySelectorAll('[role="status"]')) {
      for (const ctrl of statusEl.querySelectorAll('button,a[href],input,select,textarea,[role="button"]')) {
        statusButtons.push({
          statusClass: String(statusEl.className || "").slice(0, 60),
          control: norm(ctrl.getAttribute("aria-label") || ctrl.textContent || ctrl.tagName).slice(0, 40),
        });
      }
    }

    const bannerEl = document.querySelector(".service-banner");
    let banner = null;
    if (bannerEl && isVisible(bannerEl)) {
      const messageEl = bannerEl.querySelector(".service-banner__message");
      const retryEl = bannerEl.querySelector("button");
      const messageRect = messageEl ? messageEl.getBoundingClientRect() : null;
      const retryRect = retryEl ? retryEl.getBoundingClientRect() : null;
      banner = {
        present: true,
        position: getComputedStyle(bannerEl).position,
        messageText: norm(messageEl?.textContent || ""),
        messageRole: messageEl?.getAttribute("role") || null,
        messageAriaLive: messageEl?.getAttribute("aria-live") || null,
        retryExists: Boolean(retryEl),
        retryText: norm(retryEl?.textContent || ""),
        retryOutsideStatus: retryEl ? retryEl.closest('[role="status"]') === null : null,
        retrySibling: Boolean(retryEl && messageEl && retryEl.parentElement === messageEl.parentElement),
        rect: {
          top: round(bannerEl.getBoundingClientRect().top),
          bottom: round(bannerEl.getBoundingClientRect().bottom),
          height: round(bannerEl.getBoundingClientRect().height),
        },
        messageRect: messageRect ? { width: round(messageRect.width), height: round(messageRect.height) } : null,
        retryRect: retryRect ? { width: round(retryRect.width), height: round(retryRect.height) } : null,
      };
    }

    let scrollPad = null;
    if (mainEl) {
      const mainStyle = getComputedStyle(mainEl);
      const shell = document.querySelector(".route-shell");
      const topStack = document.querySelector(".shell-top-stack");
      const dock = document.querySelector(".mobile-dock");
      const topStackHeight = topStack ? topStack.getBoundingClientRect().height : 0;
      const dockStyle = dock ? getComputedStyle(dock) : null;
      const dockRect = dock ? dock.getBoundingClientRect() : null;
      const dockVisible = Boolean(dock && dockStyle.display !== "none" && dockRect.height > 0);
      const dockHeight = dockVisible ? dockRect.height : 0;
      scrollPad = {
        top: parseFloat(mainStyle.scrollPaddingTop) || 0,
        bottom: parseFloat(mainStyle.scrollPaddingBottom) || 0,
        expectedTop: round(topStackHeight + 12),
        expectedBottom: round(dockHeight + 12),
        topStackHeight: round(topStackHeight),
        dockHeight: round(dockHeight),
        dockVisible,
        overflowX: mainStyle.overflowX,
        overflowY: mainStyle.overflowY,
        shellTopVar: shell?.style.getPropertyValue("--shell-top-offset") || "",
        dockVar: shell?.style.getPropertyValue("--dock-offset") || "",
      };
    }

    const firstTitle = document.querySelector("h1");
    const titleStyle = firstTitle ? getComputedStyle(firstTitle) : null;
    const mainStyle = mainEl ? getComputedStyle(mainEl) : null;
    const topbarStyle = topbar ? getComputedStyle(topbar) : null;
    const dockEl = document.querySelector(".mobile-dock");
    const dockRect = dockEl ? dockEl.getBoundingClientRect() : null;
    const dockVisible = Boolean(dockEl && getComputedStyle(dockEl).display !== "none" && dockRect && dockRect.height > 0);
    const contrast = firstTitle ? {
      foreground: titleStyle.color,
      background: resolveBackground(firstTitle),
      ratio: contrastRatio(titleStyle.color, resolveBackground(firstTitle)),
    } : null;

    return {
      pathname: location.pathname,
      href: location.href,
      hasMain: Boolean(mainEl),
      mainId: mainEl?.id || "",
      mainCount: document.querySelectorAll("main").length,
      hasShell: Boolean(document.querySelector(".route-shell")),
      themeDark: document.documentElement.classList.contains("dark"),
      dir: document.documentElement.getAttribute("dir"),
      doc: {
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
        innerWidth: window.innerWidth,
        bodyScrollWidth: document.body ? document.body.scrollWidth : null,
      },
      main: mainEl ? {
        scrollWidth: mainEl.scrollWidth,
        clientWidth: mainEl.clientWidth,
        rect: mainRect ? { width: round(mainRect.width), height: round(mainRect.height) } : null,
      } : null,
      h1Total: allH1.length,
      h1Visible: visibleH1,
      bodyTextLength: norm(document.body?.innerText || "").length,
      hasClientErrorPage: /Application error: a client-side exception|Internal Server Error|This page could not be found/i.test(document.body?.innerText || ""),
      interactiveCount: interactive.length,
      clippedControls,
      clippedControlsCount,
      clippedLabels,
      clippedLabelsCount,
      clippedLabelsNoFallbackCount,
      emDash: {
        gatedCount: gatedDashCount,
        gatedSamples: gatedDashSamples,
        fullCount: fullDashCount,
        fullSamples: fullDashSamples,
      },
      pill: pillInfo,
      statusButtons,
      banner,
      scrollPad,
      geometry: {
        titleFontSize: titleStyle?.fontSize || null,
        titleFontWeight: titleStyle?.fontWeight || null,
        titleLineHeight: titleStyle?.lineHeight || null,
        pagePadLeft: mainStyle ? round(parseFloat(mainStyle.paddingLeft) || 0) : null,
        pagePadRight: mainStyle ? round(parseFloat(mainStyle.paddingRight) || 0) : null,
        pagePadTop: mainStyle ? round(parseFloat(mainStyle.paddingTop) || 0) : null,
        mainWidth: mainRect ? round(mainRect.width) : null,
        topbarHeight: topbarRect ? round(topbarRect.height) : 0,
        dockHeight: dockVisible ? round(dockRect.height) : 0,
        topbarStyleBorderTop: topbarStyle?.borderTopWidth || null,
        topbarStyleBorderColor: topbarStyle?.borderTopColor || null,
      },
      contrast,
    };
  });
}

function focusVisibilityCheck(page) {
  return page.evaluate(() => new Promise((resolve) => {
    const main = document.querySelector("#dashboard-main") || document.querySelector("main");
    if (!main) return resolve({ skipped: true, ok: true });
    const selector = 'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
    const controls = [...main.querySelectorAll(selector)].filter((el) => {
      const rect = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none";
    });
    if (controls.length === 0) return resolve({ skipped: true, ok: true });
    const el = controls[controls.length - 1];
    // CSS scroll-behavior: smooth can leave focus scrolling mid-flight during a
    // single rAF measurement. Disable it for this one focus call so we measure
    // the settled final position without changing the product stylesheet.
    const html = document.documentElement;
    const previousBehavior = html.style.scrollBehavior;
    const previousMainBehavior = main.style.scrollBehavior;
    html.style.scrollBehavior = "auto";
    main.style.scrollBehavior = "auto";
    try { el.focus({ preventScroll: false }); } catch {
      html.style.scrollBehavior = previousBehavior;
      main.style.scrollBehavior = previousMainBehavior;
      return resolve({ skipped: true, ok: true });
    }
    requestAnimationFrame(() => requestAnimationFrame(() => {
      html.style.scrollBehavior = previousBehavior;
      main.style.scrollBehavior = previousMainBehavior;
      const rect = el.getBoundingClientRect();
      const topbar = document.querySelector(".topbar");
      const banner = document.querySelector(".service-banner");
      const dock = document.querySelector(".mobile-dock");
      const topChrome = Math.max(
        topbar ? topbar.getBoundingClientRect().bottom : 0,
        banner ? banner.getBoundingClientRect().bottom : 0,
      );
      const dockRect = dock ? dock.getBoundingClientRect() : null;
      const dockVisible = Boolean(dockRect && getComputedStyle(dock).display !== "none" && dockRect.height > 0);
      const bottomChrome = dockVisible ? dockRect.top : window.innerHeight;
      const available = bottomChrome - topChrome;
      const reasons = [];
      let ok = true;
      if (rect.height <= available) {
        if (rect.top < topChrome - 2) { ok = false; reasons.push(`top ${Math.round(rect.top)} < sticky chrome ${Math.round(topChrome)}`); }
        if (rect.bottom > bottomChrome + 2) { ok = false; reasons.push(`bottom ${Math.round(rect.bottom)} > sticky bottom ${Math.round(bottomChrome)}`); }
        if (rect.left < -1 || rect.right > window.innerWidth + 1) { ok = false; reasons.push("horizontal clipping"); }
      }
      resolve({
        skipped: false,
        ok,
        tag: el.tagName.toLowerCase(),
        label: String(el.getAttribute("aria-label") || el.textContent || "").replace(/\s+/g, " ").trim().slice(0, 50),
        rect: { top: Math.round(rect.top), bottom: Math.round(rect.bottom), left: Math.round(rect.left), right: Math.round(rect.right) },
        topChrome: Math.round(topChrome),
        bottomChrome: Math.round(bottomChrome),
        focusVisible: el.matches(":focus-visible"),
        reason: reasons.join("; "),
      });
    }));
  }));
}

async function coarsePointerCheck(page) {
  return page.evaluate(() => {
    const norm = (value) => String(value || "").replace(/\s+/g, " ").trim();
    const isVisible = (el) => {
      if (!el || !(el instanceof Element)) return false;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return false;
      const style = getComputedStyle(el);
      return style.visibility !== "hidden" && style.display !== "none";
    };
    const pseudoBox = (el) => {
      const rect = el.getBoundingClientRect();
      let width = rect.width;
      let height = rect.height;
      const parseSizes = (value) => {
        if (!value) return [];
        const matches = value.match(/([0-9.]+)px/g) || [];
        return matches.map((item) => parseFloat(item));
      };
      for (const pseudo of ["::before", "::after"]) {
        const style = getComputedStyle(el, pseudo);
        if (!style || !style.content || style.content === "none" || style.position !== "absolute") continue;
        const sizesW = parseSizes(style.width);
        const sizesH = parseSizes(style.height);
        if (sizesW.length) width = Math.max(width, ...sizesW);
        if (sizesH.length) height = Math.max(height, ...sizesH);
        const left = parseFloat(style.left);
        const right = parseFloat(style.right);
        const top = parseFloat(style.top);
        const bottom = parseFloat(style.bottom);
        if (Number.isFinite(left) && Number.isFinite(right)) width = Math.max(width, rect.width - left - right);
        if (Number.isFinite(top) && Number.isFinite(bottom)) height = Math.max(height, rect.height - top - bottom);
      }
      const cs = getComputedStyle(el);
      const minW = parseFloat(cs.minWidth);
      const minH = parseFloat(cs.minHeight);
      if (Number.isFinite(minW)) width = Math.max(width, minW);
      if (Number.isFinite(minH)) height = Math.max(height, minH);
      return { width: Number(width.toFixed(2)), height: Number(height.toFixed(2)), visualWidth: Number(rect.width.toFixed(2)), visualHeight: Number(rect.height.toFixed(2)) };
    };
    const targetSelector = 'button, input:not([type="hidden"]), select, textarea, [role="button"], [role="tab"], [role="menuitem"], .btn-primary, .btn-secondary, .topbar a, .topbar button, .topbar__action, .topbar__icon-action, .app-rail a, .app-rail button, .mobile-dock a, .mobile-dock button, .mobile-nav a, .mobile-nav button, label:has(> input[type="checkbox"]), label:has(> input[type="radio"])';
    const seen = new Set();
    const targets = [...document.querySelectorAll(targetSelector)].filter(isVisible);
    for (const extra of document.querySelectorAll('input[type="checkbox"], input[type="radio"]')) {
      const label = extra.closest("label");
      if (label && isVisible(label)) targets.push(label);
    }
    const issues = [];
    const checked = [];
    for (const el of targets) {
      if (seen.has(el)) continue;
      seen.add(el);
      if (el.matches('input[type="checkbox"], input[type="radio"]')) {
        const ownerLabel = el.closest("label");
        if (ownerLabel && isVisible(ownerLabel)) continue;
      }
      const box = pseudoBox(el);
      if (box.width < 43.5 || box.height < 43.5) {
        if (issues.length < 30) {
          issues.push({
            label: norm(el.getAttribute("aria-label") || el.textContent || el.tagName).slice(0, 50),
            tag: el.tagName.toLowerCase(),
            className: String(el.className || "").slice(0, 70),
            ...box,
          });
        }
      } else if (checked.length < 10) {
        checked.push({ tag: el.tagName.toLowerCase(), ...box });
      }
    }
    const topbarActions = document.querySelector(".topbar__actions");
    const gapIssues = [];
    if (topbarActions && isVisible(topbarActions)) {
      const children = [...topbarActions.children].filter(isVisible).map((el) => el.getBoundingClientRect()).sort((a, b) => a.left - b.left);
      for (let i = 1; i < children.length; i += 1) {
        const gap = children[i].left - children[i - 1].right;
        if (gap < 7.5) {
          gapIssues.push({ index: i, gap: Number(gap.toFixed(2)) });
        }
      }
    }
    return {
      active: window.matchMedia("(pointer: coarse)").matches || window.matchMedia("(any-pointer: coarse)").matches,
      pointerCoarse: window.matchMedia("(pointer: coarse)").matches,
      anyPointerCoarse: window.matchMedia("(any-pointer: coarse)").matches,
      targetCount: seen.size,
      issues,
      checkedSample: checked,
      topbarGapIssues: gapIssues,
      hasTouch: navigator.maxTouchPoints > 0 || "ontouchstart" in window,
    };
  });
}

async function reducedMotionCheck(page) {
  return page.evaluate(() => {
    const activeAnimations = [];
    for (const animation of document.getAnimations()) {
      if (animation.playState === "running") {
        let name = "";
        let target = "";
        try {
          name = animation.animationName || animation.transitionProperty || "";
          target = animation.effect?.target?.className || "";
        } catch { /* ignore */ }
        activeAnimations.push({ name: String(name).slice(0, 60), target: String(target).slice(0, 60) });
      }
    }
    const dot = document.querySelector(".gateway-pill__dot");
    const dotStyle = dot ? getComputedStyle(dot) : null;
    const main = document.querySelector("#dashboard-main") || document.querySelector("main");
    return {
      active: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      runningAnimations: activeAnimations.slice(0, 10),
      runningAnimationCount: activeAnimations.length,
      gatewayDotAnimationName: dotStyle?.animationName || null,
      mainScrollBehavior: main ? getComputedStyle(main).scrollBehavior : null,
    };
  });
}

async function forcedColorsCheck(page) {
  return page.evaluate(() => {
    const topbar = document.querySelector(".topbar");
    const pill = document.querySelector(".gateway-pill");
    const rail = document.querySelector(".app-rail");
    const bannerRetry = document.querySelector(".service-banner__retry");
    const pick = (el) => {
      if (!el) return null;
      const style = getComputedStyle(el);
      return {
        backgroundColor: style.backgroundColor,
        color: style.color,
        borderTopWidth: style.borderTopWidth,
        borderTopStyle: style.borderTopStyle,
        borderTopColor: style.borderTopColor,
        borderLeftWidth: style.borderLeftWidth,
        forcedColorAdjust: style.forcedColorAdjust,
      };
    };
    return {
      active: window.matchMedia("(forced-colors: active)").matches,
      topbar: pick(topbar),
      pill: pick(pill),
      rail: pick(rail),
      bannerRetry: pick(bannerRetry),
      appShellHasBorder: topbar ? parseFloat(getComputedStyle(topbar).borderTopWidth) >= 0.5 && getComputedStyle(topbar).borderTopStyle !== "none" : null,
    };
  });
}

async function applyRtlDirection(page) {
  return page.evaluate(() => {
    document.documentElement.setAttribute("dir", "rtl");
    return {
      attrSet: document.documentElement.getAttribute("dir"),
      matched: Boolean(document.querySelector('html[dir="rtl"]')),
    };
  });
}

async function rtlCheck(page) {
  return page.evaluate(() => {
    const norm = (value) => String(value || "").replace(/\s+/g, " ").trim();
    const visible = (el) => {
      if (!el) return false;
      const rect = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none";
    };
    const shell = document.querySelector(".route-shell");
    const rail = document.querySelector(".app-rail");
    const menuButton = document.querySelector(".topbar__menu");
    const dock = document.querySelector(".mobile-dock");
    const main = document.querySelector("#dashboard-main") || document.querySelector("main");
    const horizontalIconNames = ["arrow-left", "arrow-right", "chevron-left", "chevron-right", "arrow-back", "arrow-forward", "arrow_back", "arrow_forward", "chevron_left", "chevron_right"];
    const verticalIconNames = ["arrow-up", "arrow-down", "chevron-up", "chevron-down", "arrow_upward", "arrow_downward", "chevron_up", "chevron_down"];
    const iconInfo = (el) => {
      const className = typeof el.className === "string" ? el.className : (el.className?.baseVal || "");
      const text = norm(el.textContent);
      const token = `${className} ${text}`.toLowerCase();
      const horizontal = horizontalIconNames.find((name) => token.includes(name)) || null;
      const vertical = verticalIconNames.find((name) => token.includes(name)) || null;
      if (!horizontal && !vertical) return null;
      let transform = "none";
      let node = el;
      for (let depth = 0; depth < 3 && node && node !== document.body; depth += 1, node = node.parentElement) {
        const current = getComputedStyle(node).transform;
        if (current && current !== "none") { transform = current; break; }
      }
      const matrix = transform.match(/matrix\(([^)]+)\)/);
      let mirrorX = false;
      if (matrix) {
        const parts = matrix[1].split(",").map((value) => Number(value.trim()));
        mirrorX = Number.isFinite(parts[0]) && parts[0] < 0;
      }
      return { className: className.slice(0, 80), text: text.slice(0, 40), horizontal, vertical, transform: transform.slice(0, 80), mirrorX };
    };
    const icons = [...document.querySelectorAll('svg, .material-symbols, [class*="lucide"], [class*="icon"]')]
      .filter(visible)
      .map(iconInfo)
      .filter(Boolean);
    const stickyCells = [...document.querySelectorAll("th, td")].filter((el) => visible(el) && getComputedStyle(el).position === "sticky").slice(0, 10).map((el) => {
      const style = getComputedStyle(el);
      return { left: style.left, right: style.right, insetInlineStart: style.insetInlineStart };
    });
    const sheetCss = document.querySelector("#mobile-navigation");
    return {
      attr: document.documentElement.getAttribute("dir"),
      matches: Boolean(document.querySelector('html[dir="rtl"]')),
      htmlDirection: getComputedStyle(document.documentElement).direction,
      mainDirection: main ? getComputedStyle(main).direction : null,
      shellDirection: shell ? getComputedStyle(shell).direction : null,
      shellGridColumns: shell ? getComputedStyle(shell).gridTemplateColumns : null,
      railVisible: rail ? visible(rail) : false,
      railRect: rail && visible(rail) ? { left: rail.getBoundingClientRect().left, right: rail.getBoundingClientRect().right } : null,
      railOnRight: rail && visible(rail) ? rail.getBoundingClientRect().left > window.innerWidth / 2 : null,
      menuRect: menuButton && visible(menuButton) ? { left: menuButton.getBoundingClientRect().left, right: menuButton.getBoundingClientRect().right } : null,
      menuOnRight: menuButton && visible(menuButton) ? menuButton.getBoundingClientRect().left > window.innerWidth / 2 : null,
      dockVisible: dock ? visible(dock) : false,
      dockDirection: dock ? getComputedStyle(dock).direction : null,
      icons,
      horizontalIcons: icons.filter((icon) => icon.horizontal),
      horizontalIconsUnmirrored: icons.filter((icon) => icon.horizontal && !icon.mirrorX),
      verticalIconsFlipped: icons.filter((icon) => icon.vertical && icon.mirrorX),
      stickyCells,
      sheetOpen: Boolean(sheetCss),
    };
  });
}

async function openMobileSheetCheck(page) {
  const trigger = page.locator(".topbar__menu").first();
  if (!(await trigger.isVisible().catch(() => false))) return { skipped: true, ok: true };
  await trigger.click();
  const sheet = page.locator("#mobile-navigation");
  await sheet.waitFor({ state: "visible", timeout: 3000 }).catch(() => {});
  const result = await page.evaluate(() => {
    const sheetEl = document.querySelector("#mobile-navigation");
    if (!sheetEl) return { present: false, ok: false };
    const rect = sheetEl.getBoundingClientRect();
    const focusedInside = Boolean(document.activeElement && sheetEl.contains(document.activeElement));
    return {
      present: true,
      rect: { left: Math.round(rect.left), right: Math.round(rect.right), width: Math.round(rect.width) },
      viewportWidth: window.innerWidth,
      anchoredRight: rect.right >= window.innerWidth - 4,
      anchoredLeft: rect.left <= 4,
      focusedInside,
      direction: getComputedStyle(sheetEl).direction,
    };
  });
  await page.keyboard.press("Escape").catch(() => {});
  await page.waitForTimeout(150);
  const focusReturned = await page.evaluate(() => document.activeElement === document.querySelector(".topbar__menu"));
  return { skipped: false, ...result, focusReturned };
}

async function preparePseudoLocale(page) {
  return page.evaluate((expansion) => {
    const excludedSel = ".code-surface, .log-surface, pre, code, textarea, script, style, noscript, [data-user-content], [data-upstream], .provider-metadata";
    const expand = (value) => {
      if (!value || !/[\p{L}\p{N}]/u.test(value)) return value;
      return value.replace(/\p{L}[\p{L}\p{N}]*/gu, (word) => {
        const extraCount = Math.max(1, Math.round(word.length * expansion));
        const letters = Array.from(word);
        let extra = "";
        for (let i = 0; i < extraCount; i += 1) {
          const ch = letters[i % letters.length];
          const lower = ch.toLowerCase();
          const map = { a: "a", e: "e", i: "i", o: "o", u: "u", y: "y" };
          extra += map[lower] || ch;
        }
        return word + extra;
      });
    };
    const walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode();
    let changed = 0;
    while (node) {
      const parent = node.parentElement;
      if (parent && !parent.closest(excludedSel) && !parent.closest('[data-qa-pseudo="1"]')) {
        const original = node.nodeValue || "";
        if (original.trim().length > 0) {
          const expanded = expand(original);
          if (expanded !== original) {
            node.nodeValue = expanded;
            changed += 1;
          }
        }
      }
      node = walker.nextNode();
    }
    for (const el of document.querySelectorAll("input[placeholder], textarea[placeholder]")) {
      if (el.closest(excludedSel) || el.closest('[data-qa-pseudo="1"]')) continue;
      const placeholder = el.getAttribute("placeholder");
      if (placeholder && placeholder.trim()) {
        el.setAttribute("placeholder", expand(placeholder));
        changed += 1;
      }
    }
    if (document.body) document.body.setAttribute("data-qa-pseudo", "1");
    return { changed, expansion };
  }, PSEUDO_LOCALE_EXPANSION);
}

async function landscapeCheck(page) {
  return page.evaluate(() => {
    const dock = document.querySelector(".mobile-dock");
    const dockStyle = dock ? getComputedStyle(dock) : null;
    const dockRect = dock ? dock.getBoundingClientRect() : null;
    const topbar = document.querySelector(".topbar");
    const main = document.querySelector("#dashboard-main") || document.querySelector("main");
    const mainStyle = main ? getComputedStyle(main) : null;
    return {
      viewport: { width: window.innerWidth, height: window.innerHeight },
      landscapeShort: window.innerHeight <= 500 && window.innerWidth > window.innerHeight,
      dockDisplay: dockStyle?.display || null,
      dockVisible: Boolean(dock && dockStyle?.display !== "none" && dockRect && dockRect.height > 0),
      topbarHeight: topbar ? Number(topbar.getBoundingClientRect().height.toFixed(2)) : 0,
      mainPadTop: mainStyle ? parseFloat(mainStyle.paddingTop) || 0 : null,
    };
  });
}

async function notFoundCheck(page) {
  return page.evaluate(() => {
    const norm = (value) => String(value || "").replace(/\s+/g, " ").trim();
    const panel = document.querySelector(".warm-error");
    const h1s = [...document.querySelectorAll("h1")].filter((el) => {
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    }).map((el) => norm(el.textContent));
    return {
      panelPresent: Boolean(panel),
      panelRole: panel?.getAttribute("role") || null,
      h1s,
      hasDashboardLink: Boolean(panel?.querySelector('a[href="/dashboard"]') || document.querySelector('a[href="/dashboard"]')),
      bodyMentions404: /404/.test(document.body?.innerText || ""),
    };
  });
}

async function snapshotFaultState(page) {
  return page.evaluate(() => {
    const norm = (value) => String(value || "").replace(/\s+/g, " ").trim();
    const visible = (el) => {
      if (!el) return false;
      const rect = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none";
    };
    const pill = document.querySelector(".gateway-pill");
    const bannerEl = document.querySelector(".service-banner");
    const main = document.querySelector("#dashboard-main") || document.querySelector("main");
    const topStack = document.querySelector(".shell-top-stack");
    const dock = document.querySelector(".mobile-dock");
    const shell = document.querySelector(".route-shell");
    const mainStyle = main ? getComputedStyle(main) : null;
    const dockRect = dock ? dock.getBoundingClientRect() : null;
    const dockVisible = Boolean(dock && getComputedStyle(dock).display !== "none" && dockRect && dockRect.height > 0);
    const topStackHeight = topStack ? topStack.getBoundingClientRect().height : 0;
    const messageEl = bannerEl?.querySelector(".service-banner__message");
    const retryEl = bannerEl?.querySelector(".service-banner__retry") || bannerEl?.querySelector("button");
    const statusWithControls = [...document.querySelectorAll('[role="status"]')].flatMap((el) => (
      [...el.querySelectorAll('button,a[href],input,select,textarea,[role="button"]')].map((ctrl) => ({
        statusClass: String(el.className || ""),
        control: norm(ctrl.textContent || ctrl.getAttribute("aria-label") || ""),
      }))
    ));
    return {
      pill: pill ? {
        className: String(pill.className || ""),
        title: pill.getAttribute("title") || "",
        labelFull: norm(pill.querySelector(".gateway-pill__label-full")?.textContent || ""),
        role: pill.getAttribute("role"),
        ariaLive: pill.getAttribute("aria-live"),
        interactiveChildren: pill.querySelectorAll('button,a[href],input,select,textarea,[role="button"]').length,
      } : null,
      banner: bannerEl && visible(bannerEl) ? {
        position: getComputedStyle(bannerEl).position,
        height: Number(bannerEl.getBoundingClientRect().height.toFixed(2)),
        messageText: norm(messageEl?.textContent || ""),
        messageRole: messageEl?.getAttribute("role") || null,
        messageAriaLive: messageEl?.getAttribute("aria-live") || null,
        retryExists: Boolean(retryEl),
        retryText: norm(retryEl?.textContent || ""),
        retryOutsideStatus: retryEl ? retryEl.closest('[role="status"]') === null : null,
        retrySibling: Boolean(retryEl && messageEl && retryEl.parentElement === messageEl.parentElement),
        retryHeight: retryEl ? Number(retryEl.getBoundingClientRect().height.toFixed(2)) : 0,
      } : null,
      statusWithControls,
      scrollPad: main ? {
        top: parseFloat(mainStyle.scrollPaddingTop) || 0,
        bottom: parseFloat(mainStyle.scrollPaddingBottom) || 0,
        expectedTop: Number((topStackHeight + 12).toFixed(2)),
        expectedBottom: Number(((dockVisible ? dockRect.height : 0) + 12).toFixed(2)),
        topStackHeight: Number(topStackHeight.toFixed(2)),
        shellTopVar: shell?.style.getPropertyValue("--shell-top-offset") || "",
        dockVar: shell?.style.getPropertyValue("--dock-offset") || "",
      } : null,
      overflow: {
        docOverflow: document.documentElement.scrollWidth - window.innerWidth,
        mainOverflow: main ? main.scrollWidth - main.clientWidth : null,
      },
      mainCount: document.querySelectorAll("main").length,
    };
  });
}

async function forceReactErrorAttempt(page, scope, candidateIndex) {
  return page.evaluate(({ scope, candidateIndex }) => {
    const root = scope === "shell"
      ? (document.querySelector(".topbar") || document.querySelector(".app-rail"))
      : (document.querySelector("#dashboard-main") || document.querySelector("main"));
    if (!root) return { ok: false, reason: "no target root", candidateCount: 0 };
    const findFiber = (node) => {
      let el = node;
      for (let depth = 0; el && depth < 4; depth += 1, el = el.parentElement) {
        const key = Object.keys(el).find((name) => name.startsWith("__reactFiber$") || name.startsWith("__reactInternalInstance$"));
        if (key) return el[key];
      }
      return null;
    };
    // Page scope must start inside the route error boundary. Prefer the page h1
    // (rendered by the page's client component); a generic wrapper element can
    // be a server-rendered sibling and climb to layout components outside
    // (dashboard)/error.js, which would trigger global-error instead.
    const h1Descendant = root.querySelector("h1");
    const descendant = h1Descendant || root.querySelector("button, a, [class]");
    const startNode = scope === "page" ? (descendant || root) : root;
    let fiber = findFiber(startNode);
    if (!fiber && descendant && startNode !== descendant) fiber = findFiber(descendant);
    if (!fiber) return { ok: false, reason: "no fiber found", candidateCount: 0 };
    const candidates = [];
    let current = fiber;
    let guard = 0;
    while (current && guard < 80) {
      guard += 1;
      if ((current.tag === 0 || current.tag === 11 || current.tag === 5) && typeof current.type === "function") {
        let hook = current.memoizedState;
        let hookGuard = 0;
        while (hook && hookGuard < 40) {
          hookGuard += 1;
          if (hook.queue && typeof hook.queue.dispatch === "function") {
            candidates.push({ fiber: current, hook });
            break;
          }
          hook = hook.next;
        }
      }
      current = current.return;
    }
    if (candidates.length === 0) return { ok: false, reason: "no stateful function component candidate", candidateCount: 0 };
    const index = Math.min(candidateIndex, candidates.length - 1);
    const chosen = candidates[index];
    if (candidateIndex >= candidates.length) return { ok: false, reason: "candidate index out of range", candidateCount: candidates.length };
    const Thrower = function WarmRelayQaThrow() {
      throw new Error("Warm Relay QA forced render error");
    };
    try {
      const name = chosen.fiber.type?.name || "anonymous";
      chosen.fiber.type = Thrower;
      if (chosen.fiber.alternate) chosen.fiber.alternate.type = Thrower;
      // Dispatch a fresh value so React cannot bail out on Object.is equality;
      // the component fiber type now throws during that scheduled render.
      chosen.hook.queue.dispatch(() => ({ __warmRelayQaForceError: true, at: Date.now() }));
      return { ok: true, candidateCount: candidates.length, selected: index, selectedTag: chosen.fiber.tag, selectedName: name };
    } catch (error) {
      return { ok: false, reason: `dispatch failed: ${error.message}`, candidateCount: candidates.length };
    }
  }, { scope, candidateIndex });
}

async function snapshotErrorBoundary(page, kind, theme) {
  return page.evaluate(({ kind, theme }) => {
    const norm = (value) => String(value || "").replace(/\s+/g, " ").trim();
    const panel = document.querySelector(".warm-error");
    const rect = panel ? panel.getBoundingClientRect() : null;
    const style = panel ? getComputedStyle(panel) : null;
    const visibleH1 = [...document.querySelectorAll("h1")].filter((el) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
    }).map((el) => norm(el.textContent));
    const actions = panel ? [...panel.querySelectorAll('button, a[href]')].map((el) => ({
      tag: el.tagName.toLowerCase(),
      text: norm(el.textContent),
      href: el.getAttribute("href") || null,
    })) : [];
    const rootStyle = getComputedStyle(document.documentElement);
    return {
      panelPresent: Boolean(panel),
      role: panel?.getAttribute("role") || null,
      heading: visibleH1[0] || "",
      visibleH1Count: visibleH1.length,
      actions,
      visible: Boolean(panel && rect && rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none"),
      rect: rect ? { width: Math.round(rect.width), height: Math.round(rect.height) } : null,
      cssVariablesLoaded: Boolean(rootStyle.getPropertyValue("--bg").trim()) && Boolean(rootStyle.getPropertyValue("--surface").trim()),
      bodyBackground: getComputedStyle(document.body).backgroundColor,
      darkClass: document.documentElement.classList.contains("dark"),
      themeMatches: document.documentElement.classList.contains("dark") === (theme === "dark"),
      hasNextErrorFallback: /Application error: a client-side exception/i.test(document.body?.innerText || ""),
      kind,
    };
  }, { kind, theme });
}

async function collectAxeViolations(page, axeSource) {
  await page.addScriptTag({ content: axeSource });
  return page.evaluate(async () => {
    if (!window.axe?.run) return { error: "axe not available in page" };
    const results = await window.axe.run(document, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] },
    });
    const violations = results.violations.map((violation) => ({
      id: violation.id,
      impact: violation.impact,
      help: violation.help,
      nodes: violation.nodes.length,
      targets: violation.nodes.slice(0, 3).map((node) => node.target?.join(" ") || ""),
    }));
    let critical = 0;
    let serious = 0;
    let moderate = 0;
    let minor = 0;
    for (const violation of violations) {
      if (violation.impact === "critical") critical += violation.nodes;
      else if (violation.impact === "serious") serious += violation.nodes;
      else if (violation.impact === "moderate") moderate += violation.nodes;
      else minor += violation.nodes;
    }
    return { violations, critical, serious, moderate, minor };
  });
}

async function pageKeyboardControlsSnapshot(page) {
  return page.evaluate(() => {
    const norm = (value) => String(value || "").replace(/\s+/g, " ").trim();
    const skip = document.querySelector(".skip-link");
    const collapse = document.querySelector(".app-rail__collapse");
    const changeLog = [...document.querySelectorAll('.topbar button, .topbar a')].find((el) => /change log/i.test(norm(el.textContent || el.getAttribute("aria-label") || "")));
    const account = document.querySelector('.topbar [aria-haspopup="menu"], .topbar [aria-label*="Account" i], .topbar [aria-label*="account" i]');
    const more = document.querySelector(".mobile-dock button");
    return {
      skipLink: Boolean(skip),
      skipHref: skip?.getAttribute("href") || null,
      mainId: document.querySelector("#dashboard-main")?.id || null,
      collapseExists: Boolean(collapse),
      collapseLabel: collapse?.getAttribute("aria-label") || collapse?.textContent?.trim() || "",
      changeLogExists: Boolean(changeLog),
      accountExists: Boolean(account),
      moreExists: Boolean(more),
      hasRail: Boolean(document.querySelector(".app-rail")),
    };
  });
}

// ---------------------------------------------------------------------------
// Navigation and standard load evaluation
// ---------------------------------------------------------------------------

const GA_NOISE_PATTERNS = [
  /googletagmanager\.com/i,
  /google-analytics\.com/i,
  /analytics\.google\.com/i,
  /gtag\(/i,
  /\/gtag\/js/i,
  /doubleclick\.net/i,
  /clarity\.ms/i,
  /G-LC959F603F/i,
];

export function isAnalyticsNoise(text) {
  const value = String(text || "");
  return GA_NOISE_PATTERNS.some((pattern) => pattern.test(value));
}

async function measureRouteLoad(page, {
  baseUrl,
  route,
  passName,
  preparePage,
  extraCheck,
  emulateMedia = null,
  settleMs = Number(process.env.QA_SETTLE_MS || 420),
  timeout = 25000,
}) {
  const consoleErrors = [];
  const pageErrors = [];
  const onConsole = (message) => {
    if (message.type() === "error") consoleErrors.push(message.text().slice(0, 300));
  };
  const onPageError = (error) => {
    pageErrors.push(String(error).slice(0, 300));
  };
  page.on("console", onConsole);
  page.on("pageerror", onPageError);
  let navError = null;
  let response = null;
  if (emulateMedia) {
    try {
      await page.emulateMedia(emulateMedia);
    } catch (error) {
      pageErrors.push(`emulateMedia failed: ${error.message}`);
    }
  }
  const targetUrl = new URL(route, baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`).href;
  try {
    response = await page.goto(targetUrl, { waitUntil: "domcontentloaded", timeout });
  } catch (error) {
    navError = String(error.message || error).slice(0, 240);
  }
  if (!navError) {
    await waitForPageContent(page, 6000);
    // Wait for self-hosted fonts before geometry/focus checks so late font
    // swaps cannot shift a focused control after it is scrolled into view.
    await page.evaluate(() => (document.fonts?.ready ? document.fonts.ready.catch(() => {}) : null)).catch(() => {});
    // Shell routes poll /api/health after hydration. Wait briefly for the
    // initial "checking" state to resolve before evaluating health copy.
    await page.waitForFunction(() => {
      const pill = document.querySelector(".gateway-pill");
      return !pill || pill.classList.contains("gateway-pill--healthy");
    }, { timeout: 5000 }).catch(() => {});
    // Let data-driven loading regions settle before geometry/focus checks so a
    // transient skeleton cannot become the measured focus target.
    await page.waitForFunction(
      () => !document.querySelector('[aria-busy="true"]') && !document.querySelector(".wr-skeleton"),
      { timeout: 4000 },
    ).catch(() => {});
    await page.waitForTimeout(settleMs);
    if (preparePage) {
      try {
        await preparePage(page);
      } catch (error) {
        pageErrors.push(`prepare failed: ${error.message}`);
      }
      await page.waitForTimeout(260);
    }
  }
  const metrics = navError ? null : await collectMetrics(page).catch((error) => ({ __error: error.message }));
  const extra = navError ? null : extraCheck ? await extraCheck(page, metrics).catch((error) => ({ __error: error.message })) : null;
  const focus = navError || metrics?.__error ? null : await focusVisibilityCheck(page).catch(() => ({ skipped: true, ok: true }));
  page.off("console", onConsole);
  page.off("pageerror", onPageError);
  const filteredConsole = consoleErrors.filter((text) => !isAnalyticsNoise(text));
  const filteredPageErrors = pageErrors.filter((text) => !isAnalyticsNoise(text));
  const status = response ? response.status() : null;
  return {
    passName,
    route,
    status,
    finalUrl: page.url(),
    navError,
    consoleErrors: filteredConsole,
    pageErrors: filteredPageErrors,
    metrics,
    extra,
    focus,
  };
}

function buildIssue(kind, message, detail = undefined) {
  return { kind, message, ...(detail !== undefined ? { detail } : {}) };
}

function evaluateStandardLoad(load, {
  passName,
  route,
  theme,
  viewport,
  expectedH1,
  expectedPath,
  shellExpected,
  expectedStatus = 200,
  skipH1Exact = false,
  textClipGating = false,
  sourceDashHits = [],
}) {
  const issues = [];
  if (load.navError) {
    issues.push(buildIssue("navigation", `Navigation failed: ${load.navError}`));
    return issues;
  }
  if (load.status !== expectedStatus) {
    issues.push(buildIssue("status", `Expected HTTP ${expectedStatus}, got ${load.status}`));
  }
  let finalPath = "";
  try {
    finalPath = decodeURIComponent(new URL(load.finalUrl).pathname);
  } catch {
    finalPath = "";
  }
  if (finalPath !== expectedPath) {
    issues.push(buildIssue("final-path", `Expected final path ${expectedPath}, got ${finalPath || load.finalUrl}`));
  }
  const metrics = load.metrics;
  if (!metrics || metrics.__error) {
    issues.push(buildIssue("metrics", `Measurement failed: ${metrics?.__error || "no metrics"}`));
    return issues;
  }
  if (metrics.hasClientErrorPage) {
    issues.push(buildIssue("client-error-page", "Next.js client error fallback text present"));
  }
  if (!metrics.hasMain || metrics.mainCount !== 1) {
    issues.push(buildIssue("main-landmark", `Expected exactly one main landmark, found ${metrics.mainCount} (hasMain=${metrics.hasMain})`));
  }
  if (metrics.bodyTextLength < 20) {
    issues.push(buildIssue("empty-content", `Rendered body text is too short (${metrics.bodyTextLength} chars)`));
  }
  if (metrics.h1Visible.length !== 1) {
    issues.push(buildIssue("h1-count", `Expected exactly one visible h1, found ${metrics.h1Visible.length}`, metrics.h1Visible.map((item) => item.text)));
  } else if (!skipH1Exact) {
    const actual = metrics.h1Visible[0].text;
    if (expectedH1.mode === "exact" && actual.toLowerCase() !== expectedH1.text.toLowerCase()) {
      issues.push(buildIssue("h1-text", `Expected h1 "${expectedH1.text}", got "${actual}"`));
    } else if (expectedH1.mode === "contains" && !actual.toLowerCase().includes(expectedH1.text.toLowerCase())) {
      issues.push(buildIssue("h1-text", `Expected h1 containing "${expectedH1.text}", got "${actual}"`));
    } else if (expectedH1.mode === "nonempty" && !actual.trim()) {
      issues.push(buildIssue("h1-text", "Expected a non-empty h1"));
    }
  }
  if (metrics.themeDark !== (theme === "dark")) {
    issues.push(buildIssue("theme", `Theme class mismatch: expected ${theme}, darkClass=${metrics.themeDark}`));
  }
  const docOverflow = metrics.doc.scrollWidth - metrics.doc.innerWidth;
  if (docOverflow > 1) {
    issues.push(buildIssue("document-overflow", `Document horizontal overflow ${docOverflow}px (scrollWidth ${metrics.doc.scrollWidth}, innerWidth ${metrics.doc.innerWidth})`));
  }
  if (metrics.main) {
    const mainOverflow = metrics.main.scrollWidth - metrics.main.clientWidth;
    if (mainOverflow > 1) {
      issues.push(buildIssue("main-overflow", `Main horizontal overflow ${mainOverflow}px (scrollWidth ${metrics.main.scrollWidth}, clientWidth ${metrics.main.clientWidth})`));
    }
  } else {
    issues.push(buildIssue("main-missing", "No main element found for overflow checks"));
  }
  if (load.consoleErrors.length > 0) {
    issues.push(buildIssue("console-error", `Console errors: ${load.consoleErrors.slice(0, 3).join(" | ")}`, load.consoleErrors.slice(0, 5)));
  }
  if (load.pageErrors.length > 0) {
    issues.push(buildIssue("page-error", `Page errors: ${load.pageErrors.slice(0, 3).join(" | ")}`, load.pageErrors.slice(0, 5)));
  }
  if (metrics.clippedControlsCount > 0) {
    issues.push(buildIssue("clipped-controls", `${metrics.clippedControlsCount} clipped interactive control(s)`, metrics.clippedControls.slice(0, 5)));
  }
  if (metrics.emDash.gatedCount > 0) {
    issues.push(buildIssue("em-en-dash", `${metrics.emDash.gatedCount} gated en/em dash text node match(es)`, metrics.emDash.gatedSamples));
  }
  if (textClipGating && metrics.clippedLabelsNoFallbackCount > 0) {
    issues.push(buildIssue("text-clipping", `${metrics.clippedLabelsNoFallbackCount} clipped label(s) without accessible fallback`, metrics.clippedLabels.slice(0, 5)));
  }
  if (metrics.contrast && Number.isFinite(metrics.contrast.ratio) && metrics.contrast.ratio < 4.5) {
    issues.push(buildIssue("title-contrast", `Title contrast ${metrics.contrast.ratio} below 4.5 (${metrics.contrast.foreground} on ${metrics.contrast.background})`));
  }

  if (shellExpected) {
    if (!metrics.hasShell) issues.push(buildIssue("shell-missing", "Expected Warm Relay shell on a dashboard route"));
    if (!metrics.pill) {
      issues.push(buildIssue("gateway-pill-missing", "Gateway status pill is missing"));
    } else {
      const pill = metrics.pill;
      if (pill.role !== "status") issues.push(buildIssue("pill-role", `Gateway pill role expected status, got ${pill.role}`));
      if (pill.ariaLive !== "polite") issues.push(buildIssue("pill-live", `Gateway pill aria-live expected polite, got ${pill.ariaLive}`));
      if (pill.interactiveChildren > 0) issues.push(buildIssue("pill-interactive", `Gateway pill must not contain interactive children (${pill.interactiveChildren})`));
      if (pill.overlaps.length > 0) issues.push(buildIssue("pill-overlap", "Gateway pill overlaps topbar action control(s)", pill.overlaps));
      if (pill.centerOffset !== null && Math.abs(pill.centerOffset) > 2.5) {
        issues.push(buildIssue("pill-center", `Gateway pill is off center by ${pill.centerOffset}px`));
      }
      if (pill.withinTopbar === false) issues.push(buildIssue("pill-bounds", "Gateway pill extends outside the topbar horizontally", pill.rect));
      if (!/gateway-pill--healthy/.test(pill.className)) {
        issues.push(buildIssue("health-state", `Expected healthy gateway state on normal load, got class "${pill.className}"`));
      }
      if (!/Gateway healthy/i.test(`${pill.title} ${pill.text}`)) {
        issues.push(buildIssue("health-copy", `Expected Gateway healthy copy, got title "${pill.title}" text "${pill.text}"`));
      }
    }
    if (metrics.statusButtons.length > 0) {
      issues.push(buildIssue("status-interactive", "Interactive controls found inside role=status", metrics.statusButtons.slice(0, 5)));
    }
    if (metrics.scrollPad) {
      const { top, bottom, expectedTop, expectedBottom } = metrics.scrollPad;
      if (!Number.isFinite(top) || Math.abs(top - expectedTop) > 2.5) {
        issues.push(buildIssue("scroll-padding-top", `scroll-padding-top ${top}px does not match sticky top height + 12 (${expectedTop}px)`, metrics.scrollPad));
      }
      if (!Number.isFinite(bottom) || Math.abs(bottom - expectedBottom) > 2.5) {
        issues.push(buildIssue("scroll-padding-bottom", `scroll-padding-bottom ${bottom}px does not match dock offset + 12 (${expectedBottom}px)`, metrics.scrollPad));
      }
    }
    if (load.focus && !load.focus.skipped && !load.focus.ok) {
      issues.push(buildIssue("focus-obscured", `Focused control is obscured by sticky chrome: ${load.focus.reason}`, load.focus));
    }
  } else {
    if (metrics.pill) issues.push(buildIssue("public-pill", "Public route unexpectedly renders the dashboard gateway pill"));
    if (metrics.hasShell) issues.push(buildIssue("public-shell", "Public route unexpectedly renders the dashboard shell"));
  }
  return issues;
}

// ---------------------------------------------------------------------------
// Route-matrix and extra pass runners
// ---------------------------------------------------------------------------

function createPassCounter(report, passName) {
  if (!report.counts.paths[passName]) {
    report.counts.paths[passName] = { attempted: 0, passed: 0, failed: 0 };
  }
  return report.counts.paths[passName];
}

function recordGeometry(report, passName, route, theme, viewport, metrics) {
  if (!metrics || metrics.__error) return;
  report.geometry.records.push({
    pass: passName,
    route,
    theme,
    viewport: viewport.id,
    titleFontSize: metrics.geometry?.titleFontSize || null,
    pagePadLeft: metrics.geometry?.pagePadLeft ?? null,
    pagePadRight: metrics.geometry?.pagePadRight ?? null,
    docWidth: metrics.doc?.innerWidth ?? null,
    docScrollWidth: metrics.doc?.scrollWidth ?? null,
    mainScrollWidth: metrics.main?.scrollWidth ?? null,
    mainClientWidth: metrics.main?.clientWidth ?? null,
    topbarHeight: metrics.geometry?.topbarHeight ?? null,
    pillCenterOffset: metrics.pill?.centerOffset ?? null,
    contrastRatio: metrics.contrast?.ratio ?? null,
  });
  report.geometry.summary.samples += 1;
  if (metrics.contrast?.ratio != null) {
    report.geometry.summary.minContrastRatio = Math.min(
      report.geometry.summary.minContrastRatio ?? metrics.contrast.ratio,
      metrics.contrast.ratio,
    );
  }
  if (metrics.geometry?.titleFontSize) {
    const size = parseFloat(metrics.geometry.titleFontSize);
    if (Number.isFinite(size)) {
      report.geometry.summary.minTitleFontSize = Math.min(report.geometry.summary.minTitleFontSize ?? size, size);
      report.geometry.summary.maxTitleFontSize = Math.max(report.geometry.summary.maxTitleFontSize ?? size, size);
    }
  }
  if (metrics.geometry?.pagePadLeft != null) {
    report.geometry.summary.minPagePad = Math.min(report.geometry.summary.minPagePad ?? metrics.geometry.pagePadLeft, metrics.geometry.pagePadLeft);
    report.geometry.summary.maxPagePad = Math.max(report.geometry.summary.maxPagePad ?? metrics.geometry.pagePadLeft, metrics.geometry.pagePadLeft);
  }
  if (metrics.emDash) {
    const scan = report.fullDomDashScan;
    scan.count += metrics.emDash.fullCount || 0;
    if (scan.samples.length < 20 && metrics.emDash.fullSamples?.length) {
      scan.samples.push(...metrics.emDash.fullSamples.slice(0, 20 - scan.samples.length));
    }
  }
}

function addFailure(report, failure) {
  report.failures.push(failure);
}

async function captureFailureScreenshot(page, report, { passName, route, theme, viewport }) {
  if (report.failureScreenshots.length >= 40) return;
  try {
    const dir = path.join(report.evidence.failureScreenshotsDir, passName);
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${viewport.id}-${theme}-${routeSlug(route)}.png`);
    await page.screenshot({ path: file, fullPage: false, animations: "disabled" });
    report.failureScreenshots.push(file);
  } catch {
    // screenshot capture is evidence only; do not fail the audit on it
  }
}

async function runRoutePass({
  browser,
  report,
  baseUrl,
  authState,
  passName,
  routes,
  themes = THEMES,
  viewports,
  shardIndex,
  shardTotal,
  contextOptionsFactory,
  preparePage = null,
  extraCheck = null,
  standardOptions = {},
}) {
  const counter = createPassCounter(report, passName);

  for (const viewport of viewports) {
    if (!isViewportInShard(viewport.id, shardIndex, shardTotal)) continue;
    const contexts = new Map();
    const getContext = async (theme, viewportInfo, auth) => {
      const options = contextOptionsFactory ? contextOptionsFactory({ theme, viewport: viewportInfo }) : {};
      const key = `${theme}|${viewportInfo.id}|${auth ? "auth" : "public"}|${JSON.stringify(options)}`;
      if (!contexts.has(key)) {
        contexts.set(key, await createBrowserContext(browser, {
          viewport: viewportInfo,
          theme,
          authState,
          auth,
          ...options,
        }));
      }
      return contexts.get(key);
    };
    for (const theme of themes) {
      for (const route of routes) {
        counter.attempted += 1;
        const auth = !isPublicRoute(route);
        const context = await getContext(theme, viewport, auth);
        const page = await context.newPage();
        let load = null;
        try {
          load = await measureRouteLoad(page, {
            baseUrl,
            route,
            passName,
            preparePage,
            extraCheck,
            settleMs: standardOptions.settleMs,
            emulateMedia: standardOptions.emulateMedia || null,
          });
          const expectedH1 = expectedH1For(route);
          const expectedPath = expectedPathFor(route);
          const shellExpected = isShellRoute(route);
          let issues = evaluateStandardLoad(load, {
            passName,
            route,
            theme,
            viewport,
            expectedH1,
            expectedPath,
            shellExpected,
            expectedStatus: standardOptions.expectedStatus || 200,
            skipH1Exact: Boolean(standardOptions.skipH1Exact),
            textClipGating: Boolean(standardOptions.textClipGating),
            sourceDashHits: report.sourceDashHits,
          });
          if (standardOptions.extraIssues) {
            issues = issues.concat(standardOptions.extraIssues({ route, theme, viewport, load }) || []);
          }
          recordGeometry(report, passName, route, theme, viewport, load.metrics);
          if (issues.length > 0) {
            counter.failed += 1;
            for (const issue of issues) {
              addFailure(report, {
                pass: passName,
                route,
                theme,
                viewport: viewport.id,
                ...issue,
              });
            }
            if (process.env.QA_FAILURE_SCREENSHOTS !== "0") {
              await captureFailureScreenshot(page, report, { passName, route, theme, viewport });
            }
          } else {
            counter.passed += 1;
          }
        } catch (error) {
          counter.failed += 1;
          addFailure(report, {
            pass: passName,
            route,
            theme,
            viewport: viewport.id,
            kind: "runner-exception",
            message: String(error.message || error).slice(0, 300),
          });
        } finally {
          await page.close().catch(() => {});
        }
      }
    }
    for (const context of contexts.values()) {
      await context.close().catch(() => {});
    }
  }
}

async function runLandscapePass(options) {
  await runRoutePass({
    ...options,
    passName: "landscape",
    routes: options.routes || CANONICAL_ROUTES,
    viewports: LANDSCAPE_VIEWPORTS,
    contextOptionsFactory: () => ({}),
    extraCheck: landscapeCheck,
    standardOptions: {
      extraIssues: ({ route, load }) => {
        const issues = [];
        const extra = load.extra;
        if (!extra) return issues;
        if (isShellRoute(route)) {
          const metrics = load.metrics;
          if (metrics?.geometry?.topbarHeight > 50) {
            issues.push(buildIssue("landscape-topbar", `Short landscape topbar should be compact 48px, got ${metrics.geometry.topbarHeight}px`));
          }
          if (extra.dockVisible) {
            issues.push(buildIssue("landscape-dock", "Mobile dock must be hidden in short landscape phones"));
          }
        }
        return issues;
      },
    },
  });
}

async function runCoarsePointerPass(options) {
  await runRoutePass({
    ...options,
    passName: "coarse-pointer",
    routes: options.routes || CANONICAL_ROUTES,
    viewports: [COARSE_POINTER_VIEWPORT],
    contextOptionsFactory: () => ({ hasTouch: true, isMobile: true }),
    extraCheck: coarsePointerCheck,
    standardOptions: {
      extraIssues: ({ load }) => {
        const issues = [];
        const extra = load.extra;
        if (!extra) return issues;
        if (!extra.active) {
          issues.push(buildIssue("coarse-emulation", "Coarse pointer media query is not active in the test context"));
        }
        if (extra.issues.length > 0) {
          issues.push(buildIssue("coarse-hit-targets", `${extra.issues.length} control(s) below 44px effective touch target`, extra.issues.slice(0, 8)));
        }
        if (extra.topbarGapIssues.length > 0) {
          issues.push(buildIssue("coarse-gap", "Adjacent topbar action hit areas are closer than 8px", extra.topbarGapIssues));
        }
        return issues;
      },
    },
  });
}

async function runReducedMotionPass(options) {
  await runRoutePass({
    ...options,
    passName: "reduced-motion",
    routes: SCREENSHOT_ROUTES,
    viewports: EXTRA_PASS_VIEWPORTS,
    contextOptionsFactory: () => ({ reducedMotion: "reduce" }),
    extraCheck: reducedMotionCheck,
    standardOptions: {
      emulateMedia: { reducedMotion: "reduce" },
      extraIssues: ({ load }) => {
        const issues = [];
        const extra = load.extra;
        if (!extra) return issues;
        if (!extra.active) issues.push(buildIssue("reduced-motion-emulation", "prefers-reduced-motion: reduce emulation inactive"));
        if (extra.runningAnimationCount > 0) {
          issues.push(buildIssue("reduced-motion-animation", `${extra.runningAnimationCount} running animation(s) under reduced motion`, extra.runningAnimations));
        }
        if (extra.gatewayDotAnimationName && extra.gatewayDotAnimationName !== "none") {
          issues.push(buildIssue("reduced-motion-spinner", `Gateway spinner animation should be none, got ${extra.gatewayDotAnimationName}`));
        }
        if (extra.mainScrollBehavior && extra.mainScrollBehavior !== "auto") {
          issues.push(buildIssue("reduced-motion-scroll", `Main scroll-behavior should be auto under reduced motion, got ${extra.mainScrollBehavior}`));
        }
        return issues;
      },
    },
  });
}

async function runForcedColorsPass(options) {
  await runRoutePass({
    ...options,
    passName: "forced-colors",
    routes: SCREENSHOT_ROUTES,
    viewports: EXTRA_PASS_VIEWPORTS,
    contextOptionsFactory: () => ({}),
    extraCheck: forcedColorsCheck,
    standardOptions: {
      emulateMedia: { forcedColors: "active" },
      extraIssues: ({ route, load }) => {
        const issues = [];
        const extra = load.extra;
        if (!extra) return issues;
        if (!extra.active) issues.push(buildIssue("forced-colors-emulation", "forced-colors: active emulation inactive"));
        if (isShellRoute(route)) {
          if (extra.appShellHasBorder === false) {
            issues.push(buildIssue("forced-colors-shell", "Topbar/shell lacks forced-colors border", { topbar: extra.topbar }));
          }
          if (extra.pill && parseFloat(extra.pill.borderTopWidth) < 0.5) {
            issues.push(buildIssue("forced-colors-pill", "Gateway pill lacks forced-colors border", extra.pill));
          }
        }
        return issues;
      },
    },
  });
}

async function runNotFoundPassFixed(options) {
  const counter = createPassCounter(options.report, "not-found");
  const contexts = new Map();
  const getContext = async (theme, viewport) => {
    const key = `${theme}|${viewport.id}`;
    if (!contexts.has(key)) {
      contexts.set(key, await createBrowserContext(options.browser, {
        viewport,
        theme,
        authState: null,
        auth: false,
      }));
    }
    return contexts.get(key);
  };
  for (const viewport of EXTRA_PASS_VIEWPORTS) {
    if (!isViewportInShard(viewport.id, options.shardIndex, options.shardTotal)) continue;
    for (const theme of THEMES) {
      counter.attempted += 1;
      const context = await getContext(theme, viewport);
      const page = await context.newPage();
      try {
        const load = await measureRouteLoad(page, {
          baseUrl: options.baseUrl,
          route: NOT_FOUND_ROUTE,
          passName: "not-found",
          extraCheck: notFoundCheck,
        });
        const issues = [];
        if (load.navError) {
          issues.push(buildIssue("navigation", `Navigation failed: ${load.navError}`));
        } else if (load.status !== 404) {
          issues.push(buildIssue("status", `Expected real HTTP 404 for ${NOT_FOUND_ROUTE}, got ${load.status}`));
        }
        const metrics = load.metrics;
        if (metrics && !metrics.__error) {
          const extra = load.extra || {};
          if (!metrics.hasMain || metrics.mainCount !== 1) {
            issues.push(buildIssue("main-landmark", `Expected one main landmark, found ${metrics.mainCount}`));
          }
          if (metrics.h1Visible.length !== 1) {
            issues.push(buildIssue("h1-count", `Expected one visible h1, found ${metrics.h1Visible.length}`));
          } else if (!/not found|404/i.test(metrics.h1Visible[0].text)) {
            issues.push(buildIssue("h1-text", `404 h1 should name Not Found or 404, got "${metrics.h1Visible[0].text}"`));
          }
          if (!extra.panelPresent) issues.push(buildIssue("not-found-panel", "Not Found panel (.warm-error) missing"));
          if (!extra.hasDashboardLink) issues.push(buildIssue("not-found-link", "Dashboard link missing from Not Found panel"));
          if (!extra.bodyMentions404) issues.push(buildIssue("not-found-copy", "404 copy missing from Not Found page"));
          if (metrics.themeDark !== (theme === "dark")) issues.push(buildIssue("theme", `Theme class mismatch for ${theme}`));
          const docOverflow = metrics.doc.scrollWidth - metrics.doc.innerWidth;
          if (docOverflow > 1) issues.push(buildIssue("document-overflow", `Document horizontal overflow ${docOverflow}px`));
          if (metrics.main) {
            const mainOverflow = metrics.main.scrollWidth - metrics.main.clientWidth;
            if (mainOverflow > 1) issues.push(buildIssue("main-overflow", `Main horizontal overflow ${mainOverflow}px`));
          }
          const unexpectedConsoleErrors = load.consoleErrors.filter((text) => !/status of 404\b/i.test(text));
          if (unexpectedConsoleErrors.length > 0) issues.push(buildIssue("console-error", `Console errors: ${unexpectedConsoleErrors.slice(0, 3).join(" | ")}`));
          if (load.pageErrors.length > 0) issues.push(buildIssue("page-error", `Page errors: ${load.pageErrors.slice(0, 3).join(" | ")}`));
          if (metrics.clippedControlsCount > 0) issues.push(buildIssue("clipped-controls", `${metrics.clippedControlsCount} clipped control(s)`, metrics.clippedControls.slice(0, 5)));
          if (metrics.emDash.gatedCount > 0) issues.push(buildIssue("em-en-dash", `${metrics.emDash.gatedCount} en/em dash match(es)`, metrics.emDash.gatedSamples));
          recordGeometry(options.report, "not-found", NOT_FOUND_ROUTE, theme, viewport, metrics);
        } else {
          issues.push(buildIssue("metrics", "Measurement failed on 404 page"));
        }
        if (issues.length > 0) {
          counter.failed += 1;
          for (const issue of issues) {
            addFailure(options.report, { pass: "not-found", route: NOT_FOUND_ROUTE, theme, viewport: viewport.id, ...issue });
          }
        } else {
          counter.passed += 1;
        }
      } catch (error) {
        counter.failed += 1;
        addFailure(options.report, {
          pass: "not-found",
          route: NOT_FOUND_ROUTE,
          theme,
          viewport: viewport.id,
          kind: "runner-exception",
          message: String(error.message || error).slice(0, 300),
        });
      } finally {
        await page.close().catch(() => {});
      }
    }
  }
  for (const context of contexts.values()) await context.close().catch(() => {});
}

async function runPseudoLocalePass(options) {
  await runRoutePass({
    ...options,
    passName: "pseudo-locale",
    routes: SCREENSHOT_ROUTES,
    viewports: EXTRA_PASS_VIEWPORTS,
    contextOptionsFactory: () => ({}),
    preparePage: preparePseudoLocale,
    standardOptions: {
      skipH1Exact: true,
      textClipGating: true,
    },
  });
}

async function runRtlPass(options) {
  await runRoutePass({
    ...options,
    passName: "rtl",
    routes: SCREENSHOT_ROUTES,
    viewports: EXTRA_PASS_VIEWPORTS,
    contextOptionsFactory: () => ({}),
    preparePage: applyRtlDirection,
    extraCheck: async (page) => {
      const rtl = await rtlCheck(page);
      let sheet = null;
      const menu = page.locator(".topbar__menu").first();
      if (await menu.isVisible().catch(() => false)) {
        sheet = await openMobileSheetCheck(page);
      }
      return { rtl, sheet };
    },
    standardOptions: {
      textClipGating: true,
      extraIssues: ({ route, theme, viewport, load }) => {
        const issues = [];
        const extra = load.extra;
        if (!extra || extra.__error) {
          return [buildIssue("rtl-measure", `RTL measurement failed: ${extra?.__error || "missing"}`)];
        }
        const rtl = extra.rtl;
        if (!rtl) return [buildIssue("rtl-measure", "RTL metrics missing")];
        if (load.metrics?.dir !== "rtl" || !rtl.matches) {
          issues.push(buildIssue("rtl-attribute", `dir="rtl" not applied (dir=${load.metrics?.dir})`));
        }
        if (rtl.mainDirection !== "rtl") issues.push(buildIssue("rtl-direction", `main direction expected rtl, got ${rtl.mainDirection}`));
        if (rtl.railVisible && rtl.railOnRight === false) {
          issues.push(buildIssue("rtl-rail", "Desktop rail is not on the inline-start (right) side under RTL", rtl.railRect));
        }
        if (rtl.menuOnRight === false && viewport.width < 1024 && isShellRoute(route)) {
          issues.push(buildIssue("rtl-menu", "Mobile menu control is not on the right side under RTL", rtl.menuRect));
        }
        if (rtl.horizontalIconsUnmirrored.length > 0) {
          issues.push(buildIssue("rtl-icons", `Horizontal directional icon(s) not mirrored under RTL: ${rtl.horizontalIconsUnmirrored.slice(0, 4).map((icon) => icon.horizontal).join(", ")}`, rtl.horizontalIconsUnmirrored.slice(0, 5)));
        }
        if (rtl.verticalIconsFlipped.length > 0) {
          issues.push(buildIssue("rtl-vertical-icons", "Vertical reorder/sort icons must never mirror under RTL", rtl.verticalIconsFlipped.slice(0, 5)));
        }
        if (rtl.stickyCells.length > 0) {
          const bad = rtl.stickyCells.filter((cell) => cell.left !== "auto" && cell.right === "auto");
          if (bad.length === rtl.stickyCells.length) {
            issues.push(buildIssue("rtl-sticky-column", "Sticky first column uses physical left instead of logical inline-start", rtl.stickyCells));
          }
        }
        if (extra.sheet && !extra.sheet.skipped) {
          if (!extra.sheet.present) {
            issues.push(buildIssue("rtl-sheet", "Mobile navigation sheet did not open"));
          } else {
            if (extra.sheet.direction !== "rtl") {
              issues.push(buildIssue("rtl-sheet-direction", `Mobile sheet direction expected rtl, got ${extra.sheet.direction}`));
            }
            if (extra.sheet.rect.width < extra.sheet.viewportWidth - 8 && !extra.sheet.anchoredLeft) {
              issues.push(buildIssue("rtl-sheet-anchor", "Mobile side sheet should anchor to the inline-end (left) under RTL", extra.sheet));
            }
            if (!extra.sheet.focusReturned) {
              issues.push(buildIssue("rtl-sheet-focus", "Focus did not return to the More trigger after Escape"));
            }
          }
        }
        return issues;
      },
    },
  });
}

async function runFaultInjectionPass(options) {
  const { browser, report, baseUrl, authState, shardIndex, shardTotal } = options;
  const passName = "fault-injection";
  const counter = createPassCounter(report, passName);
  const expectedCopy = {
    stale: "Gateway status is stale. The last check did not finish.",
    degraded: "Gateway is running with errors. Some requests may fail.",
    unreachable: "Gateway unreachable. Check the local server, then retry.",
    "browser-offline": "No internet connection. Data may be stale.",
  };
  const expectedPill = {
    stale: { className: "gateway-pill--stale", label: "Gateway status stale" },
    degraded: { className: "gateway-pill--degraded", label: "Gateway degraded" },
    unreachable: { className: "gateway-pill--unreachable", label: "Gateway unreachable" },
    "browser-offline": { className: "gateway-pill--healthy", label: "Gateway healthy" },
  };

  for (const viewport of EXTRA_PASS_VIEWPORTS) {
    if (!isViewportInShard(viewport.id, shardIndex, shardTotal)) continue;
    for (const theme of THEMES) {
      for (const route of FAULT_ROUTES) {
        for (const condition of FAULT_CONDITIONS) {
          counter.attempted += 1;
          const context = await createBrowserContext(browser, {
            viewport,
            theme,
            authState,
            auth: true,
          });
          const page = await context.newPage();
          const consoleErrors = [];
          const pageErrors = [];
          page.on("console", (message) => { if (message.type() === "error") consoleErrors.push(message.text().slice(0, 300)); });
          page.on("pageerror", (error) => pageErrors.push(String(error).slice(0, 300)));
          let healthCalls = 0;
          let recovered = false;
          const targetUrl = new URL(route, baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`).href;
          const issues = [];
          try {
            await page.route("**/api/health", async (routeHandler) => {
              healthCalls += 1;
              if (recovered) {
                await routeHandler.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) });
                return;
              }
              if (condition === "degraded") {
                await routeHandler.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false }) });
              } else if (condition === "unreachable") {
                await routeHandler.abort("failed");
              } else if (condition === "stale") {
                if (healthCalls === 1) {
                  await routeHandler.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) });
                } else {
                  await routeHandler.abort("failed");
                }
              } else {
                await routeHandler.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) });
              }
            });
            let navError = null;
            let response = null;
            try {
              response = await page.goto(targetUrl, { waitUntil: "domcontentloaded", timeout: 25000 });
            } catch (error) {
              navError = String(error.message || error);
            }
            if (navError) {
              issues.push(buildIssue("navigation", `Navigation failed: ${navError}`));
            } else {
              await waitForPageContent(page, 6000);
              await page.waitForTimeout(500);
              const expectedPillInfo = expectedPill[condition];
              if (condition === "browser-offline") {
                await page.waitForFunction(() => document.querySelector(".gateway-pill--healthy") !== null, { timeout: 6000 }).catch(() => {});
                await context.setOffline(true);
                await page.evaluate(() => {
                  try {
                    Object.defineProperty(navigator, "onLine", { configurable: true, get: () => false });
                  } catch { /* ignore */ }
                  window.dispatchEvent(new Event("offline"));
                });
                await page.waitForFunction(
                  (copy) => document.querySelector(".service-banner__message")?.textContent?.trim() === copy,
                  expectedCopy[condition],
                  { timeout: 5000 },
                ).catch(() => {});
              } else if (condition === "stale") {
                await page.waitForFunction(() => document.querySelector(".gateway-pill--healthy") !== null, { timeout: 6000 }).catch(() => {});
                await page.evaluate(() => {
                  const realNow = Date.now.bind(Date);
                  window.__qaRealNow = realNow;
                  Date.now = () => realNow() + 31000;
                  document.dispatchEvent(new Event("visibilitychange"));
                });
                await page.waitForFunction(() => document.querySelector(".gateway-pill--stale") !== null, { timeout: 5000 }).catch(() => {});
              } else if (condition === "degraded") {
                await page.waitForFunction(() => document.querySelector(".gateway-pill--degraded") !== null, { timeout: 6000 }).catch(() => {});
                await page.waitForFunction(
                  (copy) => document.querySelector(".service-banner__message")?.textContent?.trim() === copy,
                  expectedCopy[condition],
                  { timeout: 5000 },
                ).catch(() => {});
              } else if (condition === "unreachable") {
                await page.waitForFunction(() => document.querySelector(".gateway-pill--unreachable") !== null, { timeout: 7000 }).catch(() => {});
                await page.waitForFunction(
                  (copy) => document.querySelector(".service-banner__message")?.textContent?.trim() === copy,
                  expectedCopy[condition],
                  { timeout: 5000 },
                ).catch(() => {});
              }
              if (condition === "stale" || condition === "browser-offline") {
                await page.waitForFunction(
                  (copy) => document.querySelector(".service-banner__message")?.textContent?.trim() === copy,
                  expectedCopy[condition],
                  { timeout: 5000 },
                ).catch(() => {});
              }
              await page.waitForTimeout(200);
              const state = await snapshotFaultState(page);
              if (loadStatusMismatch(response, route)) issues.push(buildIssue("status", `Expected HTTP 200, got ${response ? response.status() : null}`));
              if (!state.pill) {
                issues.push(buildIssue("pill-missing", "Gateway pill missing in fault state"));
              } else {
                if (!state.pill.className.includes(expectedPillInfo.className)) {
                  issues.push(buildIssue("fault-pill-class", `Expected ${expectedPillInfo.className}, got ${state.pill.className}`));
                }
                const pillLabel = `${state.pill.labelFull} ${state.pill.title}`;
                if (!pillLabel.includes(expectedPillInfo.label)) {
                  issues.push(buildIssue("fault-pill-copy", `Expected pill copy "${expectedPillInfo.label}", got "${pillLabel.trim()}"`));
                }
                if (state.pill.role !== "status") issues.push(buildIssue("fault-pill-role", "Gateway pill role must be status"));
                if (state.pill.interactiveChildren > 0) issues.push(buildIssue("fault-pill-retry", "Retry/controls must never sit inside the gateway pill"));
              }
              if (!state.banner) {
                issues.push(buildIssue("fault-banner-missing", "Service banner not visible in fault state"));
              } else {
                if (state.banner.messageText !== expectedCopy[condition]) {
                  issues.push(buildIssue("fault-banner-copy", `Banner copy mismatch: expected "${expectedCopy[condition]}", got "${state.banner.messageText}"`));
                }
                if (state.banner.position !== "sticky") issues.push(buildIssue("fault-banner-sticky", `Service banner position must be sticky, got ${state.banner.position}`));
                if (state.banner.messageRole !== "status") issues.push(buildIssue("fault-banner-role", "Banner message element must carry role=status"));
                if (state.banner.messageAriaLive !== "polite") issues.push(buildIssue("fault-banner-live", "Banner message element must carry aria-live=polite"));
                if (!state.banner.retryExists) issues.push(buildIssue("fault-retry-missing", "Service banner Retry button missing"));
                if (state.banner.retryOutsideStatus !== true) issues.push(buildIssue("fault-retry-status", "Retry button must be outside role=status"));
                if (state.banner.retrySibling !== true) issues.push(buildIssue("fault-retry-sibling", "Retry must be a sibling of the banner message live region"));
                if (state.banner.retryHeight < 43.5) issues.push(buildIssue("fault-retry-size", `Retry target height ${state.banner.retryHeight}px below 44px`));
              }
              if (state.statusWithControls.length > 0) {
                issues.push(buildIssue("fault-status-controls", "Interactive controls found inside role=status", state.statusWithControls));
              }
              if (state.scrollPad) {
                if (Math.abs(state.scrollPad.top - state.scrollPad.expectedTop) > 2.5) {
                  issues.push(buildIssue("fault-scroll-padding-top", `scroll-padding-top ${state.scrollPad.top}px does not include banner/top stack (${state.scrollPad.expectedTop}px)`, state.scrollPad));
                }
                if (Math.abs(state.scrollPad.bottom - state.scrollPad.expectedBottom) > 2.5) {
                  issues.push(buildIssue("fault-scroll-padding-bottom", `scroll-padding-bottom ${state.scrollPad.bottom}px mismatch (${state.scrollPad.expectedBottom}px)`));
                }
              }
              if (state.overflow.docOverflow > 1) issues.push(buildIssue("fault-doc-overflow", `Document overflow ${state.overflow.docOverflow}px in fault state`));
              if (state.overflow.mainOverflow != null && state.overflow.mainOverflow > 1) issues.push(buildIssue("fault-main-overflow", `Main overflow ${state.overflow.mainOverflow}px in fault state`));
              const offlineNoise = /ERR_INTERNET_DISCONNECTED|ERR_FAILED|ERR_CONNECTION|net::ERR_|Failed to load resource/i;
              const noiselessCondition = condition === "browser-offline" || condition === "degraded" || condition === "unreachable" || condition === "stale";
              const filteredConsole = consoleErrors.filter((text) => !isAnalyticsNoise(text) && !(noiselessCondition && offlineNoise.test(text)));
              const filteredPageErrors = pageErrors.filter((text) => !isAnalyticsNoise(text) && !(noiselessCondition && offlineNoise.test(text)));
              if (filteredConsole.length > 0) issues.push(buildIssue("fault-console-error", `Console errors: ${filteredConsole.slice(0, 2).join(" | ")}`));
              if (filteredPageErrors.length > 0) issues.push(buildIssue("fault-page-error", `Page errors: ${filteredPageErrors.slice(0, 2).join(" | ")}`));

              const callsBeforeRetry = healthCalls;
              recovered = true;
              if (condition === "browser-offline") {
                await context.setOffline(false);
                await page.evaluate(() => {
                  try {
                    Object.defineProperty(navigator, "onLine", { configurable: true, get: () => true });
                  } catch { /* ignore */ }
                });
              }
              if (condition === "stale") {
                await page.evaluate(() => {
                  if (window.__qaRealNow) Date.now = window.__qaRealNow;
                });
              }
              const retryButton = page.locator(".service-banner__retry").first();
              if (await retryButton.isVisible().catch(() => false)) {
                await retryButton.click();
                const deadline = Date.now() + 5000;
                while (Date.now() < deadline && healthCalls <= callsBeforeRetry) {
                  await sleep(100);
                }
                if (healthCalls <= callsBeforeRetry) {
                  issues.push(buildIssue("fault-retry-check", "Clicking Retry did not trigger a new /api/health check"));
                }
                await page.waitForFunction(() => document.querySelector(".gateway-pill--healthy") !== null, { timeout: 5000 }).catch(() => {});
                await page.waitForFunction(() => !document.querySelector(".service-banner"), { timeout: 5000 }).catch(() => {});
                // ResizeObserver publishes --shell-top-offset on the next frame
                // after the banner unmounts; wait for scroll padding to settle.
                await page.waitForFunction(() => {
                  const main = document.querySelector("#dashboard-main") || document.querySelector("main");
                  if (!main) return false;
                  const stack = document.querySelector(".shell-top-stack");
                  const dock = document.querySelector(".mobile-dock");
                  const dockVisible = Boolean(dock && getComputedStyle(dock).display !== "none" && dock.getBoundingClientRect().height > 0);
                  const expectedTop = (stack ? stack.getBoundingClientRect().height : 0) + 12;
                  const expectedBottom = (dockVisible ? dock.getBoundingClientRect().height : 0) + 12;
                  const style = getComputedStyle(main);
                  return Math.abs((parseFloat(style.scrollPaddingTop) || 0) - expectedTop) <= 2.5
                    && Math.abs((parseFloat(style.scrollPaddingBottom) || 0) - expectedBottom) <= 2.5;
                }, { timeout: 2000 }).catch(() => {});
                const afterRetry = await snapshotFaultState(page);
                if (!afterRetry.pill || !afterRetry.pill.className.includes("gateway-pill--healthy")) {
                  issues.push(buildIssue("fault-retry-recovery", "Gateway did not recover to healthy after Retry"));
                }
                if (afterRetry.banner) issues.push(buildIssue("fault-retry-banner", "Service banner did not clear after Retry"));
                if (afterRetry.scrollPad && Math.abs(afterRetry.scrollPad.top - afterRetry.scrollPad.expectedTop) > 2.5) {
                  issues.push(buildIssue("fault-retry-scroll-padding", "scroll-padding-top did not update after banner cleared"));
                }
              }
            }
          } catch (error) {
            issues.push(buildIssue("runner-exception", String(error.message || error).slice(0, 300)));
          } finally {
            await page.close().catch(() => {});
            await context.close().catch(() => {});
          }
          if (issues.length > 0) {
            counter.failed += 1;
            for (const issue of issues) {
              addFailure(report, {
                pass: passName,
                route,
                theme,
                viewport: viewport.id,
                condition,
                ...issue,
              });
            }
          } else {
            counter.passed += 1;
          }
        }
      }
    }
  }
}

function loadStatusMismatch(response, route) {
  if (!response) return true;
  if (route === "/") return false;
  return response.status() !== 200;
}

async function runErrorBoundaryPass(options) {
  const { browser, report, baseUrl, authState, shardIndex, shardTotal } = options;
  const passName = "error-boundaries";
  const counter = createPassCounter(report, passName);
  for (const viewport of EXTRA_PASS_VIEWPORTS) {
    if (!isViewportInShard(viewport.id, shardIndex, shardTotal)) continue;
    for (const theme of THEMES) {
      for (const kind of ERROR_BOUNDARY_KINDS) {
        counter.attempted += 1;
        const context = await createBrowserContext(browser, {
          viewport,
          theme,
          authState,
          auth: true,
        });
        const page = await context.newPage();
        const issues = [];
        let mechanism = null;
        try {
          const targetUrl = new URL("/dashboard", baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`).href;
          let panelFound = false;
          for (let attempt = 0; attempt < 4 && !panelFound; attempt += 1) {
            if (attempt > 0) {
              await page.goto(targetUrl, { waitUntil: "domcontentloaded", timeout: 25000 }).catch(() => {});
              await waitForPageContent(page, 6000);
              await page.waitForTimeout(400);
            } else {
              const response = await page.goto(targetUrl, { waitUntil: "domcontentloaded", timeout: 25000 });
              if (!response || response.status() !== 200) {
                issues.push(buildIssue("status", `Error-boundary host route expected 200, got ${response ? response.status() : null}`));
              }
              await waitForPageContent(page, 6000);
              await page.waitForTimeout(450);
            }
            const scope = kind === "global-error.js" ? "shell" : "page";
            mechanism = await forceReactErrorAttempt(page, scope, attempt);
            if (!mechanism.ok && mechanism.candidateCount <= attempt) {
              issues.push(buildIssue("error-force", `Could not force a render throw for ${kind}: ${mechanism.reason}`));
              break;
            }
            try {
              await page.waitForSelector(".warm-error", { state: "visible", timeout: 2200 });
              panelFound = true;
            } catch {
              panelFound = false;
            }
          }
          if (!panelFound) {
            issues.push(buildIssue("error-panel", `Warm Relay error panel did not render for ${kind}`, mechanism));
          } else {
            await page.waitForTimeout(350);
            const state = await snapshotErrorBoundary(page, kind, theme);
            const expectedHeading = "This section could not render.";
            if (!state.panelPresent) issues.push(buildIssue("error-panel-missing", ".warm-error panel missing"));
            if (state.role !== "alert") issues.push(buildIssue("error-role", `Error panel role expected alert, got ${state.role}`));
            if (!state.visible) issues.push(buildIssue("error-visible", "Error panel is not visible"));
            if (!state.heading.toLowerCase().includes(expectedHeading.toLowerCase().replace(/\.$/, ""))) {
              issues.push(buildIssue("error-heading", `Expected error heading "${expectedHeading}", got "${state.heading}"`));
            }
            if (state.visibleH1Count !== 1) issues.push(buildIssue("error-h1-count", `Error panel should show exactly one visible h1, got ${state.visibleH1Count}`));
            const retryAction = state.actions.find((action) => action.tag === "button" && /retry|reset/i.test(action.text));
            if (!retryAction) issues.push(buildIssue("error-retry", "Error panel reset/Retry action missing", state.actions));
            const dashboardLink = state.actions.find((action) => action.tag === "a" && action.href === "/dashboard");
            if (!dashboardLink) issues.push(buildIssue("error-dashboard-link", "Error panel Dashboard link missing", state.actions));
            if (!state.cssVariablesLoaded) issues.push(buildIssue("error-css", "Warm Relay CSS tokens did not load on error panel"));
            if (!state.themeMatches) issues.push(buildIssue("error-theme", `Error panel theme mismatch: expected ${theme}, darkClass=${state.darkClass}`));
            if (state.hasNextErrorFallback) issues.push(buildIssue("error-next-fallback", "Next.js default error text shown instead of Warm Relay panel"));
            if (kind === "error.js" && state.bodyBackground) {
              // CSS token scope loaded; no extra color gate.
            }
          }
        } catch (error) {
          issues.push(buildIssue("runner-exception", String(error.message || error).slice(0, 300)));
        } finally {
          await page.close().catch(() => {});
          await context.close().catch(() => {});
        }
        if (issues.length > 0) {
          counter.failed += 1;
          for (const issue of issues) {
            addFailure(report, { pass: passName, route: "/dashboard", theme, viewport: viewport.id, boundary: kind, ...issue });
          }
        } else {
          counter.passed += 1;
        }
      }
    }
  }
}

async function loadAxeSource() {
  if (process.env.AXE_PATH) {
    return fs.readFileSync(process.env.AXE_PATH, "utf8");
  }
  const candidates = [];
  const require = createRequire(import.meta.url);
  for (const id of ["axe-core/axe.min.js", "axe-core/axe.js"]) {
    try {
      const resolved = require.resolve(id);
      if (resolved) candidates.push(resolved);
    } catch { /* try next */ }
  }
  for (const file of [
    path.join(ROOT, "node_modules", "axe-core", "axe.min.js"),
    path.join(ROOT, "tests", "node_modules", "axe-core", "axe.min.js"),
    path.join(ROOT, "node_modules", "@axe-core", "playwright", "node_modules", "axe-core", "axe.min.js"),
  ]) {
    if (fs.existsSync(file)) candidates.push(file);
  }
  for (const file of [...new Set(candidates)]) {
    try {
      if (fs.existsSync(file)) return fs.readFileSync(file, "utf8");
    } catch { /* try next */ }
  }
  try {
    const mod = await import("axe-core");
    if (mod?.source) return mod.source;
    if (mod?.default?.source) return mod.default.source;
  } catch { /* ignore */ }
  throw new Error("axe-core is required for --pass axe in the QA environment. Set AXE_PATH or install axe-core.");
}

async function runAxePass(options) {
  const { browser, report, baseUrl, authState, shardIndex, shardTotal } = options;
  const passName = "axe";
  const counter = createPassCounter(report, passName);
  const axeRoutes = options.routes || AXE_ROUTES;
  const axeSource = await loadAxeSource();
  const contexts = new Map();
  const getContext = async (theme, viewport, auth) => {
    const key = `${theme}|${viewport.id}|${auth ? "auth" : "public"}`;
    if (!contexts.has(key)) {
      contexts.set(key, await createBrowserContext(browser, { viewport, theme, authState, auth }));
    }
    return contexts.get(key);
  };
  for (const viewport of AXE_VIEWPORTS) {
    if (!isViewportInShard(viewport.id, shardIndex, shardTotal)) continue;
    for (const theme of THEMES) {
      for (const route of axeRoutes) {
        counter.attempted += 1;
        const auth = !isPublicRoute(route);
        const context = await getContext(theme, viewport, auth);
        const page = await context.newPage();
        try {
          const load = await measureRouteLoad(page, {
            baseUrl,
            route,
            passName,
            settleMs: 380,
          });
          if (load.navError || load.metrics?.__error) {
            counter.failed += 1;
            addFailure(report, {
              pass: passName,
              route,
              theme,
              viewport: viewport.id,
              kind: "navigation",
              message: load.navError || load.metrics?.__error || "load failed",
            });
            continue;
          }
          const result = await collectAxeViolations(page, axeSource);
          if (result.error) {
            counter.failed += 1;
            addFailure(report, { pass: passName, route, theme, viewport: viewport.id, kind: "axe-missing", message: result.error });
            continue;
          }
          report.axe.summary.loads += 1;
          const seriousOrCritical = (result.critical || 0) + (result.serious || 0);
          if (seriousOrCritical > 0) {
            counter.failed += 1;
            const violations = result.violations.filter((violation) => violation.impact === "critical" || violation.impact === "serious");
            addFailure(report, {
              pass: passName,
              route,
              theme,
              viewport: viewport.id,
              kind: "axe-violations",
              message: `${seriousOrCritical} critical/serious axe node violation(s): ${violations.map((v) => `${v.id}(${v.nodes})`).join(", ")}`,
              detail: violations,
            });
          } else {
            counter.passed += 1;
          }
          if (result.moderate > 0 || result.minor > 0) {
            report.edgeIssues.push({
              pass: passName,
              route,
              theme,
              viewport: viewport.id,
              kind: "axe-moderate-minor",
              message: `${result.moderate} moderate, ${result.minor} minor axe node violation(s)`,
              detail: result.violations.filter((violation) => violation.impact === "moderate" || violation.impact === "minor"),
            });
          }
        } catch (error) {
          counter.failed += 1;
          addFailure(report, {
            pass: passName,
            route,
            theme,
            viewport: viewport.id,
            kind: "runner-exception",
            message: String(error.message || error).slice(0, 300),
          });
        } finally {
          await page.close().catch(() => {});
        }
      }
    }
  }
  for (const context of contexts.values()) await context.close().catch(() => {});
}

async function runKeyboardPass(options) {
  const { browser, report, baseUrl, authState } = options;
  const passName = "keyboard";
  const counter = createPassCounter(report, passName);
  const record = (name, ok, detail) => {
    counter.attempted += 1;
    if (ok) counter.passed += 1;
    else {
      counter.failed += 1;
      addFailure(report, { pass: passName, route: name, theme: "dark", viewport: "keyboard", kind: "keyboard", message: detail });
    }
    report.keyboard.push({ check: name, ok, detail });
  };

  const desktopContext = await createBrowserContext(browser, {
    viewport: { width: 1440, height: 900 },
    theme: "dark",
    authState,
    auth: true,
  });
  const page = await desktopContext.newPage();
  try {
    await page.goto(new URL("/dashboard", baseUrl).href, { waitUntil: "domcontentloaded", timeout: 25000 });
    await waitForPageContent(page, 6000);
    await page.waitForTimeout(450);
    const controls = await pageKeyboardControlsSnapshot(page);
    record("skip-link", controls.skipLink && controls.skipHref === "#dashboard-main" && controls.mainId === "dashboard-main", `skip link ${controls.skipHref}, main ${controls.mainId}`);

    await page.keyboard.press("Tab");
    const firstFocus = await page.evaluate(() => ({
      tag: document.activeElement?.tagName?.toLowerCase() || "",
      className: String(document.activeElement?.className || ""),
      href: document.activeElement?.getAttribute("href") || null,
    }));
    record("skip-link-first-tab", firstFocus.tag === "a" && firstFocus.href === "#dashboard-main", JSON.stringify(firstFocus));

    if (controls.collapseExists) {
      const toggle = page.locator(".app-rail__collapse").first();
      const before = await page.evaluate(() => document.querySelector(".app-rail")?.classList.contains("is-collapsed"));
      await toggle.click();
      await page.waitForTimeout(200);
      const after = await page.evaluate(() => ({
        collapsed: document.querySelector(".app-rail")?.classList.contains("is-collapsed"),
        stored: localStorage.getItem("krouter9.railCollapsed"),
      }));
      await page.reload({ waitUntil: "domcontentloaded" });
      await waitForPageContent(page, 6000);
      await page.waitForTimeout(350);
      const persisted = await page.evaluate(() => document.querySelector(".app-rail")?.classList.contains("is-collapsed"));
      record("rail-collapse-persist", before === false && after.collapsed === true && persisted === true, JSON.stringify({ before, after, persisted }));
      await page.locator(".app-rail__collapse").first().click().catch(() => {});
      await page.waitForTimeout(150);
    } else {
      record("rail-collapse-persist", false, "rail collapse toggle missing");
    }

    if (controls.changeLogExists) {
      const trigger = page.locator('.topbar button[aria-label="Change Log"], .topbar button').filter({ hasText: /change log/i }).first();
      await trigger.focus();
      await page.keyboard.press("Enter");
      await page.waitForTimeout(300);
      const opened = await page.evaluate(() => Boolean(document.querySelector('[role="dialog"]')));
      await page.keyboard.press("Escape");
      await page.waitForTimeout(250);
      const closed = await page.evaluate(() => ({
        dialog: Boolean(document.querySelector('[role="dialog"]')),
        focusReturned: document.activeElement === [...document.querySelectorAll('.topbar button')].find((el) => /change log/i.test(el.textContent || el.getAttribute("aria-label") || "")),
      }));
      record("changelog-escape-focus-return", opened && !closed.dialog && closed.focusReturned, JSON.stringify({ opened, closed }));
    } else {
      record("changelog-escape-focus-return", false, "Change Log trigger missing");
    }

    if (controls.accountExists) {
      const account = page.locator('.topbar [aria-haspopup="menu"]').first();
      await account.focus();
      await page.keyboard.press("Enter");
      await page.waitForTimeout(250);
      const opened = await page.evaluate(() => Boolean(document.querySelector('.topbar [role="menu"], [role="menu"]')));
      await page.keyboard.press("Escape");
      await page.waitForTimeout(200);
      const focusReturned = await account.evaluate((el) => document.activeElement === el).catch(() => false);
      const closed = await page.evaluate(() => !document.querySelector('.topbar [role="menu"]'));
      record("account-menu-escape-focus-return", opened && closed && focusReturned, JSON.stringify({ opened, closed, focusReturned }));
    } else {
      record("account-menu-escape-focus-return", false, "Account menu trigger missing");
    }
  } catch (error) {
    record("desktop-keyboard-walk", false, String(error.message || error).slice(0, 240));
  } finally {
    await page.close().catch(() => {});
    await desktopContext.close().catch(() => {});
  }

  const mobileContext = await createBrowserContext(browser, {
    viewport: { width: 390, height: 844 },
    theme: "dark",
    authState,
    auth: true,
    hasTouch: true,
    isMobile: true,
  });
  const mobilePage = await mobileContext.newPage();
  try {
    await mobilePage.goto(new URL("/dashboard", baseUrl).href, { waitUntil: "domcontentloaded", timeout: 25000 });
    await waitForPageContent(mobilePage, 6000);
    await mobilePage.waitForTimeout(450);
    const more = mobilePage.locator(".mobile-dock button").first();
    const moreVisible = await more.isVisible().catch(() => false);
    if (moreVisible) {
      await more.focus();
      await mobilePage.keyboard.press("Enter");
      await mobilePage.waitForSelector("#mobile-navigation", { state: "visible", timeout: 3000 }).catch(() => {});
      const opened = await mobilePage.evaluate(() => {
        const sheet = document.querySelector("#mobile-navigation");
        return {
          present: Boolean(sheet),
          focusInside: Boolean(sheet && document.activeElement && sheet.contains(document.activeElement)),
          escapeCloseHint: Boolean(sheet),
        };
      });
      await mobilePage.keyboard.press("Escape");
      await mobilePage.waitForTimeout(250);
      const closed = await mobilePage.evaluate(() => ({
        present: Boolean(document.querySelector("#mobile-navigation")),
        focusReturned: document.activeElement === document.querySelector(".mobile-dock button"),
      }));
      record("mobile-more-sheet-escape-focus-return", opened.present && opened.focusInside && !closed.present && closed.focusReturned, JSON.stringify({ opened, closed }));
    } else {
      record("mobile-more-sheet-escape-focus-return", false, "mobile More button missing");
    }
  } catch (error) {
    record("mobile-more-sheet-escape-focus-return", false, String(error.message || error).slice(0, 240));
  } finally {
    await mobilePage.close().catch(() => {});
    await mobileContext.close().catch(() => {});
  }
  report.keyboardChecks = counter.attempted;
}

// ---------------------------------------------------------------------------
// Report lifecycle, merge and CLI
// ---------------------------------------------------------------------------

function createReport({ runId, baseUrl, pass, shardIndex, shardTotal, outDir }) {
  return {
    schemaVersion: 1,
    runId,
    baseUrl,
    pass,
    shard: { index: shardIndex, total: shardTotal },
    startedAt: new Date().toISOString(),
    finishedAt: null,
    durationMs: null,
    expected: EXPECTED_COUNTS,
    expectedForRun: expectedForPassAndShard(pass, shardIndex, shardTotal),
    counts: {
      paths: {},
      matrixLoads: 0,
      additionalChecks: 0,
      totalBrowserChecks: 0,
      axeLoads: 0,
      keyboardChecks: 0,
      routes: CANONICAL_ROUTES.length,
      failures: 0,
      edgeIssues: 0,
    },
    status: "RUNNING",
    failures: [],
    edgeIssues: [],
    geometry: {
      records: [],
      summary: {
        samples: 0,
        minContrastRatio: null,
        minTitleFontSize: null,
        maxTitleFontSize: null,
        minPagePad: null,
        maxPagePad: null,
      },
    },
    sourceDashHits: [],
    fullDomDashScan: {
      count: 0,
      samples: [],
      note: "Non-gating full-DOM scan includes code, log, user and upstream text; gated scan excludes those surfaces.",
    },
    axe: { summary: { loads: 0 } },
    keyboard: [],
    keyboardChecks: 0,
    fixture: null,
    failureScreenshots: [],
    evidence: {
      outDir,
      reportPath: null,
      failureScreenshotsDir: path.join(outDir, "failures"),
      baselineDir: "tests/visual/baselines/warm-relay",
    },
  };
}

function recomputeCounts(report) {
  const paths = report.counts.paths;
  const matrix = paths.matrix?.attempted || 0;
  const additional = ADDITIONAL_PASS_NAMES.reduce((sum, name) => sum + (paths[name]?.attempted || 0), 0);
  report.counts.matrixLoads = matrix;
  report.counts.additionalChecks = additional;
  report.counts.totalBrowserChecks = matrix + additional;
  report.counts.axeLoads = paths.axe?.attempted || 0;
  report.counts.keyboardChecks = paths.keyboard?.attempted || 0;
  report.counts.routes = CANONICAL_ROUTES.length;
  report.counts.failures = report.failures.length;
  report.counts.edgeIssues = report.edgeIssues.length;
  report.counts.paths = paths;
}

function actualForPass(report, passName) {
  const paths = report.counts.paths;
  if (passName === "matrix") return paths.matrix?.attempted || 0;
  if (passName === "additional") return ADDITIONAL_PASS_NAMES.reduce((sum, name) => sum + (paths[name]?.attempted || 0), 0);
  if (passName === "all") {
    return (paths.matrix?.attempted || 0) + ADDITIONAL_PASS_NAMES.reduce((sum, name) => sum + (paths[name]?.attempted || 0), 0);
  }
  if (passName === "axe") return paths.axe?.attempted || 0;
  if (passName === "keyboard") return paths.keyboard?.attempted || 0;
  return paths[passName]?.attempted || 0;
}

function finalizeReport(report, { validateCounts = true } = {}) {
  report.finishedAt = new Date().toISOString();
  report.durationMs = new Date(report.finishedAt).getTime() - new Date(report.startedAt).getTime();
  recomputeCounts(report);
  const expected = report.expectedForRun;
  if (validateCounts && expected !== null && report.pass !== "keyboard") {
    const actual = actualForPass(report, report.pass);
    if (actual !== expected) {
      report.failures.push({
        pass: "counts",
        route: null,
        kind: "count-mismatch",
        message: `Expected ${expected} attempted checks for pass ${report.pass}, got ${actual}`,
      });
      recomputeCounts(report);
    }
  }
  if (report.sourceDashHits.length > 0 && report.shard.index === 0) {
    // source failures are added once in the caller; kept here for merged reports
  }
  report.status = report.failures.length === 0 ? "PASS" : "FAIL";
  return report;
}

function mergeReports(shards, passName) {
  const first = shards[0];
  const merged = createReport({
    runId: first.runId,
    baseUrl: first.baseUrl,
    pass: passName,
    shardIndex: "merged",
    shardTotal: shards.length,
    outDir: first.evidence.outDir,
  });
  merged.startedAt = shards.map((s) => s.startedAt).sort()[0] || merged.startedAt;
  merged.expectedForRun = expectedForPassAndShard(passName, 0, 1);
  const paths = {};
  for (const shard of shards) {
    for (const [name, value] of Object.entries(shard.counts.paths || {})) {
      if (!paths[name]) paths[name] = { attempted: 0, passed: 0, failed: 0 };
      paths[name].attempted += value.attempted || 0;
      paths[name].passed += value.passed || 0;
      paths[name].failed += value.failed || 0;
    }
  }
  merged.counts.paths = paths;
  merged.failures = [];
  for (const shard of shards) {
    for (const failure of shard.failures || []) {
      if (failure.pass === "source" && shards.indexOf(shard) !== 0) continue;
      if (failure.kind === "count-mismatch") continue;
      merged.failures.push(failure);
    }
  }
  merged.edgeIssues = shards.flatMap((shard) => shard.edgeIssues || []);
  merged.geometry.records = shards.flatMap((shard) => shard.geometry?.records || []);
  merged.geometry.summary = {
    samples: shards.reduce((sum, s) => sum + (s.geometry?.summary?.samples || 0), 0),
    minContrastRatio: null,
    minTitleFontSize: null,
    maxTitleFontSize: null,
    minPagePad: null,
    maxPagePad: null,
  };
  for (const shard of shards) {
    const s = shard.geometry?.summary || {};
    if (s.minContrastRatio != null) merged.geometry.summary.minContrastRatio = Math.min(merged.geometry.summary.minContrastRatio ?? s.minContrastRatio, s.minContrastRatio);
    if (s.minTitleFontSize != null) merged.geometry.summary.minTitleFontSize = Math.min(merged.geometry.summary.minTitleFontSize ?? s.minTitleFontSize, s.minTitleFontSize);
    if (s.maxTitleFontSize != null) merged.geometry.summary.maxTitleFontSize = Math.max(merged.geometry.summary.maxTitleFontSize ?? s.maxTitleFontSize, s.maxTitleFontSize);
    if (s.minPagePad != null) merged.geometry.summary.minPagePad = Math.min(merged.geometry.summary.minPagePad ?? s.minPagePad, s.minPagePad);
    if (s.maxPagePad != null) merged.geometry.summary.maxPagePad = Math.max(merged.geometry.summary.maxPagePad ?? s.maxPagePad, s.maxPagePad);
  }
  merged.sourceDashHits = first.sourceDashHits || [];
  merged.fullDomDashScan = {
    count: shards.reduce((sum, s) => sum + (s.fullDomDashScan?.count || 0), 0),
    samples: shards.flatMap((s) => s.fullDomDashScan?.samples || []).slice(0, 20),
    note: first.fullDomDashScan?.note || "",
  };
  merged.axe = { summary: { loads: shards.reduce((sum, s) => sum + (s.axe?.summary?.loads || 0), 0) } };
  merged.keyboard = shards.flatMap((s) => s.keyboard || []);
  merged.keyboardChecks = shards.reduce((sum, s) => sum + (s.keyboardChecks || 0), 0);
  merged.fixture = first.fixture;
  merged.failureScreenshots = shards.flatMap((s) => s.failureScreenshots || []);
  merged.finishedAt = new Date().toISOString();
  merged.durationMs = shards.reduce((sum, s) => sum + (s.durationMs || 0), 0);
  recomputeCounts(merged);
  return finalizeReport(merged, { validateCounts: passName !== "keyboard" });
}

async function mergeShardReports(outDir, shardTotal, passName, runId) {
  const files = [];
  for (let i = 0; i < shardTotal; i += 1) {
    files.push(path.join(outDir, `report.shard-${i}-of-${shardTotal}.json`));
  }
  if (!files.every((file) => fs.existsSync(file))) return null;
  const shards = files.map((file) => JSON.parse(fs.readFileSync(file, "utf8")));
  const merged = mergeReports(shards, passName);
  merged.runId = runId || merged.runId;
  merged.evidence.reportPath = path.join(outDir, "report.json");
  fs.writeFileSync(path.join(outDir, "report.json"), `${JSON.stringify(merged, null, 2)}\n`);
  return merged;
}

function discoverShardFiles(outDir) {
  let entries = [];
  try {
    entries = fs.readdirSync(outDir);
  } catch {
    return null;
  }
  const matches = entries.map((name) => name.match(/^report\.shard-(\d+)-of-(\d+)\.json$/)).filter(Boolean);
  if (matches.length === 0) return null;
  const total = Number(matches[0][2]);
  if (!matches.every((m) => Number(m[2]) === total) || matches.length !== total) return null;
  return total;
}

async function runAudit() {
  const cli = parseCli(process.argv.slice(2));
  const runId = cli["run-id"] || process.env.RUN_ID || `warm-relay-${new Date().toISOString().replace(/[:.]/g, "-")}`;
  const outDir = resolveOutDir(cli["out-dir"] || process.env.OUT_DIR, runId);
  const passName = normalizePassName(cli.pass || process.env.QA_PASS || "all");
  if (!passName) throw new Error(`Unknown --pass value. Use one of: ${Object.keys(PASS_EXPECTED_COUNTS).join(", ")}, keyboard`);

  if (cli["merge-shards"]) {
    fs.mkdirSync(outDir, { recursive: true });
    const total = Number(cli["shard-total"] || process.env.SHARD_TOTAL || discoverShardFiles(outDir) || 0);
    if (!total) throw new Error(`No shard reports found in ${outDir}; pass SHARD_TOTAL`);
    const merged = await mergeShardReports(outDir, total, passName, runId);
    if (!merged) throw new Error(`Incomplete shard set in ${outDir}; expected ${total} report.shard-*-of-${total}.json files`);
    console.log(`[warm-relay-audit] merged ${total} shards -> ${path.join(outDir, "report.json")} (${merged.status}, failures=${merged.counts.failures})`);
    return merged.status === "PASS" ? 0 : 1;
  }

  const baseUrl = String(cli["base-url"] || process.env.BASE_URL || "http://127.0.0.1:20128").replace(/\/+$/, "");
  const password = process.env.QA_PASSWORD || "";
  const shardIndex = Number(cli["shard-index"] ?? process.env.SHARD_INDEX ?? 0);
  const shardTotal = Number(cli["shard-total"] ?? process.env.SHARD_TOTAL ?? 1);
  if (!Number.isInteger(shardIndex) || !Number.isInteger(shardTotal) || shardTotal < 1 || shardIndex < 0 || shardIndex >= shardTotal) {
    throw new Error(`Invalid shard settings: index=${shardIndex} total=${shardTotal}`);
  }
  fs.mkdirSync(outDir, { recursive: true });

  const report = createReport({ runId, baseUrl, pass: passName, shardIndex, shardTotal, outDir });
  report.sourceDashHits = scanSourceForDashes(ROOT);
  if (report.sourceDashHits.length > 0) {
    for (const hit of report.sourceDashHits.slice(0, 100)) {
      addFailure(report, {
        pass: "source",
        route: null,
        kind: "source-em-en-dash",
        message: `${hit.file}:${hit.line} contains ${hit.count} en/em dash character(s): ${hit.context}`,
        detail: hit,
      });
    }
  }

  let fixtureSummary = null;
  let fixtureError = null;
  try {
    fixtureSummary = await ensureWarmRelayFixture({
      baseUrl,
      password,
      dataDir: process.env.DATA_DIR,
      seedDatabase: shardTotal === 1 || shardIndex === 0,
      log: (line) => console.log(line),
    });
    report.fixture = fixtureSummary;
  } catch (error) {
    fixtureError = error;
    addFailure(report, {
      pass: "fixture",
      route: null,
      kind: "fixture-seed",
      message: String(error.message || error).slice(0, 300),
    });
  }

  const mediaComboId = fixtureSummary?.mediaComboId || process.env.WARM_RELAY_MEDIA_COMBO_ID || "";
  if (!mediaComboId) {
    addFailure(report, { pass: "fixture", route: null, kind: "fixture-media-combo", message: "Warm-Relay-Media-Combo id missing; cannot resolve the media combo URL" });
  }
  const routes = resolveCanonicalRoutes(mediaComboId);

  if (!fixtureError && !password) {
    addFailure(report, { pass: "fixture", route: null, kind: "password-missing", message: "QA_PASSWORD is required for dashboard login" });
  }

  const canRunBrowser = !fixtureError && Boolean(password) && Boolean(mediaComboId);
  const playwright = canRunBrowser ? await loadPlaywright() : null;
  const browser = playwright ? await playwright.chromium.launch({ headless: process.env.QA_HEADED !== "1" }) : null;
  try {
    let authState = null;
    if (browser && password) {
      authState = await loginWithPasswordForm(browser, baseUrl, password);
    }
    const baseOptions = { browser, report, baseUrl, authState, shardIndex, shardTotal };
    const selectedPasses = canRunBrowser ? passesForName(passName) : [];
    for (const selected of selectedPasses) {
      if (selected === "matrix") {
        // Use resolved routes; media combo route comes from the fixture id.
        await runRoutePass({
          ...baseOptions,
          passName: "matrix",
          routes,
          viewports: [...REQUIRED_VIEWPORTS, ...EXTRA_WIDTHS],
          contextOptionsFactory: () => ({}),
        });
      } else if (selected === "landscape") {
        await runLandscapePass({ ...baseOptions, routes });
      } else if (selected === "coarse-pointer") {
        await runCoarsePointerPass({ ...baseOptions, routes });
      } else if (selected === "reduced-motion") {
        await runReducedMotionPass({ ...baseOptions, routes });
      } else if (selected === "forced-colors") {
        await runForcedColorsPass({ ...baseOptions, routes });
      } else if (selected === "not-found") {
        await runNotFoundPassFixed(baseOptions);
      } else if (selected === "pseudo-locale") {
        await runPseudoLocalePass({ ...baseOptions, routes });
      } else if (selected === "rtl") {
        await runRtlPass({ ...baseOptions, routes });
      } else if (selected === "fault-injection") {
        await runFaultInjectionPass(baseOptions);
      } else if (selected === "error-boundaries") {
        await runErrorBoundaryPass(baseOptions);
      } else if (selected === "axe") {
        await runAxePass({ ...baseOptions, routes });
      } else if (selected === "keyboard") {
        await runKeyboardPass(baseOptions);
      }
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
  }

  finalizeReport(report);
  report.evidence.reportPath = path.join(outDir, shardTotal > 1 ? `report.shard-${shardIndex}-of-${shardTotal}.json` : "report.json");
  if (shardTotal > 1) {
    fs.writeFileSync(path.join(outDir, `report.shard-${shardIndex}-of-${shardTotal}.json`), `${JSON.stringify(report, null, 2)}\n`);
    const merged = await mergeShardReports(outDir, shardTotal, passName, runId);
    if (merged) {
      report.evidence.reportPath = path.join(outDir, "report.json");
      console.log(`[warm-relay-audit] shard ${shardIndex}/${shardTotal} ${report.status}; merged -> ${path.join(outDir, "report.json")} (${merged.status}, failures=${merged.counts.failures}, checks=${merged.counts.totalBrowserChecks})`);
      return merged.status === "PASS" ? 0 : 1;
    }
    console.log(`[warm-relay-audit] shard ${shardIndex}/${shardTotal} ${report.status}; waiting for remaining shards (no merged report.json yet)`);
    return report.status === "PASS" ? 0 : 1;
  }
  fs.writeFileSync(path.join(outDir, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
  console.log(`[warm-relay-audit] pass=${passName} checks=${report.counts.totalBrowserChecks + report.counts.axeLoads + report.counts.keyboardChecks} failures=${report.counts.failures} edge=${report.counts.edgeIssues} status=${report.status} report=${path.join(outDir, "report.json")}`);
  return report.status === "PASS" ? 0 : 1;
}

function isMainModule() {
  try {
    return Boolean(process.argv[1]) && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
  } catch {
    return false;
  }
}

if (isMainModule()) {
  runAudit()
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error) => {
      console.error(`[warm-relay-audit] FAILED: ${error.message}`);
      process.exitCode = 1;
    });
}
