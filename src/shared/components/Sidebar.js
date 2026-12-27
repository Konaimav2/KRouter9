"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import Icon from "./Icon";
import { ConfirmModal } from "./Modal";
import useSettingsStore from "@/store/settingsStore";
import { APP_CONFIG, UPDATER_CONFIG } from "@/shared/constants/config";
import { cn } from "@/shared/utils/cn";

const RAIL_COLLAPSED_STORAGE_KEY = "krouter9.railCollapsed";

/** Rail groups and destinations. See DESIGN.md 6.1 table. Single source of truth
 *  for nav structure — DashboardLayout's mobile dock/sheet reuse NAV_GROUPS. */
export const NAV_GROUPS = [
  {
    id: "operate",
    label: "Operate",
    items: [
      { href: "/dashboard", label: "Endpoint & keys", icon: "api" },
      { href: "/dashboard/providers", label: "Providers", icon: "dns" },
      { href: "/dashboard/combos", label: "Combos", icon: "account_tree" },
      { href: "/dashboard/media-providers/web", label: "Media", icon: "perm_media" },
      { href: "/dashboard/basic-chat", label: "Playground", icon: "chat" },
      { href: "/dashboard/cli-tools", label: "CLI Tools", icon: "terminal" },
      { href: "/dashboard/proxy-pools", label: "Proxy Pools", icon: "lan" },
    ],
  },
  {
    id: "observe",
    label: "Observe",
    items: [
      { href: "/dashboard/usage", label: "Usage", icon: "query_stats" },
      { href: "/dashboard/quota", label: "Quota", icon: "data_usage" },
      { href: "/dashboard/console-log", label: "Console Log", icon: "monitor" },
      { href: "/dashboard/translator", label: "Translator", icon: "translate", gate: "translator" },
      { href: "/dashboard/token-saver", label: "Token Saver", icon: "bolt" },
      { href: "/dashboard/pxpipe", label: "PXPIPE", icon: "image_search" },
    ],
  },
  {
    id: "system",
    label: "System",
    items: [
      { href: "/dashboard/profile", label: "Settings", icon: "settings" },
      { href: "/dashboard/settings/pricing", label: "Pricing", icon: "savings" },
      { href: "/dashboard/skills", label: "Skills", icon: "extension" },
      { href: "/dashboard/mitm", label: "MITM", icon: "security" },
    ],
  },
];

const DESTINATION_PREFIXES = {
  "/dashboard/media-providers/web": ["/dashboard/media-providers"],
  "/dashboard/cli-tools": ["/dashboard/cli-tools"],
  "/dashboard/token-saver": ["/dashboard/token-saver"],
  "/dashboard/profile": ["/dashboard/profile"],
};

export function isNavDestinationActive(pathname, href) {
  if (!pathname) return false;
  if (href === "/dashboard") return pathname === "/dashboard" || pathname === "/dashboard/endpoint";
  const prefixes = DESTINATION_PREFIXES[href] || [href];
  return prefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

function readInitialCollapsed() {
  if (typeof window === "undefined") return false;
  try {
    const stored = window.localStorage.getItem(RAIL_COLLAPSED_STORAGE_KEY);
    if (stored === "true") return true;
    if (stored === "false") return false;
  } catch {
    // ignore
  }
  if (typeof window.matchMedia === "function" && window.matchMedia("(min-width: 1024px) and (max-width: 1279px)").matches) {
    return true;
  }
  return false;
}

export default function Sidebar({ onCollapsedChange }) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [enableTranslator, setEnableTranslator] = useState(false);
  const [updateInfo, setUpdateInfo] = useState(null);
  const [shutdownOpen, setShutdownOpen] = useState(false);
  const [isShuttingDown, setIsShuttingDown] = useState(false);
  const shutdownReturnFocusRef = useRef(null);

  useEffect(() => {
    // One-time read of the persisted rail-collapsed preference on mount;
    // not a reactive cascade off other state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCollapsed(readInitialCollapsed());
  }, []);

  useEffect(() => {
    onCollapsedChange?.(collapsed);
  }, [collapsed, onCollapsedChange]);

  useEffect(() => {
    let cancelled = false;
    useSettingsStore.getState().fetchSettings().then((data) => {
      if (!cancelled && data) setEnableTranslator(data.enableTranslator === true);
    }).catch(() => {});
    const timer = setTimeout(() => {
      fetch("/api/version")
        .then((res) => res.json())
        .then((data) => {
          if (!cancelled && data?.hasUpdate) setUpdateInfo(data);
        })
        .catch(() => {});
    }, 2500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, []);

  const toggleCollapsed = useCallback(() => {
    const next = !collapsed;
    setCollapsed(next);
    try {
      window.localStorage.setItem(RAIL_COLLAPSED_STORAGE_KEY, String(next));
    } catch {
      // Session-only toggle if storage is unavailable.
    }
  }, [collapsed]);

  const handleShutdown = async () => {
    setIsShuttingDown(true);
    try {
      await fetch("/api/version/shutdown", { method: "POST" });
    } catch {
      // best-effort
    }
    setIsShuttingDown(false);
    setShutdownOpen(false);
  };

  const updateHref = UPDATER_CONFIG.installCmdLatest ? "/dashboard/profile#updates" : "/dashboard/profile";
  const versionTitle = `Version v${APP_CONFIG.version}${updateInfo ? ", update available" : ""}`;

  return (
    <>
      <aside className={cn("app-rail hidden shrink-0 flex-col border-e border-[var(--border)] bg-[var(--surface)] lg:flex", collapsed ? "w-[72px]" : "w-[236px]")} aria-label="Dashboard navigation">
        <Link href="/dashboard" className="flex min-h-16 shrink-0 items-center gap-2 border-b border-[var(--border)] px-3" aria-label={`${APP_CONFIG.name} dashboard home`}>
          <Image src="/krouter9.png" alt="" width={32} height={32} className="shrink-0 rounded-[var(--radius-compact)]" />
          {!collapsed ? (
            <span className="min-w-0 leading-tight">
              <span className="block truncate text-sm font-semibold text-[var(--text)]">KRouter9</span>
              <span className="block truncate text-micro text-[var(--text-subtle)]">Gateway</span>
            </span>
          ) : null}
        </Link>

        <nav className="min-h-0 flex-1 overflow-y-auto px-2 py-3" aria-label="Dashboard destinations">
          {NAV_GROUPS.map((group) => {
            const items = group.items.filter((item) => item.gate !== "translator" || enableTranslator);
            if (items.length === 0) return null;
            return (
              <div key={group.id} role="group" aria-labelledby={`rail-zone-${group.id}`} className="mb-4">
                {!collapsed ? (
                  <p id={`rail-zone-${group.id}`} className="mb-1 px-2 text-micro font-semibold uppercase tracking-[0.04em] text-[var(--text-subtle)]">
                    {group.label}
                  </p>
                ) : null}
                <ul className="space-y-0.5">
                  {items.map((item) => {
                    const selected = isNavDestinationActive(pathname, item.href);
                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          aria-current={selected ? "page" : undefined}
                          title={item.label}
                          className={cn(
                            "flex min-h-11 items-center gap-3 rounded-[var(--radius-control)] px-2 text-sm font-medium transition-colors duration-[var(--duration-fast)]",
                            selected ? "bg-[var(--accent-wash)] text-[var(--accent)]" : "text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]",
                            collapsed && "justify-center"
                          )}
                        >
                          <Icon name={item.icon} size={20} filled={selected} />
                          {!collapsed ? <span className="truncate">{item.label}</span> : null}
                          {selected ? <span className="sr-only">Current page</span> : null}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </nav>

        <div className="shrink-0 border-t border-[var(--border)] p-2">
          {collapsed ? (
            <Link
              href={updateInfo ? updateHref : "/dashboard/profile"}
              className="hit-target relative mb-1 flex min-h-11 items-center justify-center rounded-[var(--radius-control)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)]"
              title={versionTitle}
              aria-label={versionTitle}
            >
              <Icon name="inventory_2" size={18} />
              <span aria-hidden="true" className={cn("absolute right-1.5 top-1.5 size-1.5 rounded-full", updateInfo ? "bg-[var(--accent)]" : "bg-[var(--border-strong)]")} />
            </Link>
          ) : (
            <Link href={updateInfo ? updateHref : "/dashboard/profile"} className="mb-1 flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] px-2 text-xs text-[var(--text-muted)] hover:bg-[var(--surface-hover)]">
              <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-full", updateInfo ? "bg-[var(--accent)]" : "bg-[var(--border-strong)]")} />
              <span className="data-text truncate">v{APP_CONFIG.version}{updateInfo ? " \u2022 update available" : ""}</span>
            </Link>
          )}
          <div className={cn("flex gap-1", collapsed ? "flex-col" : "flex-row")}>
            <button
              type="button"
              onClick={toggleCollapsed}
              aria-label={collapsed ? "Expand navigation" : "Collapse navigation"}
              title={collapsed ? "Expand navigation" : "Collapse navigation"}
              className="hit-target flex min-h-11 flex-1 items-center justify-center gap-2 rounded-[var(--radius-control)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
            >
              <Icon name={collapsed ? "dock_to_right" : "dock_to_left"} size={18} />
            </button>
            <button
              type="button"
              onClick={(event) => {
                shutdownReturnFocusRef.current = event.currentTarget;
                setShutdownOpen(true);
              }}
              aria-label="Shut down KRouter9"
              title="Shut down"
              className="hit-target flex min-h-11 flex-1 items-center justify-center gap-2 rounded-[var(--radius-control)] text-[var(--danger)] hover:bg-[var(--danger-wash)]"
            >
              <Icon name="power_settings_new" size={18} />
            </button>
          </div>
        </div>
      </aside>

      <ConfirmModal
        open={shutdownOpen}
        onClose={() => setShutdownOpen(false)}
        onConfirm={handleShutdown}
        confirming={isShuttingDown}
        danger
        title="Shut down KRouter9?"
        message="This stops the gateway process on this host. Any in-flight requests will be dropped."
        confirmLabel="Shut down"
        returnFocusRef={shutdownReturnFocusRef}
      />
    </>
  );
}
