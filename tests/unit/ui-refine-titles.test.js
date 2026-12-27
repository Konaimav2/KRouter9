// W1 page-title contract: every route surface owns one visible page-title h1
// using the shared fluid text-title font-semibold role, and the ribbon has no h1.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const ROOT = new URL("../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, ROOT), "utf8");
const DASH = "src/app/(dashboard)/";

const routeSurfaces = [
  `${DASH}dashboard/basic-chat/BasicChatPageClient.js`,
  `${DASH}dashboard/cli-tools/CLIToolsPageClient.js`,
  `${DASH}dashboard/cli-tools/[toolId]/ToolDetailClient.js`,
  `${DASH}dashboard/combos/page.js`,
  `${DASH}dashboard/console-log/ConsoleLogClient.js`,
  `${DASH}dashboard/endpoint/EndpointPageClient.js`,
  `${DASH}dashboard/media-providers/[kind]/page.js`,
  `${DASH}dashboard/media-providers/[kind]/[id]/page.js`,
  `${DASH}dashboard/media-providers/combo/[id]/page.js`,
  `${DASH}dashboard/media-providers/web/page.js`,
  `${DASH}dashboard/mitm/MitmPageClient.js`,
  `${DASH}dashboard/profile/page.js`,
  `${DASH}dashboard/providers/page.js`,
  `${DASH}dashboard/providers/[id]/page.js`,
  `${DASH}dashboard/providers/new/page.js`,
  `${DASH}dashboard/proxy-pools/page.js`,
  `${DASH}dashboard/pxpipe/PxpipeClient.js`,
  `${DASH}dashboard/quota/page.js`,
  `${DASH}dashboard/settings/pricing/page.js`,
  `${DASH}dashboard/skills/page.js`,
  `${DASH}dashboard/token-saver/TokenSaverClient.js`,
  `${DASH}dashboard/translator/page.js`,
  `${DASH}dashboard/usage/page.js`,
];

const PAGE_HEADER_PATH = "src/shared/components/PageHeader.js";

function assertVisiblePageTitle(file) {
  const source = read(file);
  const headings = source.match(/<h1\b[^>]*>/g) || [];
  const pageHeaders = source.match(/<PageHeader\b[^>]*>/g) || [];
  expect(
    headings.length + pageHeaders.length,
    `${file}: missing h1 or PageHeader`
  ).toBeGreaterThan(0);

  if (pageHeaders.length > 0) {
    const pageHeader = read(PAGE_HEADER_PATH);
    const css = read("src/app/globals.css");
    expect(headings, `${file}: mixes PageHeader and raw h1`).toHaveLength(0);
    expect(source, `${file}: PageHeader import`).toContain(
      'import PageHeader from "@/shared/components/PageHeader"'
    );
    for (const tag of pageHeaders) {
      expect(tag, `${file}: sr-only PageHeader`).not.toMatch(/\bsr-only\b/);
    }
    const pageHeaderH1s = pageHeader.match(/<h1\b[^>]*>/g) || [];
    expect(pageHeaderH1s, "PageHeader renders exactly one h1").toHaveLength(1);
    expect(pageHeaderH1s[0], "PageHeader h1 visible").not.toMatch(/\bsr-only\b/);
    expect(pageHeaderH1s[0], "PageHeader h1 page-title").toMatch(
      /className="[^"]*\bpage-title\b/
    );
    expect(css, ".page-title uses title token").toMatch(
      /\.page-title\s*\{[^}]*font-size:\s*var\(--text-title\)/
    );
    expect(css, ".page-title weight").toMatch(
      /\.page-title\s*\{[^}]*font-weight:\s*600/
    );
  }

  for (const tag of headings) {
    expect(tag, `${file}: sr-only h1`).not.toMatch(/\bsr-only\b/);
    const className = tag.match(/className="([^"]*)"/)?.[1] || "";
    expect(className, `${file}: h1 text-title ${tag}`).toMatch(/\btext-title\b/);
    expect(className, `${file}: h1 font-semibold ${tag}`).toMatch(/\bfont-semibold\b/);
  }
}

describe("W1 page-title role", () => {
  it("gives every route surface a visible h1 or shared PageHeader page title", () => {
    for (const file of routeSurfaces) {
      assertVisiblePageTitle(file);
    }
  });

  it("keeps public entry titles on the same page-title role", () => {
    for (const file of ["src/app/login/page.js", "src/app/not-found.js"]) {
      const source = read(file);
      const headings = source.match(/<h1\b[^>]*>/g) || [];
      expect(headings.length, `${file}: missing h1`).toBeGreaterThan(0);
      for (const tag of headings) {
        expect(tag, `${file}: sr-only h1`).not.toMatch(/\bsr-only\b/);
        const className = tag.match(/className="([^"]*)"/)?.[1] || "";
        expect(className, `${file}: h1 text-title ${tag}`).toMatch(/\btext-title\b/);
        expect(className, `${file}: h1 font-semibold ${tag}`).toMatch(/\bfont-semibold\b/);
        expect(className, `${file}: h1 tracking ${tag}`).toContain("tracking-[-0.02em]");
      }
    }
  });

  it("keeps the route ribbon free of page-title headings", () => {
    expect(read("src/shared/components/Header.js")).not.toContain("<h1");
  });
});
