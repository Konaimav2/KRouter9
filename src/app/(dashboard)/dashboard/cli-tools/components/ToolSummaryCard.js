"use client";

import Link from "next/link";
import Image from "next/image";
import Icon from "@/shared/components/Icon";

function getStatus(status, tool) {
  if (tool?.configType === "guide")
    return {
      label: "Installation guide",
      tone: "info",
    };
  if (!status)
    return {
      label: "Unknown",
      tone: "muted",
    };
  if (!status.installed)
    return {
      label: "Not installed",
      tone: "warning",
    };
  if (status.has9Router)
    return {
      label: "Connected",
      tone: "success",
    };
  return {
    label: "Not configured",
    tone: "warning",
  };
}

export default function ToolSummaryCard({ toolId, tool, status }) {
  const state = getStatus(status, tool);
  const endpoint =
    status?.baseUrl ||
    status?.endpoint ||
    status?.model ||
    tool.settingsFile ||
    "";
  const showEndpoint = endpoint && endpoint !== tool.description;
  const pillClass =
    state.tone === "success"
      ? "cli-status-pill cli-status-pill--success"
      : state.tone === "warning"
        ? "cli-status-pill cli-status-pill--warning"
        : state.tone === "info"
          ? "cli-status-pill cli-status-pill--info"
          : "cli-status-pill";

  return (
    <Link
      id={"tool-" + toolId}
      href={`/dashboard/cli-tools/${toolId}`}
      aria-label={`${tool.name} setup guide`}
      className="cli-tool-row cli-tool-row--link group scroll-mt-24 no-underline sm:grid-cols-[minmax(0,1fr)_minmax(7rem,11rem)_1.5rem] sm:items-center"
    >
      <span className="flex min-w-0 items-center gap-3">
        <span className="grid size-8 shrink-0 place-items-center rounded-[var(--radius-compact)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
          {tool.image ? (
            <Image
              src={tool.image}
              alt=""
              width={32}
              height={32}
              className="size-8 object-contain rounded-[var(--radius-compact)]"
              sizes="32px"
              onError={(event) => {
                event.currentTarget.style.display = "none";
              }}
              loading="lazy"
              decoding="async"
            />
          ) : (
            <Icon name={tool.icon || "terminal"} />
          )}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium text-[var(--text)] group-hover:text-[var(--accent)]">{tool.name}</span>
          <span className="block truncate text-xs text-[var(--text-muted)]">
            {tool.description}
          </span>
        </span>
      </span>
      <span className="flex min-w-0 flex-col items-start gap-1 sm:items-center">
        <span className={pillClass}>
          <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
          <span>{state.label}</span>
        </span>
        {showEndpoint && (
          <span className="data-text block max-w-full truncate text-xs text-[var(--text-muted)]">
            {endpoint}
          </span>
        )}
      </span>
      <span className="hidden justify-self-end text-[var(--text-muted)] group-hover:text-[var(--accent)] sm:inline-flex" aria-hidden="true">
        <Icon name="chevron_right" size={18} />
      </span>
    </Link>
  );
}
