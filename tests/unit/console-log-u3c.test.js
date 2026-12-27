import { describe, it, expect } from "vitest";
import { CONSOLE_LOG_CONFIG } from "../../src/shared/constants/config.js";
import { filterTokenRefreshSpam } from "../../src/app/(dashboard)/dashboard/console-log/tokenRefreshSpam.js";
import { redactSensitiveText } from "../../src/lib/proxyMask.js";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

describe("U3c F14 RED: console-log spam filter + buffer", () => {
  it("buffer retains 1000 lines", () => {
    expect(CONSOLE_LOG_CONFIG.maxLines).toBe(1000);
  });

  it("hides antigravity token-refresh spam lines by default pattern", () => {
    const lines = [
      "[12:00:00] INFO [TOKEN_REFRESH] Refreshing provider credentials proactively",
      "[12:00:00] INFO [BG_TOKEN_REFRESH] Connection refresh finished",
      "[12:00:00] INFO [CHAT] normal request line",
    ];
    const { visible, hiddenCount } = filterTokenRefreshSpam(lines, true);
    expect(visible).toEqual(["[12:00:00] INFO [CHAT] normal request line"]);
    expect(hiddenCount).toBe(2);
  });

  it("filter is reversible: toggle OFF reveals all lines", () => {
    const lines = [
      "[12:00:00] INFO [TOKEN_REFRESH] Refreshing provider credentials proactively",
      "[12:00:00] INFO [CHAT] normal request line",
    ];
    const { visible, hiddenCount } = filterTokenRefreshSpam(lines, false);
    expect(visible).toEqual(lines);
    expect(hiddenCount).toBe(0);
  });

  it("redacts credentials, URLs, hosts and IPs before console delivery", () => {
    const line = "Bearer top-secret https://alice:pass@relay.private.example/path via 10.2.3.4";
    const redacted = redactSensitiveText(line);
    expect(redacted).not.toContain("top-secret");
    expect(redacted).not.toContain("alice");
    expect(redacted).not.toContain("relay.private.example");
    expect(redacted).not.toContain("10.2.3.4");
  });

  it("applies redaction at both server buffer and client render boundaries", () => {
    const serverSource = fs.readFileSync(fileURLToPath(new URL("../../src/lib/consoleLogBuffer.js", import.meta.url)), "utf8");
    const clientSource = fs.readFileSync(fileURLToPath(new URL("../../src/app/(dashboard)/dashboard/console-log/ConsoleLogClient.js", import.meta.url)), "utf8");
    expect(serverSource).toMatch(/appendLine\(line\)[\s\S]*redactSensitiveText\(line\)/);
    // Warm Relay v2 rebuild: the client redacts every entry point (initial
    // fetch, SSE init payload, SSE line/lines deltas) plus a defensive
    // re-redaction in the per-line parser, rather than one renderLine()
    // chokepoint. Assert every boundary redacts, not a specific call shape.
    expect(clientSource).toMatch(/const safe = redactSensitiveText\(String\(line \?\? ""\)\)/);
    expect(clientSource).toMatch(/Array\.isArray\(data\?\.logs\)[\s\S]{0,40}data\.logs\.map\(\(line\) => redactSensitiveText\(line\)\)/);
    expect(clientSource).toMatch(/Array\.isArray\(msg\.logs\)[\s\S]{0,40}msg\.logs\.map\(\(line\) => redactSensitiveText\(line\)\)/);
    expect(clientSource.match(/redactSensitiveText\(/g)?.length).toBeGreaterThanOrEqual(4);
  });

  it("keeps the source column truncated with a visible title attribute", () => {
    const clientSource = fs.readFileSync(fileURLToPath(new URL("../../src/app/(dashboard)/dashboard/console-log/ConsoleLogClient.js", import.meta.url)), "utf8");
    expect(clientSource).toMatch(/className="data-text min-w-0 truncate text-\[13px\] leading-\[18px\] text-\[var\(--code-muted\)\]" title=\{entry\.source\}/);
  });
});
