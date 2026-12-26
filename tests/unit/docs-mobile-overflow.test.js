// Fix: /docs produced document.scrollWidth 580 at 320-480px mobile widths
// with 138 clipped interactive controls (axe-browser QA, account1). Root
// cause: CSS Grid blowout. `.docs-endpoint__examples`, `.docs-layout`,
// `.docs-intro__facts` and `.docs-status-list` used a bare `display: grid`
// with no explicit grid-template-columns below their first breakpoint, so
// the implicit auto track sized to max-content: the unwrapped curl/JS
// snippets inside each code block forced the whole grid track - and every
// control inside it, including the "Copy curl request" button and the
// surrounding <pre> - past the viewport width. Grid items also default to
// min-width: auto, which independently reproduces the same blowout even
// with grid-template-columns correct, so every code-block child needs an
// explicit min-width: 0 as well.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const CSS = readFileSync(new URL("../../src/app/globals.css", import.meta.url), "utf8");
const PAGE = readFileSync(new URL("../../src/app/docs/page.js", import.meta.url), "utf8");

function ruleBody(selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = CSS.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`));
  return match?.[1] || "";
}

describe("docs code blocks never force a grid blowout past the viewport", () => {
  it("every docs grid container caps its track at the container width before any min-width breakpoint", () => {
    for (const selector of [".docs-layout", ".docs-endpoint__examples", ".docs-intro__facts", ".docs-status-list"]) {
      const body = ruleBody(selector);
      expect(body, `${selector} base rule`).toMatch(/display:\s*grid/);
      // The base (mobile-first) declaration must size its track(s) with
      // minmax(0, 1fr) or an equivalent explicit fraction, never left to
      // the implicit auto/max-content fallback.
      expect(body, `${selector} must set grid-template-columns in its base rule, not only in a min-width media query`).toMatch(/grid-template-columns:\s*(?:minmax\(0,\s*1fr\)|repeat\([^)]*minmax\(0,\s*1fr\)[^)]*\))/);
    }
  });

  it("code-block children inside the endpoint examples grid opt out of the grid-item min-width:auto default", () => {
    const body = CSS.match(/\.docs-endpoint__examples > \*\s*\{([^}]*)\}/)?.[1] || "";
    expect(body).toMatch(/min-width:\s*0/);
    expect(body).toMatch(/max-width:\s*100%/);
  });

  it(".docs-code and its toolbar/pre stay within their container on narrow viewports", () => {
    expect(ruleBody(".docs-code")).toMatch(/min-width:\s*0/);
    expect(ruleBody(".docs-code")).toMatch(/max-width:\s*100%/);
    const bar = ruleBody(".docs-code__bar");
    expect(bar).toMatch(/min-width:\s*0/);
    expect(bar).toMatch(/max-width:\s*100%/);
    const pre = ruleBody(".docs-code__pre");
    expect(pre).toMatch(/min-width:\s*0/);
    expect(pre).toMatch(/max-width:\s*100%/);
    expect(pre).toMatch(/overflow-x:\s*auto/);
  });

  it("the CodeExample component applies min-w-0/max-w-full to its container, toolbar and <pre> in JSX, not just CSS", () => {
    const codeExample = PAGE.match(/function CodeExample[^]*?\n\}/)?.[0] || "";
    expect(codeExample).toMatch(/className="code-surface docs-code[^"]*\bmin-w-0\b[^"]*\bmax-w-full\b/);
    expect(codeExample).toMatch(/className="docs-code__bar[^"]*\bmin-w-0\b[^"]*\bmax-w-full\b/);
    expect(codeExample).toMatch(/className="docs-code__pre[^"]*\bmin-w-0\b[^"]*\bmax-w-full\b[^"]*\boverflow-x-auto\b/);
  });
});
