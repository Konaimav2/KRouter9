"use client";

import PropTypes from "prop-types";
import { cn } from "@/shared/utils/cn";

/** Panel — see DESIGN.md 7.3 / 8 (Panel anatomy). */
export function Panel({ className, children, ...rest }) {
  return (
    <section className={cn("panel", className)} {...rest}>
      {children}
    </section>
  );
}
Panel.propTypes = { className: PropTypes.string, children: PropTypes.node };

export function PanelHeader({ title, count, actions, className, children }) {
  return (
    <header className={cn("panel-header", className)}>
      <div className="flex min-w-0 items-center gap-2">
        {title ? <h2 className="m-0 truncate text-lg font-semibold text-[var(--text)]">{title}</h2> : null}
        {count != null ? (
          <span className="data-text rounded-[var(--radius-compact)] bg-[var(--surface-muted)] px-2 py-0.5 text-micro text-[var(--text-muted)]">
            {count}
          </span>
        ) : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
      {children}
    </header>
  );
}
PanelHeader.propTypes = {
  title: PropTypes.node,
  count: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  actions: PropTypes.node,
  className: PropTypes.string,
  children: PropTypes.node,
};

export function PanelBody({ className, children }) {
  return <div className={cn("panel-body", className)}>{children}</div>;
}
PanelBody.propTypes = { className: PropTypes.string, children: PropTypes.node };

export default Panel;
