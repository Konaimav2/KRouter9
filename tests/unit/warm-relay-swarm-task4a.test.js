import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const FILES = [
  "src/shared/components/Button.js",
  "src/shared/components/Input.js",
  "src/shared/components/Select.js",
  "src/shared/components/ThemeToggle.js",
  "src/shared/components/HeaderLanguage.js",
  "src/shared/components/HeaderMenu.js",
];

describe("Warm Relay shared controls (task 4A)", () => {
  it.each(FILES)("%s uses Warm Relay tokens only and no dash copy", (file) => {
    const src = read(file);
    expect(src).not.toMatch(/--p-carbon-|--p-glacier-/);
    expect(src).not.toMatch(/--color-(border|surface|text|danger|success|warning|info)/);
    expect(src).not.toContain("\u2014");
    expect(src).not.toContain("\u2013");
  });

  it("Button routes every variant through Warm Relay fills and 44px targets", () => {
    const button = read("src/shared/components/Button.js");
    expect(button).toContain("border-[var(--border-strong)]");
    expect(button).toContain("bg-[var(--accent)]");
    expect(button).toContain("text-[var(--on-accent)]");
    expect(button).toContain("hover:bg-[var(--accent-hover)]");
    expect(button).toContain("active:bg-[var(--accent-active)]");
    expect(button).toContain("--danger-fill");
    expect(button).toContain("--on-danger");
    expect(button).toContain("--danger-fill-hover");
    expect(button).toContain("--danger-fill-active");
    expect(button).not.toContain("text-white");
    expect(button).toContain("rounded-[var(--radius-control)]");
    expect(button).toMatch(/const sizes=\{sm:"[^"]*min-h-11/);
    expect(button).toMatch(/md:"[^"]*min-h-11/);
    expect(button).toContain("gap-2");
    expect(button).toContain("motion-safe:animate-spin");
    expect(button).toContain("motion-reduce:hidden");
    expect(button).toContain("motion-reduce:inline");
    expect(button).toContain("Loading");
    expect(button).toContain("focus-visible:outline-2");
  });

  it("Input keeps labels above fields, links describedby, and uses solid focus outline", () => {
    const input = read("src/shared/components/Input.js");
    expect(input).toContain("<label");
    expect(input).toContain("htmlFor={inputId}");
    expect(input).toContain("aria-describedby");
    expect(input).toContain("--input-placeholder");
    expect(input).toContain("border-[var(--border-strong)]");
    expect(input).toContain("border-[var(--danger)]");
    expect(input).toContain('role="alert"');
    expect(input).toContain("min-h-11");
    expect(input).toContain("rounded-[var(--radius-control)]");
    expect(input).toContain("text-[16px] sm:text-sm");
    expect(input).toContain("focus-visible:outline-2");
    expect(input).not.toContain("focus:shadow-[var(--focus-ring)]");
    expect(input).toContain("start-0");
    expect(input).toContain("ps-10");
  });

  it("Select wires label id, describedby, error alert, and logical chevron", () => {
    const select = read("src/shared/components/Select.js");
    expect(select).toContain("<label");
    expect(select).toContain("htmlFor={selectId}");
    expect(select).toContain("aria-describedby");
    expect(select).toContain("border-[var(--border-strong)]");
    expect(select).toContain('role="alert"');
    expect(select).toContain("min-h-11");
    expect(select).toContain("rounded-[var(--radius-control)]");
    expect(select).toContain("text-[16px] sm:text-sm");
    expect(select).toContain("end-0");
    expect(select).toContain("pe-10");
  });

  it("ThemeToggle stays 40px visual with 44px hit target, token-based, and free of blur or transition-all", () => {
    const toggle = read("src/shared/components/ThemeToggle.js");
    expect(toggle).toContain("h-10 w-10");
    expect(toggle).toContain("hit-target");
    expect(toggle).not.toMatch(/size-10/);
    expect(toggle).not.toContain("backdrop-blur");
    expect(toggle).not.toContain("transition-all");
    expect(toggle).toContain("border-[var(--border-strong)]");
    expect(toggle).toContain("aria-label={label}");
    expect(toggle).toContain('type="button"');
  });

  it("HeaderLanguage trigger keeps a 44px target and accessible name", () => {
    const lang = read("src/shared/components/HeaderLanguage.js");
    expect(lang).toContain("ribbon-icon-action");
    expect(lang).toContain('aria-label="Language"');
    expect(lang).toContain('type="button"');
  });

  it("HeaderMenu portals its menu with Warm Relay tokens and logical anchoring", () => {
    const menu = read("src/shared/components/HeaderMenu.js");
    expect(menu).toContain("createPortal");
    expect(menu).toContain("document.body");
    expect(menu).toContain("--z-popover");
    expect(menu).toContain("--shadow-menu");
    expect(menu).toContain("--border-strong");
    expect(menu).toContain("border-[var(--border-strong)]");
    expect(menu).toContain("min-h-11");
    expect(menu).toContain("text-start");
    expect(menu).toContain('aria-haspopup="menu"');
    expect(menu).toContain("aria-expanded={isOpen}");
    expect(menu).toContain("aria-controls");
    expect(menu).toContain('role="menuitem"');
    expect(menu).toContain("Escape");
    expect(menu).toContain("direction === \"rtl\"");
    expect(menu).not.toContain("--color-");
    expect(menu).not.toContain("right-0");
  });
});
