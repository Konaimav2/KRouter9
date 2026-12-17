"use client";

export default function DocsJumpMenu({ sections, variant = "select" }) {
  const jumpToSection = (id) => {
    if (!id) return;
    const section = document.getElementById(id);
    if (!section) return;
    section.scrollIntoView({ behavior: "smooth", block: "start" });
    section.focus({ preventScroll: true });
  };

  if (variant === "links") {
    return sections.map(([id, label]) => (
      <button
        key={id}
        type="button"
        onClick={() => jumpToSection(id)}
        className="flex min-h-11 w-full items-center rounded-[var(--radius-sm)] px-2 text-left text-sm text-[var(--color-text-muted)] transition-colors hover:text-[var(--color-primary)]"
      >
        {label}
      </button>
    ));
  }

  return (
    <div className="mb-6 sm:hidden">
      <label htmlFor="docs-jump" className="mb-2 block text-sm font-medium">Jump to section</label>
      <select id="docs-jump" className="min-h-11 w-full rounded-[var(--input-radius)] border border-[var(--input-border)] bg-[var(--input-bg)] px-3" defaultValue="" onChange={(event) => jumpToSection(event.target.value)}>
        <option value="" disabled className="min-h-11">Choose a section</option>
        {sections.map(([id, label]) => <option key={id} value={id} className="min-h-11">{label}</option>)}
      </select>
    </div>
  );
}
