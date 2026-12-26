"use client";
import Icon from "./Icon";
import { cn } from "@/shared/utils/cn";

const paddings = { none: "", xs: "p-3", sm: "p-4", md: "p-5", lg: "p-6" };
const headerPaddings = { none: "px-4 py-2", xs: "px-3 py-2", sm: "px-4 py-2", md: "px-5 py-2", lg: "px-6 py-2" };

export default function Card({ children, title, subtitle, icon, action, padding = "md", hover = false, elev = false, className, ...props }) {
  const hasHeader = Boolean(title || action);
  const bodyPadding = paddings[padding] ?? paddings.md;
  const headPadding = headerPaddings[padding] ?? headerPaddings.md;
  return (
    <section
      className={cn(
        "overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)]",
        elev ? "shadow-[var(--shadow-menu)]" : "shadow-[var(--shadow-panel)]",
        hover && "transition-colors duration-[var(--duration-fast)] hover:bg-[var(--surface-hover)]",
        !hasHeader && bodyPadding,
        className
      )}
      {...props}
    >
      {hasHeader ? (
        <header
          className={cn(
            "flex min-h-14 flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)]",
            headPadding
          )}
        >
          <div className="flex min-w-0 items-center gap-3">
            {icon ? <Icon name={icon} className="shrink-0 text-[20px] text-[var(--text-muted)]" /> : null}
            <div className="min-w-0">
              {title ? <h3 className="text-lg font-semibold leading-[26px] text-[var(--text)]">{title}</h3> : null}
              {subtitle ? <p className="text-sm text-[var(--text-muted)]">{subtitle}</p> : null}
            </div>
          </div>
          {action ? <div className="flex shrink-0 flex-wrap items-center gap-2">{action}</div> : null}
        </header>
      ) : null}
      {hasHeader ? <div className={bodyPadding}>{children}</div> : children}
    </section>
  );
}

Card.Section = function CardSection({ children, className, ...props }) {
  return (
    <div
      className={cn(
        "border-y border-[var(--border-subtle)] p-4 first:border-t-0 last:border-b-0",
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
};

Card.Row = function CardRow({ children, className, ...props }) {
  return (
    <div
      className={cn(
        "flex min-w-0 flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-4 py-3 last:border-b-0 hover:bg-[var(--surface-hover)]",
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
};

Card.ListItem = function CardListItem({ children, actions, className, ...props }) {
  return (
    <div
      className={cn(
        "flex min-h-11 items-center justify-between gap-3 border-b border-[var(--border-subtle)] py-2 last:border-b-0 hover:bg-[var(--surface-hover)]",
        className
      )}
      {...props}
    >
      <div className="min-w-0 flex-1">{children}</div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
};
