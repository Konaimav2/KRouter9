// W1 shell contract: persistent 240px desktop command rail with direct zone
// destinations, mobile dock + System sheet utilities, and secondary ribbon title.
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

describe("W1 shell CSS contract", () => {
  it("uses a 240px desktop rail grid and keeps compact rail rows with 44px mobile targets", () => {
    expect(css).toMatch(/--layout-command-spine:240px;/);
    expect(css).toMatch(/\.route-shell\s*\{[^}]*grid-template-columns:var\(--layout-command-spine\) minmax\(0,1fr\)/);
    const railLink = css.match(/\.command-rail__link\s*\{([^}]*)\}/)?.[1] || "";
    expect(railLink).toMatch(/min-height:40px/);
    expect(css).toMatch(/@media \(max-width:1023px\)\s*\{[\s\S]*?\.command-spine__zones\s*\{[^}]*display:flex/);
    expect(css).toMatch(/@media \(max-width:1023px\)\s*\{[\s\S]*?\.task-destination\s*\{[^}]*min-height:44px/);
    expect(css).toMatch(/@media \(max-width:1023px\)\s*\{[\s\S]*?\.command-spine__brand,\.command-spine__utility,\.command-rail\s*\{[^}]*display:none/);
  });

  it("styles the rail active route with background, colour and weight, not a left border stripe", () => {
    const current = css.match(/\.command-rail__link\.is-current\s*\{([^}]*)\}/)?.[1] || "";
    expect(current).toBeTruthy();
    expect(current).not.toMatch(/border-left/);
    expect(current).toMatch(/background:var\(--nav-active-bg\)/);
    expect(current).toMatch(/color:var\(--color-nav-active\)/);
    expect(current).toMatch(/font-weight:600/);
  });

  it("reduces the ribbon title to secondary 14px/1.25rem 600 context", () => {
    const rule = css.match(/\.route-ribbon__title[^{]*\{([^}]*)\}/)?.[1] || "";
    expect(rule).toMatch(/font-size:14px/);
    expect(rule).toMatch(/line-height:1\.25rem/);
    expect(rule).toMatch(/font-weight:600/);
    expect(rule).toMatch(/color:var\(--color-text\)/);
  });

  it("hides the mobile sheet backdrop on desktop and keeps the micro floor in shell utilities", () => {
    expect(css).toMatch(/@media \(min-width:1024px\)\s*\{\s*\.task-tray-backdrop,\.task-tray\s*\{\s*display:none/);
    expect(css).toMatch(/\.command-zone\s*\{[^}]*font-size:var\(--text-micro\)/);
    expect(css).toMatch(/\.command-utility\s*\{[^}]*font-size:var\(--text-micro\)/);
    expect(css).toMatch(/\.command-ready\s*\{[^}]*font-size:var\(--text-micro\)/);
  });
});

describe("Desktop command rail", () => {
  it("renders brand, all three zone groups and direct destination links with aria-current", async () => {
    const h = harness("/dashboard/providers", { enableTranslator: true });
    h.render();
    const cleanups = h.runEffects();
    await flush();
    const tree = h.render();
    cleanups.forEach((cleanup) => cleanup && cleanup());

    const spine = find(tree, (node) => node.type === "aside" && /\bcommand-spine\b/.test(node.props?.className || ""));
    expect(spine).toBeTruthy();
    expect(spine.props["aria-label"]).toBeTruthy();

    const brand = find(tree, (node) => typeof node.props?.href === "string" && /\bcommand-spine__brand\b/.test(node.props?.className || ""));
    expect(brand.props.href).toBe("/dashboard");
    expect(text(brand)).toContain("KRouter9");

    const nav = find(tree, (node) => node.type === "nav" && node.props?.className === "command-rail");
    expect(nav).toBeTruthy();
    expect(nav.props["aria-label"]).toBeTruthy();

    const groups = all(nav, (node) => node.type === "div" && node.props?.role === "group");
    expect(groups).toHaveLength(3);
    const groupLabels = groups.map((group) => text(find(group, (node) => typeof node.props?.id === "string" && node.props.id.startsWith("rail-zone-"))).trim());
    expect(groupLabels).toEqual(["Operate", "Observe", "System"]);

    const links = all(nav, (node) => typeof node.props?.href === "string");
    expect(links).toHaveLength(14);
    for (const href of ["/dashboard/basic-chat", "/dashboard/endpoint", "/dashboard/providers", "/dashboard/combos", "/dashboard/media-providers/web", "/dashboard/usage", "/dashboard/quota", "/dashboard/token-saver", "/dashboard/console-log", "/dashboard/translator", "/dashboard/proxy-pools", "/dashboard/skills", "/dashboard/cli-tools", "/dashboard/profile"]) {
      expect(links.some((link) => link.props.href === href), href).toBe(true);
    }
    const current = links.filter((link) => link.props["aria-current"] === "page");
    expect(current.map((link) => link.props.href)).toEqual(["/dashboard/providers"]);
    expect(current[0].props.className).toMatch(/\bis-current\b/);

    expect(all(tree, (node) => /\btask-tray-backdrop\b/.test(node.props?.className || ""))).toHaveLength(0);
    expect(all(tree, (node) => node.type === "aside" && node.props?.role === "dialog")).toHaveLength(0);
  });

  it("filters the Translator destination until the setting is enabled", async () => {
    const h = harness("/dashboard/usage", { enableTranslator: false });
    h.render();
    h.runEffects().forEach((cleanup) => cleanup && cleanup());
    await flush();
    const tree = h.render();
    const links = all(tree, (node) => typeof node.props?.href === "string" && /\bcommand-rail__link\b/.test(node.props?.className || ""));
    expect(links.some((link) => link.props.href === "/dashboard/translator")).toBe(false);
    expect(links.some((link) => link.props.href === "/dashboard/usage")).toBe(true);
  });

  it("keeps version and Shutdown utility actions in the rail footer with accessible names", () => {
    const h = harness("/dashboard/usage");
    const tree = h.render();
    const footer = find(tree, (node) => node.type === "div" && node.props?.className === "command-spine__utility");
    expect(footer).toBeTruthy();
    expect(text(footer)).toContain("3.6.0");
    expect(text(footer)).toContain("Shutdown");
    expect(find(footer, (node) => /\bcommand-ready\b/.test(node.props?.className || ""))).toBeTruthy();
    const shutdown = find(footer, (node) => node.type === "button");
    expect(shutdown.props["aria-label"]).toBe("Shutdown KRouter9");
    expect(shutdown.props.className).toMatch(/\bcommand-utility\b/);
  });
});

describe("Mobile dock and System sheet utilities", () => {
  const zoneButtons = (tree) => all(tree, (node) => node.type === "button" && /\bcommand-zone\b/.test(node.props?.className || ""));

  it("zone buttons expose aria-expanded, and the System sheet lists Docs, Change Log, version and Shutdown", () => {
    const h = harness("/dashboard/providers");
    let tree = h.render();
    const buttons = zoneButtons(tree);
    expect(buttons).toHaveLength(3);
    for (const button of buttons) {
      expect(button.props["aria-expanded"]).toBe(false);
      expect(button.props["aria-controls"]).toBe("route-task-tray");
    }

    const system = buttons.find((button) => text(button).trim() === "System");
    const systemTrigger = { focus: vi.fn() };
    system.props.onClick({ currentTarget: systemTrigger });
    tree = h.render();

    const dialog = find(tree, (node) => node.type === "aside" && node.props?.role === "dialog");
    expect(dialog).toBeTruthy();
    expect(dialog.props["aria-modal"]).toBe("true");
    expect(dialog.props.id).toBe("route-task-tray");
    expect(dialog.props["aria-label"]).toBe("System tasks");

    const links = all(dialog, (node) => typeof node.props?.href === "string");
    expect(links.some((link) => link.props.href === "/docs")).toBe(true);
    expect(links.some((link) => link.props.href === "/dashboard/profile#changelog")).toBe(true);
    expect(links.some((link) => link.props.href === "/dashboard/profile")).toBe(true);
    expect(text(dialog)).toContain("Docs");
    expect(text(dialog)).toContain("Change Log");
    expect(text(dialog)).toMatch(/Version v\s*3\.6\.0/);

    const shutdown = all(dialog, (node) => node.type === "button" && node.props?.["aria-label"] === "Shutdown KRouter9")[0];
    expect(shutdown).toBeTruthy();
    shutdown.props.onClick();
    tree = h.render();

    expect(all(tree, (node) => node.props?.className === "task-tray")).toHaveLength(0);
    const confirm = find(tree, (node) => node.props?.isOpen === true && node.props?.title === "Shutdown KRouter9?");
    expect(confirm).toBeTruthy();
    expect(typeof confirm.props.onConfirm).toBe("function");
    expect(systemTrigger.focus).toHaveBeenCalled();
  });

  it("sheet traps focus, closes on Escape and restores focus to the zone trigger", () => {
    const h = harness("/dashboard/providers");
    let tree = h.render();
    const operate = zoneButtons(tree).find((button) => text(button).trim() === "Operate");
    const trigger = { focus: vi.fn() };
    operate.props.onClick({ currentTarget: trigger });
    tree = h.render();
    const dialog = find(tree, (node) => node.type === "aside" && node.props?.role === "dialog");
    expect(dialog).toBeTruthy();

    const first = { focus: vi.fn() };
    const last = { focus: vi.fn() };
    dialog.props.ref.current = { querySelectorAll: () => [first, last] };
    const listeners = new Map();
    const fakeDocument = {
      activeElement: null,
      addEventListener: (name, handler) => listeners.set(name, handler),
      removeEventListener: (name) => listeners.delete(name),
    };
    vi.stubGlobal("document", fakeDocument);
    const cleanups = h.runEffects();
    expect(first.focus).toHaveBeenCalled();

    const keydown = listeners.get("keydown");
    expect(keydown).toBeTruthy();
    const escape = { key: "Escape", preventDefault: vi.fn() };
    keydown(escape);
    expect(escape.preventDefault).toHaveBeenCalled();
    expect(trigger.focus).toHaveBeenCalled();

    fakeDocument.activeElement = last;
    const tab = { key: "Tab", shiftKey: false, preventDefault: vi.fn() };
    keydown(tab);
    expect(tab.preventDefault).toHaveBeenCalled();
    expect(first.focus).toHaveBeenCalledTimes(2);

    cleanups.forEach((cleanup) => cleanup && cleanup());
    expect(listeners.has("keydown")).toBe(false);
    vi.unstubAllGlobals();
  });
});
