"use client";

import Link from "next/link";
import Image from "next/image";
import Icon from "@/shared/components/Icon";

export default function MitmLinkCard({ toolId, tool }) {
  return (
    <Link
      id={"tool-" + toolId}
      href="/dashboard/mitm"
      aria-label={`${tool.name} interception setup`}
      className="cli-tool-row cli-tool-row--link group scroll-mt-24 no-underline sm:grid-cols-[minmax(0,1fr)_minmax(7rem,11rem)_1.5rem] sm:items-center"
    >
      <span className="flex min-w-0 items-center gap-3">
        <span className="grid size-8 shrink-0 place-items-center rounded-[var(--radius-compact)] bg-[var(--surface-muted)]">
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
        </span>
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium text-[var(--text)] group-hover:text-[var(--accent)]">{tool.name}</span>
          <span className="block truncate text-xs text-[var(--text-muted)]">
            {tool.description}
          </span>
        </span>
      </span>
      <span className="flex min-w-0 flex-col items-start gap-1 sm:items-center">
        <span className="cli-status-pill cli-status-pill--info">
          <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
          <span>MITM</span>
        </span>
        <span className="data-text block max-w-full truncate text-xs text-[var(--text-muted)]">
          {tool.mitmDomain}
        </span>
      </span>
      <span className="hidden justify-self-end text-[var(--text-muted)] group-hover:text-[var(--accent)] sm:inline-flex" aria-hidden="true">
        <Icon name="chevron_right" size={18} />
      </span>
    </Link>
  );
}
