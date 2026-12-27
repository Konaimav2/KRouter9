import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

describe("Warm Relay foundation", () => {
  it("loads Geist Variable instead of Atkinson and sets both theme colors", () => {
    const layout = read("src/app/layout.js");
    expect(layout).toContain("@fontsource-variable/geist");
    expect(layout).toContain("@fontsource/commit-mono");
    expect(layout).not.toContain("atkinson-hyperlegible");
    expect(layout).toMatch(/#F7F3EC/);
    expect(layout).toMatch(/#141110/);
  });
  it("adds Warm Relay dashboard and global error boundaries", () => {
    for (const file of ["src/app/(dashboard)/error.js", "src/app/global-error.js"]) {
      const src = read(file);
      expect(src).toContain("use client");
      expect(src).toContain("reset");
      expect(src).toMatch(/This (section|page) could not render/);
    }
  });
  it("global-error imports CSS/fonts and applies persisted theme itself", () => {
    const src = read("src/app/global-error.js");
    expect(src).toContain("globals.css");
    expect(src).toContain("@fontsource-variable/geist");
    expect(src).toMatch(/localStorage\.getItem\(["']theme["']\)/);
    expect(src).toMatch(/<html[\s\S]*<body/);
  });
});
