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
    expect(rule).toMatch(/background:var\(--surface-raised\)/);
    expect(rule).toMatch(/border-bottom:1px solid var\(--border\)/);
    expect(rule).toMatch(/color:var\(--text\)/);
    expect(css).toMatch(/\.react-flow-controls-custom \.react-flow__controls-button svg\s*\{[^}]*fill:var\(--text-muted\)/);
    expect(css).toMatch(/\.react-flow-controls-custom \.react-flow__controls-button:hover\s*\{[^}]*background:var\(--surface-hover\)/);
    const focusRule = css.match(/\.react-flow-controls-custom \.react-flow__controls-button:focus-visible\s*\{([^}]*)\}/)?.[1] || "";
    expect(focusRule).toMatch(/position:relative/);
    expect(focusRule).toMatch(/z-index:1/);
    expect(focusRule).not.toMatch(/outline:\s*none/);
  });

  it("Antigravity Custom Headers and Add Model expand hit areas", () => {
    const custom = read("src/app/(dashboard)/dashboard/providers/[id]/CustomConfigCard.js");
    expect(custom).toMatch(/<button[\s\S]*?className="hit-target flex w-full items-center justify-between text-left"/);
    const page = read("src/app/(dashboard)/dashboard/providers/[id]/page.js");
    expect(page).toMatch(/className="hit-target flex w-full items-center justify-center gap-1\.5 rounded-lg border border-dashed border-\[var\(--accent\)\][^"]*"[\s\S]*?Add Model/);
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
  it("declares the Warm Relay radius tokens and maps legacy aliases onto them", () => {
    expect(css).toMatch(/--radius-surface:\s*16px\s*;/);
    expect(css).toMatch(/--radius-control:\s*10px\s*;/);
    expect(css).toMatch(/--radius-compact:\s*8px\s*;/);
    expect(css).toMatch(/--radius-pill:\s*999px\s*;/);
    expect(css).toMatch(/--radius-sm:\s*var\(--radius-compact\)/);
    expect(css).toMatch(/--radius-md:\s*var\(--radius-control\)/);
    expect(css).toMatch(/--radius-lg:\s*var\(--radius-surface\)/);
    expect(css).toMatch(/\.rounded\s*\{\s*border-radius:var\(--radius-sm\)/);
    expect(css).toMatch(/\[class\*="rounded-\[10px\]"\][^{]*\{[^}]*border-radius:var\(--radius-md\)/);
  });

  it("no raw pixel radius utilities remain in dashboard/shared source", () => {
    expect(read("src/app/(dashboard)/dashboard/providers/page.js")).toMatch(/overflow-hidden rounded-\[var\(--radius-surface\)\] border/);
    expect(read("src/app/(dashboard)/dashboard/combos/page.js")).toMatch(/overflow-hidden rounded-\[var\(--radius-surface\)\] border/);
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
  it("uses a solid 2px outline with the offset token, not a box-shadow swap", () => {
    expect(css).toMatch(/--focus-ring-color:#A23C20/);
    expect(css).toMatch(/--focus-ring-color:#F78A68/);
    expect(css.match(/--focus-ring-width:2px/g)?.length || 0).toBeGreaterThanOrEqual(2);
    expect(css.match(/--focus-ring-offset:2px/g)?.length || 0).toBeGreaterThanOrEqual(2);
    const globalFocus = css.match(/(?:^|\n):focus-visible\s*\{([^}]*)\}/)?.[1] || "";
    expect(globalFocus).toMatch(/outline:var\(--focus-ring-width\)\s+solid\s+var\(--focus-ring-color\)/);
    expect(globalFocus).toMatch(/outline-offset:var\(--focus-ring-offset\)/);
    expect(globalFocus).not.toMatch(/outline:\s*none/);
    expect(globalFocus).not.toMatch(/box-shadow/);
    expect(css).not.toMatch(/--focus-ring:0 0 0 3px/);
  });

  it("component focus-visible utilities use the solid 2px token outline with 2px offset", () => {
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
      expect(src, file).not.toMatch(/focus-visible:outline-none/);
      expect(src, file).not.toMatch(/(?:peer-)?focus-visible:(?:shadow|ring)-/);
    }
    const detail = read("src/app/(dashboard)/dashboard/providers/[id]/page.js");
    expect(detail).toMatch(/focus-visible:outline-2/);
    expect(detail).toMatch(/focus-visible:outline-offset-2/);
    expect(detail).toMatch(/focus-visible:outline-\[var\(--focus-ring-color\)\]/);
    expect(detail).toMatch(/peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-\[var\(--focus-ring-color\)\]/);
  });
});

describe("DESIGN.md Warm Relay contract", () => {
  it("documents the approved Warm Relay date, radius/focus tokens, and typography floor", () => {
    const design = read("DESIGN.md");
    expect(design).toMatch(/# KRouter9 Design System: Warm Relay/);
    expect(design).toMatch(/Status: Canonical design specification, approved 2026-12-17/);
    expect(design).toMatch(/Supersedes: The entire previous Switchboard Ledger specification/);
    expect(design).toMatch(/--radius-surface: 16px/);
    expect(design).toMatch(/--radius-control: 10px/);
    expect(design).toMatch(/--radius-compact: 8px/);
    expect(design).toMatch(/--radius-pill: 999px/);
    expect(design).toMatch(/--focus-ring-width/);
    expect(design).toMatch(/--focus-ring-offset/);
    expect(design).toMatch(/outline: 2px solid var\(--focus-ring-color\)/);
    expect(design).toMatch(/`micro` \| 11px \/ 16px/);
    expect(design).toMatch(/Page h1 uses `\.page-title`/);
  });
});
