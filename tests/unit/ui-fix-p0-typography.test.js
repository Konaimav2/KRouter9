// P0 typography: the Tailwind v4 type scale must resolve to real sizes and
// line-heights, and no UI label may sit below the 11px micro floor.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { compile } from "tailwindcss";
import { describe, expect, it } from "vitest";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const css = readFileSync(join(ROOT, "src/app/globals.css"), "utf8");
const require = createRequire(import.meta.url);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(js|jsx|mjs|css)$/.test(name)) out.push(full);
  }
  return out;
}
const SRC_FILES = walk(join(ROOT, "src"));

describe("P0 typography scale", () => {
  it("declares size and --line-height pairs in @theme, not slash shorthand in :root", () => {
    const theme = css.match(/(?:^|\n)@theme\s*\{([\s\S]*?)\n\}/)?.[1] || "";
    expect(theme).toMatch(/--text-micro:\s*\.?6875rem\s*;/);
    expect(theme).toMatch(/--text-micro--line-height:\s*1rem\s*;/);
    expect(theme).toMatch(/--text-xs:\s*\.?75rem\s*;/);
    expect(theme).toMatch(/--text-xs--line-height:\s*1rem\s*;/);
    expect(theme).toMatch(/--text-sm:\s*\.?875rem\s*;/);
    expect(theme).toMatch(/--text-sm--line-height:\s*1\.25rem\s*;/);
    expect(theme).toMatch(/--text-md:\s*1rem\s*;/);
    expect(theme).toMatch(/--text-md--line-height:\s*1\.5rem\s*;/);
    expect(theme).toMatch(/--text-lg:\s*1\.125rem\s*;/);
    expect(theme).toMatch(/--text-lg--line-height:\s*1\.5rem\s*;/);
    expect(theme).toMatch(/--text-xl:\s*1\.375rem\s*;/);
    expect(theme).toMatch(/--text-xl--line-height:\s*1\.75rem\s*;/);
    expect(theme).toMatch(/--text-2xl:\s*1\.75rem\s*;/);
    expect(theme).toMatch(/--text-2xl--line-height:\s*2\.125rem\s*;/);
    expect(theme).toMatch(/--text-3xl:\s*2\.25rem\s*;/);
    expect(theme).toMatch(/--text-3xl--line-height:\s*2\.5rem\s*;/);

    const darkRoot = css.slice(css.indexOf(":root {"), css.indexOf("}", css.indexOf(":root {")));
    expect(darkRoot).not.toMatch(/--text-(micro|xs|sm|md|lg|xl|2xl|3xl)\s*:/);
    expect(css).not.toMatch(/--text-[a-z0-9]+:\s*[^;]*\/[^;]*;/);
  });

  it("compiles real font-size and line-height for Tailwind text-* utilities", async () => {
    const twIndex = join(require.resolve("tailwindcss/package.json"), "..", "index.css");
    const compiler = await compile(css, {
      base: ROOT,
      loadStylesheet: async () => ({ path: twIndex, base: ROOT, content: readFileSync(twIndex, "utf8") }),
    });
    const output = compiler.build(["text-sm", "text-xs", "text-micro", "text-xl"]);
    expect(output).toMatch(/--text-sm:\s*(?:\.|0\.)875rem/);
    expect(output).toMatch(/--text-sm--line-height:\s*1\.25rem/);
    expect(output).toMatch(/--text-micro:\s*(?:\.|0\.)6875rem/);
    expect(output).toMatch(/--text-xl:\s*1\.375rem/);
    expect(output).toMatch(/\.text-sm\s*\{\s*font-size:\s*var\(--text-sm\);\s*line-height:\s*var\(--tw-leading,\s*var\(--text-sm--line-height\)\);/);
    expect(output).toMatch(/\.text-xs\s*\{\s*font-size:\s*var\(--text-xs\);\s*line-height:\s*var\(--tw-leading,\s*var\(--text-xs--line-height\)\);/);
    expect(output).toMatch(/\.text-micro\s*\{\s*font-size:\s*var\(--text-micro\);\s*line-height:\s*var\(--tw-leading,\s*var\(--text-micro--line-height\)\);/);
    expect(output).not.toMatch(/--text-sm:\s*[^;]*\/[^;]*;/);
  });

  it("uses the text-xl utility instead of arbitrary --text-xl font-size on page headings", () => {
    const offenders = SRC_FILES
      .filter((file) => readFileSync(file, "utf8").includes("text-[length:var(--text-xl)]"))
      .map((file) => file.slice(ROOT.length));
    expect(offenders).toEqual([]);
  });

  it("keeps the 11px micro floor across UI source", () => {
    const offenders = [];
    for (const file of SRC_FILES) {
      const source = readFileSync(file, "utf8");
      const rel = file.slice(ROOT.length);
      if (/text-\[(?:9|10)px\]/.test(source)) offenders.push(`${rel}: raw 9/10px text utility`);
      if (/(?:font-size|font):\s*(?:9|10)px/.test(source)) offenders.push(`${rel}: raw 9/10px font declaration`);
      if (/fontSize:\s*(?:9|10)(?:\D|$)/.test(source)) offenders.push(`${rel}: inline fontSize below 11`);
    }
    expect(offenders).toEqual([]);
  });

  it("uses the micro token in shell utility/ready text and small badges", () => {
    expect(css).toMatch(/\.command-zone\s*\{[^}]*font-size:var\(--text-micro\)/);
    expect(css).toMatch(/\.command-utility\s*\{[^}]*font-size:var\(--text-micro\)/);
    expect(css).toMatch(/\.command-ready\s*\{[^}]*font-size:var\(--text-micro\)/);
    const badge = readFileSync(join(ROOT, "src/shared/components/Badge.js"), "utf8");
    expect(badge).toMatch(/sm:\s*"[^"]*text-micro/);
  });
});
