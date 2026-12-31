"use client";

import { useState } from "react";

const linkClass = "docs-jump-link flex min-h-11 w-full items-center gap-3 rounded-[var(--radius-control)] px-3 text-start text-sm text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text)]";

export default function DocsJumpMenu({ sections, variant = "select" }) {
  const [value, setValue] = useState("");

  const jumpToSection = (id) => {
    if (!id) return;
    const section = document.getElementById(id);
    if (!section) return;
    const reduced = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    section.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
    section.focus({ preventScroll: true });
  };

  if (variant === "links") {
    return (
      <ol className="docs-jump-list">
        {sections.map(([id, label], index) => (
          <li key={id}>
            <button type="button" onClick={() => jumpToSection(id)} className={linkClass}>
              <span aria-hidden="true" className="docs-jump-index data-text">{String(index + 1).padStart(2, "0")}</span>
              <span className="min-w-0">{label}</span>
            </button>
          </li>
        ))}
      </ol>
    );
  }

  return (
    <div className="docs-jump-select mb-6 lg:hidden">
      <label htmlFor="docs-jump" className="mb-2 block text-sm font-medium text-[var(--text)]">Jump to section</label>
      <select
        id="docs-jump"
        value={value}
        onChange={(event) => {
          const next = event.target.value;
          setValue(next);
          jumpToSection(next);
          setValue("");
        }}
        className="docs-jump-control min-h-11 w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-base text-[var(--text)] sm:text-sm"
      >
        <option value="" disabled>Choose a section</option>
        {sections.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select>
    </div>
  );
}
