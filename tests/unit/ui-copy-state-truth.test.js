// Regression guard for the approved copy/state-truth fixes:
// - no em dash (U+2014) in user-facing strings/JSX text under the dashboard UI
// - CLI Tools labels are honest about the catalog and guide flow
// - Header gateway states are truthful, race guarded, no h1, no Last checked;
//   GatewayStatusPill owns the live status and sticky ServiceBanner owns Retry
// - ConnectionRow separates enabled state from last-test error
// - endpoint row defaults to Configured, not an unverified Reachable claim
import React from "react";
import PropTypes from "prop-types";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import { parseSync, traverse, transformSync } from "@babel/core";
import presetReact from "next/dist/compiled/babel/preset-react";
import transformModulesCommonjs from "next/dist/compiled/babel/plugin-transform-modules-commonjs";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  normalizeErrorClass,
  errorClassLabel,
  displayConnectionError,
} from "../../src/shared/utils/errorClass.js";

const root = new URL("../../", import.meta.url);
const read = (file) => readFileSync(new URL(file, root), "utf8");
const DASH = "src/app/(dashboard)/";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function walk(dir) {
  const abs = fileURLToPath(new URL(dir, root));
  return readdirSync(abs).flatMap((name) => {
    const full = join(abs, name);
    const rel = join(dir, name);
    return statSync(full).isDirectory()
      ? walk(rel)
      : name.endsWith(".js") || name.endsWith(".jsx")
        ? [rel]
        : [];
  });
}

describe("R-02 copy: no em dash in user-facing UI strings", () => {
  it("has zero U+2014 characters in string literals, template text, or JSX text", () => {
    const files = [
      ...walk(DASH),
      ...walk("src/app").filter((file) => !file.startsWith(DASH)),
      ...walk("src/shared/components"),
      "src/shared/constants/cliTools.js",
      "src/shared/constants/skills.js",
    ].filter((file) => !file.endsWith("UsageDashboard.js"));
    const hits = [];
    for (const file of files) {
      const source = read(file);
      if (!source.includes("\u2014")) continue;
      const ast = parseSync(source, {
        filename: file,
        presets: [[presetReact, { runtime: "classic" }]],
        babelrc: false,
        configFile: false,
      });
      const report = (node, value) => {
        if (value.includes("\u2014")) {
          hits.push(`${relative(".", file)}:${node.loc?.start.line || "?"} ${JSON.stringify(value.slice(0, 80))}`);
        }
      };
      traverse(ast, {
        StringLiteral(path) { report(path.node, path.node.value); },
        TemplateElement(path) { report(path.node, path.node.value.raw); },
        JSXText(path) { report(path.node, path.node.value); },
      });
    }
    expect(hits).toEqual([]);
  });

  it("uses '-' placeholders instead of em dashes in usage/request tables", () => {
    expect(read(`${DASH}dashboard/usage/components/UsageTable.js`)).not.toContain('"—"');
    expect(read(`${DASH}dashboard/usage/components/RequestDetailsTab.js`)).not.toContain('"—"');
    expect(read("src/shared/components/UsageStats.js")).not.toContain(">—<");
  });
});

describe("CLI Tools copy tells the truth about setup and catalog state", () => {
  const page = read(`${DASH}dashboard/cli-tools/CLIToolsPageClient.js`);
  const wizard = read(`${DASH}dashboard/cli-tools/components/SetupWizardCard.js`);
  const summary = read(`${DASH}dashboard/cli-tools/components/ToolSummaryCard.js`);

  it("renames the overclaims to Client setup and Registered clients", () => {
    expect(page).toContain(">Client setup</h1>");
    expect(page).toContain(">Registered clients</h2>");
    expect(page).not.toContain("One-Click Setup");
    expect(page).not.toContain("Installed clients");
  });

  it("uses the standard page heading scale for Client setup", () => {
    expect(page).toMatch(/<h1 className="[^"]*\btext-title\b[^"]*">Client setup<\/h1>/);
  });

  it("keeps the default no-detector/no-snippet state honest with a guide next step and disabled Copy", () => {
    expect(wizard).toContain("Not scanned: no local detector");
    expect(wizard).toContain("No scanner registered for this client.");
    expect(wizard).toContain("No copy-paste snippet is declared for this client.");
    expect(wizard).toContain("disabled={!snippet}");
    expect(wizard).toContain("href={`/dashboard/cli-tools/${selectedToolId}`}");
    expect(wizard).toContain("setup guide");
    expect(wizard).not.toContain("One-Click");
  });

  it("wraps a missing-snippet message instead of clipping it in pre", () => {
    expect(wizard).toMatch(/snippet \? "overflow-x-auto" : "whitespace-pre-wrap break-words"/);
    expect(wizard).toContain("min-w-0 flex-1 break-words whitespace-pre-wrap");
  });

  it("does not repeat the row description as its endpoint details", () => {
    expect(summary).toContain("endpoint !== tool.description");
    expect(summary).toContain("showEndpoint");
    expect(summary).not.toContain("tool.settingsFile ||\n    tool.description");
  });
});

// Small hook harness for Header (strict-mode-safe: exposes effects + cleanups).
function createHarness(file, { exportNames = [], mocks = {} } = {}) {
  const states = [];
  const refs = [];
  const effects = [];
  let cursor = 0;
  let refCursor = 0;
  const testReact = {
    ...React,
    useCallback: (callback) => callback,
    useMemo: (factory) => factory(),
    useEffect: (effect) => effects.push(effect),
    useRef: (value) => refs[refCursor++] || (refs[refCursor - 1] = { current: value }),
    useState: (initial) => {
      const index = cursor++;
      if (!(index in states)) states[index] = typeof initial === "function" ? initial() : initial;
      return [states[index], (next) => { states[index] = typeof next === "function" ? next(states[index]) : next; }];
    },
  };
  let source = read(file);
  if (exportNames.length) source += `\nexport { ${exportNames.join(", ")} };`;
  const code = transformSync(source, {
    filename: file,
    presets: [[presetReact, { runtime: "classic" }]],
    plugins: [transformModulesCommonjs],
  }).code;
  const mod = { exports: {} };
  const passthrough = ({ children }) => children ?? null;
  const stubModule = new Proxy({ __esModule: true, default: passthrough }, { get: (object, key) => object[key] || passthrough });
  new Function("require", "module", "exports", "React", code)((name) => {
    if (name === "react") return testReact;
    if (name in mocks) return { __esModule: true, ...mocks[name] };
    return stubModule;
  }, mod, mod.exports, testReact);
  return {
    states,
    render: (props = {}, name = "default") => {
      cursor = 0;
      refCursor = 0;
      effects.length = 0;
      return mod.exports[name](props);
    },
    runEffects: () => {
      const cleanups = [];
      for (const effect of [...effects]) {
        const cleanup = effect();
        if (typeof cleanup === "function") cleanups.push(cleanup);
      }
      return cleanups;
    },
  };
}

function nodesOf(node, predicate, out = []) {
  if (!node || typeof node !== "object") return out;
  if (Array.isArray(node)) {
    for (const child of node) nodesOf(child, predicate, out);
    return out;
  }
  if (predicate(node)) out.push(node);
  for (const child of React.Children.toArray(node.props?.children)) nodesOf(child, predicate, out);
  return out;
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const gatewayPillHarness = createHarness("src/shared/components/GatewayStatusPill.js");
const serviceBannerHarness = createHarness("src/shared/components/ServiceBanner.js");

function headerMocks(pathname) {
  return {
    "next/navigation": { usePathname: () => pathname },
    "./GatewayStatusPill": { default: (props) => gatewayPillHarness.render(props) },
    "@/shared/constants/config": {
      APP_CONFIG: { version: "0.0.0" },
      OAUTH_PROVIDERS: {},
      APIKEY_PROVIDERS: { antigravity: { id: "antigravity", name: "Antigravity" } },
    },
    "@/shared/constants/providers": { MEDIA_PROVIDER_KINDS: [], AI_PROVIDERS: {} },
    "@/shared/utils/providerIcon": { getProviderIconSrc: () => "" },
    "@/i18n/runtime": { translate: (value) => value },
  };
}

function headerHarness(pathname) {
  return createHarness("src/shared/components/Header.js", { mocks: headerMocks(pathname) });
}

function gatewayHealthHarness() {
  return createHarness("src/shared/components/Header.js", { mocks: headerMocks("/dashboard/usage") });
}

describe("Header gateway state truthfulness and heading semantics", () => {
  it("renders GatewayStatusPill as a non-interactive status region for all five Warm Relay states", () => {
    const labels = {
      checking: "Checking gateway",
      healthy: "Gateway healthy",
      stale: "Gateway status stale",
      degraded: "Gateway degraded",
      unreachable: "Gateway unreachable",
    };
    for (const [state, label] of Object.entries(labels)) {
      const html = renderToStaticMarkup(gatewayPillHarness.render({ state, version: "1.2.3" }));
      expect(html, state).toContain(`gateway-pill--${state}`);
      expect(html, state).toContain('role="status"');
      expect(html, state).toContain('aria-live="polite"');
      expect(html, state).toContain(label);
      expect(html, state).toContain("v1.2.3");
      expect(html, state).toContain(`title="${label} v1.2.3"`);
      expect(html, state).not.toContain("<button");
      expect(html, state).not.toContain("<a ");
      expect(html, state).not.toMatch(/role="button"|tabindex=/);
      expect(html, state).not.toContain("Retry");
      expect(html, state).not.toContain("Last checked");
    }
  });

  it("shows Checking gateway while health is pending, then Gateway healthy with version and no Last checked", async () => {
    const pending = [];
    vi.stubGlobal("fetch", vi.fn((url) => {
      if (String(url).endsWith("/api/health")) {
        return new Promise((resolve) => pending.push(resolve));
      }
      return Promise.resolve({ ok: true, json: async () => ({}) });
    }));
    const h = headerHarness("/dashboard/usage");
    let tree = h.render();
    expect(renderToStaticMarkup(tree)).toContain("Checking gateway");
    expect(renderToStaticMarkup(tree)).toContain("v0.0.0");
    const cleanups = h.runEffects();
    expect(pending.length).toBe(1);
    pending[0]({ ok: true });
    await flush();
    tree = h.render();
    const html = renderToStaticMarkup(tree);
    expect(html).toContain("Gateway healthy");
    expect(html).toContain("v0.0.0");
    expect(html).not.toContain("Last checked");
    expect(html).not.toContain(">Local<");
    expect(html).not.toContain("Checking gateway");
    expect(html).not.toContain("Retry");
    expect(html).not.toMatch(/<input\b/);
    cleanups.forEach((fn) => fn?.());
  });

  it("ignores a stale health response after a remount/effect re-run and keeps state truthful on retry", async () => {
    const pending = [];
    vi.stubGlobal("fetch", vi.fn((url) => {
      if (String(url).endsWith("/api/health")) {
        return new Promise((resolve) => pending.push(resolve));
      }
      return Promise.resolve({ ok: true, json: async () => ({}) });
    }));
    const h = gatewayHealthHarness();
    h.render(true, "useGatewayHealth");
    const cleanups1 = h.runEffects();
    expect(pending.length).toBe(1);
    // Strict-mode style cleanup + re-effect: first check becomes stale.
    cleanups1.forEach((cleanup) => cleanup?.());
    h.render(true, "useGatewayHealth");
    const cleanups2 = h.runEffects();
    expect(pending.length).toBe(2);
    pending[1]({ ok: true });
    await flush();
    let health = h.render(true, "useGatewayHealth");
    expect(health.state).toBe("healthy");
    expect(health.browserOffline).toBe(false);
    // Late failure from the stale request must not overwrite the healthy state.
    pending[0]({ ok: false });
    await flush();
    health = h.render(true, "useGatewayHealth");
    expect(health.state).toBe("healthy");
    // Retry triggers an immediate health check and can surface a degraded state.
    health.retry();
    expect(pending.length).toBe(3);
    pending[2]({ ok: false });
    await flush();
    health = h.render(true, "useGatewayHealth");
    expect(health.state).toBe("degraded");
    cleanups2.forEach((cleanup) => cleanup?.());
  });

  it("reports degraded and unreachable gateway states truthfully while Retry lives in the service banner", async () => {
    vi.stubGlobal("fetch", vi.fn((url) => (
      String(url).endsWith("/api/health")
        ? Promise.resolve({ ok: false })
        : Promise.resolve({ ok: true, json: async () => ({}) })
    )));
    const degraded = headerHarness("/dashboard/usage");
    degraded.render();
    const degradedCleanups = degraded.runEffects();
    await flush();
    const degradedHtml = renderToStaticMarkup(degraded.render());
    expect(degradedHtml).toContain("Gateway degraded");
    expect(degradedHtml).toContain('role="status"');
    expect(degradedHtml).not.toContain("Retry");
    expect(degradedHtml).not.toContain("Last checked");
    degradedCleanups.forEach((fn) => fn?.());

    vi.stubGlobal("fetch", vi.fn((url) => (
      String(url).endsWith("/api/health")
        ? Promise.reject(new Error("network down"))
        : Promise.resolve({ ok: true, json: async () => ({}) })
    )));
    const unreachable = headerHarness("/dashboard/usage");
    unreachable.render();
    const unreachableCleanups = unreachable.runEffects();
    await flush();
    const unreachableHtml = renderToStaticMarkup(unreachable.render());
    expect(unreachableHtml).toContain("Gateway unreachable");
    expect(unreachableHtml).not.toContain("Retry");
    expect(unreachableHtml).not.toContain("Last checked");
    unreachableCleanups.forEach((fn) => fn?.());
  });

  it("renders the sticky ServiceBanner with Retry as a sibling outside role=status", () => {
    const css = read("src/app/globals.css");
    expect(css).toMatch(/\.service-banner\s*\{[^}]*position\s*:\s*sticky[^}]*top\s*:\s*var\(--topbar-height\)/);
    const layout = read("src/shared/components/layouts/DashboardLayout.js");
    expect(layout).toMatch(/<ServiceBanner[^>]*state=\{gateway\.state\}[^>]*onRetry=\{gateway\.retry\}/);

    expect(serviceBannerHarness.render({ state: "checking" })).toBeNull();
    expect(serviceBannerHarness.render({ state: "healthy" })).toBeNull();
    const cases = [
      [{ state: "stale" }, "Gateway status is stale. The last check did not finish."],
      [{ state: "degraded" }, "Gateway is running with errors. Some requests may fail."],
      [{ state: "unreachable" }, "Gateway unreachable. Check the local server, then retry."],
      [{ state: "unreachable", browserOffline: true }, "No internet connection. Data may be stale."],
    ];
    for (const [props, copy] of cases) {
      const onRetry = vi.fn();
      const tree = serviceBannerHarness.render({ ...props, onRetry });
      const statusNodes = nodesOf(tree, (node) => node.props?.role === "status");
      expect(statusNodes, JSON.stringify(props)).toHaveLength(1);
      expect(statusNodes[0].props["aria-live"]).toBe("polite");
      expect(statusNodes[0].props.children).toBe(copy);
      expect(nodesOf(statusNodes[0], (node) => node.type === "button")).toHaveLength(0);
      const retries = nodesOf(tree, (node) => node.type === "button" && node.props?.children === "Retry");
      expect(retries).toHaveLength(1);
      const html = renderToStaticMarkup(tree);
      expect(html).toContain(copy);
      expect(html).toMatch(/role="status"[\s\S]*<\/span>\s*<button[^>]*>Retry<\/button>/);
      retries[0].props.onClick();
      expect(onRetry).toHaveBeenCalledTimes(1);
    }
  });

  it("top-bar title and current breadcrumb are not headings, so each page keeps its own h1", () => {
    for (const pathname of ["/dashboard/usage", "/dashboard", "/dashboard/providers/antigravity"]) {
      const h = headerHarness(pathname);
      const tree = h.render();
      expect(nodesOf(tree, (node) => node.type === "h1")).toHaveLength(0);
    }
    expect(read("src/shared/components/Header.js")).not.toContain("<h1");
  });

  it("every route surface owns an h1, either inline or through PageHeader", () => {
    const pageHeaderHarness = createHarness("src/shared/components/PageHeader.js", {
      mocks: { "@/shared/utils/cn": { cn: (...parts) => parts.filter(Boolean).join(" ") } },
    });
    const headerHtml = renderToStaticMarkup(pageHeaderHarness.render({
      title: "Combos",
      description: "Ordered model routes behind one alias.",
    }));
    expect(headerHtml).toMatch(/<h1 class="page-title">Combos<\/h1>/);

    const routeSurfaces = [
      `${DASH}dashboard/basic-chat/BasicChatPageClient.js`,
      `${DASH}dashboard/cli-tools/CLIToolsPageClient.js`,
      `${DASH}dashboard/cli-tools/[toolId]/ToolDetailClient.js`,
      `${DASH}dashboard/combos/page.js`,
      `${DASH}dashboard/console-log/ConsoleLogClient.js`,
      `${DASH}dashboard/endpoint/EndpointPageClient.js`,
      `${DASH}dashboard/media-providers/[kind]/page.js`,
      `${DASH}dashboard/media-providers/[kind]/[id]/page.js`,
      `${DASH}dashboard/media-providers/combo/[id]/page.js`,
      `${DASH}dashboard/media-providers/web/page.js`,
      `${DASH}dashboard/mitm/MitmPageClient.js`,
      `${DASH}dashboard/profile/page.js`,
      `${DASH}dashboard/providers/page.js`,
      `${DASH}dashboard/providers/[id]/page.js`,
      `${DASH}dashboard/providers/new/page.js`,
      `${DASH}dashboard/proxy-pools/page.js`,
      `${DASH}dashboard/pxpipe/PxpipeClient.js`,
      `${DASH}dashboard/quota/page.js`,
      `${DASH}dashboard/settings/pricing/page.js`,
      `${DASH}dashboard/skills/page.js`,
      `${DASH}dashboard/token-saver/TokenSaverClient.js`,
      `${DASH}dashboard/translator/page.js`,
      `${DASH}dashboard/usage/page.js`,
    ];
    for (const file of routeSurfaces) {
      expect(read(file), file).toMatch(/<h1\b|<PageHeader\b/);
    }
  });
});

describe("ConnectionRow renders enabled state separately from last-test error", () => {
  const file = `${DASH}dashboard/providers/[id]/ConnectionRow.js`;
  const source = read(file);
  const code = transformSync(source, {
    filename: file,
    presets: [[presetReact, { runtime: "classic" }]],
    plugins: [transformModulesCommonjs],
  }).code;
  const mod = { exports: {} };
  const Badge = ({ children, variant }) => React.createElement("span", { "data-badge": variant }, children);
  const mocks = {
    "@/shared/components/Icon": { default: () => null },
    "@/shared/utils/connectionStatus": { getStatusVariant: () => "success" },
    "@/shared/utils/errorClass": { normalizeErrorClass, errorClassLabel, displayConnectionError },
    "prop-types": { default: PropTypes },
    "@/shared/components": { Badge, Toggle: () => null, Tooltip: ({ children }) => children },
    "@/shared/hooks/useCooldownNow": { useCooldownNow: () => Date.now() },
    "./CooldownTimer": { default: () => null },
  };
  new Function("require", "module", "exports", "React", code)((name) => {
    if (name === "react") return React;
    if (name === "react-dom") return { createPortal: () => null };
    if (name === "react/jsx-runtime") return {};
    if (name in mocks) return { __esModule: true, ...mocks[name] };
    throw new Error(`Unexpected ConnectionRow import: ${name}`);
  }, mod, mod.exports, React);
  const ConnectionRow = mod.exports.default;
  const baseProps = {
    proxyPools: [],
    isOAuth: false,
    index: 0,
    isFirst: true,
    isLast: true,
    onMoveUp: () => {},
    onMoveDown: () => {},
    onToggleActive: () => {},
    onEdit: () => {},
    onDelete: () => {},
  };

  it("shows Enabled plus Last test: Auth invalid instead of contradictory active/Auth invalid badges", () => {
    const html = renderToStaticMarkup(React.createElement(ConnectionRow, {
      ...baseProps,
      connection: {
        id: "c1",
        name: "Account",
        testStatus: "active",
        isActive: true,
        lastError: "invalid api key",
        errorCode: 401,
        priority: 1,
      },
    }));
    expect(html).toContain("Enabled");
    expect(html).toContain("Last test: Auth invalid");
    expect(html).not.toContain(">active<");
  });

  it("shows Disabled for an inactive connection", () => {
    const html = renderToStaticMarkup(React.createElement(ConnectionRow, {
      ...baseProps,
      connection: { id: "c2", name: "Account", testStatus: "error", isActive: false },
    }));
    expect(html).toContain("Disabled");
  });
});

describe("duplicate warning marker and page-level search", () => {
  it("RISK_NOTICE relies on the warning Icon instead of a duplicated emoji", () => {
    const display = read("src/shared/constants/providersDisplay.js");
    expect(display).toContain('export const RISK_NOTICE = "Risk Notice: ');
    expect(display).not.toContain("\u26a0\ufe0f");
  });

  it("keeps search out of the top bar and in the providers page filter bar", () => {
    const header = read("src/shared/components/Header.js");
    expect(header).not.toContain("header-search");
    expect(header).not.toContain("registerSearch");
    expect(header).not.toContain("Search providers");
    for (const file of [...walk(DASH), ...walk("src/shared/components")]) {
      expect(read(file), file).not.toContain("registerSearch");
    }
    const providers = read(`${DASH}dashboard/providers/page.js`);
    expect(providers).not.toContain("registerSearch");
    expect(providers).toContain('htmlFor="providers-search"');
    expect(providers).toContain('placeholder="Search providers"');
    const html = renderToStaticMarkup(headerHarness("/dashboard/usage").render());
    expect(html).not.toMatch(/<input\b/);
    expect(html).not.toContain('type="search"');
  });
});
