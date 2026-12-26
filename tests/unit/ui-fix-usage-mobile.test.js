// Usage mobile layout and labels: no main-level horizontal overflow at mobile
// widths, Route activity stacks below xl, tables pin their first column, and
// the Recent requests region is labelled truthfully without em dashes.
import React from "react";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { transformSync } from "@babel/core";
import presetReact from "next/dist/compiled/babel/preset-react";
import transformModulesCommonjs from "next/dist/compiled/babel/plugin-transform-modules-commonjs";
import { describe, expect, it, vi } from "vitest";

const ROOT = new URL("../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, ROOT), "utf8");

function compile(file, mocks, reactModule = React) {
  const sourcePath = new URL(`../../src/app/(dashboard)/dashboard/usage/${file}`, import.meta.url);
  const compiled = transformSync(readFileSync(sourcePath, "utf8"), {
    filename: sourcePath.pathname,
    presets: [[presetReact, { runtime: "classic" }]],
    plugins: [transformModulesCommonjs],
  }).code;
  const loaded = { exports: {} };
  new Function("require", "module", "exports", "React", compiled)(
    (specifier) => {
      if (specifier === "react") return reactModule;
      if (!(specifier in mocks)) throw new Error(`Unexpected usage import: ${specifier}`);
      return mocks[specifier];
    },
    loaded,
    loaded.exports,
    React,
  );
  return loaded.exports;
}

function hookReact(initialValues = []) {
  let stateIndex = 0;
  return {
    ...React,
    useCallback: (callback) => callback,
    useEffect: () => undefined,
    useMemo: (factory) => factory(),
    useRef: (current) => ({ current }),
    useState: (initial) => {
      const index = stateIndex++;
      const value = index < initialValues.length
        ? initialValues[index]
        : typeof initial === "function" ? initial() : initial;
      return [value, vi.fn()];
    },
  };
}

describe("Usage mobile containment", () => {
  it("UsageDashboard renders single-column Route activity and a labelled pinned Recent requests table", () => {
    const stats = {
      totalRequests: 1,
      totalPromptTokens: 12,
      totalCompletionTokens: 7,
      totalCost: 0.1,
      byModel: {},
      byAccount: {},
      byApiKey: {},
      byEndpoint: {},
      pending: {},
      activeRequests: [],
      recentRequests: [{
        timestamp: new Date().toISOString(),
        status: "OK",
        model: "model-a",
        provider: "provider-a",
        promptTokens: 12,
        completionTokens: 7,
      }],
    };
    const fakeReact = hookReact(["model", stats, [], false, false, "", false]);
    const { default: UsageDashboard } = compile("components/UsageDashboard.js", {
      "next/link": ({ children }) => React.createElement("a", null, children),
      "next/navigation": { useRouter: () => ({ replace: vi.fn() }), useSearchParams: () => new URLSearchParams() },
      "@/shared/components/LoadFailedState": () => null,
      "@/shared/components/Badge": ({ children }) => React.createElement("span", null, children),
      "lucide-react": { CircleCheck: () => null, CircleX: () => null },
      "@/shared/constants/providers": { AI_PROVIDERS: {}, FREE_PROVIDERS: {} },
      "./OverviewCards": { __esModule: true, default: () => null },
      "./UsageChart": { __esModule: true, default: () => null },
      "./UsageTable": { __esModule: true, default: () => null, fmt: String, fmtTime: String },
      "next/dynamic": { __esModule: true, default: () => () => null },
    }, fakeReact);
    const html = renderToStaticMarkup(UsageDashboard({ period: "today", mode: "costs" }));

    expect(html).toContain('role="region" aria-label="Recent requests table"');
    expect(html).not.toContain("Usage breakdown table");
    expect(html).toContain('class="usage-activity-grid gap-0"');
    expect(html).not.toContain("xl:grid-cols-[minmax(0,2fr)_minmax(320px,1fr)]");
    expect(html).toContain('class="usage-data-table usage-table w-full min-w-[520px] table-fixed border-collapse"');
    expect(html).toContain('class="px-2 py-2 text-end">In / out</th>');
    expect(html).toContain('class="px-2 py-2 text-end">Time</th>');
    expect(html).not.toContain("text-right");
    expect(html).not.toContain("sticky left-0");
    expect(html).toContain("min-w-0 max-w-full");
    expect(html).not.toContain("\u2014");
  });

  it("Recent requests table fits the Route activity panel without clipping Time or In / out", () => {
    const src = read("src/app/(dashboard)/dashboard/usage/components/UsageDashboard.js");
    expect(src).toContain("w-full min-w-[520px] table-fixed border-collapse");
    expect(src).not.toContain("min-w-[320px]");
    expect(src).not.toContain("min-w-[430px]");
    const colgroup = src.match(/<colgroup>[\s\S]*?<\/colgroup>/)?.[0] || "";
    const widths = [...colgroup.matchAll(/w-\[(\d+)%\]/g)].map((match) => Number(match[1]));
    expect(widths).toHaveLength(6);
    expect(widths.reduce((sum, width) => sum + width, 0)).toBe(100);
    expect(widths[0]).toBeGreaterThanOrEqual(20);
    expect(widths[4]).toBeGreaterThanOrEqual(24);
    expect(widths[5]).toBeGreaterThanOrEqual(15);
    const tableWidth = Number(src.match(/min-w-\[(\d+)px\] table-fixed/)?.[1]);
    expect(widths[4] / 100 * tableWidth).toBeGreaterThanOrEqual(110);
    expect(src).toMatch(/px-2 py-2 text-end">Time<\/th>/);
    expect(src).toMatch(/px-2 py-2 text-end">In \/ out<\/th>/);
    expect(src).not.toMatch(/\btext-right\b/);
    expect(src).not.toContain("sticky left-0");
  });

  it("UsageDashboard source has no em dash and keeps layout width constrained", () => {
    const src = read("src/app/(dashboard)/dashboard/usage/components/UsageDashboard.js");
    expect(src).not.toContain("\u2014");
    expect(src).toMatch(/className="w-full min-w-0 max-w-full space-y-/);
    expect(src).toMatch(/className="usage-activity-grid gap-0"/);
    expect(src).toMatch(/min-h-\[320px\] w-full min-w-0 max-w-full overflow-hidden/);
    expect(src).toMatch(/max-h-\[430px\] w-full max-w-full overflow-auto/);
    const css = read("src/app/globals.css");
    expect(css).toMatch(/\.usage-activity-grid\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\)/);
    expect(css).toMatch(/@media \(min-width: 1536px\)\s*\{\s*\.usage-activity-grid\s*\{\s*grid-template-columns:\s*minmax\(0, 2fr\) minmax\(520px, 1fr\)/);
  });

  it("UsageTable labels its scroll region and pins the first column", () => {
    const src = read("src/app/(dashboard)/dashboard/usage/components/UsageTable.js");
    expect(src).toContain('role="region" aria-label="Usage breakdown table"');
    expect(src).toContain("usage-table");
    expect(src).toMatch(/w-full max-w-full overflow-x-auto overscroll-x-contain/);
    const css = read("src/app/globals.css");
    expect(css).toMatch(/\.usage-table-scroll\s*\{[^}]*overflow-x:\s*auto;[^}]*overscroll-behavior-x:\s*contain;/);
    const stickyRule = css.match(
      /\.usage-data-table thead th:first-child,\s*\.usage-data-table tbody td:first-child,\s*\.usage-table thead th:first-child,\s*\.usage-table tbody td:first-child\s*\{([^}]*)\}/,
    )?.[1];
    expect(stickyRule).toBeDefined();
    expect(stickyRule).toMatch(/position:\s*sticky;\s*inset-inline-start:\s*0;\s*left:\s*auto;/);
    expect(stickyRule).not.toMatch(/(^|[;\s])left:\s*0\s*;/);
    expect(stickyRule).toMatch(/max-width:\s*min\(14rem,\s*36vw\);/);
    expect(stickyRule).toMatch(/overflow:\s*hidden;/);
    expect(stickyRule).toMatch(/text-overflow:\s*ellipsis;/);
    expect(stickyRule).toMatch(/border-inline-end:\s*1px solid var\(--border-subtle\);/);
    expect(css).toMatch(/@media \(max-width: 479\.98px\) \{\s*\.usage-data-table thead th:first-child,[\s\S]*?position:\s*static;\s*inset-inline-start:\s*auto;/);
  });

  it("topology and chart wrappers cannot widen the Usage surface", () => {
    const topology = read("src/app/(dashboard)/dashboard/usage/components/ProviderTopology.js");
    expect(topology).toMatch(/ref=\{containerRef\} className="[^"]*w-full min-w-0 max-w-full overflow-hidden/);
    const chart = read("src/app/(dashboard)/dashboard/usage/components/UsageChart.js");
    expect(chart).toMatch(/className="flex w-full min-w-0 max-w-full flex-col gap-3 overflow-hidden/);
    expect(chart).toMatch(/className="w-full min-w-0 max-w-full overflow-hidden"/);
  });
});
