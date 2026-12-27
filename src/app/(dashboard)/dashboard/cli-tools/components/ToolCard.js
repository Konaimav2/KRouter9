"use client";

import Link from "next/link";
import PropTypes from "prop-types";
import { Icon, Badge } from "@/shared/components";

function StatusBadge({ status }) {
  if (status === undefined || status === null) return null;
  if (status === "loading") return <Badge tone="neutral">Checking</Badge>;
  if (status === "failed") return <Badge tone="danger" dot>Status failed</Badge>;
  if (status?.installed === true) return <Badge tone="success" dot>Installed</Badge>;
  if (status?.installed === false) return <Badge tone="neutral" dot>Not detected</Badge>;
  return <Badge tone="neutral" dot>Status unavailable</Badge>;
}

StatusBadge.propTypes = {
  status: PropTypes.oneOfType([PropTypes.string, PropTypes.object]),
};

export default function ToolCard({ tool, status, selected = false }) {
  return (
    <Link
      href={`/dashboard/cli-tools/${tool.id}`}
      id={`cli-tool-${tool.id}`}
      className="hit-target flex min-h-14 min-w-0 items-center gap-3 border-b border-[var(--border-subtle)] px-4 py-3 text-start last:border-b-0 hover:bg-[var(--surface-hover)] focus-visible:bg-[var(--surface-hover)] aria-[current=true]:bg-[var(--accent-wash)]"
      aria-current={selected ? "true" : undefined}
    >
      <span className="grid size-9 shrink-0 place-items-center rounded-[var(--radius-control)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
        <Icon name={tool.icon} size={20} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="truncate text-sm font-semibold text-[var(--text)]">{tool.name}</span>
          <StatusBadge status={status} />
        </span>
        <span className="mt-0.5 block truncate text-xs text-[var(--text-muted)]">{tool.description}</span>
      </span>
      <Icon name="chevron_right" size={18} className="shrink-0 text-[var(--text-muted)] rtl:-scale-x-100" />
    </Link>
  );
}

ToolCard.propTypes = {
  tool: PropTypes.shape({
    id: PropTypes.string.isRequired,
    name: PropTypes.string.isRequired,
    description: PropTypes.string,
    icon: PropTypes.string,
  }).isRequired,
  status: PropTypes.oneOfType([PropTypes.string, PropTypes.object]),
  selected: PropTypes.bool,
};
