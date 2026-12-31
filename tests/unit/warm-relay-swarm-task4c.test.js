import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

describe("Warm Relay swarm Task 4C: overlays, feedback, pagination", () => {
  it("portals Modal to body with z modal token, shadow modal, scrim and raised surface", () => {
    const modal = read("src/shared/components/Modal.js");
    expect(modal).toContain("createPortal");
    expect(modal).toContain("document.body");
    expect(modal).toContain("--z-modal");
    expect(modal).toContain("--shadow-modal");
    expect(modal).toContain("--overlay");
    expect(modal).toContain("--surface-raised");
    expect(modal).toContain('role="dialog"');
    expect(modal).toContain('aria-modal="true"');
    expect(modal).toContain('aria-labelledby');
    expect(modal).toContain("min-h-[60px]");
    expect(modal).toContain("--radius-surface");
  });

  it("traps focus, closes on Escape and restores focus through the overlay stack", () => {
    const modal = read("src/shared/components/Modal.js");
    expect(modal).toContain('event.key === "Escape"');
    expect(modal).toContain('event.key !== "Tab"');
    expect(modal).toContain("previous.focus");
    expect(modal).toContain("overlayStack");
    expect(modal).toContain("data-autofocus");
    expect(modal).toContain("unlockDocumentScroll");
  });

  it("ConfirmModal uses danger-fill tokens, danger icon and Cancel default focus", () => {
    const modal = read("src/shared/components/Modal.js");
    expect(modal).toContain("--danger-fill");
    expect(modal).toContain("--danger-fill-hover");
    expect(modal).toContain("--danger-fill-active");
    expect(modal).toContain("--on-danger");
    expect(modal).toMatch(/data-autofocus[^>]*variant="secondary"/);
    expect(modal).toContain('name="warning"');
    expect(modal).not.toContain("text-white");
  });

  it("Drawer portals to body, anchors inline-end, borders inline-start and shares the overlay layer", () => {
    const drawer = read("src/shared/components/Drawer.js");
    expect(drawer).toContain("createPortal");
    expect(drawer).toContain("--z-drawer");
    expect(drawer).toMatch(/inset-inline-end/);
    expect(drawer).toMatch(/border-inline-start/);
    expect(drawer).toContain("--shadow-modal");
    expect(drawer).toContain("--surface-raised");
    expect(drawer).toContain("--overlay");
    expect(drawer).toContain("useOverlayLayer");
    expect(drawer).toContain("size-11");
  });

  it("CSS additions provide mobile bottom sheets, logical inset, reduced motion and forced colors", () => {
    const css = read(".superpowers/sdd/css-additions/task-4c.css");
    expect(css).toContain("max-width: 639px");
    expect(css).toContain("92dvh");
    expect(css).toContain("inset-inline");
    expect(css).toContain("border-inline-start");
    expect(css).toContain("prefers-reduced-motion: reduce");
    expect(css).toContain(".wr-spinner");
    expect(css).toContain(".wr-skeleton");
    expect(css).toContain("forced-colors: active");
    expect(css).not.toContain("animate-pulse");
  });

  it("keeps skeletons static, no pulse, and gives loading states status semantics", () => {
    const loading = read("src/shared/components/Loading.js");
    expect(loading).not.toContain("animate-pulse");
    expect(loading).not.toContain("animate-spin");
    expect(loading).toContain("--surface-muted");
    expect(loading).toContain("--radius-compact");
    expect(loading).toContain("wr-spinner");
    expect(loading).toContain("wr-skeleton");
    expect(loading).toContain('role="status"');
    expect(loading).toContain('aria-busy="true"');
    expect(loading).toContain("sr-only");
    expect(loading).toContain("--bg");
  });

  it("renders LoadFailedState as a danger callout on surface with a 44px Retry button", () => {
    const failed = read("src/shared/components/LoadFailedState.js");
    expect(failed).toContain('role="alert"');
    expect(failed).toMatch(/border-\[var\(--danger\)\]/);
    expect(failed).toMatch(/bg-\[var\(--surface\)\]/);
    expect(failed).toContain("min-h-11");
    expect(failed).toContain("min-w-11");
    expect(failed).toContain("Retry");
    expect(failed).toContain("wr-spinner");
    expect(failed).not.toContain("animate-spin");
    expect(failed).toMatch(/DEFAULT_TITLE/);
  });

  it("Pagination keeps 44px controls, strong borders, labelled select and disabled boundaries", () => {
    const pagination = read("src/shared/components/Pagination.js");
    expect(pagination).toContain("min-h-11 min-w-11");
    expect(pagination).not.toMatch(/"w-9 px-0"/);
    expect(pagination).toContain("--border-strong");
    expect(pagination).toContain("--radius-control");
    expect(pagination).toContain("--surface");
    expect(pagination).toContain('aria-label="Previous page"');
    expect(pagination).toContain('aria-label="Next page"');
    expect(pagination).toContain('aria-label="Rows per page"');
    expect(pagination).toContain("<label");
    expect(pagination).toContain("htmlFor={selectId}");
    expect(pagination).toContain("disabled={currentPage === 1}");
    expect(pagination).toContain("disabled={currentPage === totalPages}");
    expect(pagination).toContain('aria-current={currentPage === page ? "page" : undefined}');
  });

  it("uses Warm Relay tokens only and no em/en dashes in touched UI files", () => {
    const files = [
      "src/shared/components/Modal.js",
      "src/shared/components/Drawer.js",
      "src/shared/components/Pagination.js",
      "src/shared/components/Loading.js",
      "src/shared/components/LoadFailedState.js",
      ".superpowers/sdd/css-additions/task-4c.css",
    ];
    for (const file of files) {
      const src = read(file);
      expect(src, file).not.toMatch(/\u2014|\u2013/);
      expect(src, file).not.toContain("--color-");
      expect(src, file).not.toContain("--p-carbon-");
      expect(src, file).not.toContain("--p-glacier-");
    }
  });
});
