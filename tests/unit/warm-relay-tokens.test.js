import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const ROOT = new URL("../../", import.meta.url);
const css = readFileSync(new URL("src/app/globals.css", ROOT), "utf8");

describe("Warm Relay token foundation", () => {
  it("declares the approved light and dark semantic tokens", () => {
    for (const [name, value] of [
      ["--bg", "#F7F3EC"], ["--surface", "#FFFCF7"], ["--text", "#1E1814"],
      ["--accent", "#A23C20"], ["--success", "#236B4E"], ["--warning", "#7A4B0A"],
      ["--danger", "#9F2F2B"], ["--info", "#2F5C78"], ["--border-strong", "#8C7D6C"],
      ["--input-placeholder", "#73665B"], ["--danger-fill", "#9F2F2B"],
      ["--on-danger", "#FFF9F3"], ["--tooltip-bg", "#1E1814"], ["--code-bg", "#1B1613"],
    ]) {
      expect(css, `${name} light`).toMatch(new RegExp(`${name.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&")}\\s*:\\s*${value}`, "i"));
    }
    for (const [name, value] of [
      ["--bg", "#141110"], ["--surface", "#1D1815"], ["--text", "#F7EFE5"],
      ["--accent", "#F78A68"], ["--success", "#62D3A7"], ["--warning", "#F2B65C"],
      ["--danger", "#F58F8A"], ["--info", "#84BADB"], ["--border-strong", "#8A7968"],
      ["--on-danger", "#2A1210"], ["--code-bg", "#0F0C0B"],
    ]) {
      expect(css, `${name} dark`).toMatch(new RegExp(`${name.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&")}\\s*:\\s*${value}`, "i"));
    }
  });

  it("defines full dark token scope for code and log surfaces", () => {
    for (const surface of [".code-surface", ".log-surface"]) {
      expect(css, surface).toContain(surface);
    }
    expect(css).toMatch(/color-scheme\s*:\s*dark/);
    expect(css).not.toMatch(/--p-carbon-|--p-glacier-|--layout-command-spine/);
  });

  it("defines shell/motion/layer tokens from the approved spec", () => {
    expect(css).toMatch(/--layout-rail-expanded\s*:\s*236px/);
    expect(css).toMatch(/--layout-rail-collapsed\s*:\s*72px/);
    expect(css).toMatch(/--layout-topbar\s*:\s*64px/);
    expect(css).toMatch(/--layout-mobile-dock\s*:\s*56px/);
    expect(css).toMatch(/--z-tooltip\s*:\s*120/);
    expect(css).toMatch(/--focus-ring-color/);
  });
});
