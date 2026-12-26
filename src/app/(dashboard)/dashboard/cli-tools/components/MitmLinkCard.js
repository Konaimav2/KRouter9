"use client";

import Link from "next/link";
import Image from "next/image";
import Icon from "@/shared/components/Icon";

export default function MitmLinkCard({ toolId, tool }) {
  return (
    <div
      id={"tool-" + toolId}
      className="cli-tool-row scroll-mt-24 sm:grid-cols-[minmax(0,1fr)_minmax(8rem,12rem)_auto] sm:items-center"
    >
      <div className="flex min-w-0 items-center gap-3">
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
        <div className="min-w-0">
          <h3 className="truncate text-sm font-medium text-[var(--text)]">{tool.name}</h3>
          <p className="text-xs text-[var(--text-muted)]">
            {tool.description}
          </p>
        </div>
      </div>
      <div className="min-w-0">
        <span className="cli-status-pill cli-status-pill--info">
          <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
          <span>MITM</span>
        </span>
        <p className="data-text mt-1 truncate text-xs text-[var(--text-muted)]">
          {tool.mitmDomain}
        </p>
      </div>
      <Link
        href="/dashboard/mitm"
        className="btn-secondary min-h-11 w-full justify-center sm:w-auto"
      >
        Open <Icon name="chevron_right" size={16} />
      </Link>
    </div>
  );
}
