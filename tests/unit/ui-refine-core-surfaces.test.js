// W2 core operator surfaces: Providers, Usage, Endpoint, Combos, CLI Tools.
// Source plus one real component render for the CLI wizard default selection.
import React from "react";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { transformSync } from "@babel/core";
import presetReact from "next/dist/compiled/babel/preset-react";
import transformModulesCommonjs from "next/dist/compiled/babel/plugin-transform-modules-commonjs";
import { describe, expect, it } from "vitest";

const ROOT = new URL("../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, ROOT), "utf8");
const DASH = "src/app/(dashboard)/dashboard/";

describe("Providers W2 recomposition", () => {
  const src = read(`${DASH}providers/page.js`);

  it("puts Provider lanes before the collapsible pinned custom endpoints section", () => {
    expect(src.indexOf('aria-labelledby="provider-lanes-title"')).toBeGreaterThan(-1);
    expect(src.indexOf('aria-labelledby="pinned-route-lanes-title"')).toBeGreaterThan(
      src.indexOf('aria-labelledby="provider-lanes-title"'),
    );
    expect(src).toContain("pinnedTotal <= 3");
    expect(src).toContain("aria-expanded={pinnedExpanded}");
    expect(src).not.toContain("stay above the registry");
  });

  it("has one Add endpoint menu with both compatible choices and no duplicate pinned actions", () => {
    expect(src.match(/>Add endpoint</g) || []).toHaveLength(1);
    expect(src.match(/>OpenAI compatible</g) || []).toHaveLength(1);
    expect(src.match(/>Anthropic compatible</g) || []).toHaveLength(1);
    expect(src).toContain('aria-haspopup="menu"');
    expect(src).toContain("aria-expanded={addMenuOpen}");
    expect(src).toContain('id="add-endpoint-trigger"');
    expect(src).toContain('role="menu"');
    expect(src).toContain("Escape");
    expect(src).toContain("pointerdown");
    expect(src).toContain("ArrowDown");
    expect(src).toContain("ArrowUp");
  });

  it("uses one compact filter model with status and error class counts and reset search", () => {
    expect(src).not.toContain("<select");
    expect(src).not.toContain("STATUS_FILTER_OPTIONS");
    expect(src).toContain('aria-label="Provider filters"');
    expect(src).toContain('aria-label="Connection status filter"');
    expect(src).toContain('aria-label="Error class filter"');
    expect(src).toContain("matchesStatusFilter");
    expect(src).not.toContain("opacity-60");
    expect(src).not.toContain("data-zero");
    expect(src).toContain("visibleErrorClassFilters");
    expect(src).toContain("filter.count > 0 || errorClassFilter === filter.id");
    expect(src).toContain("No errors");
    expect(src).toContain("clearFilters");
    expect(src).toContain('setSearchQuery("")');
    expect(src).toContain("No providers match");
    expect(src).toMatch(/<ModelAvailabilityBadge\s*\/>/);
  });

  it("uses the default 56px row height and keeps two hit-target provider links", () => {
    expect(src).toContain("min-h-[var(--row-h-default)]");
    expect(src).not.toContain("--row-h-comfortable");
    const links = [...src.matchAll(/<Link href=\{providerHref\} className="([^"]+)"/g)].map((match) => match[1]);
    expect(links).toHaveLength(2);
    expect(links.filter((cls) => /\bhit-target\b/.test(cls))).toHaveLength(2);
  });
});

describe("Usage W2 recomposition", () => {
  const page = read(`${DASH}usage/page.js`);
  const dashboard = read(`${DASH}usage/components/UsageDashboard.js`);
  const chart = read(`${DASH}usage/components/UsageChart.js`);

  it("labels the View and Range and scope control groups and drops stale Live updates copy", () => {
    expect(page).toContain('aria-labelledby="usage-view-group"');
    expect(page).toContain('aria-labelledby="usage-scope-group"');
    expect(page).toContain('role="group" aria-label="Usage metric"');
    expect(page).toContain('role="group" aria-label="Usage period"');
    expect(page).not.toContain("Live updates");
    expect(page).toContain("Recorded usage");
    expect(page).toMatch(/<SegmentedControl/);
  });

  it("stacks the custom range on mobile and bounds the desktop date grid", () => {
    expect(page).toMatch(/<form[\s\S]*?className="grid min-w-0 grid-cols-1/);
    expect(page).toContain("sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]");
    expect(page).toContain("lg:grid-cols-[minmax(0,22rem)_minmax(0,22rem)_auto]");
    for (const id of ["usage-start", "usage-end"]) {
      expect(page).toContain(`id="${id}"`);
    }
    expect(page).toMatch(/min-h-\[var\(--touch-min\)\] w-full min-w-0 max-w-full/);
  });

  it("removes the stale LIVE marker and renders a true Breakdown empty state", () => {
    expect(dashboard).not.toContain(">LIVE<");
    expect(dashboard).toContain('aria-label="Recent requests table"');
    expect(dashboard).toContain("!breakdownMetric.hasRows || !config?.groups?.length");
    expect(dashboard).toContain("No measured cost for this period");
    expect(dashboard).toContain("No token counts for this period");
  });

  it("uses Warm Relay chart series tokens instead of hardcoded indigo and amber", () => {
    const css = read("src/app/globals.css");
    expect(chart).toContain('stroke="var(--chart-series-primary)"');
    expect(chart).toContain('stroke="var(--chart-series-secondary)"');
    expect(chart).toContain('fill="var(--chart-series-primary)"');
    expect(chart).toContain('fill="var(--chart-series-secondary)"');
    expect(chart).not.toContain("stopColor");
    expect(chart).not.toMatch(/#(?:6366f1|f59e0b)/i);
    expect(css).toMatch(/--chart-series-primary:\s*var\(--chart-1\)/);
    expect(css).toMatch(/--chart-series-secondary:\s*var\(--chart-2\)/);
  });
});

describe("Endpoint W2 single Open settings action", () => {
  const page = read(`${DASH}endpoint/EndpointPageClient.js`);

  it("keeps one contextual Open settings action in the SecurityWarning banner", () => {
    expect(page.match(/Open settings/g) || []).toHaveLength(1);
    expect(page.match(/href:\s*"\/dashboard\/profile"/g) || []).toHaveLength(1);
    expect(page).not.toContain('<a href="/dashboard/profile"');
    expect(page).toContain("Local gateway");
    expect(page).toMatch(/<Badge[^>]*>\s*Configured\s*<\/Badge>/);
  });
});

describe("Combos W2 routes first and routing model disclosure", () => {
  const src = read(`${DASH}combos/page.js`);

  it("puts the routes list before a collapsed Routing model disclosure and capacity adapters last", () => {
    const routes = src.indexOf('aria-labelledby="combo-track-title"');
    const disclosure = src.search(/<Disclosure\b|<details\b/);
    const capacity = src.indexOf('aria-labelledby="capacity-route-title"');
    expect(routes).toBeGreaterThan(-1);
    expect(disclosure).toBeGreaterThan(routes);
    expect(capacity).toBeGreaterThan(disclosure);
    expect(src).toContain('id="routing-model"');
    if (src.includes("<Disclosure")) {
      expect(src).not.toMatch(/<Disclosure[^>]*\bdefaultOpen\b/);
      expect(read("src/shared/components/Disclosure.js")).toContain("defaultOpen = false");
    } else {
      expect(src).not.toMatch(/<details[^>]*\bopen\b/);
    }
    expect(src).toContain("Routing model");
    expect(src).toContain("Try each model in order until one succeeds.");
    expect(src).toContain("Rotate the starting model across requests.");
    expect(src).toContain("Run the panel in parallel, then ask a judge to synthesize.");
  });
});

describe("CLI Tools W2 preferred client default and single visible guide link", () => {
  const SRC = read(`${DASH}cli-tools/components/SetupWizardCard.js`);

  function compileWizard() {
    const states = [];
    let cursor = 0;
    const fakeReact = {
      ...React,
      useState: (initial) => {
        const index = cursor++;
        if (!(index in states)) states[index] = typeof initial === "function" ? initial() : initial;
        return [states[index], (next) => { states[index] = typeof next === "function" ? next(states[index]) : next; }];
      },
      useEffect: () => {},
      useRef: (current) => ({ current }),
      useSyncExternalStore: () => "https://gw.example.test",
    };
    const Link = ({ children, ...props }) => React.createElement("a", props, children);
    const mocks = {
      "next/link": { __esModule: true, default: Link },
      "@/shared/components/Icon": { __esModule: true, default: ({ name }) => React.createElement("span", { "data-icon": name }) },
      "@/shared/constants/cliScanTargets": { CLI_SCAN_TARGETS: {} },
    };
    const source = read(`${DASH}cli-tools/components/SetupWizardCard.js`);
    const code = transformSync(source, {
      filename: "SetupWizardCard.js",
      presets: [[presetReact, { runtime: "classic" }]],
      plugins: [transformModulesCommonjs],
    }).code;
    const mod = { exports: {} };
    new Function("require", "module", "exports", "React", code)((name) => {
      if (name === "react") return fakeReact;
      if (name in mocks) return mocks[name];
      throw new Error(`Unexpected wizard import: ${name}`);
    }, mod, mod.exports, fakeReact);
    return {
      render: (props) => {
        cursor = 0;
        return mod.exports.default(props);
      },
    };
  }

  function findElement(node, predicate) {
    if (!node || typeof node !== "object") return null;
    if (Array.isArray(node)) {
      for (const child of node) {
        const found = findElement(child, predicate);
        if (found) return found;
      }
      return null;
    }
    if (predicate(node)) return node;
    return findElement(React.Children.toArray(node.props?.children), predicate);
  }

  it("defaults to the first client with a declared copyable setup while keeping KRouter9 selectable", () => {
    expect(SRC).toContain("hasDeclaredCopyableSetup");
    expect(SRC).toMatch(/visibleTools\.find\(hasDeclaredCopyableSetup\) \|\| visibleTools\[0\]/);
    const wizard = compileWizard();
    const tools = [
      { id: "krouter9", name: "KRouter9" },
      { id: "claude", name: "Claude Code", envVars: { baseUrl: "ANTHROPIC_BASE_URL" } },
    ];
    const first = renderToStaticMarkup(wizard.render({ tools }));
    expect(first).toContain('<option value="claude" selected="">Claude Code</option>');
    expect(first).not.toContain('<option value="krouter9" selected="">');
    expect(first).toContain("export ANTHROPIC_BASE_URL=&quot;https://gw.example.test/v1&quot;");

    const tree = wizard.render({ tools });
    const select = findElement(tree, (node) => node.type === "select" && node.props?.id === "setup-tool-select");
    expect(select).toBeTruthy();
    select.props.onChange({ target: { value: "krouter9" } });
    const selected = renderToStaticMarkup(wizard.render({ tools }));
    expect(selected).toContain('<option value="krouter9" selected="">KRouter9</option>');
    expect(selected).toContain("Not scanned: no local detector");
    expect(selected).toContain("No scanner registered for this client.");
    expect(selected).toContain("No copy-paste snippet is declared for this client.");
  });

  it("falls back to the first visible tool and shows one guide link at a time", () => {
    const wizard = compileWizard();
    const plain = [{ id: "krouter9", name: "KRouter9" }, { id: "other", name: "Other" }];
    const selected = renderToStaticMarkup(wizard.render({ tools: plain }));
    expect(selected).toContain('<option value="krouter9" selected="">KRouter9</option>');
    expect(selected).toContain('href="/dashboard/cli-tools/krouter9"');
    expect(selected).not.toContain('href="#tool-krouter9"');

    const withSnippet = renderToStaticMarkup(wizard.render({
      tools: [{ id: "claude", name: "Claude Code", envVars: { baseUrl: "ANTHROPIC_BASE_URL" } }],
    }));
    expect(withSnippet).toContain('href="#tool-claude"');
    expect(withSnippet).not.toContain('href="/dashboard/cli-tools/claude"');
  });
});
