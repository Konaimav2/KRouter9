import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = existsSync(resolve(process.cwd(), "src"))
  ? process.cwd()
  : resolve(dirname(fileURLToPath(import.meta.url)), "../..");

const clientPath = resolve(
  repoRoot,
  "src/app/(dashboard)/dashboard/token-saver/TokenSaverClient.js"
);
const UI = readFileSync(clientPath, "utf8");

describe("Token Saver per-stage evidence contract (FR-4)", () => {
  it("renders per-stage rows for PXPIPE, Output compression, Caveman, and Ponytail", () => {
    expect(UI).toContain("PXPIPE");
    expect(UI).toContain("Output compression");
    expect(UI).toContain("Headroom");
    expect(UI).toContain("Caveman");
    expect(UI).toContain("Ponytail");
  });

  it("reflects persisted enabled states for all four stages", () => {
    expect(UI).toContain("pxpipeEnabled");
    expect(UI).toContain("headroomEnabled");
    expect(UI).toContain("cavemanEnabled");
    expect(UI).toContain("ponytailEnabled");
    // Verify each stage renders Enabled / Disabled text conditionally
    expect(UI).toMatch(/pxpipeEnabled\s*\?\s*["']Enabled["']\s*:\s*["']Disabled["']/);
    expect(UI).toMatch(/headroomEnabled\s*\?\s*["']Enabled["']\s*:\s*["']Disabled["']/);
    expect(UI).toMatch(/cavemanEnabled\s*\?\s*["']Enabled["']\s*:\s*["']Disabled["']/);
    expect(UI).toMatch(/ponytailEnabled\s*\?\s*["']Enabled["']\s*:\s*["']Disabled["']/);
  });

  it("fetches PXPIPE status and computes before, after, saved tokens and percent", () => {
    expect(UI).toContain("/api/pxpipe/status");
    expect(UI).toContain("tokensBeforeEst");
    expect(UI).toContain("tokensAfterEst");
    expect(UI).toContain("tokensSavedEst");
    expect(UI).toContain("savedPct");
    // Formats before → after with saved tokens and percent
    expect(UI).toMatch(/pxpipeSavings\.before[\s\S]*?→[\s\S]*?pxpipeSavings\.after/);
  });

  it("renders honest 'not measured per request' notice for Caveman and Ponytail without fabricated numbers", () => {
    const unmeasuredMatches = UI.match(/not measured per request/g);
    expect(unmeasuredMatches).not.toBeNull();
    expect(unmeasuredMatches.length).toBeGreaterThanOrEqual(2);

    // Caveman and Ponytail rows must not format tokens
    const cavemanIdx = UI.indexOf('td className="p-2 font-medium">Caveman</td>');
    const ponytailIdx = UI.indexOf('td className="p-2 font-medium">Ponytail</td>');
    expect(cavemanIdx).toBeGreaterThan(0);
    expect(ponytailIdx).toBeGreaterThan(0);

    const cavemanSection = UI.slice(cavemanIdx, ponytailIdx);
    const tbodyIdx = UI.indexOf("</tbody>", ponytailIdx);
    const ponytailSection = UI.slice(ponytailIdx, tbodyIdx);

    expect(cavemanSection).toContain("not measured per request");
    expect(cavemanSection).not.toContain("formatTokens");
    expect(ponytailSection).toContain("not measured per request");
    expect(ponytailSection).not.toContain("formatTokens");
  });

  it("provides independent error handling so one failed stage does not blank other rows", () => {
    // Warm Relay v2 rebuild: Headroom and PXPIPE savings are independent
    // `useState` values (`stats`/`pxpipeSavings`), each with its own
    // `{ error: true }` / `{ empty: true }` shape, so one stage's failure
    // can never blank the other row's evidence.
    expect(UI).toContain("stats unavailable");
    expect(UI).toContain("setStats({ error: true })");
    // A healthy service with no traffic yet is empty, not an error.
    expect(UI).toContain("setStats({ empty: true })");
    expect(UI).toContain("setPxpipeSavings({ error: true })");
    expect(UI).toContain("setPxpipeSavings({ empty: true })");
    // Both reads are gated on their own status probe, so a down service is an
    // error state without waiting on a guaranteed-500 request from the browser.
    expect(UI).toContain("if (!headroomRunning) {");
    expect(UI).toContain("if (!pxpipeRunning) {");
    // The "stats unavailable" Retry buttons re-run the gated read via statsRetry.
    expect(UI).toContain("}, [headroomRunning, statsRetry]);");
    expect(UI).toContain("}, [pxpipeRunning, statsRetry]);");

    // Output compression keeps the qualifier even when unavailable
    expect(UI).toContain("Headroom service totals, not this gateway");

    // PXPIPE failed request shows error state, not zeros
    const pxpipeRowStart = UI.indexOf('td className="p-2 font-medium">PXPIPE</td>');
    const outputRowStart = UI.indexOf('<span>Output compression</span>');
    expect(pxpipeRowStart).toBeGreaterThan(0);
    expect(outputRowStart).toBeGreaterThan(pxpipeRowStart);

    const pxpipeRow = UI.slice(pxpipeRowStart, outputRowStart);
    expect(pxpipeRow).toContain("pxpipeSavings?.error");
    expect(pxpipeRow).toContain("stats unavailable");
    expect(pxpipeRow).not.toContain("0 → 0");
  });

  it("never shows an enabled state that the settings write did not persist", () => {
    // Warm Relay v2 rebuild: there is no local optimistic-set-then-rollback
    // (setCavemanEnabled(previous) etc.) because every stage's `enabled` flag
    // is derived straight from the settingsStore's `settings` object, and
    // that store only overwrites `settings` after `patchSettings` resolves a
    // successful PATCH (see settingsStore.js: `set({ settings: { ...get()
    // .settings, ...updated } })` runs only on `res.ok`). A failed PATCH
    // never updates the store, so the UI can't show an unpersisted enabled
    // state in the first place — a stronger version of the same contract.
    expect(UI).toMatch(/if \(!updated\)/);
    expect(UI).toContain("Could not save");
    expect(UI).toContain("The previous value is still active");
    const storeSrc = readFileSync(
      resolve(process.cwd(), "src/store/settingsStore.js"),
      "utf8"
    );
    expect(storeSrc).toMatch(/if \(!res\.ok\) return null;/);
    expect(storeSrc).toMatch(/set\(\{ settings: \{ \.\.\.get\(\)\.settings, \.\.\.updated \}/);
  });
});
