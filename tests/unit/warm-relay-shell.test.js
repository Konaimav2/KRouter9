// Warm Relay shell contract (Task 3): rail groups, gateway pill, service banner,
// toast stack, and removal of legacy shell interaction shortcuts.
import React from "react";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { transformSync } from "@babel/core";
import presetReact from "next/dist/compiled/babel/preset-react";
import transformModulesCommonjs from "next/dist/compiled/babel/plugin-transform-modules-commonjs";
import { describe, expect, it, vi } from "vitest";
import { useNotificationStore } from "../../src/store/notificationStore.js";

const root = new URL("../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");

function collectNodes(node, predicate, out = []) {
  if (!node || typeof node !== "object") return out;
  if (Array.isArray(node)) {
    for (const child of node) collectNodes(child, predicate, out);
    return out;
  }
  if (predicate(node)) out.push(node);
  for (const child of React.Children.toArray(node.props?.children)) collectNodes(child, predicate, out);
  return out;
}

function expandElements(node) {
  if (!node || typeof node !== "object") return node;
  if (Array.isArray(node)) return node.map(expandElements);
  if (typeof node.type === "function") return expandElements(node.type(node.props));
  if (node.props?.children === undefined) return node;
  return { ...node, props: { ...node.props, children: expandElements(node.props.children) } };
}

function toastHarness() {
  const effects = [];
  const testReact = {
    ...React,
    useEffect: (effect) => effects.push(effect),
  };
  const passthrough = ({ children }) => children ?? null;
  const stubModule = new Proxy({ __esModule: true, default: passthrough }, { get: (object, key) => object[key] || passthrough });
  const mocks = {
    "./Icon": { __esModule: true, default: ({ name }) => React.createElement("span", { "data-icon": name }) },
    "react-dom": {
      createPortal: (node, container) => React.createElement("div", { "data-portal-target": container === document.body ? "body" : "other" }, node),
    },
  };
  const source = read("src/shared/components/ToastStack.js");
  const code = transformSync(source, {
    filename: "src/shared/components/ToastStack.js",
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
    render: (props) => mod.exports.default(props),
    runEffects: () => {
      const cleanups = [];
      for (const effect of effects.splice(0)) {
        const cleanup = effect();
        if (typeof cleanup === "function") cleanups.push(cleanup);
      }
      return cleanups;
    },
  };
}

function loadSimpleComponent(path) {
  const source = read(path);
  const code = transformSync(source, {
    filename: path,
    presets: [[presetReact, { runtime: "classic" }]],
    plugins: [transformModulesCommonjs],
  }).code;
  const mod = { exports: {} };
  new Function("require", "module", "exports", "React", code)((name) => {
    if (name === "react") return React;
    throw new Error(`Unexpected import in ${path}: ${name}`);
  }, mod, mod.exports, React);
  return mod.exports.default;
}

function headerHarness(pathname) {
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
    useRef: (value) => (refs[refCursor++] ||= { current: value }),
    useState: (initial) => {
      const index = cursor++;
      if (!(index in states)) states[index] = typeof initial === "function" ? initial() : initial;
      return [states[index], (next) => { states[index] = typeof next === "function" ? next(states[index]) : next; }];
    },
  };
  const passthrough = ({ children }) => children ?? null;
  const anchor = ({ children, ...props }) => React.createElement("a", props, children);
  const GatewayStatusPill = ({ state, version }) => React.createElement("div", { "data-gateway-state": state, "data-version": version });
  const mocks = {
    "next/navigation": { usePathname: () => pathname },
    "next/link": { __esModule: true, default: anchor },
    "./Icon": { __esModule: true, default: ({ name }) => React.createElement("span", { "data-icon": name }) },
    "./GatewayStatusPill": { __esModule: true, default: GatewayStatusPill },
    "@/shared/components/HeaderMenu": { __esModule: true, default: () => null },
    "@/shared/components/HeaderLanguage": { __esModule: true, default: () => null },
    "@/shared/components/ThemeToggle": { __esModule: true, default: () => null },
    "@/shared/components/ChangelogModal": { __esModule: true, default: () => null },
    "@/shared/constants/config": { APP_CONFIG: { version: "3.6.0" }, OAUTH_PROVIDERS: {}, APIKEY_PROVIDERS: {} },
    "@/shared/constants/providers": { MEDIA_PROVIDER_KINDS: [], AI_PROVIDERS: {} },
    "@/shared/utils/providerIcon": { getProviderIconSrc: () => "" },
    "@/i18n/runtime": { translate: (value) => value },
  };
  const source = read("src/shared/components/Header.js");
  const code = transformSync(source, {
    filename: "src/shared/components/Header.js",
    presets: [[presetReact, { runtime: "classic" }]],
    plugins: [transformModulesCommonjs],
  }).code;
  const mod = { exports: {} };
  const stubModule = new Proxy({ __esModule: true, default: passthrough }, { get: (object, key) => object[key] || passthrough });
  new Function("require", "module", "exports", "React", code)((name) => {
    if (name === "react") return testReact;
    if (name in mocks) return mocks[name];
    return stubModule;
  }, mod, mod.exports, testReact);
  return {
    render: () => {
      cursor = 0;
      refCursor = 0;
      effects.length = 0;
      return mod.exports.default({});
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
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("Warm Relay shell", () => {
  it("uses the Warm Relay rail groups and no Docs duplicate", () => {
    const css = read("src/app/globals.css");
    expect(css).toMatch(/--layout-rail-expanded\s*:\s*236px/);
    expect(css).toContain(".route-shell");
    const sidebar = read("src/shared/components/Sidebar.js");
    for (const label of ["Endpoint & keys","Providers","Combos","Media","Playground","CLI Tools","Proxy Pools","Usage","Quota","Console Log","Translator","Token Saver","PXPIPE","Settings","Pricing","Skills","MITM"]) expect(sidebar).toContain(label);
    expect(sidebar).not.toMatch(/href="\/docs"/);
  });

  it("keeps Retry outside the live status region", () => {
    const banner = read("src/shared/components/ServiceBanner.js");
    const statusIdx = banner.indexOf('role="status"');
    const retryIdx = banner.indexOf("Retry");
    expect(statusIdx).toBeGreaterThan(-1);
    expect(retryIdx).toBeGreaterThan(statusIdx);
    expect(banner).not.toMatch(/<div[^>]*role="status"[\s\S]*<button[^>]*Retry[\s\S]*<\/div>\s*$/);
  });

  it("removes the bare bracket keyboard shortcut and Last checked", () => {
    const header = read("src/shared/components/Header.js");
    const layout = read("src/shared/components/layouts/DashboardLayout.js");
    expect(header).not.toContain("Last checked");
    expect(header).not.toContain("gateway-state__checked");
    expect(header).not.toMatch(/event\.key\s*===\s*"\["/);
    expect(layout).not.toMatch(/event\.key\s*===\s*"\["/);
  });

  it("defines gateway states and stale-banner triggers", () => {
    const header = read("src/shared/components/Header.js");
    for (const s of ["checking","healthy","stale","degraded","unreachable"]) expect(header).toContain(s);
    expect(header).toContain("/api/health");
    expect(header).toMatch(/15000|15_000|15 \* 1000/);
  });

  it("renders the non-interactive gateway pill with full labels, version and title", () => {
    const Pill = loadSimpleComponent("src/shared/components/GatewayStatusPill.js");
    const labels = {
      checking: "Checking gateway",
      healthy: "Gateway healthy",
      stale: "Gateway status stale",
      degraded: "Gateway degraded",
      unreachable: "Gateway unreachable",
    };
    for (const [state, label] of Object.entries(labels)) {
      const html = renderToStaticMarkup(React.createElement(Pill, { state, version: "3.6.0" }));
      expect(html).toContain(`gateway-pill--${state}`);
      expect(html).toContain(`role="status"`);
      expect(html).toContain(`aria-live="polite"`);
      expect(html).toContain(label);
      expect(html).toContain("v3.6.0");
      expect(html).toContain(`title="${label} v3.6.0"`);
      expect(html).not.toContain("<button");
      expect(html).not.toContain("aria-label=");
    }
  });

  it("renders the service banner only for offline/stale/degraded/unreachable with Retry outside the live region", () => {
    const Banner = loadSimpleComponent("src/shared/components/ServiceBanner.js");
    const render = (props) => renderToStaticMarkup(React.createElement(Banner, props));
    expect(render({ state: "checking" })).toBe("");
    expect(render({ state: "healthy" })).toBe("");
    expect(render({ state: "stale" })).toContain("Gateway status is stale. The last check did not finish.");
    expect(render({ state: "degraded" })).toContain("Gateway is running with errors. Some requests may fail.");
    expect(render({ state: "unreachable" })).toContain("Gateway unreachable. Check the local server, then retry.");
    expect(render({ state: "unreachable", browserOffline: true })).toContain("No internet connection. Data may be stale.");
    for (const state of ["stale", "degraded", "unreachable"]) {
      const html = render({ state });
      const statusAt = html.indexOf('role="status"');
      const messageClose = html.indexOf("</span>", statusAt);
      const buttonAt = html.indexOf("<button");
      expect(statusAt).toBeGreaterThan(-1);
      expect(buttonAt).toBeGreaterThan(messageClose);
      expect(html).toContain(">Retry</button>");
    }
  });

  it("moves toast rendering to a portaled ToastStack with per-type durations and max three", () => {
    const toast = read("src/shared/components/ToastStack.js");
    expect(toast).toContain("createPortal");
    expect(toast).toContain("document.body");
    expect(toast).toContain("notification.duration");
    expect(toast).toMatch(/duration <= 0/);
    expect(toast).toMatch(/error:\s*\{\s*icon:\s*"error",\s*duration:\s*0\s*\}/);
    expect(toast).toMatch(/success:\s*\{\s*icon:\s*"check_circle",\s*duration:\s*4000\s*\}/);
    expect(toast).toMatch(/warning:\s*\{\s*icon:\s*"warning",\s*duration:\s*8000\s*\}/);
    expect(toast).toMatch(/slice\(-MAX_TOASTS\)/);
    const layout = read("src/shared/components/layouts/DashboardLayout.js");
    expect(layout).toContain("<ToastStack");
    expect(layout).toContain("<ServiceBanner");
    expect(layout).toContain("<Sidebar");
    expect(layout).toContain("<Header");
    expect(layout).toContain("ResizeObserver");
    expect(layout).toContain("--shell-top-offset");
    expect(layout).toContain("--dock-offset");
    expect(layout.match(/<main[\s>]/g)).toHaveLength(1);
    expect(layout).toContain('<main id="dashboard-main"');
  });

  it("stores type durations with persistent errors and no store-side auto-dismiss timer", () => {
    vi.useFakeTimers();
    const store = useNotificationStore.getState();
    try {
      store.clearAll();
      const successId = store.success("saved");
      const infoId = store.info("info");
      const warningId = store.warning("warn");
      const errorId = store.error("boom");
      const explicitZero = store.addNotification({ type: "warning", message: "sticky", duration: 0 });
      const explicitCustom = store.addNotification({ type: "success", message: "short", duration: 1500 });
      const byId = Object.fromEntries(useNotificationStore.getState().notifications.map((entry) => [entry.id, entry]));
      expect(byId[successId].duration).toBe(4000);
      expect(byId[infoId].duration).toBe(4000);
      expect(byId[warningId].duration).toBe(8000);
      expect(byId[errorId].duration).toBe(0);
      expect(byId[explicitZero].duration).toBe(0);
      expect(byId[explicitCustom].duration).toBe(1500);
      expect(vi.getTimerCount()).toBe(0);
      vi.advanceTimersByTime(60000);
      expect(useNotificationStore.getState().notifications).toHaveLength(6);
      store.removeNotification(errorId);
      expect(useNotificationStore.getState().notifications.some((entry) => entry.id === errorId)).toBe(false);
    } finally {
      store.clearAll();
      vi.useRealTimers();
    }
  });

  it("uses ToastStack as the only dismissal timer owner and honors notification.duration/0", () => {
    vi.useFakeTimers();
    vi.stubGlobal("document", { body: {} });
    try {
      const onDismiss = vi.fn();
      const h = toastHarness();
      let tree = expandElements(h.render({
        notifications: [
          { id: 101, type: "error", message: "persist", duration: 0 },
          { id: 102, type: "warning", message: "warn custom", duration: 1200 },
          { id: 103, type: "success", message: "fallback duration" },
        ],
        onDismiss,
      }));
      expect(tree.props["data-portal-target"]).toBe("body");
      const dismissButtons = collectNodes(tree, (node) => node.type === "button" && node.props?.className === "toast__dismiss");
      expect(dismissButtons).toHaveLength(3);
      dismissButtons[0].props.onClick();
      expect(onDismiss).toHaveBeenLastCalledWith(101);
      onDismiss.mockClear();

      const cleanups = h.runEffects();
      expect(vi.getTimerCount()).toBe(2);
      vi.advanceTimersByTime(1199);
      expect(onDismiss).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(onDismiss).toHaveBeenCalledExactlyOnceWith(102);
      onDismiss.mockClear();
      vi.advanceTimersByTime(2799);
      expect(onDismiss).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(onDismiss).toHaveBeenCalledExactlyOnceWith(103);
      expect(onDismiss).not.toHaveBeenCalledWith(101);

      tree = expandElements(h.render({
        notifications: [1, 2, 3, 4].map((id) => ({ id, type: "info", message: `m${id}`, duration: 0 })),
        onDismiss,
      }));
      const toasts = collectNodes(tree, (node) => typeof node.props?.className === "string" && node.props.className.split(" ").includes("toast"));
      expect(toasts).toHaveLength(3);
      const messages = collectNodes(tree, (node) => node.type === "p" && node.props?.className === "toast__message").map((node) => node.props.children);
      expect(messages).toEqual(["m2", "m3", "m4"]);
      cleanups.forEach((cleanup) => cleanup());
    } finally {
      vi.clearAllTimers();
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });
});

describe("Warm Relay gateway polling", () => {
  it("starts checking, becomes healthy on an OK health response, and reports degraded/unreachable", async () => {
    const pending = [];
    vi.stubGlobal("fetch", vi.fn((url) => {
      if (String(url).endsWith("/api/health")) return new Promise((resolve) => pending.push(resolve));
      return Promise.resolve({ ok: true, json: async () => ({}) });
    }));
    const h = headerHarness("/dashboard/usage");
    let tree = h.render();
    expect(renderToStaticMarkup(tree)).toContain('data-gateway-state="checking"');
    let cleanups = h.runEffects();
    expect(pending).toHaveLength(1);
    pending[0]({ ok: true });
    await flush();
    tree = h.render();
    expect(renderToStaticMarkup(tree)).toContain('data-gateway-state="healthy"');
    expect(renderToStaticMarkup(tree)).toContain('data-version="3.6.0"');
    cleanups.forEach((cleanup) => cleanup());
    vi.unstubAllGlobals();

    vi.stubGlobal("fetch", vi.fn((url) => (
      String(url).endsWith("/api/health") ? Promise.resolve({ ok: false }) : Promise.resolve({ ok: true, json: async () => ({}) })
    )));
    const degraded = headerHarness("/dashboard/usage");
    degraded.render();
    cleanups = degraded.runEffects();
    await flush();
    expect(renderToStaticMarkup(degraded.render())).toContain('data-gateway-state="degraded"');
    cleanups.forEach((cleanup) => cleanup());

    vi.stubGlobal("fetch", vi.fn((url) => (
      String(url).endsWith("/api/health") ? Promise.reject(new Error("network down")) : Promise.resolve({ ok: true, json: async () => ({}) })
    )));
    const unreachable = headerHarness("/dashboard/usage");
    unreachable.render();
    cleanups = unreachable.runEffects();
    await flush();
    expect(renderToStaticMarkup(unreachable.render())).toContain('data-gateway-state="unreachable"');
    cleanups.forEach((cleanup) => cleanup());
    vi.unstubAllGlobals();
  });

  it("ignores stale health responses from an earlier check sequence", async () => {
    const pending = [];
    vi.stubGlobal("fetch", vi.fn((url) => {
      if (String(url).endsWith("/api/health")) return new Promise((resolve) => pending.push(resolve));
      return Promise.resolve({ ok: true, json: async () => ({}) });
    }));
    const h = headerHarness("/dashboard/usage");
    h.render();
    const cleanups1 = h.runEffects();
    expect(pending).toHaveLength(1);
    cleanups1.forEach((cleanup) => cleanup());
    h.render();
    const cleanups2 = h.runEffects();
    expect(pending).toHaveLength(2);
    pending[1]({ ok: true });
    await flush();
    expect(renderToStaticMarkup(h.render())).toContain('data-gateway-state="healthy"');
    pending[0]({ ok: false });
    await flush();
    expect(renderToStaticMarkup(h.render())).toContain('data-gateway-state="healthy"');
    cleanups2.forEach((cleanup) => cleanup());
    vi.unstubAllGlobals();
  });
});
