"use client";

import { useState } from "react";

const linkClass = "flex min-h-11 w-full items-center rounded-[var(--radius-control)] px-3 text-start text-sm text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text)]";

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
    return sections.map(([id, label]) => (
      <button key={id} type="button" onClick={() => jumpToSection(id)} className={linkClass}>
        {label}
      </button>
    ));
  }

  return (
    <div className="mb-6 lg:hidden">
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
        className="min-h-11 w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-base text-[var(--text)] sm:text-sm"
      >
        <option value="" disabled>Choose a section</option>
        {sections.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select>
    </div>
  );
}
