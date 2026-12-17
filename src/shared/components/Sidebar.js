"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import PropTypes from "prop-types";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/shared/utils/cn";
import useSettingsStore from "@/store/settingsStore";
import { APP_CONFIG, UPDATER_CONFIG } from "@/shared/constants/config";
import { ConfirmModal } from "./Modal";
import Icon from "./Icon";

const ZONES = [
  {
    id: "operate",
    label: "Operate",
    icon: "route",
    items: [
      ["/dashboard/basic-chat", "Playground", "chat"],
      ["/dashboard/endpoint", "Endpoint & Key", "api"],
      ["/dashboard/providers", "Providers", "dns"],
      ["/dashboard/combos", "Combos", "account_tree"],
      ["/dashboard/media-providers/web", "Media", "perm_media"],
    ],
  },
  {
    id: "observe",
    label: "Observe",
    icon: "query_stats",
    items: [
      ["/dashboard/usage", "Usage", "query_stats"],
      ["/dashboard/quota", "Quota Tracker", "data_usage"],
      ["/dashboard/token-saver", "Token Saver", "savings"],
      ["/dashboard/console-log", "Console Log", "terminal"],
      ["/dashboard/translator", "Translator", "translate", "translator"],
    ],
  },
  {
    id: "system",
    label: "System",
    icon: "settings",
    items: [
      ["/dashboard/proxy-pools", "Proxy Pools", "lan"],
      ["/dashboard/skills", "Skills", "extension"],
      ["/dashboard/cli-tools", "CLI Tools", "terminal"],
      ["/dashboard/profile", "Settings", "settings"],
    ],
  },
];

// Routes a destination owns beyond its own href: the media hub link stands for
// every /media-providers/* page; mitm is reached from CLI Tools and pxpipe from
// Token Saver, so those pages keep their parent zone and destination current;
// /dashboard/settings/* pages are reached from Settings (profile).
const DESTINATION_PREFIXES = {
  "/dashboard/media-providers/web": ["/dashboard/media-providers"],
  "/dashboard/cli-tools": ["/dashboard/cli-tools", "/dashboard/mitm"],
  "/dashboard/token-saver": ["/dashboard/token-saver", "/dashboard/pxpipe"],
  // Settings sub-pages (e.g. /dashboard/settings/pricing) belong to Settings.
  "/dashboard/profile": ["/dashboard/profile", "/dashboard/settings"],
};

function isDestinationActive(pathname, href) {
  if (!pathname) return false;
  if (href === "/dashboard/endpoint" && pathname === "/dashboard") return true;
  const prefixes = DESTINATION_PREFIXES[href] || [href];
  return prefixes.some((prefix) => pathname.startsWith(prefix));
}

export default function Sidebar() {
  const pathname = usePathname();
  const activeZone = useMemo(() => ZONES.find((zone) => zone.items.some(([href]) => isDestinationActive(pathname, href)))?.id || "operate", [pathname]);
  const [openZone, setOpenZone] = useState(null);
  const [enableTranslator, setEnableTranslator] = useState(false);
  const [updateInfo, setUpdateInfo] = useState(null);
  const [shutdownOpen, setShutdownOpen] = useState(false);
  const [isShuttingDown, setIsShuttingDown] = useState(false);
  const trayRef = useRef(null);
  const zoneRefs = useRef([]);
  const returnFocusRef = useRef(null);

  useEffect(() => {
    useSettingsStore.getState().fetchSettings().then((data) => {
      if (data) setEnableTranslator(data.enableTranslator === true);
    }).catch(() => {});
    // Lazy check for new npm version in background after initial render
    const timer = setTimeout(() => {
      fetch("/api/version").then((response) => response.json()).then((data) => { if (data.hasUpdate) setUpdateInfo(data); }).catch(() => {});
    }, 2500);
    return () => clearTimeout(timer);
  }, []);

  // Route changes always restore the full instrument field.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setOpenZone(null), [pathname]);

  // The mobile sheet only belongs to the narrow shell. Crossing to the desktop
  // rail closes it so desktop never keeps a modal trap or backdrop around.
  useEffect(() => {
    if (!openZone || typeof window === "undefined" || typeof window.matchMedia !== "function") return undefined;
    const media = window.matchMedia("(min-width: 1024px)");
    const closeOnDesktop = () => {
      if (media.matches) setOpenZone(null);
    };
    if (media.addEventListener) media.addEventListener("change", closeOnDesktop);
    else media.addListener?.(closeOnDesktop);
    return () => {
      if (media.removeEventListener) media.removeEventListener("change", closeOnDesktop);
      else media.removeListener?.(closeOnDesktop);
    };
  }, [openZone]);

  useEffect(() => {
    if (!openZone || !trayRef.current) return undefined;
    const tray = trayRef.current;
    const focusable = () => [...tray.querySelectorAll('a[href],button:not(:disabled),input:not(:disabled)')];
    focusable()[0]?.focus();
    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpenZone(null);
        returnFocusRef.current?.focus();
        return;
      }
      if (event.key !== "Tab") return;
      const items = focusable();
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [openZone]);

  const selectZone = (zoneId, trigger) => {
    returnFocusRef.current = trigger;
    setOpenZone((current) => current === zoneId ? null : zoneId);
  };

  const onZoneKeyDown = (event, index) => {
    if (!["ArrowDown", "ArrowUp", "ArrowRight", "ArrowLeft", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    let next = index;
    if (event.key === "Home") next = 0;
    else if (event.key === "End") next = ZONES.length - 1;
    else if (event.key === "ArrowDown" || event.key === "ArrowRight") next = (index + 1) % ZONES.length;
    else next = (index - 1 + ZONES.length) % ZONES.length;
    zoneRefs.current[next]?.focus();
  };

  const handleShutdown = async () => {
    setIsShuttingDown(true);
    try { await fetch("/api/version/shutdown", { method: "POST" }); } catch {}
    setIsShuttingDown(false);
    setShutdownOpen(false);
  };

  const openShutdownFromSheet = () => {
    returnFocusRef.current?.focus?.();
    setOpenZone(null);
    setShutdownOpen(true);
  };

  const zone = ZONES.find((candidate) => candidate.id === openZone);

  return (
    <>
      <aside className="command-spine" aria-label="Dashboard navigation">
        <Link href="/dashboard" className="command-spine__brand" aria-label={`${APP_CONFIG.name} dashboard home`}>
          <Image src="/krouter9.png" alt="" width={32} height={32} className="size-8 rounded-[var(--radius-control)] object-contain" />
          <span className="command-spine__brand-name">KRouter9</span>
        </Link>
        <nav className="command-rail" aria-label="Dashboard destinations">
          {ZONES.map((zoneGroup) => {
            const items = zoneGroup.items.filter(([, , , gate]) => gate !== "translator" || enableTranslator);
            return (
              <div key={zoneGroup.id} className="command-rail__group" role="group" aria-labelledby={`rail-zone-${zoneGroup.id}`}>
                <p id={`rail-zone-${zoneGroup.id}`} className="command-rail__zone-label">{zoneGroup.label}</p>
                <ul className="command-rail__list">
                  {items.map(([href, label, icon]) => {
                    const selected = isDestinationActive(pathname, href);
                    return (
                      <li key={href}>
                        <Link href={href} aria-current={selected ? "page" : undefined} className={cn("command-rail__link", selected && "is-current")}>
                          <Icon name={icon} aria-hidden="true" />
                          <span className="command-rail__label">{label}</span>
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
        <div className="command-spine__utility">
          {updateInfo ? (
            <a href={UPDATER_CONFIG.installCmdLatest ? "/dashboard/profile#updates" : "/dashboard/profile"} className="command-utility" aria-label={`Update available, version ${updateInfo.latestVersion}`}>
              <Icon name="download" aria-hidden="true" /><span>Update<br /><b>v{updateInfo.latestVersion}</b></span>
            </a>
          ) : <span className="command-ready" title={`KRouter9 v${APP_CONFIG.version}`}>v{APP_CONFIG.version}</span>}
          <button type="button" onClick={() => setShutdownOpen(true)} className="command-utility command-utility--danger" aria-label="Shutdown KRouter9">
            <Icon name="power_settings_new" aria-hidden="true" /><span>Shutdown</span>
          </button>
        </div>
        <nav className="command-spine__zones" aria-label="Dashboard zones">
          {ZONES.map((item, index) => {
            const expanded = item.id === openZone;
            const current = item.id === activeZone;
            return (
              <button
                key={item.id}
                ref={(node) => { zoneRefs.current[index] = node; }}
                type="button"
                className={cn("command-zone", current && "is-current")}
                aria-current={current ? "page" : undefined}
                aria-expanded={expanded}
                aria-controls="route-task-tray"
                tabIndex={current ? 0 : -1}
                onClick={(event) => selectZone(item.id, event.currentTarget)}
                onKeyDown={(event) => onZoneKeyDown(event, index)}
              >
                <Icon name={item.icon} aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </aside>

      {zone ? (
        <>
          <button type="button" className="task-tray-backdrop" onClick={() => { setOpenZone(null); returnFocusRef.current?.focus(); }} aria-label="Close task tray" />
          <aside ref={trayRef} id="route-task-tray" className="task-tray" aria-label={`${zone.label} tasks`} aria-modal="true" role="dialog">
            <header className="task-tray__header">
              <div className="flex min-w-0 items-center gap-3">
                <Image src="/krouter9.png" alt="" width={32} height={32} className="task-tray__mobile-mark size-8 rounded-[var(--radius-control)] object-contain" />
                <div><p className="text-xs text-[var(--color-text-muted)]">{APP_CONFIG.name}</p><h2 className="text-xl font-semibold">{zone.label}</h2></div>
              </div>
              <button type="button" onClick={() => { setOpenZone(null); returnFocusRef.current?.focus(); }} className="task-tray__close"><Icon name="close" aria-hidden="true" /><span>Close</span></button>
            </header>
            <nav className="task-tray__nav" aria-label={`${zone.label} destinations`}>
              {zone.items.map(([href, label, icon, gate]) => {
                if (gate === "translator" && !enableTranslator) return null;
                const selected = isDestinationActive(pathname, href);
                return (
                  <Link key={href} href={href} aria-current={selected ? "page" : undefined} className={cn("task-destination", selected && "is-current")}>
                    <Icon name={icon} aria-hidden="true" /><span>{label}</span>{selected ? <span className="ml-auto text-xs">Current</span> : <Icon name="chevron_right" className="ml-auto" aria-hidden="true" />}
                  </Link>
                );
              })}
            </nav>
            {zone.id === "system" ? (
              <div className="task-tray__mobile-links" role="group" aria-label="Application utilities">
                <Link href="/docs" className="task-destination"><Icon name="menu_book" aria-hidden="true" /><span>Docs</span></Link>
                <Link href="/dashboard/profile#changelog" className="task-destination"><Icon name="history" aria-hidden="true" /><span>Change Log</span></Link>
                {updateInfo ? (
                  <a href={UPDATER_CONFIG.installCmdLatest ? "/dashboard/profile#updates" : "/dashboard/profile"} className="task-destination" aria-label={`Update available, version ${updateInfo.latestVersion}`}>
                    <Icon name="download" aria-hidden="true" /><span>Update available <b>v{updateInfo.latestVersion}</b></span>
                  </a>
                ) : (
                  <div className="task-destination task-destination--status" role="status">
                    <Icon name="check_circle" aria-hidden="true" /><span>Version v{APP_CONFIG.version}</span>
                  </div>
                )}
                <button type="button" className="task-destination task-destination--danger" aria-label="Shutdown KRouter9" onClick={openShutdownFromSheet}>
                  <Icon name="power_settings_new" aria-hidden="true" /><span>Shutdown</span>
                </button>
              </div>
            ) : null}
          </aside>
        </>
      ) : null}

      <ConfirmModal isOpen={shutdownOpen} onClose={() => setShutdownOpen(false)} onConfirm={handleShutdown} title="Shutdown KRouter9?" message="Active gateway requests will be interrupted. The server must be started again from the host." confirmText="Shutdown" cancelText="Cancel" variant="danger" loading={isShuttingDown} />
    </>
  );
}

Sidebar.propTypes = { onClose: PropTypes.func };
