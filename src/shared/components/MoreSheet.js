"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import Drawer from "./Drawer";
import Icon from "./Icon";
import { NAV_GROUPS, isNavDestinationActive } from "./Sidebar";
import ThemeToggle from "./ThemeToggle";
import LanguageSwitcher from "./LanguageSwitcher";
import HeaderMenu from "./HeaderMenu";
import ChangelogModal from "./ChangelogModal";
import { ConfirmModal } from "./Modal";
import { APP_CONFIG } from "@/shared/constants/config";
import useSettingsStore from "@/store/settingsStore";
import { useEffect } from "react";
import { cn } from "@/shared/utils/cn";

/** Full grouped nav + utility section (Docs, Change Log, theme, language, account, Shutdown). DESIGN.md 6.2. */
export default function MoreSheet({ open, onClose }) {
  const pathname = usePathname();
  const [enableTranslator, setEnableTranslator] = useState(false);
  const [changelogOpen, setChangelogOpen] = useState(false);
  const [shutdownOpen, setShutdownOpen] = useState(false);
  const [shuttingDown, setShuttingDown] = useState(false);

  useEffect(() => {
    useSettingsStore.getState().fetchSettings().then((data) => {
      if (data) setEnableTranslator(data.enableTranslator === true);
    }).catch(() => {});
  }, []);

  const handleShutdown = async () => {
    setShuttingDown(true);
    try {
      await fetch("/api/version/shutdown", { method: "POST" });
    } catch {
      // best-effort
    }
    setShuttingDown(false);
    setShutdownOpen(false);
  };

  return (
    <>
      <Drawer open={open} onClose={onClose} title="Navigation">
        {NAV_GROUPS.map((group) => {
          const items = group.items.filter((item) => item.gate !== "translator" || enableTranslator);
          if (items.length === 0) return null;
          return (
            <div key={group.id} className="mb-4">
              <p className="mb-1 px-1 text-micro font-semibold uppercase tracking-[0.04em] text-[var(--text-subtle)]">{group.label}</p>
              <ul className="space-y-0.5">
                {items.map((item) => {
                  const selected = isNavDestinationActive(pathname, item.href);
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        onClick={onClose}
                        aria-current={selected ? "page" : undefined}
                        className={cn(
                          "flex min-h-11 items-center gap-3 rounded-[var(--radius-control)] px-2 text-sm font-medium",
                          selected ? "bg-[var(--accent-wash)] text-[var(--accent)]" : "text-[var(--text)] hover:bg-[var(--surface-hover)]"
                        )}
                      >
                        <Icon name={item.icon} size={20} filled={selected} />
                        <span className="truncate">{item.label}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}

        <div className="border-t border-[var(--border)] pt-3">
          <p className="mb-1 px-1 text-micro font-semibold uppercase tracking-[0.04em] text-[var(--text-subtle)]">Utility</p>
          <Link href="/docs" onClick={onClose} className="flex min-h-11 items-center gap-3 rounded-[var(--radius-control)] px-2 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-hover)]">
            <Icon name="menu_book" size={20} />
            Docs
          </Link>
          <button type="button" onClick={() => setChangelogOpen(true)} className="flex min-h-11 w-full items-center gap-3 rounded-[var(--radius-control)] px-2 text-start text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-hover)]">
            <Icon name="history" size={20} />
            Change log
          </button>
          <div className="flex min-h-11 items-center justify-between gap-2 px-2">
            <span className="text-sm font-medium text-[var(--text)]">Theme</span>
            <ThemeToggle />
          </div>
          <div className="flex min-h-11 items-center justify-between gap-2 px-2">
            <span className="text-sm font-medium text-[var(--text)]">Language</span>
            <LanguageSwitcher />
          </div>
          <div className="flex min-h-11 items-center justify-between gap-2 px-2">
            <span className="text-sm font-medium text-[var(--text)]">Account</span>
            <HeaderMenu />
          </div>
          <p className="data-text px-2 py-2 text-xs text-[var(--text-muted)]">v{APP_CONFIG.version}</p>
          <button
            type="button"
            onClick={(event) => {
              event.preventDefault();
              setShutdownOpen(true);
            }}
            className="flex min-h-11 w-full items-center gap-3 rounded-[var(--radius-control)] px-2 text-start text-sm font-medium text-[var(--danger)] hover:bg-[var(--danger-wash)]"
          >
            <Icon name="power_settings_new" size={20} />
            Shut down
          </button>
        </div>
      </Drawer>

      <ChangelogModal open={changelogOpen} onClose={() => setChangelogOpen(false)} />
      <ConfirmModal
        open={shutdownOpen}
        onClose={() => setShutdownOpen(false)}
        onConfirm={handleShutdown}
        confirming={shuttingDown}
        danger
        title="Shut down KRouter9?"
        message="This stops the gateway process on this host. Any in-flight requests will be dropped."
        confirmLabel="Shut down"
      />
    </>
  );
}
