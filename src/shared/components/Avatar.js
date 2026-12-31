"use client";

import { cn } from "@/shared/utils/cn";

const TONE_PALETTE = [
  "bg-[var(--accent-pill-bg)] text-[var(--accent)]",
  "bg-[var(--success-pill-bg)] text-[var(--success)]",
  "bg-[var(--warning-pill-bg)] text-[var(--warning)]",
  "bg-[var(--danger-pill-bg)] text-[var(--danger)]",
  "bg-[var(--info-pill-bg)] text-[var(--info)]",
  "bg-[var(--surface-muted)] text-[var(--text)]",
];

export default function Avatar({
  src,
  alt = "Avatar",
  name,
  size = "md",
  className,
}) {
  const sizes = {
    xs: "size-6 text-xs",
    sm: "size-8 text-sm",
    md: "size-10 text-base",
    lg: "size-12 text-lg",
    xl: "size-16 text-xl",
  };

  // Get initials from name
  const getInitials = (name) => {
    if (!name) return "?";
    const parts = name.split(" ");
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return name.substring(0, 2).toUpperCase();
  };

  // Generate color from name
  const getColorFromName = (name) => {
    if (!name) return "bg-[var(--accent)] text-[var(--on-accent)]";
    const index = name.charCodeAt(0) % TONE_PALETTE.length;
    return TONE_PALETTE[index];
  };

  if (src) {
    return (
      <div
        className={cn(
          "rounded-full bg-cover bg-center bg-no-repeat",
          "border-2 border-[var(--surface)]",
          sizes[size],
          className
        )}
        style={{ backgroundImage: `url(${src})` }}
        role="img"
        aria-label={alt}
      />
    );
  }

  return (
    <div
      className={cn(
        "flex items-center justify-center rounded-full font-semibold",
        "border-2 border-[var(--surface)]",
        sizes[size],
        getColorFromName(name),
        className
      )}
      role="img"
      aria-label={alt}
    >
      {getInitials(name)}
    </div>
  );
}
