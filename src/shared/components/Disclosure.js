"use client";

import PropTypes from "prop-types";
import { useId, useState } from "react";
import { cn } from "@/shared/utils/cn";
import Icon from "./Icon";

/** Native-pattern disclosure: button + aria-expanded/aria-controls. DESIGN.md 7.5. */
export default function Disclosure({ summary, children, defaultOpen = false, className }) {
  const [open, setOpen] = useState(defaultOpen);
  const panelId = useId();

  return (
    <div className={className}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
        className="hit-target flex min-h-11 w-full items-center justify-between gap-2 rounded-[var(--radius-control)] px-2 text-start text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-hover)]"
      >
        <span className="min-w-0 flex-1 truncate">{summary}</span>
        <Icon name="expand_more" className={cn("shrink-0 transition-transform duration-[var(--duration-fast)]", open && "rotate-180")} />
      </button>
      {open ? (
        <div id={panelId} className="px-2 pb-2 pt-1">
          {children}
        </div>
      ) : null}
    </div>
  );
}

Disclosure.propTypes = {
  summary: PropTypes.node.isRequired,
  children: PropTypes.node,
  defaultOpen: PropTypes.bool,
  className: PropTypes.string,
};
