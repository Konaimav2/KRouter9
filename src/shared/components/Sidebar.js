"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/shared/utils/cn";
import useSettingsStore from "@/store/settingsStore";
import { APP_CONFIG, UPDATER_CONFIG } from "@/shared/constants/config";
import { ConfirmModal } from "./Modal";
import Icon from "./Icon";

const RAIL_COLLAPSED_STORAGE_KEY = "krouter9.railCollapsed";
const RAIL_NAV_ID = "app-rail-nav";

// Rail groups and destinations (DESIGN.md 6.1). Docs lives in the top bar.
const ZONES = [
  {
    id: "operate",
    label: "Operate",
    items: [
      ["/dashboard", "Endpoint & keys", "api"],
      ["/dashboard/providers", "Providers", "dns"],
      ["/dashboard/combos", "Combos", "account_tree"],
      ["/dashboard/media-providers/web", "Media", "perm_media"],
      ["/dashboard/basic-chat", "Playground", "chat"],
      ["/dashboard/cli-tools", "CLI Tools", "terminal"],
      ["/dashboard/proxy-pools", "Proxy Pools", "lan"],
    ],
  },
  {
    id: "observe",
    label: "Observe",
    items: [
      ["/dashboard/usage", "Usage", "query_stats"],
      ["/dashboard/quota", "Quota", "data_usage"],
      ["/dashboard/console-log", "Console Log", "monitor"],
      ["/dashboard/translator", "Translator", "translate", "translator"],
      ["/dashboard/token-saver", "Token Saver", "bolt"],
      ["/dashboard/pxpipe", "PXPIPE", "image_search"],
    ],
  },
  {
    id: "system",
    label: "System",
    items: [
      ["/dashboard/profile", "Settings", "settings"],
      ["/dashboard/settings/pricing", "Pricing", "savings"],
      ["/dashboard/skills", "Skills", "extension"],
      ["/dashboard/mitm", "MITM", "security"],
    ],
  },
];

// Routes a destination owns beyond its own href.
const DESTINATION_PREFIXES = {
  "/dashboard/media-providers/web": ["/dashboard/media-providers"],
  "/dashboard/cli-tools": ["/dashboard/cli-tools"],
  "/dashboard/token-saver": ["/dashboard/token-saver"],
  "/dashboard/profile": ["/dashboard/profile"],
};

function isDestinationActive(pathname, href) {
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
    // localStorage may be unavailable; fall through to viewport default.
  }
  if (typeof window.matchMedia === "function" && window.matchMedia("(min-width: 1024px) and (max-width: 1279px)").matches) {
    return true;
  }
  return false;
}

function readDirection() {
  if (typeof window === "undefined" || typeof window.getComputedStyle !== "function") return "ltr";
  return window.getComputedStyle(document.documentElement).direction === "rtl" ? "rtl" : "ltr";
}

export default function Sidebar({ onCollapsedChange }) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [enableTranslator, setEnableTranslator] = useState(false);
  const [updateInfo, setUpdateInfo] = useState(null);
  const [shutdownOpen, setShutdownOpen] = useState(false);
  const [isShuttingDown, setIsShuttingDown] = useState(false);
  const [tooltip, setTooltip] = useState(null);
  const shutdownReturnFocusRef = useRef(null);

  useEffect(() => {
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
    // Lazy check for a new package version in the background after initial render.
    const timer = setTimeout(() => {
      fetch("/api/version")
        .then((response) => response.json())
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
    setTooltip(null);
    setCollapsed(next);
    try {
      window.localStorage.setItem(RAIL_COLLAPSED_STORAGE_KEY, String(next));
    } catch {
      // Ignore storage failures; the rail still toggles for this session.
    }
  }, [collapsed]);

  // A collapsed-only tooltip must not linger after expanding or route changes.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTooltip(null);
  }, [collapsed, pathname]);

  const hideTooltip = useCallback(() => setTooltip(null), []);
  const showTooltip = useCallback((event, label) => {
    if (!collapsed) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const isRtl = readDirection() === "rtl";
    setTooltip({
      label,
      pathname,
      id: `rail-tooltip-${label.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}`,
      style: {
        top: rect.top + rect.height / 2,
        left: isRtl ? rect.left - 8 : rect.right + 8,
        transform: isRtl ? "translate(-100%, -50%)" : "translateY(-50%)",
      },
    });
  }, [collapsed, pathname]);
  const tooltipHandlers = (label) => (collapsed ? {
    onMouseEnter: (event) => showTooltip(event, label),
    onMouseLeave: hideTooltip,
    onFocus: (event) => showTooltip(event, label),
    onBlur: hideTooltip,
  } : {});

  const handleShutdown = async () => {
    setIsShuttingDown(true);
    try { await fetch("/api/version/shutdown", { method: "POST" }); } catch {}
    setIsShuttingDown(false);
    setShutdownOpen(false);
  };

  const openShutdown = (event) => {
    shutdownReturnFocusRef.current = event?.currentTarget || null;
    setShutdownOpen(true);
  };

  const updateHref = UPDATER_CONFIG.installCmdLatest
    ? "/dashboard/profile#updates"
    : "/dashboard/profile";
  const versionTitle = `Version v${APP_CONFIG.version}${updateInfo ? ", update available" : ""}`;
  const collapseLabel = collapsed ? "Expand navigation" : "Collapse navigation";

  return (
    <>
      <aside className={cn("app-rail", collapsed && "is-collapsed")} aria-label="Dashboard navigation">
        <Link href="/dashboard" className="app-rail__brand" aria-label={`${APP_CONFIG.name} dashboard home`}>
          <Image src="/krouter9.png" alt="" width={32} height={32} className="app-rail__mark" />
          <span className="app-rail__brand-text">
            <span className="app-rail__brand-name">KRouter9</span>
            <span className="app-rail__brand-sub">Gateway</span>
          </span>
        </Link>

        <nav id={RAIL_NAV_ID} className="app-rail__nav" aria-label="Dashboard destinations">
          {ZONES.map((zoneGroup) => {
            const items = zoneGroup.items.filter(([, , , gate]) => gate !== "translator" || enableTranslator);
            if (!items.length) return null;
            const labelId = `rail-zone-${zoneGroup.id}`;
            return (
              <div key={zoneGroup.id} className="app-rail__group" role="group" aria-labelledby={labelId}>
                <p id={labelId} className="app-rail__zone-label">{zoneGroup.label}</p>
                <ul className="app-rail__list">
                  {items.map(([href, label, icon]) => {
                    const selected = isDestinationActive(pathname, href);
                    return (
                      <li key={href}>
                        <Link
                          href={href}
                          aria-current={selected ? "page" : undefined}
                          className={cn("app-rail__link", selected && "is-current")}
                          title={label}
                          {...tooltipHandlers(label)}
                        >
                          <Icon
                            name={icon}
                            size={20}
                            className={cn("app-rail__icon", selected && "is-filled")}
                            aria-hidden="true"
                          />
                          <span className="app-rail__label">{label}</span>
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

        <div className="app-rail__footer">
          {collapsed ? (
            <Link
              href={updateInfo ? updateHref : "/dashboard/profile"}
              className="app-rail__version-icon"
              aria-label={versionTitle}
              title={versionTitle}
              {...tooltipHandlers(versionTitle)}
            >
              <Icon name="package" size={18} aria-hidden="true" />
              <span
                className={cn("app-rail__version-badge", updateInfo && "app-rail__version-badge--update")}
                aria-hidden="true"
              />
            </Link>
          ) : updateInfo ? (
            <Link href={updateHref} className="app-rail__version app-rail__version--update" title={versionTitle} aria-label={versionTitle}>
              <Icon name="download" size={16} aria-hidden="true" />
              <span className="app-rail__version-text">{`v${APP_CONFIG.version}`}</span>
              <span className="app-rail__version-update">{`Update v${updateInfo.latestVersion}`}</span>
            </Link>
          ) : (
            <span className="app-rail__version" title={versionTitle}>
              <span className="app-rail__version-text">{`v${APP_CONFIG.version}`}</span>
            </span>
          )}

          <button
            type="button"
            onClick={toggleCollapsed}
            className="app-rail__collapse"
            aria-label={collapseLabel}
            aria-expanded={!collapsed}
            aria-controls={RAIL_NAV_ID}
            title={collapseLabel}
            {...tooltipHandlers(collapseLabel)}
          >
            <Icon name={collapsed ? "chevron_right" : "chevron_left"} size={18} aria-hidden="true" />
            <span className="app-rail__footer-label">{collapsed ? "Expand" : "Collapse"}</span>
          </button>

          <button
            type="button"
            onClick={openShutdown}
            className="app-rail__shutdown"
            aria-label="Shutdown KRouter9"
            title="Shutdown KRouter9"
            {...tooltipHandlers("Shutdown KRouter9")}
          >
            <Icon name="power_settings_new" size={18} aria-hidden="true" />
            <span className="app-rail__footer-label">Shutdown</span>
          </button>
        </div>
      </aside>

      {collapsed && tooltip && tooltip.pathname === pathname ? (
        <span id={tooltip.id} className="rail-tooltip" role="tooltip" style={tooltip.style}>{tooltip.label}</span>
      ) : null}

      <ConfirmModal
        isOpen={shutdownOpen}
        onClose={() => {
          setShutdownOpen(false);
          shutdownReturnFocusRef.current?.focus?.();
        }}
        onConfirm={handleShutdown}
        title="Shutdown KRouter9?"
        message="Active gateway requests will be interrupted. The server must be started again from the host."
        confirmText="Shutdown"
        cancelText="Cancel"
        variant="danger"
        loading={isShuttingDown}
      />
    </>
  );
}

export const NAV_GROUPS = ZONES;
export const isNavDestinationActive = isDestinationActive;

Sidebar.propTypes = { onCollapsedChange: PropTypes.func };
