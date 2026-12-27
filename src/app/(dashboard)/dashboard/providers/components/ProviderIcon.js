"use client";

import { useState } from "react";
import { cn } from "@/shared/components";
import { getProviderIconSrc, markProviderIconMissing } from "@/shared/utils/providerIcon";

/**
 * Resolves a packaged provider icon without ever emitting a guaranteed-404
 * request; falls back to initials in a muted tile. DESIGN.md 9.2 (resolve
 * provider icons without missing-image placeholders).
 */
export default function ProviderIcon({ providerId, name, size = 22, className }) {
  const [failed, setFailed] = useState(false);
  const src = failed ? null : getProviderIconSrc(providerId);
  const label = String(name || providerId || "?").trim();
  const initials = label.slice(0, 2).toUpperCase();

  if (!src) {
    return (
      <span
        aria-hidden="true"
        className={cn(
          "data-text inline-grid shrink-0 place-items-center rounded-[var(--radius-compact)] bg-[var(--surface-muted)] text-[11px] font-semibold text-[var(--text-muted)]",
          className
        )}
        style={{ width: size + 14, height: size + 14 }}
      >
        {initials}
      </span>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      onError={() => {
        markProviderIconMissing(providerId);
        setFailed(true);
      }}
      className={cn("shrink-0 object-contain", className)}
      style={{ width: size, height: size }}
    />
  );
}
