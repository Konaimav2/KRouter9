import React from "react";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { transformSync } from "@babel/core";
import presetReact from "next/dist/compiled/babel/preset-react";
import transformModulesCommonjs from "next/dist/compiled/babel/plugin-transform-modules-commonjs";
import { beforeEach, describe, expect, it } from "vitest";
import { filterTokenRefreshSpam } from "../../src/app/(dashboard)/dashboard/console-log/tokenRefreshSpam.js";
import { redactSensitiveText } from "../../src/lib/proxyMask.js";

const hookHarness = { cursor: 0, states: [] };
const testReact = {
  ...React,
  useCallback: (callback) => callback,
  useEffect: () => undefined,
  useMemo: (factory) => factory(),
  useRef: (initialValue) => ({ current: initialValue }),
  useState: (initialValue) => {
    const index = hookHarness.cursor++;
    if (!(index in hookHarness.states)) {
      hookHarness.states[index] = typeof initialValue === "function" ? initialValue() : initialValue;
    }
    const setValue = (nextValue) => {
      hookHarness.states[index] = typeof nextValue === "function"
        ? nextValue(hookHarness.states[index])
        : nextValue;
    };
    return [hookHarness.states[index], setValue];
  },
};

const sourcePath = new URL("../../src/app/(dashboard)/dashboard/console-log/ConsoleLogClient.js", import.meta.url);
const compiledClient = transformSync(readFileSync(sourcePath, "utf8"), {
  filename: sourcePath.pathname,
  presets: [[presetReact, { runtime: "classic" }]],
  plugins: [transformModulesCommonjs],
}).code;

const Icon = (props) => React.createElement("svg", props);
const moduleMocks = {
  react: testReact,
  "lucide-react": {
    Check: Icon,
    Clipboard: Icon,
    Trash2: Icon,
  },
  "@/shared/components/overlays": {
    ConfirmDialog: ({ open, title }) => open ? React.createElement("div", { role: "dialog" }, title) : null,
  },
  "@/shared/constants/config": { CONSOLE_LOG_CONFIG: { maxLines: 500 } },
  "./tokenRefreshSpam": { filterTokenRefreshSpam },
  "@/lib/proxyMask.js": { redactSensitiveText },
  "@/shared/components/LoadFailedState": function LoadFailedState({ title, message }) {
    return React.createElement("div", { role: "alert" }, title, message);
  },
};

const clientModule = { exports: {} };
new Function("require", "module", "exports", "React", compiledClient)(
  (specifier) => {
    if (!(specifier in moduleMocks)) throw new Error(`Unexpected console import: ${specifier}`);
    return moduleMocks[specifier];
  },
  clientModule,
  clientModule.exports,
  testReact,
);
const ConsoleLogClient = clientModule.exports.default;

function resetCursor() {
  hookHarness.cursor = 0;
}

function renderClient() {
  resetCursor();
  return renderToStaticMarkup(React.createElement(ConsoleLogClient));
}

function findElement(node, predicate) {
  if (!node || typeof node !== "object") return null;
  if (predicate(node)) return node;
  for (const child of React.Children.toArray(node.props?.children)) {
    const match = findElement(child, predicate);
    if (match) return match;
  }
  return null;
}

function clientTree() {
  resetCursor();
  return ConsoleLogClient();
}

const LEVELS = ["ERROR", "WARN", "INFO", "LOG", "DEBUG"];

function levelChip(level) {
  return findElement(
    clientTree(),
    (node) =>
      node.type === "button" &&
      typeof node.props["aria-pressed"] === "boolean" &&
      React.Children.toArray(node.props.children).includes(level),
  );
}

function chipCount(level) {
  const chip = levelChip(level);
  const countSpan = findElement(chip, (node) => node.type === "span");
  return React.Children.toArray(countSpan.props.children).join("");
}

function pressedLevels() {
  return LEVELS.filter((level) => levelChip(level).props["aria-pressed"] === true);
}

describe("Wave C console levels affordance", () => {
  beforeEach(() => {
    hookHarness.cursor = 0;
    hookHarness.states = [];
    hookHarness.states[0] = [
      "[12:30:00] [INFO] [router] request accepted",
      "[12:30:01] [ERROR] [upstream] request failed",
    ];
  });

  it("toggles visible level chips through all, subset, zero, and restored counts", () => {
    const initial = renderClient();
    expect(initial).toContain("request accepted");
    expect(initial).toContain("request failed");
    expect(initial).toContain("2 visible / 2 retained");
    expect(pressedLevels()).toEqual(LEVELS);
    expect(chipCount("ERROR")).toBe("1");
    expect(chipCount("INFO")).toBe("1");
    expect(chipCount("WARN")).toBe("0");
    expect(chipCount("LOG")).toBe("0");
    expect(chipCount("DEBUG")).toBe("0");

    for (const level of ["INFO", "LOG", "DEBUG"]) {
      levelChip(level).props.onClick();
    }
    const subset = renderClient();
    expect(pressedLevels()).toEqual(["ERROR", "WARN"]);
    expect(subset).toContain("request failed");
    expect(subset).not.toContain("request accepted");
    expect(subset).toContain("1 visible / 2 retained");

    for (const level of ["ERROR", "WARN"]) {
      levelChip(level).props.onClick();
    }
    const empty = renderClient();
    expect(pressedLevels()).toEqual([]);
    expect(empty).toContain("No logs match these filters.");
    expect(empty).toContain("0 visible / 2 retained");

    for (const level of LEVELS) {
      levelChip(level).props.onClick();
    }
    const restored = renderClient();
    expect(pressedLevels()).toEqual(LEVELS);
    expect(restored).toContain("request accepted");
    expect(restored).toContain("request failed");
    expect(restored).toContain("2 visible / 2 retained");
    expect(restored).not.toContain("No logs match these filters.");
  });
});
