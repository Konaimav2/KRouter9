// Warm Relay shell + primitive foundation contracts (rebuild): token scope
// boundaries, component-layer primitives, rail/topbar/overlay composition, and
// the shell component markup hooks that the foundation CSS targets.
import React from "react";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { transformSync } from "@babel/core";
import presetReact from "next/dist/compiled/babel/preset-react";
import transformModulesCommonjs from "next/dist/compiled/babel/plugin-transform-modules-commonjs";
import { describe, expect, it } from "vitest";

const root = new URL("../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");
const css = read("src/app/globals.css");

function blockFrom(source, startMarker) {
  const start = source.indexOf(startMarker);
  if (start === -1) throw new Error(`missing ${startMarker}`);
  const open = source.indexOf("{", start);
  let depth = 0;
  for (let i = open; i < source.length; i += 1) {
    if (source[i] === "{") depth += 1;
    else if (source[i] === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(open + 1, i);
    }
  }
  throw new Error(`unbalanced ${startMarker}`);
}

function loadComponent(path, mocks = {}) {
  const source = read(path);
  const code = transformSync(source, {
    filename: path,
    presets: [[presetReact, { runtime: "classic" }]],
    plugins: [transformModulesCommonjs],
  }).code;
  const mod = { exports: {} };
  const requireFn = (name) => {
    if (name === "react") return React;
    if (name in mocks) return mocks[name];
    throw new Error(`Unexpected import in ${path}: ${name}`);
  };
  new Function("require", "module", "exports", "React", code)(requireFn, mod, mod.exports, React);
  return mod.exports;
}

const IconMock = { __esModule: true, default: ({ name }) => React.createElement("span", { "data-icon": name }) };
const cnMock = { cn: (...values) => values.filter(Boolean).join(" ") };

describe("Warm Relay foundation tokens and scope boundaries", () => {
  it("keeps the light token block free of type-scale declarations and shell offsets inside the dark scope", () => {
    const light = blockFrom(css, ":root {");
    expect(light).toMatch(/--bg:#F7F3EC/);
    expect(light).toMatch(/--shell-top-offset:64px/);
    expect(light).toMatch(/--dock-offset:0px/);

    const dark = blockFrom(css, ".dark, .code-surface, .log-surface {");
    expect(dark).toMatch(/--bg:#141110/);
    expect(dark).toMatch(/--focus-ring-color:#F78A68/);
    // Shell chrome defaults belong to :root only; dark code/log scopes must not
    // reset the measured shell offsets for everything inside them.
    expect(dark).not.toMatch(/--shell-top-offset/);
    expect(dark).not.toMatch(/--dock-offset/);
  });

  it("publishes mobile and short-landscape offset fallbacks with safe-area dock height", () => {
    expect(css).toMatch(/@media \(max-width:1023px\) \{ :root \{ --shell-top-offset:56px; --dock-offset:calc\(var\(--layout-mobile-dock\) \+ env\(safe-area-inset-bottom, 0px\)\); \} \}/);
    expect(css).toMatch(/@media \(orientation:landscape\) and \(max-height:500px\) \{ :root \{ --shell-top-offset:48px; --dock-offset:0px; \} \}/);
  });

  it("gives code/log containers the control radius alongside the code surface pair", () => {
    expect(css).toMatch(/\.code-surface, \.log-surface \{\s*border-radius:var\(--radius-control\);\s*background:var\(--code-bg\);\s*color:var\(--code-fg\);/);
  });
});

describe("Warm Relay component-layer primitives", () => {
  it("defines wr-btn states inside the components layer so utilities can still override", () => {
    expect(css).toMatch(/@layer components \{/);
    expect(css).toMatch(/\.wr-btn \{[^}]*border-radius:var\(--radius-control\)/);
    expect(css).toMatch(/\.wr-btn--primary \{[^}]*background:var\(--accent\);[^}]*color:var\(--on-accent\)/);
    expect(css).toMatch(/\.wr-btn--primary:hover:not\(:disabled\) \{[^}]*background:var\(--accent-hover\)/);
    expect(css).toMatch(/\.wr-btn--primary:active:not\(:disabled\) \{[^}]*transform:translateY\(1px\)/);
    expect(css).toMatch(/\.wr-btn--secondary[^{]*\{[^}]*border-color:var\(--border-strong\)/);
    expect(css).toMatch(/\.wr-btn--danger \{[^}]*background:var\(--danger-fill\);[^}]*color:var\(--on-danger\)/);
    expect(css).toMatch(/\.wr-btn:disabled,\.wr-btn\[aria-disabled="true"\] \{[^}]*cursor:not-allowed;[^}]*opacity:\.5/);
  });

  it("defines wr-field, wr-menu and wr-icon-btn against their design tokens", () => {
    expect(css).toMatch(/\.wr-field \{[^}]*border:1px solid var\(--border-strong\)/);
    expect(css).toMatch(/\.wr-field::placeholder \{ color:var\(--input-placeholder\)/);
    expect(css).toMatch(/\.wr-field:focus-visible \{[^}]*outline:var\(--focus-ring-width\) solid var\(--focus-ring-color\)/);
    expect(css).toMatch(/\.wr-field\[aria-invalid="true"\],\.wr-field--invalid \{ border-color:var\(--danger\)/);
    expect(css).toMatch(/\.wr-menu \{[^}]*border:1px solid var\(--border-strong\)[^}]*box-shadow:var\(--shadow-menu\)/);
    expect(css).toMatch(/\.wr-menu__item \{[^}]*min-height:40px/);
    expect(css).toMatch(/\.wr-icon-btn \{[^}]*width:40px;[^}]*height:40px/);
  });

  it("primitives have coarse-pointer and forced-colors fallbacks", () => {
    expect(css).toMatch(/@media \(pointer:coarse\),\(any-pointer:coarse\) \{\s*\.wr-menu__item \{ min-height:var\(--touch-min\)/);
    expect(css).toMatch(/@media \(forced-colors:active\) \{\s*\.wr-btn \{ border:1px solid ButtonText; background-color:ButtonFace; color:ButtonText;/);
  });
});

describe("Warm Relay shell composition", () => {
  it("composes the desktop rail as pinned brand, scrolling nav, pinned footer rows", () => {
    expect(css).toMatch(/\.app-rail \{[^}]*display:grid;[^}]*grid-template-rows:auto minmax\(0,1fr\) auto/);
    expect(css).toMatch(/\.app-rail__brand \{[^}]*position:sticky; top:0/);
    expect(css).toMatch(/\.app-rail__nav \{[^}]*min-height:0;[^}]*overflow-y:auto/);
    expect(css).toMatch(/\.app-rail__footer \{[^}]*position:sticky; bottom:0/);
  });

  it("places the top bar zones on named grid areas", () => {
    expect(css).toMatch(/\.topbar \{[^}]*grid-template-areas:"start center end"/);
    expect(css).toMatch(/\.topbar__zone--start \{ grid-area:start; justify-content:flex-start; \}/);
    expect(css).toMatch(/\.topbar__center \{ grid-area:center;/);
    expect(css).toMatch(/\.topbar__zone--end \{ grid-area:end; justify-content:flex-end; \}/);
  });

  it("reduces page padding in short landscape and hides the dock", () => {
    const landscape = blockFrom(css, "@media (orientation:landscape) and (max-height:500px) {\n  .route-shell { --topbar-height:var(--layout-topbar-compact);");
    expect(landscape).toMatch(/\.mobile-dock \{ display:none; \}/);
    expect(landscape).toMatch(/\.instrument-field \{ padding:var\(--space-3\) var\(--layout-page-pad\);/);
  });

  it("keeps the mobile top bar at explicit 12px padding and the 44px menu target", () => {
    expect(css).toMatch(/\.topbar__menu \{ display:grid; width:44px; height:44px; min-width:44px; min-height:44px/);
    expect(css).toMatch(/\.topbar \{ grid-template-columns:44px minmax\(0,1fr\) 44px;[^}]*padding-inline:12px/);
  });
});

describe("Warm Relay overlay primitives are consolidated", () => {
  it("defines overlay-root once and keeps the layer scale on the root variables", () => {
    expect((css.match(/\.overlay-root \{/g) || [])).toHaveLength(1);
    expect(css).toMatch(/--overlay-z-dialog:var\(--z-modal\)/);
    expect(css).toMatch(/--overlay-z-menu:var\(--z-popover\)/);
    expect(css).toMatch(/\.overlay-root \{ position:fixed; z-index:var\(--overlay-z-dialog\)/);
  });

  it("fills the destructive confirm button with danger-fill and caps the confirm dialog at 480px", () => {
    expect(css).toMatch(/\.overlay-confirm \{ width:min\(480px,calc\(100vw - var\(--space-8\)\)\); \}/);
    expect(css).toMatch(/\.overlay-button--danger,\.overlay-button\.overlay-button--danger \{ border-color:var\(--danger-fill\); background:var\(--danger-fill\); color:var\(--on-danger\)/);
  });

  it("rounds mobile bottom sheets with the surface radius and mirrors the side-sheet slide in RTL", () => {
    expect(css).toMatch(/\.overlay-root--mobile-sheet \.overlay-dialog \{[^}]*border-start-start-radius:var\(--radius-surface\)/);
    expect(css).toMatch(/\[dir="rtl"\] \.overlay-sheet--right \{ animation-name:overlay-sheet-left-in; \}/);
    expect(css).toMatch(/@keyframes overlay-sheet-left-in \{ from \{ transform:translateX\(-100%\); \} \}/);
  });

  it("disables overlay motion under reduced motion", () => {
    expect(css).toMatch(/@media \(prefers-reduced-motion:reduce\) \{\s*\.overlay-scrim,\.overlay-shell,\.overlay-menu,\.overlay-sheet,\.overlay-sheet--right \{ animation:none; \}/);
  });
});

describe("Warm Relay shell component markup", () => {
  it("Sidebar wires collapse state to the nav landmark and keeps the 44px toggle contract", () => {
    const sidebar = read("src/shared/components/Sidebar.js");
    expect(sidebar).toContain("const RAIL_NAV_ID = \"app-rail-nav\"");
    expect(sidebar).toContain("id={RAIL_NAV_ID}");
    expect(sidebar).toContain("aria-expanded={!collapsed}");
    expect(sidebar).toContain("aria-controls={RAIL_NAV_ID}");
    expect(sidebar).toMatch(/className="app-rail__footer"/);
  });

  it("GatewayStatusPill renders a non-interactive status region with a data-state hook", () => {
    const mod = loadComponent("src/shared/components/GatewayStatusPill.js");
    const Pill = mod.default;
    for (const [state, label] of [
      ["checking", "Checking gateway"],
      ["healthy", "Gateway healthy"],
      ["stale", "Gateway status stale"],
      ["degraded", "Gateway degraded"],
      ["unreachable", "Gateway unreachable"],
    ]) {
      const html = renderToStaticMarkup(React.createElement(Pill, { state, version: "3.6.0" }));
      expect(html).toContain(`data-state="${state}"`);
      expect(html).toContain(`gateway-pill--${state}`);
      expect(html).toContain('aria-atomic="true"');
      expect(html).toContain(label);
      expect(html).not.toContain("<button");
    }
    const fallback = renderToStaticMarkup(React.createElement(Pill, { state: "unknown", version: "" }));
    expect(fallback).toContain("gateway-pill--checking");
    expect(fallback).toContain("Checking gateway");
  });

  it("ServiceBanner tags the active condition and keeps Retry outside the live message", () => {
    const mod = loadComponent("src/shared/components/ServiceBanner.js");
    const Banner = mod.default;
    const stale = renderToStaticMarkup(React.createElement(Banner, { state: "stale" }));
    expect(stale).toContain('class="service-banner service-banner--stale"');
    expect(stale).toContain('data-condition="stale"');
    const offline = renderToStaticMarkup(React.createElement(Banner, { state: "healthy", browserOffline: true }));
    expect(offline).toContain("service-banner--offline");
    expect(offline).toContain("No internet connection. Data may be stale.");
    expect(mod.serviceBannerCondition("healthy", false)).toBeNull();
    expect(renderToStaticMarkup(React.createElement(Banner, { state: "healthy" }))).toBe("");
  });

  it("Button renders wr-btn primitives with a safe default type and caller-overridable type", () => {
    const mod = loadComponent("src/shared/components/Button.js", { "./Icon": IconMock, "@/shared/utils/cn": cnMock });
    const Button = mod.default;
    const secondary = renderToStaticMarkup(React.createElement(Button, { variant: "secondary", size: "sm" }, "Save"));
    expect(secondary).toContain('type="button"');
    expect(secondary).toContain("wr-btn");
    expect(secondary).toContain("wr-btn--secondary");
    expect(secondary).toContain("wr-btn--sm");
    expect(secondary).toContain("border-[var(--border-strong)]");
    expect(secondary).toContain("min-h-11");
    const submit = renderToStaticMarkup(React.createElement(Button, { type: "submit" }, "Send"));
    expect(submit).toContain('type="submit"');
    expect(submit).toContain("wr-btn--primary");
  });

  it("DashboardLayout composes the mobile dock and More sheet through dedicated components", () => {
    const layout = read("src/shared/components/layouts/DashboardLayout.js");
    expect(layout).toContain("function MobileDock(");
    expect(layout).toContain("function MoreSheet(");
    expect(layout).toContain("<MobileDock");
    expect(layout).toContain("<MoreSheet");
    expect(layout).toContain('aria-controls="mobile-navigation"');
    expect(layout).toContain('className="skip-link"');
    expect(layout.match(/<main[\s>]/g)).toHaveLength(1);
  });
});
