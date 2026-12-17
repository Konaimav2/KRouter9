"use client";

import Link from "next/link";
import { useId, useState } from "react";
import Icon from "@/shared/components/Icon";

const NAV_LINKS = [
  { label: "Features", href: "#features" },
  { label: "How it works", href: "#how-it-works" },
  { label: "Docs", href: "/docs" },
];

export default function Navigation() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const mobileMenuId = useId();

  return (
    <nav aria-label="Primary" className="sticky top-0 z-[var(--z-sticky)] border-b border-[var(--color-border)] bg-[var(--color-surface)]">
      <div className="mx-auto flex min-h-16 max-w-[var(--layout-content-max)] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link
          href="/landing"
          className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-sm)] px-1 text-base font-semibold text-[var(--color-text)] transition-colors hover:text-[var(--color-primary)]"
        >
          <img src="/krouter9.png" alt="" className="size-8 object-contain" />
          <span>KRouter9</span>
        </Link>

        <div className="hidden items-center gap-2 md:flex">
          {NAV_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="inline-flex min-h-11 items-center rounded-[var(--radius-sm)] px-2 text-sm text-[var(--color-text-muted)] transition-colors hover:text-[var(--color-text)]"
            >
              {link.label}
            </Link>
          ))}
          <a
            href="https://github.com/Konaimav2/KRouter9"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center gap-1 rounded-[var(--radius-sm)] px-2 text-sm text-[var(--color-text-muted)] transition-colors hover:text-[var(--color-text)]"
          >
            GitHub
            <Icon name="open_in_new" size={14} />
          </a>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/dashboard"
            className="hidden min-h-11 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--color-primary)] px-4 text-sm font-semibold text-[var(--color-on-primary)] transition-colors hover:bg-[var(--color-primary-hover)] md:inline-flex"
          >
            Open dashboard
          </Link>
          <button
            type="button"
            className="inline-flex size-11 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--color-border)] text-[var(--color-text)] transition-colors hover:bg-[var(--color-surface-hover)] md:hidden"
            onClick={() => setMobileMenuOpen((open) => !open)}
            aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
            aria-expanded={mobileMenuOpen}
            aria-controls={mobileMenuId}
          >
            <Icon name={mobileMenuOpen ? "close" : "menu"} />
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <div id={mobileMenuId} className="border-t border-[var(--color-border)] bg-[var(--color-surface)] md:hidden">
          <div className="flex flex-col gap-1 px-4 py-3 sm:px-6">
            {NAV_LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setMobileMenuOpen(false)}
                className="inline-flex min-h-11 items-center rounded-[var(--radius-sm)] px-2 text-sm text-[var(--color-text-muted)] transition-colors hover:text-[var(--color-text)]"
              >
                {link.label}
              </Link>
            ))}
            <a
              href="https://github.com/Konaimav2/KRouter9"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-1 rounded-[var(--radius-sm)] px-2 text-sm text-[var(--color-text-muted)] transition-colors hover:text-[var(--color-text)]"
            >
              GitHub
              <Icon name="open_in_new" size={14} />
            </a>
            <Link
              href="/dashboard"
              onClick={() => setMobileMenuOpen(false)}
              className="mt-2 inline-flex min-h-11 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--color-primary)] px-4 text-sm font-semibold text-[var(--color-on-primary)] transition-colors hover:bg-[var(--color-primary-hover)]"
            >
              Open dashboard
            </Link>
          </div>
        </div>
      )}
    </nav>
  );
}
