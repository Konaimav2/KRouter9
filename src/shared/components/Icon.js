"use client";

import PropTypes from "prop-types";
import { cn } from "@/shared/utils/cn";

/**
 * Material Symbols Outlined wrapper. `filled` renders the filled variant
 * (used only for the active rail/dock item per DESIGN.md 5.2).
 */
export default function Icon({ name, size = 18, filled = false, className, ...rest }) {
  return (
    <span
      aria-hidden="true"
      className={cn("material-symbols-outlined leading-none select-none", className)}
      style={{
        fontSize: size,
        fontVariationSettings: filled ? "'FILL' 1" : "'FILL' 0",
        width: size,
        height: size,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
      }}
      {...rest}
    >
      {name}
    </span>
  );
}

Icon.propTypes = {
  name: PropTypes.string.isRequired,
  size: PropTypes.number,
  filled: PropTypes.bool,
  className: PropTypes.string,
};
