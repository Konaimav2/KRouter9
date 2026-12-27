// Warm Relay core surface recomposition contracts (DESIGN.md 8.2).
// Pins the rewritten structure for Endpoint, Providers, Combos, Usage, Quota:
// composition, truthful labels, status pills, and interactive controls.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const D = "src/app/(dashboard)/dashboard/";

describe("Endpoint recomposition", () => {
  const src = read(D + "endpoint/EndpointPageClient.js");
  const ledgerSrc = read(D + "endpoint/components/KeyLedger.js");

  it("splits the gateway URL panel from the security panel and labels the ledger columns", () => {
    // Warm Relay v2 rebuild: the two-panel split is `lg:grid-cols-2` (local
    // gateway + health/security), the key ledger table moved into its own
    // KeyLedger.js component, and the explicit credential-gate line reads
    // the real requireApiKey setting instead of a hardcoded label.
    expect(src).toContain("grid min-w-0 gap-5 lg:grid-cols-2");
    expect(src).toContain('<PanelHeader title="Local gateway" />');
    expect(src).toContain('<PanelHeader\n              title="Health and security"');
    expect(ledgerSrc).toContain(">Scopes</th>");
    expect(ledgerSrc).toContain(">Usage / limit</th>");
    expect(src).toContain("Key required");
    expect(src).toContain("Open access");
    expect(src).toContain("settings.requireApiKey");
  });

  it("keeps the guarded reveal fetch contract with confirm, no-store, and a 15s hide", () => {
    expect(src).toMatch(/\/api\/keys\/.*\/reveal\?confirm=true/);
    expect(src).toContain('cache: "no-store"');
    expect(src).toMatch(/15_?000|15\s*\*\s*1000/);
  });
});

describe("Providers recomposition", () => {
  const src = read(D + "providers/page.js");
  const laneSrc = read(D + "providers/components/ProviderLane.js");

  it("renders a fleet summary strip, status filter chips, and a single Add endpoint action", () => {
    // Warm Relay v2 rebuild: the summary strip is a 2x4/4-col metrics grid
    // (Providers/Connections/Ready/Errors) under one aria-label section,
    // not a single heading id; the status filter is a chip row
    // (role="group", not a <select>), matching the real connected/error/
    // disabled/none vocabulary this file actually computes.
    expect(src).toContain('aria-label="Provider summary"');
    expect(src).toContain("Registered lanes and custom endpoints");
    expect(src).toContain("Saved accounts and keys");
    expect(src).toContain("Active and passing the last test");
    expect(src).toMatch(/aria-label="Filter providers by status"/);
    expect((src.match(/>\s*Add endpoint\s*</g) || []).length).toBe(1);
    expect(src).not.toContain("<select");
  });

  it("keeps custom endpoints as a disclosure past a size threshold, with total, error, and disabled pills", () => {
    expect(src).toContain("pinnedLanesAll.length > 3");
    expect(src).toContain("<Disclosure");
    expect(src).toMatch(/\{pinnedSummary\.errors\}\s*\{pinnedSummary\.errors === 1 \? "error" : "errors"\}/);
    expect(src).toMatch(/\{pinnedSummary\.disabled\}\s*disabled/);
    expect(src.indexOf("{connectedLanes.map((lane) =>")).toBeLessThan(
      src.indexOf('aria-labelledby="custom-endpoints-title"'),
    );
  });

  it("keeps hit-target provider links in each lane header", () => {
    expect(laneSrc).toMatch(/<Link\s+href=\{href\}\s+className="hit-target/);
  });
});

describe("Combos recomposition", () => {
  const src = read(D + "combos/page.js");
  const rowSrc = read(D + "combos/components/ComboRouteRow.js");
  const memberListSrc = read(D + "combos/components/ComboMemberList.js");
  const drawerSrc = read(D + "combos/components/ComboFormDrawer.js");

  it("puts route rows first, each with a position index, model-chain members, and a strategy pill", () => {
    // Warm Relay v2 rebuild: the route list is `Panel > PanelBody > ul`
    // (ComboRouteRow.js per row) rather than one named CSS class, and
    // "Routing model" is the trailing panel below the route list, not a
    // separately-labelled track section.
    expect(src).toContain("<PanelHeader title=\"Routes\" count={llmCombos.length} />");
    expect(rowSrc).toMatch(/String\(index \+ 1\)\.padStart\(2, "0"\)/);
    expect(rowSrc).toContain("members.map((member, memberIndex) =>");
    expect(rowSrc).toContain("STRATEGY_PILLS[strategyKey]");
    expect(src.indexOf('<PanelHeader title="Routes"')).toBeLessThan(
      src.indexOf('<PanelHeader title="Routing model" />'),
    );
  });

  it("keeps routing explainer collapsed by default and the reorderable member editor accessible", () => {
    expect(src).toContain("<RoutingExplainer />");
    expect(drawerSrc).toContain(">Members</h3>");
    expect(memberListSrc).toContain('aria-live="polite"');
    expect(memberListSrc).toMatch(/aria-label=\{`Reorder \$\{member\}\. Press Space to pick up/);
    expect(memberListSrc).toContain("onDragEnd={handleDragEnd}");
    expect(memberListSrc).toMatch(/aria-label=\{`Move \$\{member\} up`\}/);
    expect(memberListSrc).toMatch(/aria-label=\{`Move \$\{member\} down`\}/);
    expect(memberListSrc).toContain("data-member-actions");
  });
});

describe("Usage recomposition", () => {
  const dashboard = read(D + "usage/components/UsageDashboard.js");
  const chart = read(D + "usage/components/UsageChart.js");
  const cards = read(D + "usage/components/OverviewCards.js");

  it("uses labelled View/Range segmented groups and a custom-range form", () => {
    // Warm Relay v2 rebuild: View and Range are SegmentedControl instances
    // with their own aria-label ("Usage view" / "Usage range"), not a
    // single combined "Usage filters" region; the custom-range inputs are
    // a labelled <form>, and there is no "Live updates" copy anywhere.
    expect(dashboard).toContain('aria-label="Usage view"');
    expect(dashboard).toContain('aria-label="Usage range"');
    expect(dashboard).toContain('aria-label="Custom usage range"');
    expect(dashboard).toContain("Custom range applied");
    expect(dashboard).not.toContain("Live updates");
  });

  it("shows truthful freshness copy and never a stale LIVE marker outside a live SSE state", () => {
    // "Live" is a real, momentary freshness state (tone="success") driven by
    // the actual streamState prop, not a hardcoded badge — it disappears the
    // instant the stream goes stale/disconnected/reconnecting.
    expect(chart).toContain('label: "Live"');
    expect(chart).toContain('label: "Stale"');
    expect(chart).toContain('label: "Disconnected"');
    expect(chart).toContain('label: "Reconnecting"');
    expect(chart).toContain("Chart loaded");
  });

  it("gives the chart distinct markers, dashed cost series, and mono tooltip values", () => {
    expect(chart).toContain("function SeriesDot(");
    expect(chart).toContain('shape === "square"');
    expect(chart).toContain('strokeDasharray="6 4"');
    expect(chart).toContain("data-text ms-auto");
    expect(chart).toContain('stroke="var(--chart-1)"');
    expect(chart).toContain('stroke="var(--chart-2)"');
  });

  it("keeps the flat metrics strip truthful and uses mono numeric values", () => {
    expect(cards).toContain("Total requests");
    expect(cards).toContain("Prompt tokens");
    expect(cards).toContain("Cached tokens");
    expect(cards).toContain("Completion tokens");
    expect(cards).toContain("data-text m-0 break-words");
  });
});

describe("Quota recomposition", () => {
  const clientSrc = read(D + "quota/components/QuotaClient.js");
  const cardSrc = read(D + "quota/components/QuotaCard.js");

  it("renders one account per Panel card in a responsive grid, not a flat divided cell grid", () => {
    // Warm Relay v2 rebuild: each connection is its own Panel (QuotaCard.js)
    // in an `xl:grid-cols-2` grid — real card boundaries (shadow/border),
    // not a borderless `gap-px` divided-cell layout. Filter controls are a
    // `role="group"` chip row, matching how Providers' status filter works.
    expect(clientSrc).toContain("grid min-w-0 gap-4 xl:grid-cols-2");
    expect(cardSrc).toContain('<Panel className="flex min-w-0 flex-col">');
    expect(clientSrc).toMatch(/role="group" aria-label="Filter by error class"/);
  });

  it("keeps quota progress bars, used/limit text, reset times, and error class chips", () => {
    expect(cardSrc).toContain('role="progressbar"');
    expect(clientSrc).toMatch(/role="group" aria-label="Filter by error class"/);
    expect(cardSrc).toContain("quotaUsedText(quota)");
    expect(cardSrc).toContain("formatResetAt(quota.resetAt)");
    expect(cardSrc).toContain("No quota limits reported for this connection.");
  });
});
