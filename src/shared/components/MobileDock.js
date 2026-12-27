"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import Icon from "./Icon";
import { isNavDestinationActive } from "./Sidebar";
import { cn } from "@/shared/utils/cn";

const DOCK_ITEMS = [
  { href: "/dashboard", label: "Endpoint", icon: "api" },
  { href: "/dashboard/providers", label: "Providers", icon: "dns" },
  { href: "/dashboard/combos", label: "Combos", icon: "account_tree" },
  { href: "/dashboard/usage", label: "Usage", icon: "query_stats" },
];

/** Bottom dock (56px, safe-area aware). DESIGN.md 6.2. */
export default function MobileDock({ onMore, moreOpen }) {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Primary"
      className="app-dock fixed inset-x-0 bottom-0 z-[var(--z-sticky)] flex h-14 shrink-0 items-stretch border-t border-[var(--border)] bg-[var(--surface)] pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      {DOCK_ITEMS.map((item) => {
        const selected = isNavDestinationActive(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={selected ? "page" : undefined}
            className={cn(
              "hit-target flex flex-1 flex-col items-center justify-center gap-0.5 text-micro font-medium",
              selected ? "text-[var(--accent)]" : "text-[var(--text-muted)]"
            )}
          >
            <Icon name={item.icon} size={20} filled={selected} />
            <span className="truncate">{item.label}</span>
          </Link>
        );
      })}
      <button
        type="button"
        onClick={onMore}
        aria-haspopup="dialog"
        aria-expanded={moreOpen}
        className={cn("hit-target flex flex-1 flex-col items-center justify-center gap-0.5 text-micro font-medium", moreOpen ? "text-[var(--accent)]" : "text-[var(--text-muted)]")}
      >
        <Icon name="more_horiz" size={20} filled={moreOpen} />
        <span>More</span>
      </button>
    </nav>
  );
}
