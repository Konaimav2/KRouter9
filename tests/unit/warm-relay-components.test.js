import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
describe("Warm Relay shared components", () => {
  it("uses strong borders and danger-fill tokens on buttons", () => {
    const button = read("src/shared/components/Button.js");
    expect(button).toContain("border-[var(--border-strong)]");
    expect(button).toContain("--danger-fill");
    expect(button).toContain("--on-danger");
    expect(button).toContain("--radius-control");
    expect(button).toMatch(/min-h-11|min-height/);
  });

  it("uses Warm Relay hover/active danger fills and never raw danger as a fill", () => {
    const button = read("src/shared/components/Button.js");
    expect(button).toContain("--danger-fill-hover");
    expect(button).toContain("--danger-fill-active");
    expect(button).not.toMatch(/bg-\[var\(--(?:color-)?danger\)\]/);
  });

  it("keeps labels above fields and verified placeholder token", () => {
    const input = read("src/shared/components/Input.js");
    expect(input).toContain("--input-placeholder");
    expect(input).toContain("--border-strong");
    expect(input).toContain("<label");
    expect(input).toContain("aria-describedby");
  });

  it("links field descriptions and marks errors as alerts", () => {
    const input = read("src/shared/components/Input.js");
    expect(input).toContain('role="alert"');
    expect(input).toContain("text-[16px]");
  });

  it("uses opaque pill backgrounds, static skeletons and class-based disclosure", () => {
    const badge = read("src/shared/components/Badge.js");
    expect(badge).toContain("--success-pill-bg");
    expect(badge).toContain("--danger-pill-bg");
    expect(badge).toContain("--warning-pill-bg");
    expect(badge).toContain("--info-pill-bg");
    expect(badge).toContain("--radius-pill");
    const loading = read("src/shared/components/Loading.js");
    expect(loading).not.toContain("animate-pulse");
    expect(read("src/shared/components/Disclosure.js")).toContain("aria-expanded");
    expect(read("src/shared/components/CopyButton.js")).toContain('aria-live="polite"');
  });

  it("renders PageHeader as the single page-title h1 with description and actions", () => {
    const pageHeader = read("src/shared/components/PageHeader.js");
    expect(pageHeader).toContain("<h1");
    expect(pageHeader).toContain("page-title");
    expect(pageHeader).toMatch(/description/);
    expect(pageHeader).toMatch(/actions/);
  });

  it("gives Disclosure a 44px summary target, aria wiring, rotating chevron and status counts", () => {
    const disclosure = read("src/shared/components/Disclosure.js");
    expect(disclosure).toContain("aria-expanded");
    expect(disclosure).toContain("aria-controls");
    expect(disclosure).toMatch(/min-h-11|min-h-\[44px\]|min-height/);
    expect(disclosure).toMatch(/rotate-180|rotate\(180deg\)|rotate-\[180deg\]/);
    expect(disclosure).not.toContain("transition-all");
    expect(disclosure).toMatch(/errorCount/);
    expect(disclosure).toMatch(/disabledCount/);
  });

  it("announces copied state and keeps the 44px CopyButton target", () => {
    const copyButton = read("src/shared/components/CopyButton.js");
    expect(copyButton).toContain('aria-live="polite"');
    expect(copyButton).toContain("Copied to clipboard");
    expect(copyButton).toContain("useCopyToClipboard");
    expect(copyButton).toMatch(/aria-label/);
    expect(copyButton).toMatch(/min-h-11|min-h-\[44px\]|h-11|size-11/);
    expect(read("src/shared/hooks/useCopyToClipboard.js")).toContain("1600");
  });

  it("mirrors overlays logically and uses portal-safe z tokens", () => {
    const drawer = read("src/shared/components/Drawer.js");
    expect(drawer).toContain("--z-drawer");
    expect(drawer).toMatch(/inset-inline-end|right-0/);
    expect(drawer).toContain("createPortal");
    expect(drawer).toContain("--shadow-modal");
    expect(drawer).toMatch(/border-inline-start|border-s\b|border-l\b/);
    const modal = read("src/shared/components/Modal.js");
    expect(modal).toContain("--z-modal");
    expect(modal).toContain("--shadow-modal");
    expect(modal).toContain("createPortal");
  });

  it("keeps skeletons static and on Warm Relay surface tokens", () => {
    const loading = read("src/shared/components/Loading.js");
    expect(loading).not.toContain("animate-pulse");
    expect(loading).toContain("--surface-muted");
  });
});
