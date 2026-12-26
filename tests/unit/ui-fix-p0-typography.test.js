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
    expect(theme).toMatch(/--text-data:\s*\.?8125rem\s*;/);
    expect(theme).toMatch(/--text-data--line-height:\s*1\.125rem\s*;/);
    expect(theme).toMatch(/--text-sm:\s*\.?875rem\s*;/);
    expect(theme).toMatch(/--text-sm--line-height:\s*1\.25rem\s*;/);
    expect(theme).toMatch(/--text-md:\s*1rem\s*;/);
    expect(theme).toMatch(/--text-md--line-height:\s*1\.5rem\s*;/);
    expect(theme).toMatch(/--text-lg:\s*1\.125rem\s*;/);
    expect(theme).toMatch(/--text-lg--line-height:\s*1\.625rem\s*;/);
    expect(theme).toMatch(/--text-xl:\s*1\.375rem\s*;/);
    expect(theme).toMatch(/--text-xl--line-height:\s*1\.75rem\s*;/);
    expect(theme).toMatch(/--text-2xl:\s*1\.75rem\s*;/);
    expect(theme).toMatch(/--text-2xl--line-height:\s*2\.125rem\s*;/);
    expect(theme).toMatch(/--text-3xl:\s*2\.25rem\s*;/);
    expect(theme).toMatch(/--text-3xl--line-height:\s*2\.625rem\s*;/);
    expect(theme).toMatch(/--text-title:\s*clamp\(1\.5rem,\s*1\.2rem \+ 0\.8vw,\s*1\.875rem\)\s*;/);
    expect(theme).toMatch(/--text-title--line-height:\s*1\.2\s*;/);
    expect(theme).toMatch(/--text-display:\s*clamp\(2\.5rem,\s*1\.8rem \+ 2\.8vw,\s*4rem\)\s*;/);
    expect(theme).toMatch(/--text-display--line-height:\s*1\.1\s*;/);

    const darkRoot = css.slice(css.indexOf(":root {"), css.indexOf("}", css.indexOf(":root {")));
    expect(darkRoot).not.toMatch(/--text-(micro|xs|data|sm|md|lg|xl|2xl|3xl|title|display)\s*:/);
    expect(css).not.toMatch(/--text-[a-z0-9]+:\s*[^;]*\/[^;]*;/);
  });

  it("compiles real font-size and line-height for Tailwind text-* utilities", async () => {
    const twIndex = join(require.resolve("tailwindcss/package.json"), "..", "index.css");
    const compiler = await compile(css, {
      base: ROOT,
      loadStylesheet: async () => ({ path: twIndex, base: ROOT, content: readFileSync(twIndex, "utf8") }),
    });
    const output = compiler.build(["text-sm", "text-xs", "text-micro", "text-data", "text-xl"]);
    expect(output).toMatch(/--text-sm:\s*(?:\.|0\.)875rem/);
    expect(output).toMatch(/--text-sm--line-height:\s*1\.25rem/);
    expect(output).toMatch(/--text-micro:\s*(?:\.|0\.)6875rem/);
    expect(output).toMatch(/--text-data:\s*(?:\.|0\.)8125rem/);
    expect(output).toMatch(/--text-data--line-height:\s*1\.125rem/);
    expect(output).toMatch(/--text-xl:\s*1\.375rem/);
    expect(output).toMatch(/\.text-sm\s*\{\s*font-size:\s*var\(--text-sm\);\s*line-height:\s*var\(--tw-leading,\s*var\(--text-sm--line-height\)\);/);
    expect(output).toMatch(/\.text-xs\s*\{\s*font-size:\s*var\(--text-xs\);\s*line-height:\s*var\(--tw-leading,\s*var\(--text-xs--line-height\)\);/);
    expect(output).toMatch(/\.text-micro\s*\{\s*font-size:\s*var\(--text-micro\);\s*line-height:\s*var\(--tw-leading,\s*var\(--text-micro--line-height\)\);/);
    expect(output).toMatch(/\.text-data\s*\{\s*font-size:\s*var\(--text-data\);\s*line-height:\s*var\(--tw-leading,\s*var\(--text-data--line-height\)\);/);
    expect(output).not.toMatch(/--text-sm:\s*[^;]*\/[^;]*;/);
  });

  it("uses .page-title and the title token instead of arbitrary font-size values on headings", () => {
    const offenders = SRC_FILES
      .filter((file) => /text-\[(?:length:)?var\(--text-(?:xl|title|display)\)\]/.test(readFileSync(file, "utf8")))
      .map((file) => file.slice(ROOT.length));
    expect(offenders).toEqual([]);
    const header = readFileSync(join(ROOT, "src/shared/components/PageHeader.js"), "utf8");
    expect(header).toMatch(/<h1 className="page-title">/);
    expect(css).toMatch(/\.page-title\s*\{[^}]*font-size:\s*var\(--text-title\)/);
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

  it("uses the page-title token and the micro token in shell utility text and small badges", () => {
    expect(css).toMatch(/\.page-title\s*\{[^}]*font-size:\s*var\(--text-title\)/);
    expect(css).toMatch(/\.page-title\s*\{[^}]*line-height:\s*1\.2/);
    expect(css).toMatch(/\.page-header__description\s*\{[^}]*font-size:\s*var\(--text-sm\)/);
    expect(css).toMatch(/\.app-rail__zone-label\s*\{[^}]*font-size:\s*var\(--text-micro\)/);
    expect(css).toMatch(/\.mobile-dock__item\s*\{[^}]*font-size:\s*var\(--text-micro\)/);
    expect(css).toMatch(/\.gateway-pill__version\s*\{[^}]*font-size:\s*var\(--text-micro\)/);
    const header = readFileSync(join(ROOT, "src/shared/components/PageHeader.js"), "utf8");
    expect(header).toMatch(/<h1 className="page-title">/);
    const badge = readFileSync(join(ROOT, "src/shared/components/Badge.js"), "utf8");
    expect(badge).toMatch(/sm:\s*"[^"]*text-micro/);
  });
});
