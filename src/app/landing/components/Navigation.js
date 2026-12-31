"use client";

import Link from "next/link";
import { useId, useState } from "react";
import Icon from "@/shared/components/Icon";

const NAV_LINKS = [
  { label: "Features", href: "#features" },
  { label: "How it works", href: "#how-it-works" },
  { label: "Docs", href: "/docs" },
];

const GITHUB_URL = "https://github.com/Konaimav2/KRouter9";

export default function Navigation() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const mobileMenuId = useId();

  const closeMenu = () => setMobileMenuOpen(false);

  return (
    <nav
      aria-label="Primary"
      className="landing-nav sticky top-0 z-[var(--z-sticky)] border-b border-[var(--border)] bg-[var(--surface)]"
    >
      <div className="landing-frame landing-nav__inner">
        <Link
          href="/landing"
          className="landing-nav__brand inline-flex min-h-11 min-w-11 items-center gap-2 rounded-[var(--radius-compact)] text-[var(--text)] transition-colors hover:text-[var(--accent)]"
        >
          <img src="/krouter9.png" alt="" className="landing-nav__mark" />
          <span className="landing-nav__wordmark">
            <span className="landing-nav__name">KRouter9</span>
            <span className="landing-nav__tag">Gateway</span>
          </span>
        </Link>

        <div className="landing-nav__links hidden items-center md:flex">
          {NAV_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="landing-nav-link inline-flex min-h-11 items-center rounded-[var(--radius-compact)] px-3 text-sm text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
            >
              {link.label}
            </Link>
          ))}
          <a
            href={GITHUB_URL}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="KRouter9 on GitHub (opens in a new tab)"
            className="landing-nav-link inline-flex min-h-11 items-center gap-1 rounded-[var(--radius-compact)] px-3 text-sm text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
          >
            GitHub
            <Icon name="open_in_new" size={14} />
          </a>
        </div>

        <div className="landing-nav__actions">
          <Link href="/dashboard" className="landing-nav__cta btn-primary hidden md:inline-flex">
            Open dashboard
          </Link>
          <button
            type="button"
            className="landing-nav__toggle inline-flex size-11 min-h-11 min-w-11 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text)] transition-colors hover:bg-[var(--surface-hover)] md:hidden"
            onClick={() => setMobileMenuOpen((open) => !open)}
            aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
            aria-expanded={mobileMenuOpen}
            aria-controls={mobileMenuId}
          >
            <Icon name={mobileMenuOpen ? "close" : "menu"} size={20} />
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <div id={mobileMenuId} className="landing-nav__panel md:hidden">
          <div className="landing-frame landing-nav__panel-inner">
            {NAV_LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={closeMenu}
                className="landing-menu-item inline-flex min-h-11 items-center rounded-[var(--radius-control)] px-3 text-sm text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
              >
                {link.label}
              </Link>
            ))}
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noopener noreferrer"
              onClick={closeMenu}
              aria-label="KRouter9 on GitHub (opens in a new tab)"
              className="landing-menu-item inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] px-3 text-sm text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
            >
              GitHub
              <Icon name="open_in_new" size={14} />
            </a>
            <Link href="/dashboard" onClick={closeMenu} className="btn-primary mt-2 inline-flex w-full">
              Open dashboard
            </Link>
          </div>
        </div>
      )}
    </nav>
  );
}
