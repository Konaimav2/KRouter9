"use client";

import PropTypes from "prop-types";
import { cn } from "@/shared/utils/cn";

/** PageHeader — exactly one per route. See DESIGN.md 6.3 / 8 anatomy. */
export default function PageHeader({ eyebrow, title, description, actions, className }) {
  return (
    <header className={cn("mb-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between", className)}>
      <div className="min-w-0">
        {eyebrow ? (
          <p className="m-0 text-micro font-semibold uppercase tracking-[0.04em] text-[var(--accent)]">{eyebrow}</p>
        ) : null}
        <h1 className="page-title">{title}</h1>
        {description ? (
          <p className="mt-1 max-w-prose text-sm leading-5 text-[var(--text-muted)]">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

PageHeader.propTypes = {
  eyebrow: PropTypes.node,
  title: PropTypes.node.isRequired,
  description: PropTypes.node,
  actions: PropTypes.node,
  className: PropTypes.string,
};
