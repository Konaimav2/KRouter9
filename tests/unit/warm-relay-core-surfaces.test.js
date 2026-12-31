// Warm Relay core surface contract (Task 5): source-reading checks for
// Endpoint, Providers, Combos, Usage, and Quota dashboard surfaces.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const D = "src/app/(dashboard)/dashboard/";
const PROVIDER_LIMITS = D + "usage/components/ProviderLimits/";

describe("Warm Relay core surfaces", () => {
  it("uses Warm Relay page headers and endpoint reveal security", () => {
    for (const f of ["endpoint/EndpointPageClient.js", "providers/page.js", "combos/page.js", "usage/page.js", "quota/page.js"]) {
      expect(read(D + f)).toMatch(/PageHeader|<h1/);
    }
    const endpoint = read(D + "endpoint/EndpointPageClient.js");
    expect(endpoint).toContain("Endpoint & API keys");
    expect(read(D + "endpoint/components/SecurityWarning.js")).not.toContain("color-danger-text");
  });

  it("Providers owns its page-level search and collapsed custom endpoint error summary", () => {
    const providers = read(D + "providers/page.js");
    expect(providers).toMatch(/Search providers|Search/);
    expect(providers).not.toContain("registerSearch");
    expect(providers).toMatch(/error|Error/);
    expect(providers).toMatch(/Disclosure|details/);
  });

  it("Providers exposes one Add endpoint menu with both compatible entry points", () => {
    const providers = read(D + "providers/page.js");
    expect(providers.match(/>Add endpoint</g) || []).toHaveLength(1);
    expect(providers).toContain('aria-haspopup="menu"');
    expect(providers).toContain("OpenAI compatible");
    expect(providers).toContain("Anthropic compatible");
  });

  it("Combos keeps routes first, disclosure explainer, and move up/down buttons", () => {
    const combos = read(D + "combos/page.js");
    expect(combos).toMatch(/Move up|Move up member|aria-label="Move up"/);
    expect(combos).toMatch(/Move down|aria-label="Move down"/);
    expect(combos).toMatch(/Disclosure|details/);
    expect(combos).toContain("Routing model");
    const css = read("src/app/globals.css");
    expect(css).toMatch(/code-surface|log-surface/);
  });

  it("Combo member editor keeps drag handles and Move up/Move down reorder controls", () => {
    const editor = read("src/shared/components/ComboFormModal.js");
    expect(editor).toMatch(/Move up/);
    expect(editor).toMatch(/Move down/);
    expect(editor).toMatch(/Drag to reorder|useSortable|draggable/i);
  });

  it("Usage has labelled groups, no LIVE marker, and sticky logical start column", () => {
    const usage = read(D + "usage/page.js");
    const overview = read(D + "usage/components/UsageDashboard.js");
    expect(usage).toMatch(/aria-label="View"|role="group"/);
    expect(usage).not.toMatch(/>LIVE</);
    expect(usage + overview).toMatch(/Breakdown/);
    expect(read("src/app/globals.css")).toMatch(/inset-inline-start/);
  });

  it("Usage dashboard and chart remove stale LIVE freshness copy", () => {
    const dashboard = read(D + "usage/components/UsageDashboard.js");
    const chart = read(D + "usage/components/UsageChart.js");
    for (const source of [dashboard, chart]) {
      expect(source).not.toMatch(/>\s*LIVE\s*</);
      expect(source).not.toContain("Live updates");
    }
  });

  it("Quota renders progress bars and status pills from Warm Relay tokens", () => {
    const quota = read(D + "quota/page.js");
    expect(quota).toMatch(/PageHeader|<h1/);
    expect(quota).toContain("Quota");

    const progressBar = read(PROVIDER_LIMITS + "QuotaProgressBar.js");
    expect(progressBar).toMatch(/width/);
    expect(progressBar).toMatch(/used/);
    expect(progressBar).toMatch(/total|limit/);

    const limits = read(PROVIDER_LIMITS + "index.js")
      + read(PROVIDER_LIMITS + "QuotaTable.js")
      + progressBar;
    expect(limits).toMatch(/<Badge\b|--(?:success|warning|danger|info|accent)-pill-bg/);
  });
});
