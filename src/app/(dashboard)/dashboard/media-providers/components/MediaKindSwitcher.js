"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, cn } from "@/shared/components";
import { MEDIA_PROVIDER_KINDS } from "@/shared/constants/providers";

const HUB_KINDS = MEDIA_PROVIDER_KINDS.filter(
  (kind) => kind.id !== "webSearch" && kind.id !== "webFetch"
);

function Chip({ href, active, icon, children }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "hit-target inline-flex min-h-11 items-center gap-1.5 rounded-[var(--radius-pill)] border px-3 text-sm font-medium transition-colors duration-[var(--duration-fast)]",
        active
          ? "border-[var(--accent)] bg-[var(--accent-pill-bg)] text-[var(--accent)]"
          : "border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
      )}
    >
      <Icon name={icon} size={16} />
      <span className="min-w-0 truncate">{children}</span>
    </Link>
  );
}

/** Kind switcher above every media listing page. Wraps cleanly at small widths. */
export default function MediaKindSwitcher() {
  const pathname = usePathname() || "";
  const segments = pathname.split("/").filter(Boolean);
  const mediaSegment = segments[2] || "";
  const webActive = ["web", "webSearch", "webFetch"].includes(mediaSegment);

  return (
    <nav aria-label="Media kinds" className="flex flex-wrap items-center gap-1.5">
      <Chip href="/dashboard/media-providers/web" active={webActive} icon="public">
        Web
      </Chip>
      {HUB_KINDS.map((kind) => (
        <Chip
          key={kind.id}
          href={`/dashboard/media-providers/${kind.id}`}
          active={mediaSegment === kind.id}
          icon={kind.icon}
        >
          {kind.label}
        </Chip>
      ))}
    </nav>
  );
}
