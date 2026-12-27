// Wave D2 (ui-fix): two Judge leftovers.
//  1. The MITM server card never puts a raw gateway key into the DOM: the
//     key <select> uses the key id as value and a masked label; the raw key
//     is revealed lazily (once) on Start via the single-record reveal
//     endpoint.
//  2. combo member rows: Move up / Move down / Remove are 44px targets with
//     an aria-label naming the model (not title-only, not 18px).
//
// Warm Relay v2 rebuild: AntigravityToolCard.js (one of ~20 bespoke per-tool
// cards) is gone — Antigravity's MITM flow lives in the standalone
// MitmPageClient.js, which uses the exact same id-valued/masked-label
// select + withKey(selectedKeyId, ...)-once-at-click contract. combos'
// ModelItem (combos/page.js) is gone too — reordering now lives in
// ComboMemberList.js's MemberRow, with the same per-action 44px buttons.
// Fixtures use fake keys only (sk-test-FAKE-*). Nothing here prints them.
import React from "react";
import { readFileSync } from "node:fs";
import { transformSync } from "@babel/core";
import presetReact from "next/dist/compiled/babel/preset-react";
import transformModulesCommonjs from "next/dist/compiled/babel/plugin-transform-modules-commonjs";
import { describe, expect, it, vi } from "vitest";

const SRC = new URL("../../src/", import.meta.url);
const DASH = "app/(dashboard)/dashboard/";

function compile(file, requireFn, extraExport) {
  let source = readFileSync(new URL(file, SRC), "utf8");
  if (extraExport) source += `\nexport { ${extraExport} };`;
  const code = transformSync(source, {
    filename: file,
    presets: [[presetReact, { runtime: "classic" }]],
    plugins: [transformModulesCommonjs],
  }).code;
  const mod = { exports: {} };
  new Function("require", "module", "exports", "React", code)(requireFn, mod, mod.exports, requireFn("react"));
  return mod.exports;
}

function harness(file, exportName, mocks = {}) {
  const states = [];
  const refs = [];
  let cursor = 0;
  let refCursor = 0;
  const testReact = {
    ...React,
    useCallback: (callback) => callback,
    useMemo: (factory) => factory(),
    useEffect: () => {},
    useRef: (value) => (refs[refCursor++] ||= { current: value }),
    useState: (initial) => {
      const index = cursor++;
      if (!(index in states)) states[index] = typeof initial === "function" ? initial() : initial;
      return [states[index], (next) => { states[index] = typeof next === "function" ? next(states[index]) : next; }];
    },
  };
  const passthrough = ({ children }) => children ?? null;
  const stubModule = new Proxy({ __esModule: true, default: passthrough }, { get: (o, k) => o[k] || passthrough });
  const requireFn = (name) => {
    if (name === "react") return testReact;
    if (name in mocks) return mocks[name];
    return stubModule;
  };
  const exported = compile(file, requireFn, exportName === "default" ? null : exportName);
  const Component = exported[exportName];
  return {
    render(props) {
      cursor = 0; refCursor = 0;
      return Component(props);
    },
  };
}

// Walks the element tree, calling nested function components (e.g. the
// MemberRow defined inside ComboMemberList.js) so their returned elements
// are reachable too — a plain React.Children.toArray walk stops at an
// uninvoked component reference.
function all(node, predicate) {
  if (!node || typeof node !== "object") return [];
  if (Array.isArray(node)) return node.flatMap((child) => all(child, predicate));
  const matches = predicate(node) ? [node] : [];
  const childResults = React.Children.toArray(node.props?.children).flatMap((child) => all(child, predicate));
  let ownResult = [];
  if (typeof node.type === "function" && node.type.name !== "" && !predicate(node)) {
    try {
      ownResult = all(node.type(node.props), predicate);
    } catch {
      ownResult = [];
    }
  }
  return [...matches, ...childResults, ...ownResult];
}
const find = (node, predicate) => all(node, predicate)[0];

describe("Wave D2: MITM server key select masks the gateway key", () => {
  const FILE = `${DASH}mitm/MitmPageClient.js`;
  const source = readFileSync(new URL(FILE, SRC), "utf8");

  it("options use the stored key id as value and a masked label, never a raw key field", () => {
    const optionsBlock = source.slice(
      source.indexOf("maskedKeys.map((key) => ("),
      source.indexOf("maskedKeys.map((key) => (") + 200
    );
    expect(optionsBlock).toMatch(/<option key=\{key\.id\} value=\{key\.id\}>/);
    expect(optionsBlock).toMatch(/\{labelForMaskedKey\(key\)\}/);
  });

  it("Start resolves the selected key exactly once via onDemand.withKey, never a direct reveal fetch", () => {
    const runStartFn = source.slice(source.indexOf("const runStart ="), source.indexOf("const runStop ="));
    expect(runStartFn).toMatch(/if \(!selectedKeyId\) throw new Error\("Select an API key before starting the server\."\)/);
    expect(runStartFn).toMatch(/await onDemand\.withKey\(\s*selectedKeyId,/);
    expect(runStartFn).not.toMatch(/fetch\(`\/api\/keys\/.*\/reveal/);
    expect(runStartFn).toMatch(/apiKey,?\s*$/m);
  });
});

describe("Wave D2: combo member row action buttons", () => {
  const FILE = `${DASH}combos/components/ComboMemberList.js`;
  const render = (props) => harness(FILE, "ComboMemberList", {
    "@dnd-kit/core": {
      __esModule: true,
      DndContext: ({ children }) => children ?? null,
      KeyboardSensor: function () {},
      PointerSensor: function () {},
      closestCenter: () => {},
      useSensor: () => ({}),
      useSensors: () => [],
    },
    "@dnd-kit/sortable": {
      __esModule: true,
      SortableContext: ({ children }) => children ?? null,
      arrayMove: (list, from, to) => {
        const next = [...list];
        const [item] = next.splice(from, 1);
        next.splice(to, 0, item);
        return next;
      },
      sortableKeyboardCoordinates: () => {},
      useSortable: () => ({ attributes: {}, listeners: {}, setNodeRef() {}, transform: null, transition: null, isDragging: false }),
      verticalListSortingStrategy: "vertical",
    },
    "@dnd-kit/modifiers": { __esModule: true, restrictToVerticalAxis: {} },
    "@dnd-kit/utilities": { __esModule: true, CSS: { Transform: { toString: () => undefined } } },
  }).render({ members: ["openai/gpt-x"], onChange() {}, modelGroups: [], disabled: false, ...props });

  for (const label of ["Move openai/gpt-x up", "Move openai/gpt-x down", "Remove openai/gpt-x"]) {
    it(`"${label}" is a 44px target named for the model`, () => {
      const tree = render({});
      const btn = find(tree, (n) => n.type === "button" && n.props?.["aria-label"] === label);
      expect(btn).toBeTruthy();
      expect(btn.props.type).toBe("button");
      const cls = btn.props.className.split(/\s+/);
      expect(cls).toEqual(expect.arrayContaining(["size-11", "shrink-0"]));
      expect(cls).not.toContain("p-0.5");
    });
  }

  it("Move down calls onChange with the row swapped into the new position", () => {
    const onChange = vi.fn();
    const tree = render({ members: ["a/one", "b/two"], onChange });
    const moveDown = find(tree, (n) => n.type === "button" && n.props?.["aria-label"] === "Move a/one down");
    expect(moveDown).toBeTruthy();
    moveDown.props.onClick();
    expect(onChange).toHaveBeenCalledWith(["b/two", "a/one"]);
  });
});
