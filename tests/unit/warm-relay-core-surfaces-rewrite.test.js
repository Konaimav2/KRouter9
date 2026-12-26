// Warm Relay core surface recomposition contracts (DESIGN.md 8.2).
// Pins the rewritten structure for Endpoint, Providers, Combos, Usage, Quota:
// composition, truthful labels, status pills, and interactive controls.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const D = "src/app/(dashboard)/dashboard/";

describe("Endpoint recomposition", () => {
  const src = read(D + "endpoint/EndpointPageClient.js");

  it("splits the gateway URL panel from the security panel and labels the ledger columns", () => {
    expect(src).toContain("xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]");
    expect(src).toContain('id="local-gateway-title"');
    expect(src).toContain('id="security-title"');
    expect(src).toContain(">Masked value</th>");
    expect(src).toContain(">Scopes</th>");
    expect(src).toContain(">Usage / limit</th>");
    expect(src).toContain("<caption className=\"sr-only\">Key ledger</caption>");
    expect(src).toContain("Key required");
    expect(src).toContain("Open access");
  });

  it("keeps the guarded reveal fetch contract with confirm, no-store, and a 15s hide", () => {
    expect(src).toMatch(/\/api\/keys\/.*\/reveal\?confirm=true/);
    expect(src).toContain('cache: "no-store"');
    expect(src).toMatch(/15_?000|15\s*\*\s*1000/);
    expect(src).toMatch(/aria-label=\{revealedKeys\[key\.id\] \? `Hide \$\{key\.name\} key` : `Show \$\{key\.name\} key`\}/);
  });
});

describe("Providers recomposition", () => {
  const src = read(D + "providers/page.js");

  it("renders a fleet summary strip, compact filter panel, and single Add endpoint menu", () => {
    expect(src).toContain('id="providers-summary-title"');
    expect(src).toContain("Registered lanes");
    expect(src).toContain("Saved accounts");
    expect(src).toContain("Passing last test");
    expect(src).toMatch(/aria-label="Connection status filter"/);
    expect(src).toMatch(/aria-label="Error class filter"/);
    expect(src.match(/>Add endpoint</g) || []).toHaveLength(1);
    expect(src).not.toContain("<select");
  });

  it("keeps custom endpoints as a disclosure with total, error, and disabled pills", () => {
    expect(src).toContain("pinnedTotal <= 3");
    expect(src).toContain("aria-expanded={pinnedExpanded}");
    expect(src).toContain("{pinnedSummary.errors} {pinnedSummary.errors === 1 ? \"error\" : \"errors\"}");
    expect(src).toContain("{pinnedSummary.disabled} disabled");
    expect(src.indexOf('aria-labelledby="provider-lanes-title"')).toBeLessThan(
      src.indexOf('aria-labelledby="pinned-route-lanes-title"'),
    );
  });

  it("keeps 56px lane rows with two 44px hit-target provider links", () => {
    expect(src).toContain("min-h-[var(--row-h-default)]");
    const links = [...src.matchAll(/<Link href=\{providerHref\} className="([^"]+)"/g)].map((m) => m[1]);
    expect(links).toHaveLength(2);
    for (const cls of links) expect(cls).toContain("hit-target");
  });
});

describe("Combos recomposition", () => {
  const src = read(D + "combos/page.js");

  it("puts route rows first with position index, chain label, and strategy pill", () => {
    expect(src).toContain('className="combo-route-list m-0 flex list-none flex-col divide-y');
    expect(src).toContain(">Model chain</span>");
    expect(src).toContain("combo-route__position");
    expect(src).toContain("strategyOption.shortLabel");
    expect(src.indexOf('aria-labelledby="combo-track-title"')).toBeLessThan(src.indexOf('id="routing-model"'));
  });

  it("keeps routing explainer collapsed and the reorderable editor accessible", () => {
    expect(src).not.toMatch(/<Disclosure[^>]*\bdefaultOpen\b/);
    expect(src).toContain("Edit route");
    expect(src).toContain(">Members</h4>");
    expect(src).toContain('aria-live="polite"');
    expect(src).toContain("aria-label={`Reorder ${model}`}");
    expect(src).toContain("onKeyDown={(event) => handleReorderKeyDown(index, event)}");
    expect(src).toContain('label={`Move ${model} up`}');
    expect(src).toContain('label={`Move ${model} down`}');
    expect(src).toContain("combo-member-actions");
  });
});

describe("Usage recomposition", () => {
  const page = read(D + "usage/page.js");
  const dashboard = read(D + "usage/components/UsageDashboard.js");
  const chart = read(D + "usage/components/UsageChart.js");
  const cards = read(D + "usage/components/OverviewCards.js");

  it("uses labelled scope groups and a scope summary line", () => {
    expect(page).toContain('aria-label="Usage filters"');
    expect(page).toContain('aria-labelledby="usage-view-group"');
    expect(page).toContain('aria-labelledby="usage-scope-group"');
    expect(page).toContain("Custom range");
    expect(page).not.toContain("Live updates");
  });

  it("shows truthful freshness copy and never a stale LIVE marker", () => {
    expect(dashboard).not.toMatch(/>\s*LIVE\s*</);
    expect(chart).not.toMatch(/>\s*LIVE\s*</);
    expect(chart).toContain("Refreshing…");
    expect(chart).toContain("Refresh time not recorded");
    expect(chart).toContain("Tokens (solid, circle markers)");
    expect(chart).toContain("Cost (dashed, square markers)");
  });

  it("gives the chart distinct markers, dashed cost series, and mono tooltip values", () => {
    expect(chart).toContain("function SeriesMarker(");
    expect(chart).toContain('shape === "square"');
    expect(chart).toContain('strokeDasharray="6 4"');
    expect(chart).toContain("font-mono tabular-nums");
    expect(chart).toContain("stroke=\"var(--chart-series-primary)\"");
    expect(chart).toContain("stroke=\"var(--chart-series-secondary)\"");
    expect(chart).not.toContain("stopColor");
  });

  it("keeps the flat metrics strip hints and mono numeric values", () => {
    expect(cards).toContain("Calls recorded in this scope");
    expect(cards).toContain("Fresh input");
    expect(cards).toContain("Reused context");
    expect(cards).toContain("font-mono font-bold tabular-nums");
  });
});

describe("Quota recomposition", () => {
  const src = read(D + "quota/page.js");

  it("renders provider account cells in a flat divided grid instead of nested cards", () => {
    expect(src).toContain("grid gap-px bg-[var(--border-subtle)] md:grid-cols-2 xl:grid-cols-3");
    expect(src).toContain('className={`quota-card flex min-w-0 flex-col bg-[var(--surface)]');
    expect(src).toContain('aria-label="Quota filters and actions"');
    expect(src).toContain(">Filters and actions</h2>");
  });

  it("keeps quota progress bars, used/limit text, reset times, and error class chips", () => {
    expect(src).toContain('role="progressbar"');
    expect(src).toContain('aria-label="Filter accounts by error class"');
    expect(src).toContain("used.toLocaleString()} / ");
    expect(src).toContain("formatResetTimeDisplay");
    expect(src).toContain("No quota reported by this provider");
  });
});
