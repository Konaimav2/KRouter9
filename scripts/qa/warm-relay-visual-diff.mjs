#!/usr/bin/env node
/**
 * Warm Relay screenshot capture and visual diff (DESIGN.md sections 12.7).
 *
 * 7 representative routes x 2 themes x 10 required viewports = 140
 * plus 2 extreme routes x 2 themes x 2 extreme viewports      =   8
 * total per run                                               = 148
 *
 * Baselines: tests/visual/baselines/warm-relay/<theme>/<viewport>/<route>.png
 * Run output: labs/ui-redesign/evidence/<run-id>/screens/
 * Compare: pixelmatch { threshold: 0.15, includeAA: false };
 *          fail when changed pixel ratio > 0.003 (0.30%).
 * Mask dynamic version text only. Baseline updates require the explicit
 * --update-baselines flag and must remain review-gated; never auto-update.
 *
 * Environment: BASE_URL, QA_PASSWORD, RUN_ID, OUT_DIR, QA_SETTLE_MS, DATA_DIR.
 * Requires Playwright, pixelmatch and pngjs in the remote QA environment.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  THEMES as AUDIT_THEMES,
  SCREENSHOT_ROUTES as AUDIT_SCREENSHOT_ROUTES,
  REQUIRED_VIEWPORTS,
  EXTREME_SCREENSHOT_ROUTES,
  EXTREME_SCREENSHOT_VIEWPORTS,
  PUBLIC_ROUTES,
  routeSlug,
  loadPlaywright,
  loginWithPasswordForm,
  applyThemeInitScript,
} from "./warm-relay-audit.mjs";
import { ensureWarmRelayFixture } from "./seed-warm-relay-fixture.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../..");

export const BASELINE_DIR = "tests/visual/baselines/warm-relay";
export const OUTPUT_SCREENS_SUBDIR = "screens";
export const DIFF_OPTIONS = Object.freeze({ threshold: 0.15, includeAA: false });
export const MAX_CHANGED_RATIO = 0.003;
export const EXPECTED_SCREENSHOT_COUNT = 148;
export const SCREENSHOT_ROUTES = Object.freeze(AUDIT_SCREENSHOT_ROUTES);
export const THEMES = Object.freeze(AUDIT_THEMES);
export const MASK_DYNAMIC_VERSION = true;
export const MASK_SELECTORS = Object.freeze([
  ".app-rail__version-text",
  ".app-rail__version-update",
  ".gateway-pill__version",
  "#mobile-navigation .mobile-nav__status",
  "[data-dynamic-version]",
]);

export function baselineRelativePath(theme, viewportId, route) {
  return path.posix.join(BASELINE_DIR, theme, viewportId, `${routeSlug(route)}.png`);
}

export function currentRelativePath(theme, viewportId, route) {
  return path.posix.join(OUTPUT_SCREENS_SUBDIR, theme, viewportId, `${routeSlug(route)}.png`);
}

export function buildScreenshotPlan() {
  const plan = [];
  for (const theme of THEMES) {
    for (const viewport of REQUIRED_VIEWPORTS) {
      for (const route of SCREENSHOT_ROUTES) {
        plan.push({
          route,
          theme,
          viewport,
          kind: "required",
          baselineRelativePath: baselineRelativePath(theme, viewport.id, route),
          currentRelativePath: currentRelativePath(theme, viewport.id, route),
        });
      }
    }
  }
  for (const theme of THEMES) {
    for (const viewport of EXTREME_SCREENSHOT_VIEWPORTS) {
      for (const route of EXTREME_SCREENSHOT_ROUTES) {
        plan.push({
          route,
          theme,
          viewport,
          kind: "extreme",
          baselineRelativePath: baselineRelativePath(theme, viewport.id, route),
          currentRelativePath: currentRelativePath(theme, viewport.id, route),
        });
      }
    }
  }
  return plan;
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

function resolveOutDir(outDirOption, runId) {
  const raw = outDirOption || process.env.OUT_DIR || path.join("labs", "ui-redesign", "evidence", runId);
  return path.isAbsolute(raw) ? raw : path.resolve(ROOT, raw);
}

async function loadImageTools() {
  const errors = [];
  let pixelmatch = null;
  try {
    const mod = await import("pixelmatch");
    pixelmatch = mod.default || mod;
  } catch (error) {
    errors.push(`pixelmatch: ${error.message}`);
  }
  let PNG = null;
  try {
    const mod = await import("pngjs");
    PNG = mod.PNG || mod.default?.PNG || mod.default;
  } catch (error) {
    errors.push(`pngjs: ${error.message}`);
  }
  if (!pixelmatch || !PNG) {
    throw new Error(`pixelmatch and pngjs are required in the QA environment for visual diff. Tried: ${errors.join("; ")}`);
  }
  return { pixelmatch, PNG };
}

async function waitForScreenshotReady(page, timeout = 25000) {
  await page.waitForFunction(() => {
    if (document.querySelector(".warm-error")) return true;
    return [...document.querySelectorAll("h1")].some((el) => {
      const rect = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none";
    });
  }, { timeout }).catch(() => {});
  await page.evaluate(() => {
    if (document.fonts && document.fonts.ready) return document.fonts.ready.catch(() => {});
    return null;
  }).catch(() => {});
  await page.waitForFunction(() => {
    const pill = document.querySelector(".gateway-pill");
    return !pill || !String(pill.className || "").includes("checking");
  }, { timeout: 6000 }).catch(() => {});
  // Wait for route data loaders/skeletons (page-level aria-busy regions) so
  // screenshots capture settled content rather than a transient skeleton.
  await page.waitForFunction(
    () => !document.querySelector('[aria-busy="true"]') && !document.querySelector(".wr-skeleton"),
    { timeout: 8000 },
  ).catch(() => {});
  await page.waitForTimeout(Number(process.env.QA_SETTLE_MS || 520));
}

async function maskDynamicVersionText(page) {
  await page.evaluate((selectors) => {
    for (const el of document.querySelectorAll(selectors.join(","))) {
      el.style.setProperty("visibility", "hidden", "important");
    }
  }, MASK_SELECTORS);
}

async function runVisualDiff() {
  const cli = parseCli(process.argv.slice(2));
  const updateBaselines = cli["update-baselines"] === true;
  const runId = cli["run-id"] || process.env.RUN_ID || `warm-relay-visual-${new Date().toISOString().replace(/[:.]/g, "-")}`;
  const outDir = resolveOutDir(cli["out-dir"] || process.env.OUT_DIR, runId);
  const baseUrl = String(cli["base-url"] || process.env.BASE_URL || "http://127.0.0.1:20128").replace(/\/+$/, "");
  const password = process.env.QA_PASSWORD || "";
  if (!password) {
    throw new Error("QA_PASSWORD is required. Export it from the approved secret store; never commit it.");
  }
  const screensDir = path.join(outDir, OUTPUT_SCREENS_SUBDIR);
  const diffsDir = path.join(outDir, "diffs");
  fs.mkdirSync(screensDir, { recursive: true });

  const report = {
    schemaVersion: 1,
    runId,
    baseUrl,
    startedAt: new Date().toISOString(),
    finishedAt: null,
    durationMs: null,
    options: DIFF_OPTIONS,
    maxChangedRatio: MAX_CHANGED_RATIO,
    baselineDir: BASELINE_DIR,
    expectedScreenshots: EXPECTED_SCREENSHOT_COUNT,
    updateBaselines,
    counts: {
      planned: 0,
      captured: 0,
      compared: 0,
      passed: 0,
      failed: 0,
      updated: 0,
      missingBaselines: 0,
      captureFailures: 0,
    },
    failures: [],
    edgeIssues: [],
    results: [],
    fixture: null,
    evidence: {
      outDir,
      screensDir,
      diffsDir,
      baselineDir: path.join(ROOT, BASELINE_DIR),
      reportPath: path.join(outDir, "visual-diff.json"),
    },
  };

  let fixtureSummary = null;
  try {
    fixtureSummary = await ensureWarmRelayFixture({
      baseUrl,
      password,
      log: (line) => console.log(line),
    });
    report.fixture = fixtureSummary;
  } catch (error) {
    report.failures.push({
      kind: "fixture-seed",
      message: String(error.message || error).slice(0, 300),
    });
  }

  const plan = buildScreenshotPlan();
  report.counts.planned = plan.length;
  if (plan.length !== EXPECTED_SCREENSHOT_COUNT) {
    report.failures.push({
      kind: "plan-count",
      message: `Screenshot plan expected ${EXPECTED_SCREENSHOT_COUNT}, got ${plan.length}`,
    });
  }

  const playwright = await loadPlaywright();
  const browser = await playwright.chromium.launch({ headless: process.env.QA_HEADED !== "1" });
  let imageTools = null;
  if (!updateBaselines || plan.some((item) => fs.existsSync(path.join(ROOT, item.baselineRelativePath)))) {
    try {
      imageTools = await loadImageTools();
    } catch (error) {
      if (!updateBaselines) throw error;
      report.edgeIssues.push({ kind: "image-tools-unavailable", message: error.message });
    }
  }

  try {
    const authState = await loginWithPasswordForm(browser, baseUrl, password);
    const contexts = new Map();
    let activeViewportKey = null;
    const closeContexts = async () => {
      for (const context of contexts.values()) await context.close().catch(() => {});
      contexts.clear();
    };
    const getContext = async (theme, viewport, auth) => {
      const key = `${theme}|${viewport.id}|${auth ? "auth" : "public"}`;
      if (!contexts.has(key)) {
        const context = await browser.newContext({
          viewport: { width: viewport.width, height: viewport.height },
          colorScheme: theme,
          deviceScaleFactor: 1,
          locale: "en-US",
          timezoneId: "UTC",
          storageState: auth ? authState : undefined,
        });
        await applyThemeInitScript(context, theme);
        contexts.set(key, context);
      }
      return contexts.get(key);
    };

    for (const item of plan) {
      const { route, theme, viewport } = item;
      const viewportKey = `${theme}|${viewport.id}`;
      if (activeViewportKey && activeViewportKey !== viewportKey) {
        await closeContexts();
      }
      activeViewportKey = viewportKey;
      const auth = !PUBLIC_ROUTES.includes(route);
      const currentAbs = path.join(outDir, item.currentRelativePath);
      fs.mkdirSync(path.dirname(currentAbs), { recursive: true });
      let page = null;
      try {
        const context = await getContext(theme, viewport, auth);
        page = await context.newPage();
        const targetUrl = new URL(route, baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`).href;
        const response = await page.goto(targetUrl, { waitUntil: "domcontentloaded", timeout: 30000 });
        if (!response || response.status() !== 200) {
          throw new Error(`Expected HTTP 200 for ${route}, got ${response ? response.status() : null}`);
        }
        await waitForScreenshotReady(page);
        if (MASK_DYNAMIC_VERSION) await maskDynamicVersionText(page);
        await page.screenshot({
          path: currentAbs,
          fullPage: false,
          animations: "disabled",
          caret: "hide",
        });
        report.counts.captured += 1;

        const baselineAbs = path.join(ROOT, item.baselineRelativePath);
        if (updateBaselines) {
          fs.mkdirSync(path.dirname(baselineAbs), { recursive: true });
          fs.copyFileSync(currentAbs, baselineAbs);
          report.counts.updated += 1;
          report.results.push({
            route,
            theme,
            viewport: viewport.id,
            kind: item.kind,
            baselinePath: item.baselineRelativePath,
            currentPath: item.currentRelativePath,
            updated: true,
          });
          continue;
        }
        if (!fs.existsSync(baselineAbs)) {
          report.counts.missingBaselines += 1;
          report.failures.push({
            kind: "baseline-missing",
            route,
            theme,
            viewport: viewport.id,
            baselinePath: item.baselineRelativePath,
            currentPath: item.currentRelativePath,
            message: `Baseline missing: ${item.baselineRelativePath}. Generate only with explicit --update-baselines and review.`,
          });
          report.results.push({
            route,
            theme,
            viewport: viewport.id,
            kind: item.kind,
            baselinePath: item.baselineRelativePath,
            currentPath: item.currentRelativePath,
            status: "baseline-missing",
          });
          continue;
        }
        if (!imageTools) {
          try {
            imageTools = await loadImageTools();
          } catch (error) {
            throw error;
          }
        }
        const { pixelmatch, PNG } = imageTools;
        const baselineImg = PNG.sync.read(fs.readFileSync(baselineAbs));
        const currentImg = PNG.sync.read(fs.readFileSync(currentAbs));
        if (baselineImg.width !== currentImg.width || baselineImg.height !== currentImg.height) {
          report.counts.compared += 1;
          report.counts.failed += 1;
          report.failures.push({
            kind: "dimension-mismatch",
            route,
            theme,
            viewport: viewport.id,
            baselinePath: item.baselineRelativePath,
            currentPath: item.currentRelativePath,
            baselineSize: { width: baselineImg.width, height: baselineImg.height },
            currentSize: { width: currentImg.width, height: currentImg.height },
          });
          report.results.push({
            route,
            theme,
            viewport: viewport.id,
            kind: item.kind,
            baselinePath: item.baselineRelativePath,
            currentPath: item.currentRelativePath,
            status: "dimension-mismatch",
          });
          continue;
        }
        const diffImg = new PNG({ width: currentImg.width, height: currentImg.height });
        const changedPixels = pixelmatch(
          baselineImg.data,
          currentImg.data,
          diffImg.data,
          currentImg.width,
          currentImg.height,
          DIFF_OPTIONS,
        );
        const totalPixels = currentImg.width * currentImg.height;
        const changedRatio = totalPixels > 0 ? changedPixels / totalPixels : 0;
        report.counts.compared += 1;
        const passed = changedRatio <= MAX_CHANGED_RATIO;
        if (passed) {
          report.counts.passed += 1;
        } else {
          report.counts.failed += 1;
          const diffAbs = path.join(outDir, "diffs", theme, viewport.id, `${routeSlug(route)}.png`);
          fs.mkdirSync(path.dirname(diffAbs), { recursive: true });
          fs.writeFileSync(diffAbs, PNG.sync.write(diffImg));
          report.failures.push({
            kind: "pixel-diff",
            route,
            theme,
            viewport: viewport.id,
            baselinePath: item.baselineRelativePath,
            currentPath: item.currentRelativePath,
            diffPath: path.relative(outDir, diffAbs).replace(/\\/g, "/"),
            changedPixels,
            totalPixels,
            changedRatio: Number(changedRatio.toFixed(6)),
            maxChangedRatio: MAX_CHANGED_RATIO,
            options: DIFF_OPTIONS,
            message: `${theme}/${viewport.id}/${route} changed ${(changedRatio * 100).toFixed(3)}% > ${(MAX_CHANGED_RATIO * 100).toFixed(2)}% (${changedPixels} px)`,
          });
        }
        report.results.push({
          route,
          theme,
          viewport: viewport.id,
          kind: item.kind,
          baselinePath: item.baselineRelativePath,
          currentPath: item.currentRelativePath,
          changedPixels,
          totalPixels,
          changedRatio: Number(changedRatio.toFixed(6)),
          status: passed ? "pass" : "fail",
        });
      } catch (error) {
        report.counts.captureFailures += 1;
        report.failures.push({
          kind: "capture-failed",
          route,
          theme,
          viewport: viewport.id,
          message: String(error.message || error).slice(0, 300),
        });
      } finally {
        if (page) await page.close().catch(() => {});
      }
    }
    await closeContexts();
  } finally {
    await browser.close().catch(() => {});
  }

  if (report.counts.captured !== EXPECTED_SCREENSHOT_COUNT) {
    report.failures.push({
      kind: "capture-count",
      message: `Expected ${EXPECTED_SCREENSHOT_COUNT} captures, got ${report.counts.captured}`,
    });
  }
  report.finishedAt = new Date().toISOString();
  report.durationMs = new Date(report.finishedAt).getTime() - new Date(report.startedAt).getTime();
  report.status = report.failures.length === 0 ? "PASS" : "FAIL";
  fs.writeFileSync(report.evidence.reportPath, `${JSON.stringify(report, null, 2)}\n`);
  console.log(`[warm-relay-visual-diff] planned=${report.counts.planned} captured=${report.counts.captured} compared=${report.counts.compared} passed=${report.counts.passed} failed=${report.counts.failed} updated=${report.counts.updated} missing=${report.counts.missingBaselines} status=${report.status} report=${report.evidence.reportPath}`);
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
  runVisualDiff()
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error) => {
      console.error(`[warm-relay-visual-diff] FAILED: ${error.message}`);
      process.exitCode = 1;
    });
}
