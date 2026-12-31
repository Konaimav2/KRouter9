// Stage 3 secondary surfaces rebuild: structural contracts from DESIGN.md 8.2
// plus the preserved Playground server-sync wiring.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const D = "src/app/(dashboard)/dashboard/";

describe("CLI Tools rebuilt structure", () => {
  it("list is a guided wizard with detector state and one clear next step, plus compact row links", () => {
    const page = read(`${D}cli-tools/CLIToolsPageClient.js`);
    expect(page).toContain("cli-tools-hero");
    expect(page).toContain("Setup wizard");
    expect(page).toContain("Registered clients");
    const wizard = read(`${D}cli-tools/components/SetupWizardCard.js`);
    expect(wizard).toContain('data-testid="cli-wizard-next-step"');
    expect(wizard).toContain("cli-wizard__next");
    expect(wizard).toContain("data-state-summary");
    expect(wizard).toContain("Detector status:");
    const summary = read(`${D}cli-tools/components/ToolSummaryCard.js`);
    expect(summary).toContain("cli-tool-row--link");
    expect(summary).toContain("href={`/dashboard/cli-tools/${toolId}`}");
  });

  it("detail uses numbered code panels with copy actions", () => {
    const detail = read(`${D}cli-tools/[toolId]/ToolDetailClient.js`);
    expect(detail).toContain("cli-setup-ledger");
    expect(detail).toContain("cli-code-panel code-surface");
    expect(detail).toContain("CopySetupValue");
    expect(detail).toContain("Manual setup ledger");
  });
});

describe("Media Providers rebuilt structure", () => {
  it("web hub groups providers by kind in lane panels", () => {
    const hub = read(`${D}media-providers/web/page.js`);
    expect(hub).toContain("media-page-head--hub");
    expect(hub).toContain("KindPanel");
    expect(hub).toContain("media-lane");
    expect(hub).toContain("Ready without credentials");
  });

  it("kind page lists provider lanes and route-chain rows with resolved icon fallbacks", () => {
    const kind = read(`${D}media-providers/[kind]/page.js`);
    expect(kind).toContain("MediaProviderRow");
    expect(kind).toContain("media-provider-lane");
    expect(kind).toContain("resolveComboEntryIcon");
    expect(kind).toContain("Route chain");
  });

  it("provider detail uses a fact strip and numbered sections", () => {
    const detail = read(`${D}media-providers/[kind]/[id]/page.js`);
    expect(detail).toContain("media-detail-facts");
    expect(detail).toContain("media-detail-hero");
    expect(detail).toContain("media-detail-block");
  });

  it("media combo reuses the Combos route grammar and names its back link", () => {
    const combo = read(`${D}media-providers/combo/[id]/page.js`);
    expect(combo).toContain("combo-members");
    expect(combo).toContain("resolveComboIconId");
    expect(combo).toContain("resolveProviderId");
    expect(combo).toContain('aria-label={`Back to ${kindLabel}`}');
    expect(combo).not.toContain("src={`/providers/${providerId}.png`}");
  });
});

describe("Proxy Pools rebuilt structure", () => {
  const src = read(`${D}proxy-pools/page.js`);
  it("splits health counts, strict binding explanation and pool rows", () => {
    expect(src).toContain("proxy-pools-hero");
    expect(src).toContain("Pool health");
    expect(src).toContain("Strict pool binding");
    expect(src).toContain("healthCells");
    expect(src).toContain("Add Proxy Pool");
  });
  it("keeps the add/edit side sheet on the shared Drawer", () => {
    expect(src).toContain("<Drawer");
    expect(src).toContain('isOpen={showFormModal}');
    expect(src).toContain("Saved URL and bypass list stay masked.");
  });
});

describe("PXPIPE compact status panel", () => {
  const src = read(`${D}pxpipe/PxpipeClient.js`);
  it("renders a compact pipeline status panel with a truthful unavailable state", () => {
    expect(src).toContain("Pipeline status");
    expect(src).toContain("pxpipe-pipeline-counts");
    expect(src).toContain("PXPIPE status unavailable");
    expect(src).toContain("LoadFailedState");
  });
});

describe("Token Saver rebuilt structure", () => {
  const src = read(`${D}token-saver/TokenSaverClient.js`);
  it("shows stage status, stage toggles, measured savings and a compact explanation", () => {
    expect(src).toContain("token-saver__status-strip");
    expect(src).toContain("Stage toggles");
    expect(src).toContain("Measured savings");
    expect(src).toContain("How Token Saver stages work");
  });
});

describe("Translator warm two-pane console", () => {
  const src = read(`${D}translator/page.js`);
  it("keeps request and response panes inside a warm console frame", () => {
    expect(src).toContain("translator-console__frame");
    expect(src).toContain('data-testid="translator-request-pane"');
    expect(src).toContain('data-testid="translator-response-pane"');
    expect(src).toContain("translator-step");
    expect(src).toContain("code-surface");
  });
});

describe("Console Log dark surface contract", () => {
  const src = read(`${D}console-log/ConsoleLogClient.js`);
  const css = read("src/app/globals.css");
  it("keeps the full dark token scope shared by .log-surface in both themes", () => {
    expect(css).toMatch(/\.dark,\s*\.code-surface,\s*\.log-surface\s*\{\s*color-scheme:\s*dark;/);
    expect(css).toMatch(/\.dark,\s*\.code-surface,\s*\.log-surface\s*\{[^}]*--focus-ring-color:#F78A68/);
    expect(css).toMatch(/\.dark,\s*\.code-surface,\s*\.log-surface\s*\{[^}]*--code-bg:#0F0C0B/);
  });
  it("sticky toolbar, level chips, follow toggle, windowed tail and copy/clear controls", () => {
    expect(src).toContain("log-surface console-log-surface");
    expect(src).toContain("log-toolbar sticky top-0");
    expect(src).toContain('role="group" aria-label="Log level filters"');
    expect(src).toContain('role="switch"');
    expect(src).toContain("Load older");
    expect(src).toContain("LOG_WINDOW_MAX = 500");
    expect(src).toContain("Copy visible");
    expect(src).toContain("Clear");
  });
});

describe("Skills capability list", () => {
  const src = read(`${D}skills/page.js`);
  it("lists capabilities with install/source state and the repository link", () => {
    expect(src).toContain("skills-hero");
    expect(src).toContain("skills-source-strip");
    expect(src).toContain("Capability list");
    expect(src).toContain("Copy to install");
    expect(src).toContain("View repository");
  });
});

describe("Settings and Pricing structure", () => {
  const profile = read(`${D}profile/page.js`);
  it("settings keeps section navigation, grouped panels, and the changelog anchor", () => {
    expect(profile).toContain('aria-label="Settings sections"');
    expect(profile).toContain("settings-group");
    expect(profile).toContain('id="changelog"');
    expect(profile).toContain('id="access"');
    expect(profile).toContain("jumpToSection");
  });
  const pricing = read(`${D}settings/pricing/page.js`);
  it("pricing renders the override table inside one panel and a readable cost guide", () => {
    expect(pricing).toContain("pricing-page");
    expect(pricing).toContain('id="pricing-overrides-heading"');
    expect(pricing).toContain('id="cost-guide-heading"');
    expect(pricing).toContain("pricing-table");
    expect(pricing).toContain("Token types");
  });
});

describe("MITM semantic panels", () => {
  const src = read(`${D}mitm/MitmPageClient.js`);
  it("splits warning and danger panels, setup steps and 44px actions", () => {
    expect(src).toContain("mitm-warning-panel");
    expect(src).toContain("mitm-danger-panel");
    expect(src).toContain("Account risk");
    expect(src).toContain("mitm-steps");
    expect(src).toContain("mitm-status-strip");
  });
});

describe("Playground visual rebuild preserves server-synced history wiring", () => {
  const src = read(`${D}basic-chat/BasicChatPageClient.js`);
  it("splits conversation and config panes with a warm composer and mono metadata", () => {
    expect(src).toContain("playground-split");
    expect(src).toContain("lg:grid-cols-[minmax(0,1fr)_19rem]");
    expect(src).toContain("Config pane");
    expect(src).toContain("playground-composer-wrap");
    expect(src).toContain("playground-example");
    expect(src).toContain("font-[var(--font-data)]");
  });

  it("keeps the authenticated server-sync functions and endpoints unmodified", () => {
    expect(src).toContain("function readLegacyLocalSessions()");
    expect(src).toContain("function clearLegacyLocalSessions()");
    expect(src).toContain("async function fetchServerSessions()");
    expect(src).toContain('fetch("/api/dashboard/playground/sessions", { cache: "no-store" })');
    expect(src).toContain("async function importLegacySessions(sessions)");
    expect(src).toContain('method: "POST"');
    expect(src).toContain("async function persistSessionRemote(session)");
    expect(src).toContain("`/api/dashboard/playground/sessions/${encodeURIComponent(session.id)}`");
    expect(src).toContain('method: "PUT"');
    expect(src).toContain("async function deleteSessionRemote(sessionId)");
    expect(src).toContain('method: "DELETE"');
    expect(src).toContain("const syncSessionRemote = useCallback((session) => {");
    expect(src).toContain("const scrollMessagesToEnd = useCallback((behavior = \"auto\") => {");
    expect(src).toContain("const messageListRef = useRef(null)");
    // Legacy localStorage is only read for one-time migration and then cleared.
    expect(src).not.toMatch(/localStorage\.setItem/);
    expect(src).toContain("clearLegacyLocalSessions();");
  });

  it("keeps the comfortably multi-line composer and 44px send control contracts and example prompts", () => {
    // Composer floor is 96px (several visible lines), not a single 44px line;
    // the round send/stop controls stay at their own 44px (h-11 w-11) target.
    expect(src).toMatch(/id="playground-composer"[\s\S]{0,500}min-h-\[96px\]/);
    expect(src).toMatch(/aria-label="Send message"[\s\S]{0,120}h-11 w-11/);
    expect(src).toContain("EXAMPLE_PROMPTS");
  });
});
