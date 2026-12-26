// Warm Relay shell contract: collapsible desktop rail, 3-zone top bar,
// centered gateway pill, sticky service banner, toast layer, and mobile dock.
import React from "react";
import { readFileSync } from "node:fs";
import { transformSync } from "@babel/core";
import presetReact from "next/dist/compiled/babel/preset-react";
import transformModulesCommonjs from "next/dist/compiled/babel/plugin-transform-modules-commonjs";
import { describe, expect, it, vi } from "vitest";

const root = new URL("../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");
const css = read("src/app/globals.css");
const cn = (...values) => values.filter(Boolean).join(" ");

function harness(pathname, { enableTranslator = false } = {}) {
  const states = [];
  const refs = [];
  const effects = [];
  let cursor = 0;
  let refCursor = 0;
  const testReact = {
    ...React,
    useCallback: (cb) => cb,
    useMemo: (factory) => factory(),
    useEffect: (effect) => effects.push(effect),
    useRef: (value) => (refs[refCursor++] ||= { current: value }),
    useState: (initial) => {
      const index = cursor++;
      if (!(index in states)) states[index] = typeof initial === "function" ? initial() : initial;
      return [states[index], (next) => { states[index] = typeof next === "function" ? next(states[index]) : next; }];
    },
  };
  const passthrough = ({ children }) => children ?? null;
  const stubModule = new Proxy({ __esModule: true, default: passthrough }, { get: (object, key) => object[key] || passthrough });
  const ConfirmModal = () => null;
  const mocks = {
    "next/navigation": { usePathname: () => pathname },
    "next/link": { __esModule: true, default: ({ children, ...props }) => React.createElement("a", props, children) },
    "next/image": { __esModule: true, default: () => null },
    "./Icon": { __esModule: true, default: ({ name }) => React.createElement("span", { "data-icon": name }) },
    "./Modal": { ConfirmModal },
    "@/shared/utils/cn": { cn },
    "@/store/settingsStore": { __esModule: true, default: { getState: () => ({ fetchSettings: () => Promise.resolve({ enableTranslator }) }) } },
    "@/shared/constants/config": { APP_CONFIG: { name: "KRouter9 Proxy", version: "3.6.0" }, UPDATER_CONFIG: { installCmdLatest: "npm i -g krouter9@latest" } },
    "prop-types": { __esModule: true, default: new Proxy({}, { get: () => ({}) }) },
  };
  const source = read("src/shared/components/Sidebar.js");
  const code = transformSync(source, {
    filename: "src/shared/components/Sidebar.js",
    presets: [[presetReact, { runtime: "classic" }]],
    plugins: [transformModulesCommonjs],
  }).code;
  const mod = { exports: {} };
  new Function("require", "module", "exports", "React", code)((name) => {
    if (name === "react") return testReact;
    if (name in mocks) return mocks[name];
    return stubModule;
  }, mod, mod.exports, testReact);
  return {
    states,
    render: () => {
      cursor = 0;
      refCursor = 0;
      effects.length = 0;
      return mod.exports.default({});
    },
    runEffects: () => [...effects].map((effect) => effect()),
  };
}

function all(node, predicate, out = []) {
  if (!node || typeof node !== "object") return out;
  if (Array.isArray(node)) {
    for (const child of node) all(child, predicate, out);
    return out;
  }
  if (predicate(node)) out.push(node);
  for (const child of React.Children.toArray(node.props?.children)) all(child, predicate, out);
  return out;
}
const find = (node, predicate) => all(node, predicate)[0];
const text = (node) => (typeof node === "string" || typeof node === "number" ? String(node)
  : Array.isArray(node) ? node.map(text).join(" ")
    : node && typeof node === "object" ? React.Children.toArray(node.props?.children).map(text).join(" ") : "");
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("Warm Relay shell CSS contract", () => {
  it("uses collapsible 236/72px rail tokens, a 3-zone top bar, and centered gateway pill caps", () => {
    expect(css).toMatch(/--layout-rail-expanded:236px/);
    expect(css).toMatch(/--layout-rail-collapsed:72px/);
    expect(css).toMatch(/\.route-shell\s*\{[^}]*grid-template-columns:var\(--rail-width\) minmax\(0,1fr\)/);
    expect(css).toMatch(/\.topbar\s*\{[^}]*grid-template-columns:minmax\(0,1fr\) auto minmax\(0,1fr\)/);
    expect(css).toMatch(/\.gateway-pill\s*\{[^}]*max-width:240px/);
    expect(css).toMatch(/@media \(min-width:1024px\) and \(max-width:1279px\)\s*\{\s*\.gateway-pill\s*\{[^}]*max-width:220px/);
  });

  it("styles the active rail route with ember wash, accent text and weight, not a border stripe", () => {
    const current = css.match(/\.app-rail__link\.is-current\s*\{([^}]*)\}/)?.[1] || "";
    expect(current).toBeTruthy();
    expect(current).not.toMatch(/border-left|border-inline-start/);
    expect(current).toMatch(/background:var\(--accent-wash\)/);
    expect(current).toMatch(/color:var\(--accent\)/);
    expect(current).toMatch(/font-weight:600/);
  });

  it("keeps the sticky service banner, pointer-events toast layer, and mobile dock/media queries", () => {
    expect(css).toMatch(/\.service-banner\s*\{[^}]*position:sticky[^}]*top:var\(--topbar-height\)/);
    expect(css).toMatch(/\.toast-stack\s*\{[^}]*pointer-events:none/);
    expect(css).toMatch(/\.toast\s*\{[^}]*pointer-events:auto/);
    expect(css).toMatch(/@media \(max-width:1023px\)[\s\S]*?\.app-rail\s*\{[^}]*display:none/);
    expect(css).toMatch(/@media \(max-width:1023px\)[\s\S]*?\.mobile-dock\s*\{[^}]*display:flex/);
    expect(css).toMatch(/@media \(orientation:landscape\) and \(max-height:500px\)[\s\S]*?\.mobile-dock\s*\{[^}]*display:none/);
    expect(css).toMatch(/\.instrument-field\s*\{[^}]*scroll-padding-top:calc\(var\(--shell-top-offset\) \+ 12px\)/);
  });
});

describe("Warm Relay desktop rail", () => {
  it("renders brand, three Warm Relay groups, active state and no Docs duplicate", async () => {
    const h = harness("/dashboard/providers", { enableTranslator: true });
    h.render();
    const cleanups = h.runEffects();
    await flush();
    const tree = h.render();
    cleanups.forEach((cleanup) => cleanup && cleanup());

    const rail = find(tree, (node) => node.type === "aside" && /\bapp-rail\b/.test(node.props?.className || ""));
    expect(rail).toBeTruthy();
    expect(rail.props["aria-label"]).toBe("Dashboard navigation");

    const brand = find(rail, (node) => typeof node.props?.href === "string" && /\bapp-rail__brand\b/.test(node.props?.className || ""));
    expect(brand.props.href).toBe("/dashboard");
    expect(text(brand)).toContain("KRouter9");
    expect(text(brand)).toContain("Gateway");

    const nav = find(rail, (node) => node.type === "nav" && node.props?.className === "app-rail__nav");
    expect(nav).toBeTruthy();
    const groups = all(nav, (node) => node.type === "div" && node.props?.role === "group");
    expect(groups).toHaveLength(3);
    const groupLabels = groups.map((group) => text(find(group, (node) => typeof node.props?.id === "string" && node.props.id.startsWith("rail-zone-"))).trim());
    expect(groupLabels).toEqual(["Operate", "Observe", "System"]);

    const links = all(nav, (node) => typeof node.props?.href === "string");
    expect(links).toHaveLength(17);
    for (const href of ["/dashboard", "/dashboard/providers", "/dashboard/combos", "/dashboard/media-providers/web", "/dashboard/basic-chat", "/dashboard/cli-tools", "/dashboard/proxy-pools", "/dashboard/usage", "/dashboard/quota", "/dashboard/console-log", "/dashboard/translator", "/dashboard/token-saver", "/dashboard/pxpipe", "/dashboard/profile", "/dashboard/settings/pricing", "/dashboard/skills", "/dashboard/mitm"]) {
      expect(links.some((link) => link.props.href === href), href).toBe(true);
    }
    expect(links.some((link) => link.props.href === "/docs")).toBe(false);
    const current = links.filter((link) => link.props["aria-current"] === "page");
    expect(current.map((link) => link.props.href)).toEqual(["/dashboard/providers"]);
    expect(current[0].props.className).toMatch(/\bis-current\b/);
  });

  it("filters the Translator destination until the setting is enabled", async () => {
    const h = harness("/dashboard/usage", { enableTranslator: false });
    h.render();
    h.runEffects().forEach((cleanup) => cleanup && cleanup());
    await flush();
    const tree = h.render();
    const links = all(tree, (node) => typeof node.props?.href === "string" && /\bapp-rail__link\b/.test(node.props?.className || ""));
    expect(links.some((link) => link.props.href === "/dashboard/translator")).toBe(false);
    expect(links.some((link) => link.props.href === "/dashboard/usage")).toBe(true);
  });

  it("keeps version, collapse toggle, and Shutdown in the rail footer with accessible names", () => {
    const h = harness("/dashboard/usage");
    const tree = h.render();
    const footer = find(tree, (node) => node.type === "div" && node.props?.className === "app-rail__footer");
    expect(footer).toBeTruthy();
    expect(text(footer)).toContain("v3.6.0");
    expect(text(footer)).toContain("Shutdown");
    const collapse = find(footer, (node) => node.type === "button" && node.props?.["aria-label"] === "Collapse navigation");
    expect(collapse).toBeTruthy();
    const shutdown = find(footer, (node) => node.type === "button" && node.props?.["aria-label"] === "Shutdown KRouter9");
    expect(shutdown).toBeTruthy();
  });

  it("toggles rail collapse, persists krouter9.railCollapsed, and updates the aria-label", () => {
    const store = new Map();
    const fakeWindow = {
      localStorage: {
        getItem: (key) => store.has(key) ? store.get(key) : null,
        setItem: (key, value) => store.set(key, String(value)),
      },
      matchMedia: () => ({ matches: false }),
    };
    const previousWindow = globalThis.window;
    vi.stubGlobal("window", fakeWindow);
    try {
      const h = harness("/dashboard/providers", { enableTranslator: true });
      let tree = h.render();
      h.runEffects();
      const trigger = { focus: vi.fn() };
      let collapse = find(tree, (node) => node.type === "button" && node.props?.["aria-label"] === "Collapse navigation");
      collapse.props.onClick({ currentTarget: trigger });
      tree = h.render();
      expect(store.get("krouter9.railCollapsed")).toBe("true");
      const rail = find(tree, (node) => node.type === "aside" && /\bapp-rail\b/.test(node.props?.className || ""));
      expect(rail.props.className).toMatch(/\bis-collapsed\b/);
      collapse = find(tree, (node) => node.type === "button" && node.props?.["aria-label"] === "Expand navigation");
      expect(collapse).toBeTruthy();
      collapse.props.onClick({ currentTarget: trigger });
      tree = h.render();
      expect(store.get("krouter9.railCollapsed")).toBe("false");
    } finally {
      vi.unstubAllGlobals();
      if (previousWindow === undefined) delete globalThis.window;
    }
  });
});
