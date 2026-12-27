"use client";

import { useMemo, useState } from "react";
import {
  Badge,
  Button,
  DashboardPage,
  Icon,
  PageHeader,
  Panel,
  PanelBody,
  PanelHeader,
} from "@/shared/components";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";
import {
  SKILLS,
  SKILLS_REPO_URL,
  getSkillBlobUrl,
  getSkillRawUrl,
} from "@/shared/constants/skills";

const SECONDARY_BTN =
  "hit-target inline-flex min-h-11 items-center justify-center gap-2 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm font-medium text-[var(--text)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--surface-hover)] active:bg-[var(--surface-muted)]";

function CopyAction({ value, label, ariaLabel, copiedLabel = "Copied", className }) {
  const { copied, copy } = useCopyToClipboard(1600);
  const isCopied = copied === "value";
  return (
    <button
      type="button"
      onClick={() => {
        copy(value, "value").catch(() => {});
      }}
      aria-label={ariaLabel || label}
      className={className || SECONDARY_BTN}
    >
      <Icon
        name={isCopied ? "check" : "content_copy"}
        size={16}
        className={isCopied ? "text-[var(--success)]" : undefined}
      />
      <span aria-live="polite">{isCopied ? copiedLabel : label}</span>
    </button>
  );
}

function SkillRow({ skill }) {
  const rawUrl = getSkillRawUrl(skill.id);
  const sourceUrl = getSkillBlobUrl(skill.id);
  return (
    <li className="grid min-w-0 gap-3 border-b border-[var(--border-subtle)] px-4 py-4 last:border-b-0 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.4fr)_minmax(0,0.7fr)_auto] lg:items-center">
      <div className="flex min-w-0 items-center gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-[var(--radius-compact)] border border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
          <Icon name={skill.icon || "extension"} size={18} />
        </span>
        <div className="min-w-0">
          <p className="m-0 truncate text-sm font-semibold text-[var(--text)]">{skill.name}</p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <Badge tone={skill.isEntry ? "accent" : "neutral"} dot={!skill.isEntry}>
              {skill.isEntry ? "Start here" : "Copy to install"}
            </Badge>
          </div>
        </div>
      </div>

      <p className="m-0 text-sm leading-5 text-[var(--text-muted)]">{skill.description}</p>

      <div className="min-w-0">
        <p className="m-0 text-micro font-medium uppercase tracking-[0.04em] text-[var(--text-muted)]">
          Endpoint
        </p>
        <code className="data-text mt-1 block break-all text-xs text-[var(--text-muted)]">
          {skill.endpoint || "N/A"}
        </code>
      </div>

      <div className="flex min-w-0 flex-wrap items-center gap-2 lg:justify-end">
        <CopyAction
          value={rawUrl}
          label="Copy raw URL"
          copiedLabel="Copied"
          ariaLabel={`Copy raw URL for ${skill.name}`}
        />
        <a
          className={SECONDARY_BTN}
          href={sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Source file for ${skill.name} (opens in a new tab)`}
        >
          <Icon name="open_in_new" size={16} />
          <span>Source</span>
        </a>
      </div>
    </li>
  );
}

export default function SkillsPage() {
  const [query, setQuery] = useState("");
  const entrySkill = SKILLS.find((skill) => skill.isEntry) || SKILLS[0];
  const entryUrl = getSkillRawUrl(entrySkill.id);
  const prompt = `Read this skill and use it: ${entryUrl}`;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return SKILLS;
    return SKILLS.filter((skill) =>
      `${skill.name} ${skill.description} ${skill.endpoint || ""} ${skill.id}`
        .toLowerCase()
        .includes(q)
    );
  }, [query]);

  return (
    <DashboardPage>
      <PageHeader
        eyebrow="System"
        title="Skills"
        description="Install a focused capability into your coding agent."
        actions={
          <>
            <div className="relative w-full min-w-0 sm:w-64">
              <label htmlFor="skills-search" className="sr-only">
                Search skills
              </label>
              <Icon
                name="search"
                size={18}
                className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
              />
              <input
                id="skills-search"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search skills"
                className="h-11 min-h-11 w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] ps-9 pe-3 text-sm text-[var(--text)] outline-none transition-colors duration-[var(--duration-fast)] placeholder:text-[var(--input-placeholder)] focus:border-[var(--accent)]"
              />
            </div>
            {query ? (
              <Button
                variant="ghost"
                icon="close"
                aria-label="Clear skill search"
                onClick={() => setQuery("")}
                className="w-11 px-0"
              />
            ) : null}
            <a
              className={SECONDARY_BTN}
              href={SKILLS_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
            >
              <span>View repository</span>
              <Icon name="open_in_new" size={16} />
              <span className="sr-only">(opens in a new tab)</span>
            </a>
          </>
        }
      />

      <div className="flex min-w-0 flex-col gap-5">
        <Panel className="min-w-0">
          <PanelHeader title="Install" count={`${SKILLS.length} skills`} />
          <PanelBody className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:items-center">
            <div className="min-w-0">
              <p className="m-0 text-micro font-semibold uppercase tracking-[0.04em] text-[var(--accent)]">
                Start here
              </p>
              <p className="mt-1 text-lg font-semibold text-[var(--text)]">
                Install{" "}
                <code className="data-text rounded-[var(--radius-compact)] border border-[var(--border)] bg-[var(--surface-muted)] px-1.5 py-0.5 text-sm">
                  {entrySkill.id}
                </code>
              </p>
              <ol className="m-0 mt-3 flex list-none flex-col gap-2 p-0 text-sm leading-5 text-[var(--text-muted)]">
                <li className="flex min-w-0 items-start gap-2">
                  <span
                    aria-hidden="true"
                    className="data-text inline-flex size-5 shrink-0 items-center justify-center rounded-[var(--radius-compact)] border border-[var(--border)] bg-[var(--surface-muted)] text-micro font-semibold text-[var(--accent)]"
                  >
                    1
                  </span>
                  <span>Copy the prompt, which points at the raw skill file.</span>
                </li>
                <li className="flex min-w-0 items-start gap-2">
                  <span
                    aria-hidden="true"
                    className="data-text inline-flex size-5 shrink-0 items-center justify-center rounded-[var(--radius-compact)] border border-[var(--border)] bg-[var(--surface-muted)] text-micro font-semibold text-[var(--accent)]"
                  >
                    2
                  </span>
                  <span>Paste it into your agent session to install the skill.</span>
                </li>
              </ol>
              <p className="m-0 mt-3 text-xs text-[var(--text-muted)]">
                <span className="font-medium text-[var(--text)]">Repository:</span>{" "}
                <span className="data-text break-all">Konaimav2/KRouter9</span>
              </p>
            </div>

            <div className="code-surface flex min-w-0 flex-col gap-3 rounded-[var(--radius-control)] border border-[var(--border-strong)] p-3 sm:flex-row sm:items-start">
              <code
                tabIndex={0}
                aria-label="Installation prompt"
                className="data-text min-h-11 min-w-0 flex-1 break-all text-xs leading-5 text-[var(--code-fg)]"
              >
                {prompt}
              </code>
              <CopyAction
                value={prompt}
                label="Copy install prompt"
                copiedLabel="Copied"
                ariaLabel="Copy install prompt for the entry skill"
                className="hit-target inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm font-medium text-[var(--text)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--surface-hover)]"
              />
            </div>
          </PanelBody>
          <div className="flex flex-wrap gap-x-6 gap-y-1 border-t border-[var(--border-subtle)] px-4 py-3 text-xs text-[var(--text-muted)] sm:px-5">
            <span className="flex items-center gap-2">
              <span>Entry skill</span>
              <span className="font-medium text-[var(--text)]">{entrySkill.name || "N/A"}</span>
            </span>
            <span className="flex items-center gap-2">
              <span>Catalog</span>
              <span className="data-text font-medium text-[var(--text)]">{SKILLS.length} skills</span>
            </span>
            <span className="flex items-center gap-2">
              <span>Source</span>
              <span className="font-medium text-[var(--text)]">Konaimav2/KRouter9 skills</span>
            </span>
          </div>
        </Panel>

        <Panel className="min-w-0">
          <PanelHeader title="Capability list" count={filtered.length} />

          {filtered.length === 0 ? (
            <PanelBody className="flex flex-col items-center justify-center gap-3 py-10 text-center">
              <span className="grid size-11 place-items-center rounded-[var(--radius-control)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
                <Icon name="search_off" size={22} />
              </span>
              <p className="m-0 text-sm text-[var(--text-muted)]">No skills match this search.</p>
              <Button variant="secondary" icon="close" onClick={() => setQuery("")}>
                Clear search
              </Button>
            </PanelBody>
          ) : (
            <ul className="m-0 list-none p-0">
              {filtered.map((skill) => (
                <SkillRow key={skill.id} skill={skill} />
              ))}
            </ul>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] px-4 py-3 text-xs text-[var(--text-muted)] sm:px-5">
            <span role="status" aria-live="polite" className="data-text">
              Showing {filtered.length} of {SKILLS.length} capabilities
            </span>
            {query ? (
              <Button variant="secondary" size="sm" icon="close" onClick={() => setQuery("")}>
                Clear search
              </Button>
            ) : null}
          </div>
        </Panel>
      </div>
    </DashboardPage>
  );
}
