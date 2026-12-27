"use client";

import PropTypes from "prop-types";
import { cn } from "@/shared/utils/cn";

/** DESIGN.md 7.2: 10px radius inside surface-muted track; active = raised surface + accent text. */
export default function SegmentedControl({ options, value, onChange, "aria-label": ariaLabel }) {
  return (
    <div role="tablist" aria-label={ariaLabel} className="inline-flex items-center gap-0.5 rounded-[var(--radius-control)] bg-[var(--surface-muted)] p-1">
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(option.value)}
            className={cn(
              "hit-target min-h-9 rounded-[var(--radius-compact)] px-3 text-xs font-medium transition-colors duration-[var(--duration-fast)]",
              selected
                ? "bg-[var(--surface-raised)] text-[var(--accent)] shadow-[var(--shadow-panel)]"
                : "text-[var(--text-muted)] hover:text-[var(--text)]"
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

SegmentedControl.propTypes = {
  options: PropTypes.arrayOf(PropTypes.shape({ value: PropTypes.string, label: PropTypes.node })).isRequired,
  value: PropTypes.string,
  onChange: PropTypes.func.isRequired,
  "aria-label": PropTypes.string,
};
