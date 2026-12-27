"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import Icon from "./Icon";
import ThemeToggle from "./ThemeToggle";
import LanguageSwitcher from "./LanguageSwitcher";
import HeaderMenu from "./HeaderMenu";
import ChangelogModal from "./ChangelogModal";
import GatewayStatusPill, { useGatewayHealth } from "./GatewayStatusPill";

export { useGatewayHealth };

function breadcrumbLabel(pathname) {
  if (!pathname || pathname === "/dashboard") return "Endpoint & keys";
  const segments = pathname.replace(/^\/dashboard\/?/, "").split("/").filter(Boolean);
  if (segments.length === 0) return "Endpoint & keys";
  return segments[0]
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

/** Desktop top bar (64px) / mobile top bar (56px) owner. DESIGN.md 6.1/6.2. */
export default function Header({ menuButton, gatewayState, gatewayVersion }) {
  const pathname = usePathname();
  const [changelogOpen, setChangelogOpen] = useState(false);

  return (
    <>
      <header className="app-topbar sticky top-0 z-[var(--z-sticky)] grid h-14 shrink-0 grid-cols-[auto_1fr_auto] items-center gap-2 border-b border-[var(--border)] bg-[var(--surface)] px-3 lg:h-16 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] lg:px-[var(--page-padding)]">
        <div className="flex min-w-0 items-center gap-2">
          {menuButton}
          <p className="data-text m-0 hidden truncate text-xs text-[var(--text-muted)] lg:block">{breadcrumbLabel(pathname)}</p>
        </div>

        <div className="flex justify-center">
          <GatewayStatusPill state={gatewayState} version={gatewayVersion} />
        </div>

        <div className="flex items-center justify-end gap-2">
          {/* Balanced 44px spacer on mobile so the center pill stays visually
              centered when the utility controls are hidden below 1024px
              (they live in the More sheet instead). DESIGN.md 6.2. */}
          <span aria-hidden="true" className="block size-11 lg:hidden" />
          <Link
            href="/docs"
            className="hit-target hidden items-center gap-1.5 rounded-[var(--radius-control)] px-2 text-sm font-medium text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)] min-[1024px]:flex"
            title="Docs"
          >
            <Icon name="menu_book" size={18} />
            <span className="hidden min-[1440px]:inline">Docs</span>
          </Link>
          <button
            type="button"
            onClick={() => setChangelogOpen(true)}
            className="hit-target hidden items-center gap-1.5 rounded-[var(--radius-control)] px-2 text-sm font-medium text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)] min-[1024px]:flex"
            title="Change log"
            aria-label="Change log"
          >
            <Icon name="history" size={18} />
            <span className="hidden min-[1440px]:inline">Change log</span>
          </button>
          <ThemeToggle className="hidden min-[1024px]:grid" />
          <LanguageSwitcher className="hidden min-[1024px]:block" />
          <HeaderMenu className="hidden min-[1024px]:block" />
        </div>
      </header>
      <ChangelogModal open={changelogOpen} onClose={() => setChangelogOpen(false)} />
    </>
  );
}
