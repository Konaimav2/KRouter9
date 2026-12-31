import React from "react";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { transformSync } from "@babel/core";
import presetReact from "next/dist/compiled/babel/preset-react";
import transformModulesCommonjs from "next/dist/compiled/babel/plugin-transform-modules-commonjs";
import { describe, expect, it, vi } from "vitest";
import * as quotaUtils from "../../src/app/(dashboard)/dashboard/usage/components/ProviderLimits/utils.js";
import * as errorClassUtils from "../../src/shared/utils/errorClass.js";

const sourcePath = new URL("../../src/app/(dashboard)/dashboard/quota/page.js", import.meta.url);
const compiledPage = transformSync(readFileSync(sourcePath, "utf8"), {
  filename: sourcePath.pathname,
  presets: [[presetReact, { runtime: "classic" }]],
  plugins: [transformModulesCommonjs],
}).code;

const states = [];
let cursor = 0;
const testReact = {
  ...React,
  useState: (initialValue) => {
    const index = cursor++;
    if (!(index in states)) {
      states[index] = typeof initialValue === "function" ? initialValue() : initialValue;
    }
    return [states[index], (nextValue) => {
      states[index] = typeof nextValue === "function" ? nextValue(states[index]) : nextValue;
    }];
  },
  useEffect: () => undefined,
  useCallback: (callback) => callback,
  useRef: (initialValue) => ({ current: initialValue }),
  useMemo: (factory) => factory(),
};

const PageHeader = ({ title, description, actions }) => React.createElement(
  "header",
  null,
  React.createElement("h1", null, title),
  description ? React.createElement("p", null, description) : null,
  actions ? React.createElement("div", null, actions) : null,
);
const Icon = ({ name, ...props }) => React.createElement("span", { ...props, "data-icon": name });
const ProviderIcon = ({ alt, fallbackText, ...props }) => React.createElement("span", { ...props, "data-provider-icon": alt }, fallbackText || alt);
const Toggle = ({ checked, ariaLabel, title, disabled }) => React.createElement("button", {
  type: "button",
  role: "switch",
  "aria-checked": checked,
  "aria-label": ariaLabel || title,
  disabled,
});
const Tooltip = ({ children }) => React.createElement(React.Fragment, null, children);
const LoadFailedState = ({ title, message, onRetry }) => React.createElement(
  "div",
  { role: "alert" },
  React.createElement("p", null, title),
  React.createElement("p", null, message),
  typeof onRetry === "function" ? React.createElement("button", { type: "button", onClick: onRetry }, "Retry") : null,
);
const Badge = ({ children, ...props }) => React.createElement("span", props, children);
const Button = ({ children, ...props }) => React.createElement("button", { ...props, type: props.type || "button" }, children);
const Link = ({ href, children, ...props }) => React.createElement("a", { href, ...props }, children);
const ShieldCheck = (props) => React.createElement("svg", { ...props, "data-icon": "shield-check" });
const copyMock = vi.fn(async () => {});

const moduleMocks = {
  react: testReact,
  "next/link": { __esModule: true, default: Link },
  "lucide-react": { ShieldCheck },
  "@/shared/components/Icon": { __esModule: true, default: Icon },
  "@/shared/components/ProviderIcon": { __esModule: true, default: ProviderIcon },
  "@/shared/components/Toggle": { __esModule: true, default: Toggle },
  "@/shared/components/Tooltip": { __esModule: true, default: Tooltip },
  "@/shared/components/PageHeader": { __esModule: true, default: PageHeader },
  "@/shared/components/LoadFailedState": { __esModule: true, default: LoadFailedState },
  "@/shared/components/Badge": { __esModule: true, default: Badge },
  "@/shared/components/Button": { __esModule: true, default: Button },
  "@/shared/components": {
    ConfirmModal: () => null,
    EditConnectionModal: () => null,
    Modal: ({ isOpen, title, children }) => isOpen
      ? React.createElement("div", { role: "dialog", "aria-label": title }, children)
      : null,
    CardSkeleton: () => React.createElement("div", { role: "status", "aria-busy": "true" }, "Loading quota"),
  },
  "@/shared/constants/providers": {
    USAGE_SUPPORTED_PROVIDERS: ["codex", "claude", "github"],
    AI_PROVIDERS: {
      codex: { name: "Codex" },
      claude: { name: "Claude" },
      github: { name: "GitHub" },
    },
  },
  "@/shared/hooks/useCopyToClipboard": {
    useCopyToClipboard: () => ({ copied: null, copy: copyMock }),
  },
  "@/shared/utils/errorClass": errorClassUtils,
  "../usage/components/ProviderLimits/utils": quotaUtils,
};

const pageModule = { exports: {} };
new Function("require", "module", "exports", "React", compiledPage)(
  (specifier) => {
    if (!(specifier in moduleMocks)) throw new Error(`Unexpected quota import: ${specifier}`);
    return moduleMocks[specifier];
  },
  pageModule,
  pageModule.exports,
  testReact,
);
const QuotaPage = pageModule.exports.default;

function renderTree() {
  cursor = 0;
  return QuotaPage();
}

function findElement(node, predicate) {
  if (!node || typeof node !== "object") return null;
  if (Array.isArray(node)) {
    for (const child of node) {
      const match = findElement(child, predicate);
      if (match) return match;
    }
    return null;
  }
  if (predicate(node)) return node;
  for (const child of React.Children.toArray(node.props?.children)) {
    const match = findElement(child, predicate);
    if (match) return match;
  }
  return null;
}

function seedQuotaSurface() {
  states.length = 0;
  renderTree();
  states[0] = [
    { id: "c2", provider: "codex", name: "zoe@example.com", testStatus: "active", authType: "oauth", isActive: true },
    { id: "c1", provider: "codex", name: "ann@example.com", testStatus: "active", authType: "oauth", isActive: true },
  ];
  states[1] = {
    c1: { quotas: [{ name: "Weekly", used: 1, total: 20 }] },
    c2: { quotas: [{ name: "Daily", used: 0, total: 10 }] },
  };
  states[10] = false;
  states[33] = { page: 1, pageSize: 20, total: 2, totalPages: 1 };
  states[34] = { eligibleConnections: 2, providerFilteredConnections: 2 };
}

describe("quota dashboard surface", () => {
  it("renders the quota heading and masking assurance", () => {
    states.length = 0;
    const html = renderToStaticMarkup(renderTree());

    expect(html).toContain(">Quota</h1>");
    expect(html).toContain("Accounts are ordered A-Z. Switch to Expiring-first to sort by next reset.");
    expect(html).toContain("Account identities are masked by default");
    expect(html).toContain("Loading quota accounts");
  });

  it("renders provider quota cards in A-Z order with progress and usage", () => {
    seedQuotaSurface();
    const tree = renderTree();
    const html = renderToStaticMarkup(tree);

    expect(html).toContain(">Quota</h1>");
    expect(html).toContain("Account identities are masked by default");
    expect(html).toContain('aria-label="Filter accounts by error class"');
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-valuenow="95"');
    expect(html).toContain("1 / 20");
    expect(html).toContain("95%");
    expect(html).toContain("Weekly");
    expect(html).toContain("a***@example.com");
    expect(html).toContain("z***@example.com");
    expect(html.indexOf("a***@example.com")).toBeLessThan(html.indexOf("z***@example.com"));
    expect(html).toContain('aria-label="A-Z: switch to expiring account order"');
    expect(html).not.toContain("Expiring-first is active.");

    const orderToggle = findElement(tree, (node) => node.type === "button" && node.props["aria-label"] === "A-Z: switch to expiring account order");
    orderToggle.props.onClick();
    const expiringHtml = renderToStaticMarkup(renderTree());
    expect(expiringHtml).toContain('aria-label="Expiring first: switch to A-Z account order"');
    expect(expiringHtml).toContain("Expiring-first is active. Ordering is requested from the server before this page is rendered.");
  });
});
