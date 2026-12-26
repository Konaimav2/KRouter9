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
    <div
      id={"tool-" + toolId}
      className="cli-tool-row scroll-mt-24 sm:grid-cols-[minmax(0,1fr)_minmax(8rem,12rem)_auto] sm:items-center"
    >
      <div className="flex min-w-0 items-center gap-3">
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
        <div className="min-w-0">
          <h3 className="truncate text-sm font-medium text-[var(--text)]">{tool.name}</h3>
          <p className="text-xs text-[var(--text-muted)]">
            {tool.description}
          </p>
        </div>
      </div>
      <div className="min-w-0">
        <span className={pillClass}>
          <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
          <span>{state.label}</span>
        </span>
        {showEndpoint && (
          <p className="data-text mt-1 truncate text-xs text-[var(--text-muted)]">
            {endpoint}
          </p>
        )}
      </div>
      <Link
        href={`/dashboard/cli-tools/${toolId}`}
        className="btn-secondary min-h-11 w-full justify-center sm:w-auto"
      >
        Configure <Icon name="chevron_right" size={16} />
      </Link>
    </div>
  );
}
