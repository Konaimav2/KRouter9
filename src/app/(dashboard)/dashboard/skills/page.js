"use client";

import { useMemo, useState } from "react";
import Icon from "@/shared/components/Icon";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";
import { SKILLS, SKILLS_REPO_URL, getSkillRawUrl, getSkillBlobUrl } from "@/shared/constants/skills";

const secondary = "inline-flex min-h-11 items-center justify-center gap-2 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm font-medium text-[var(--text)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--surface-hover)] active:bg-[var(--surface-muted)]";

const SKILL_ICONS = {
  krouter9: "hub",
  "krouter9-chat": "chat",
  "krouter9-image": "image",
  "krouter9-tts": "record_voice_over",
  "krouter9-stt": "mic",
  "krouter9-embeddings": "data_object",
  "krouter9-web-search": "search",
  "krouter9-web-fetch": "language",
};

function CopyButton({ value, label, copiedLabel = "Copied", actionLabel }) {
  const { copied, copy } = useCopyToClipboard(2000);
  return (
    <button type="button" onClick={() => copy(value)} className={secondary} aria-label={actionLabel || label}>
      <Icon name={copied ? "check" : "content_copy"} size={15} />
      {copied ? copiedLabel : label}
    </button>
  );
}

function SkillRow({ skill }) {
  const [expanded, setExpanded] = useState(false);
  const rawUrl = getSkillRawUrl(skill.id);
  const sourceUrl = getSkillBlobUrl(skill.id);
  const longPurpose = skill.description.length > 110;
  return (
    <article className="skills-row grid gap-[var(--space-3)] border-b border-[var(--border-subtle)] px-[var(--space-4)] py-[var(--space-4)] last:border-b-0 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] sm:items-start lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.5fr)_minmax(0,0.65fr)_auto] lg:items-center">
      <div className="flex min-w-0 items-center gap-[var(--space-3)]">
        <span className="skills-icon-well flex size-9 shrink-0 items-center justify-center rounded-[var(--radius-compact)] border border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
          <Icon name={SKILL_ICONS[skill.id] || "extension"} size={18} />
        </span>
        <div className="min-w-0">
          <h2 className="m-0 truncate text-sm font-semibold text-[var(--text)]">{skill.name}</h2>
          <div className="mt-1 flex flex-wrap items-center gap-[var(--space-2)]">
            {skill.isEntry ? (
              <span className="skills-status-pill skills-status-pill--entry">Start here</span>
            ) : null}
            <span className="skills-status-pill">Copy to install</span>
          </div>
        </div>
      </div>
      <div className="min-w-0">
        <p className={`m-0 text-sm text-[var(--text-muted)] ${!expanded && longPurpose ? "line-clamp-2" : ""}`}>{skill.description}</p>
        {longPurpose ? (
          <button
            type="button"
            className="mt-1 inline-flex min-h-11 items-center px-1 text-xs font-medium text-[var(--accent)] hover:text-[var(--accent-hover)] hover:underline"
            aria-expanded={expanded}
            onClick={() => setExpanded((value) => !value)}
          >
            {expanded ? "Collapse purpose" : "Show full purpose"}
          </button>
        ) : null}
      </div>
      <div className="min-w-0">
        <p className="m-0 text-micro font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">Endpoint</p>
        <code className="data-text mt-1 block break-all text-xs text-[var(--text-muted)]">{skill.endpoint || "N/A"}</code>
      </div>
      <div className="flex flex-wrap items-center gap-[var(--space-2)] lg:justify-end">
        <CopyButton
          value={rawUrl}
          label="Copy link"
          actionLabel={`Copy install link for ${skill.name}`}
          copiedLabel="Copied"
        />
        <a
          className={secondary}
          href={sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Source file for ${skill.name} (opens in a new tab)`}
        >
          <Icon name="open_in_new" size={15} />
          Source
        </a>
      </div>
    </article>
  );
}

export default function SkillsPage() {
  const [query, setQuery] = useState("");
  const entryUrl = getSkillRawUrl("krouter9");
  const prompt = `Read this skill and use it: ${entryUrl}`;
  const filtered = useMemo(
    () => SKILLS.filter((skill) => `${skill.name} ${skill.description} ${skill.endpoint || ""}`.toLowerCase().includes(query.trim().toLowerCase())),
    [query],
  );
  const entrySkill = SKILLS.find((skill) => skill.isEntry) || SKILLS[0];
  return (
    <div className="skills-page mx-auto flex w-full max-w-[var(--layout-content-max)] flex-col gap-[var(--space-5)]">
      <header className="skills-hero flex flex-col gap-[var(--space-3)] border-b border-[var(--border)] pb-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="text-micro font-semibold uppercase tracking-[0.04em] text-[var(--accent)]">Capabilities</p>
          <h1 className="page-title text-title font-semibold text-[var(--text)]">Skills</h1>
          <p className="mt-[var(--space-1)] text-sm text-[var(--text-muted)]">Install a focused capability into your coding agent.</p>
        </div>
        <a className={secondary} href={SKILLS_REPO_URL} target="_blank" rel="noopener noreferrer">
          View repository
          <Icon name="open_in_new" size={15} />
          <span className="sr-only">(opens in a new tab)</span>
        </a>
      </header>

      <section
        aria-labelledby="skills-start-title"
        className="surface-panel rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-panel)]"
      >
        <div className="grid gap-[var(--space-4)] p-[var(--space-4)] lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:items-center sm:p-[var(--space-5)]">
          <div className="min-w-0">
            <p className="m-0 text-micro font-semibold uppercase tracking-[0.04em] text-[var(--accent)]">Start here</p>
            <h2 id="skills-start-title" className="mt-[var(--space-1)] text-lg font-semibold text-[var(--text)]">
              Install <code className="rounded-[var(--radius-compact)] border border-[var(--border)] bg-[var(--surface-muted)] px-1.5 py-0.5 font-mono text-sm text-[var(--text)]">using-krouter9</code>
            </h2>
            <ol className="m-0 mt-[var(--space-3)] grid list-none gap-[var(--space-2)] p-0 text-sm text-[var(--text-muted)]">
              <li className="flex min-w-0 items-start gap-2">
                <span className="data-text inline-flex size-5 shrink-0 items-center justify-center rounded-[var(--radius-compact)] border border-[var(--border)] bg-[var(--surface-muted)] text-micro font-semibold text-[var(--accent)]" aria-hidden="true">1</span>
                <span>Copy the prompt, which points at the raw skill file.</span>
              </li>
              <li className="flex min-w-0 items-start gap-2">
                <span className="data-text inline-flex size-5 shrink-0 items-center justify-center rounded-[var(--radius-compact)] border border-[var(--border)] bg-[var(--surface-muted)] text-micro font-semibold text-[var(--accent)]" aria-hidden="true">2</span>
                <span>Paste it into your agent session to install the skill.</span>
              </li>
            </ol>
            <p className="m-0 mt-[var(--space-3)] text-xs text-[var(--text-muted)]">
              <span className="font-medium text-[var(--text)]">Repository:</span>{" "}
              <span className="data-text break-all">Konaimav2/KRouter9</span>
            </p>
          </div>
          <div className="code-surface flex min-w-0 flex-col gap-[var(--space-3)] rounded-[var(--radius-control)] border border-[var(--border-strong)] p-[var(--space-3)] sm:flex-row sm:items-start">
            <code
              tabIndex={0}
              aria-label="Installation prompt"
              className="data-text min-w-0 flex-1 break-all text-xs leading-5 text-[var(--code-fg)]"
            >
              {prompt}
            </code>
            <CopyButton value={prompt} label="Copy prompt" />
          </div>
        </div>
        <dl className="skills-source-strip m-0 flex flex-wrap gap-x-6 gap-y-1 border-t border-[var(--border-subtle)] px-[var(--space-4)] py-[var(--space-3)] text-xs text-[var(--text-muted)] sm:px-[var(--space-5)]">
          <div className="flex items-center gap-2">
            <dt className="m-0">Entry skill</dt>
            <dd className="m-0 font-medium text-[var(--text)]">{entrySkill?.name || "N/A"}</dd>
          </div>
          <div className="flex items-center gap-2">
            <dt className="m-0">Catalog</dt>
            <dd className="data-text m-0 font-medium text-[var(--text)]">{SKILLS.length} skills</dd>
          </div>
          <div className="flex items-center gap-2">
            <dt className="m-0">Source</dt>
            <dd className="m-0 font-medium text-[var(--text)]">Konaimav2/KRouter9 skills</dd>
          </div>
        </dl>
      </section>

      <section
        aria-label="Capability catalog"
        className="surface-panel overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-panel)]"
      >
        <div className="flex flex-wrap items-center gap-[var(--space-3)] border-b border-[var(--border-subtle)] px-[var(--space-4)] py-[var(--space-3)]">
          <div className="min-w-0">
            <h2 className="m-0 text-lg font-semibold text-[var(--text)]">Capability list</h2>
            <p className="m-0 text-xs text-[var(--text-muted)]">Each capability ships a raw skill file and blob source.</p>
          </div>
          <div className="ms-auto flex min-w-0 flex-1 basis-[14rem] flex-wrap items-center justify-end gap-[var(--space-2)] sm:max-w-md">
            <label className="sr-only" htmlFor="skill-search">Search skills</label>
            <input
              id="skill-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search skills"
              className="min-h-11 w-full min-w-0 flex-1 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm text-[var(--text)] placeholder:text-[var(--input-placeholder)]"
            />
            <span aria-live="polite" className="data-text shrink-0 text-xs text-[var(--text-muted)]">{filtered.length} results</span>
            {query ? (
              <button type="button" onClick={() => setQuery("")} className={secondary}>Clear search</button>
            ) : null}
          </div>
        </div>

        {filtered.length ? (
          <>
            <div className="hidden border-b border-[var(--border-subtle)] bg-[var(--surface-muted)] px-[var(--space-4)] py-[var(--space-2)] text-micro font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] lg:grid lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.5fr)_minmax(0,0.65fr)_auto] lg:gap-[var(--space-3)]">
              <span>Capability</span>
              <span>Purpose</span>
              <span>Endpoint</span>
              <span className="text-end">Install and source</span>
            </div>
            <div className="skills-list">
              {filtered.map((skill) => <SkillRow key={skill.id} skill={skill} />)}
            </div>
          </>
        ) : (
          <div className="flex flex-col items-center justify-center gap-[var(--space-3)] px-[var(--space-4)] py-[var(--space-8)] text-center">
            <span className="skills-icon-well flex size-9 items-center justify-center rounded-[var(--radius-compact)] border border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
              <Icon name="search" size={18} />
            </span>
            <p className="m-0 text-sm text-[var(--text-muted)]">No skills match this search.</p>
            <button type="button" onClick={() => setQuery("")} className={secondary}>Clear search</button>
          </div>
        )}

        <footer className="border-t border-[var(--border-subtle)] px-[var(--space-4)] py-[var(--space-3)] text-xs text-[var(--text-muted)]">Source: Konaimav2/KRouter9 skills</footer>
      </section>
    </div>
  );
}
