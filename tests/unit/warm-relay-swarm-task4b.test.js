import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

describe("Warm Relay swarm task 4B components", () => {
  it("Card renders a Warm Relay panel with a 56px header and preserved subcomponents", () => {
    const card = read("src/shared/components/Card.js");
    expect(card).toContain("--surface");
    expect(card).toContain("--border");
    expect(card).toContain("--radius-surface");
    expect(card).toContain("--shadow-panel");
    expect(card).toContain("min-h-14");
    expect(card).toContain("Card.Section");
    expect(card).toContain("Card.Row");
    expect(card).toContain("Card.ListItem");
    expect(card).not.toMatch(/--color-/);
  });

  it("Badge uses opaque pill tokens and compact count badges", () => {
    const badge = read("src/shared/components/Badge.js");
    for (const token of [
      "--success-pill-bg",
      "--warning-pill-bg",
      "--danger-pill-bg",
      "--info-pill-bg",
      "--accent-pill-bg",
      "--radius-pill",
      "--radius-compact",
    ]) {
      expect(badge, token).toContain(token);
    }
    expect(badge).not.toMatch(/wash/);
    expect(badge).toMatch(/sm:\s*"[^"]*text-micro/);
    expect(badge).toContain("count");
  });

  it("Disclosure wires aria state, rotates its chevron, and surfaces status counts", () => {
    const disclosure = read("src/shared/components/Disclosure.js");
    expect(disclosure).toContain("aria-expanded");
    expect(disclosure).toContain("aria-controls");
    expect(disclosure).toContain('role="region"');
    expect(disclosure).toMatch(/min-h-11|min-height/);
    expect(disclosure).toContain("rotate-180");
    expect(disclosure).not.toContain("transition-all");
    expect(disclosure).toContain("errorCount");
    expect(disclosure).toContain("disabledCount");
    expect(disclosure).toContain('variant="error"');
  });

  it("PageHeader renders one page-title h1 with description and actions", () => {
    const header = read("src/shared/components/PageHeader.js");
    expect(header.match(/<h1/g) || []).toHaveLength(1);
    expect(header).toContain("page-title");
    expect(header).toContain("description");
    expect(header).toContain("actions");
  });

  it("CopyButton uses the 1600ms hook, polite live region, and stable width", () => {
    const button = read("src/shared/components/CopyButton.js");
    expect(button).toContain('type="button"');
    expect(button).toContain('aria-live="polite"');
    expect(button).toContain("Copied to clipboard");
    expect(button).toContain("useCopyToClipboard");
    expect(button).toContain("aria-label");
    expect(button).toMatch(/min-h-11|min-h-\[44px\]/);
    expect(button).toContain("invisible");
    expect(button).toContain("hit-target");
  });

  it("useCopyToClipboard defaults to 1600ms and clears its timer on unmount", () => {
    const hook = read("src/shared/hooks/useCopyToClipboard.js");
    expect(hook).toContain("resetDelay = 1600");
    expect(hook).toContain("clearTimeout");
    expect(hook).toMatch(/return \(\) => \{/);
  });

  it("global additions supply page-title and forced-colors fallback", () => {
    const css = read(".superpowers/sdd/css-additions/task-4b.css");
    expect(css).toContain(".page-title");
    expect(css).toContain("--text-title");
    expect(css).toContain("forced-colors: active");
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,6}/);
  });
});
