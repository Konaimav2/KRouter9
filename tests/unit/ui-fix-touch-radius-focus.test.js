// Touch-target, radius and focus-token consistency checks from the Impeccable
// audit / antislop follow-up, plus the DESIGN.md Route Matrix shell contract.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const read = (path) => readFileSync(join(ROOT, path), "utf8");
const css = read("src/app/globals.css");

describe("touch targets", () => {
  it("React Flow controls meet the 44px touch minimum without shrinking the icon", () => {
    const rule = css.match(/\.react-flow-controls-custom \.react-flow__controls-button\s*\{([^}]*)\}/)?.[1] || "";
    expect(rule).toMatch(/width:var\(--touch-min\)/);
    expect(rule).toMatch(/height:var\(--touch-min\)/);
    expect(rule).toMatch(/background:var\(--color-surface-raised\)/);
    expect(rule).toMatch(/border-bottom:1px solid var\(--color-border\)/);
    expect(rule).toMatch(/color:var\(--color-text-main\)/);
    expect(css).toMatch(/\.react-flow-controls-custom \.react-flow__controls-button svg\s*\{[^}]*fill:var\(--color-text-muted\)/);
    expect(css).toMatch(/\.react-flow-controls-custom \.react-flow__controls-button:hover\s*\{[^}]*background:var\(--color-surface-hover\)/);
    expect(css).toMatch(/\.react-flow-controls-custom \.react-flow__controls-button:focus-visible\s*\{[^}]*box-shadow:var\(--focus-ring\)/);
  });

  it("Antigravity Custom Headers and Add Model expand hit areas", () => {
    const custom = read("src/app/(dashboard)/dashboard/providers/[id]/CustomConfigCard.js");
    expect(custom).toMatch(/<button[\s\S]*?className="hit-target flex w-full items-center justify-between text-left"/);
    const page = read("src/app/(dashboard)/dashboard/providers/[id]/page.js");
    expect(page).toMatch(/className="hit-target flex w-full items-center justify-center gap-1\.5 rounded-lg border border-dashed border-primary\/40[^"]*"[\s\S]*?Add Model/);
  });

  it("Providers row links expand to a 44px hit area without changing row density", () => {
    const page = read("src/app/(dashboard)/dashboard/providers/page.js");
    const links = [...page.matchAll(/<Link href=\{providerHref\} className="([^"]+)"/g)].map((m) => m[1]);
    expect(links.length).toBeGreaterThanOrEqual(2);
    for (const cls of links) expect(cls).toMatch(/\bhit-target\b|\bsize-11\b/);
    expect(links.filter((cls) => /\bhit-target\b/.test(cls)).length).toBeGreaterThanOrEqual(2);
  });

  it("Usage sort header buttons are at least 44px wide and tall", () => {
    const table = read("src/app/(dashboard)/dashboard/usage/components/UsageTable.js");
    const buttons = [...table.matchAll(/<button type="button" className="([^"]*min-h-\[var\(--touch-min\)\][^"]*)"/g)].map((m) => m[1]);
    expect(buttons.length).toBeGreaterThanOrEqual(2);
    for (const cls of buttons) expect(cls).toMatch(/\bmin-w-11\b/);
  });
});

describe("radius scale", () => {
  it("maps field/control aliases to xs/sm and normalizes off-scale radii", () => {
    expect(css).toMatch(/--radius-field:var\(--radius-xs\)/);
    expect(css).toMatch(/--radius-control:var\(--radius-sm\)/);
    expect(css).toMatch(/\.rounded\s*\{\s*border-radius:var\(--radius-sm\)/);
    expect(css).toMatch(/\[class\*="rounded-\[10px\]"\][^{]*\{[^}]*border-radius:var\(--radius-md\)/);
  });

  it("no raw pixel radius utilities remain in dashboard/shared source", () => {
    expect(read("src/app/(dashboard)/dashboard/providers/page.js")).toMatch(/overflow-hidden rounded-\[var\(--radius-md\)\] border/);
    expect(read("src/app/(dashboard)/dashboard/combos/page.js")).toMatch(/overflow-hidden rounded-\[var\(--radius-md\)\] border/);
    const offenders = [];
    for (const file of [
      "src/app/(dashboard)/dashboard/basic-chat/BasicChatPageClient.js",
      "src/shared/components/Loading.js",
      "src/shared/components/NineRemotePromoModal.js",
      "src/app/(dashboard)/dashboard/usage/components/UsageChart.js",
    ]) {
      if (/rounded-\[\d+px\]/.test(read(file))) offenders.push(file);
    }
    expect(offenders).toEqual([]);
  });
});

describe("focus ring", () => {
  it("uses the 3px primary-border box-shadow ring, not a 2px outline swap", () => {
    expect(css).toMatch(/--focus-ring:0 0 0 3px var\(--color-primary-border\)/);
    expect(css).toMatch(/:focus-visible\s*\{\s*outline:none;\s*box-shadow:var\(--focus-ring\);\s*\}/);
    expect(css).not.toMatch(/:focus-visible[^{]*\{[^}]*outline:2px/);
    expect(css).not.toMatch(/pre\[tabindex\]:focus-visible[^{]*\{[^}]*outline-offset/);
  });

  it("no component focus-visible utility still asks for a 2px outline", () => {
    const files = [
      "src/app/(dashboard)/dashboard/providers/[id]/page.js",
      "src/app/(dashboard)/dashboard/skills/page.js",
      "src/app/(dashboard)/dashboard/token-saver/TokenSaverClient.js",
      "src/app/(dashboard)/dashboard/usage/components/ProviderLimits/index.js",
      "src/app/(dashboard)/dashboard/usage/components/UsageTable.js",
      "src/app/not-found.js",
      "src/shared/components/LoadFailedState.js",
      "src/shared/components/MediaKindSwitcher.js",
    ];
    for (const file of files) {
      const src = read(file);
      expect(src, file).not.toMatch(/focus-visible:outline/);
      expect(src, file).not.toMatch(/peer-focus-visible:outline/);
    }
  });
});

describe("DESIGN.md Route Matrix contract", () => {
  it("documents the incumbent shell, focus/radius behavior, and current authority/date", () => {
    const design = read("DESIGN.md");
    expect(design).toMatch(/Date: 2026-12-16/);
    expect(design).toMatch(/Authority: `src\/app\/globals\.css`, `src\/shared\/components\/Sidebar\.js`/);
    expect(design).toMatch(/72px command spine/);
    expect(design).toMatch(/248px modal task tray/);
    expect(design).toMatch(/56px route ribbon/);
    expect(design).toMatch(/01\/02\/03 route grammar|01\/02\/03 route markers/);
    expect(design).toMatch(/Route Matrix shell[\s\S]*incumbent/);
    expect(design).toMatch(/`--focus-ring` box-shadow ring/);
    expect(design).toMatch(/--radius-field` maps to xs \(3px\)/);
    expect(design).toMatch(/text-micro`? is the 11px floor/);
  });
});
