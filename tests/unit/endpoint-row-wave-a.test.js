import React from "react";
import { readFileSync } from "node:fs";
import { transformSync } from "@babel/core";
import presetReact from "next/dist/compiled/babel/preset-react";
import transformModulesCommonjs from "next/dist/compiled/babel/plugin-transform-modules-commonjs";
import { describe, expect, it } from "vitest";
const code = transformSync(readFileSync(new URL("../../src/app/(dashboard)/dashboard/endpoint/components/EndpointRow.js", import.meta.url), "utf8"), { presets: [[presetReact, { runtime: "classic" }]], plugins: [transformModulesCommonjs] }).code;
const mod = { exports: {} };
new Function("require", "module", "exports", "React", code)(() => ({ Check: () => null, Copy: () => null }), mod, mod.exports, React);
const css = readFileSync(new URL("../../src/app/globals.css", import.meta.url), "utf8");
function luminance(hex) { const channels = hex.match(/\w\w/g).map(c => parseInt(c, 16) / 255).map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4); return channels.reduce((sum, c, i) => sum + c * [.2126, .7152, .0722][i], 0); }
function contrast(a,b) { const values = [luminance(a), luminance(b)].sort((x,y) => y-x); return (values[0]+.05)/(values[1]+.05); }
function cssBlock(selector, label) {
  const match = selector.exec(css);
  if (!match) throw new Error(`Missing CSS block: ${label}`);
  const start = css.indexOf("{", match.index);
  let depth = 0;
  for (let i = start; i < css.length; i++) {
    if (css[i] === "{") depth += 1;
    else if (css[i] === "}") {
      depth -= 1;
      if (depth === 0) return css.slice(start + 1, i);
    }
  }
  throw new Error(`Unclosed CSS block: ${label}`);
}
function parseCustomProperties(block) {
  const clean = block.replace(/\/\*[\s\S]*?\*\//g, "");
  const vars = new Map();
  for (const match of clean.matchAll(/(?:^|[;\s])(--[a-zA-Z0-9-]+)\s*:\s*([^;]+);/g)) {
    vars.set(match[1], match[2].trim());
  }
  return vars;
}
const lightVars = parseCustomProperties(cssBlock(/^:root\s*\{/m, ":root"));
const darkVars = parseCustomProperties(cssBlock(/^\.dark[^{]*\{/m, ".dark"));
const legacyVars = parseCustomProperties(cssBlock(/^:root,\s*\.dark[^{]*\{/m, "legacy alias block"));
function resolveVariable(name, light, depth = 0) {
  if (depth > 8) throw new Error(`Cyclic CSS variable: ${name}`);
  const key = name.startsWith("--") ? name : `--${name}`;
  const raw = (light ? lightVars : darkVars).get(key) ?? legacyVars.get(key);
  if (raw === undefined) throw new Error(`Missing CSS variable: ${key}`);
  const value = raw.trim();
  const varMatch = /^var\(\s*(--[a-zA-Z0-9-]+)\s*\)$/.exec(value);
  if (varMatch) return resolveVariable(varMatch[1], light, depth + 1);
  if (/^#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?$/.test(value)) return value.slice(1);
  throw new Error(`Unsupported CSS value for ${key}: ${value}`);
}
function themeColor(name, light) { return resolveVariable(name, light); }
describe("endpoint row disabled readability and actions layout", () => {
  it("uses the registered disabled text token", () => {
    const row = mod.exports.default({ label: "Cloudflare", status: "Off", disabled: true });
    const button = row.props.children[4].props.children[0];
    expect(button.props.disabled).toBe(true);
    expect(button.props.className).toContain("disabled:text-[var(--text-subtle)]");
  });
  it.each([false,true])("disabled text contrast is at least 4.5 for light=%s", light => {
    expect(themeColor("text-subtle", light)).toBeTruthy();
    expect(contrast(themeColor("text-subtle", light), themeColor("surface", light))).toBeGreaterThanOrEqual(4.5);
  });
  it("lets actions wrap inside a minmax cell and keeps mobile stacked", () => {
    const row = mod.exports.default({ label: "Cloudflare" });
    expect(row.props.className).toContain("md:grid-cols-[7rem_8rem_minmax(0,1fr)_7rem_minmax(9rem,auto)]");
    expect(row.props.className).not.toMatch(/(?<!md:)grid-cols-/);
    expect(row.props.children[4].props.className).toContain("flex-wrap");
    expect(row.props.children[4].props.className).toContain("min-w-0");
  });
  it("defaults to Configured instead of claiming unverified reachability", () => {
    const row = mod.exports.default({ label: "Local", url: "/v1" });
    expect(row.props.children[1].props.children).toBe("Configured");
    expect(row.props.children[1].props.className).toContain("text-[var(--text-muted)]");
  });
});
