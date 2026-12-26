"use client";

import Icon from "../Icon";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useNotificationStore } from "@/store/notificationStore";
import useSettingsStore from "@/store/settingsStore";
import { APP_CONFIG, UPDATER_CONFIG } from "@/shared/constants/config";
import Sidebar, { NAV_GROUPS, isNavDestinationActive } from "../Sidebar";
import Header, { useGatewayHealth } from "../Header";
import ServiceBanner from "../ServiceBanner";
import ToastStack from "../ToastStack";
import ThemeToggle from "../ThemeToggle";
import LanguageSwitcher from "../LanguageSwitcher";
import HeaderMenu from "../HeaderMenu";
import ChangelogModal from "../ChangelogModal";
import { ConfirmModal } from "../Modal";

// Mobile bottom dock destinations (DESIGN.md 6.2). Everything else lives in
// the More sheet; Usage is the fourth dock slot and More is the sheet trigger.
const MOBILE_DOCK = [
  { href: "/dashboard", label: "Endpoint", icon: "api" },
  { href: "/dashboard/providers", label: "Providers", icon: "dns" },
  { href: "/dashboard/combos", label: "Combos", icon: "account_tree" },
  { href: "/dashboard/usage", label: "Usage", icon: "query_stats" },
];

const SHEET_FOCUSABLE = 'a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex]:not([tabindex="-1"])';

/* Mobile bottom dock: Endpoint, Providers, Combos, Usage, More. Each item is
   a 44px minimum target with aria-current on the active route and a truncated
   label that keeps the full accessible name in title. */
function MobileDock({ pathname, moreActive, navOpen, onOpenMore, dockRef }) {
  return (
    <nav ref={dockRef} className="mobile-dock" aria-label="Primary navigation">
      {MOBILE_DOCK.map((item) => {
        const selected = isNavDestinationActive(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`mobile-dock__item${selected ? " is-current" : ""}`}
            aria-current={selected ? "page" : undefined}
            title={item.label}
          >
            <Icon name={item.icon} size={20} className={`mobile-dock__icon${selected ? " is-filled" : ""}`} aria-hidden="true" />
            <span className="mobile-dock__label">{item.label}</span>
          </Link>
        );
      })}
      <button
        type="button"
        className={`mobile-dock__item${moreActive ? " is-current" : ""}`}
        aria-current={moreActive ? "page" : undefined}
        aria-haspopup="dialog"
        aria-expanded={navOpen}
        aria-controls="mobile-navigation"
        title="More"
        onClick={(event) => onOpenMore(event.currentTarget)}
      >
        <Icon name="more_horiz" size={20} className={`mobile-dock__icon${moreActive ? " is-filled" : ""}`} aria-hidden="true" />
        <span className="mobile-dock__label">More</span>
      </button>
    </nav>
  );
}

/* More sheet: bottom-sheet dialog with the full grouped navigation plus a
   utility section (Docs, Change Log, theme, language, account, version/update,
   Shutdown). Escape and backdrop close; focus returns to the dock trigger. */
function MoreSheet({
  sheetRef,
  pathname,
  enableTranslator,
  updateInfo,
  updateHref,
  onClose,
  onOpenChangelog,
  onOpenLanguage,
  onOpenShutdown,
  onLogout,
}) {
  useEffect(() => {
    const sheet = sheetRef.current;
    if (!sheet) return undefined;
    const focusable = () => [...sheet.querySelectorAll(SHEET_FOCUSABLE)];
    focusable()[0]?.focus?.();

    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab") return;
      const items = focusable();
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [sheetRef, onClose]);

  return (
    <>
      <button
        type="button"
        className="mobile-nav__backdrop"
        aria-label="Close navigation"
        onClick={onClose}
      />
      <aside
        ref={sheetRef}
        id="mobile-navigation"
        className="mobile-nav"
        role="dialog"
        aria-modal="true"
        aria-labelledby="mobile-nav-title"
      >
        <header className="mobile-nav__header">
          <h2 id="mobile-nav-title" className="mobile-nav__title">Navigation</h2>
          <button type="button" className="mobile-nav__close" aria-label="Close navigation" onClick={onClose}>
            <Icon name="close" size={20} aria-hidden="true" />
          </button>
        </header>

        <nav className="mobile-nav__nav" aria-label="Dashboard destinations">
          {NAV_GROUPS.map((zoneGroup) => {
            const items = zoneGroup.items.filter(([, , , gate]) => gate !== "translator" || enableTranslator);
            if (!items.length) return null;
            const labelId = `mobile-zone-${zoneGroup.id}`;
            return (
              <div key={zoneGroup.id} className="mobile-nav__group" role="group" aria-labelledby={labelId}>
                <p id={labelId} className="mobile-nav__group-label">{zoneGroup.label}</p>
                <ul className="mobile-nav__list">
                  {items.map(([href, label, icon]) => {
                    const selected = isNavDestinationActive(pathname, href);
                    return (
                      <li key={href}>
                        <Link
                          href={href}
                          aria-current={selected ? "page" : undefined}
                          className={`mobile-nav__link${selected ? " is-current" : ""}`}
                          onClick={onClose}
                        >
                          <Icon name={icon} size={20} className={`mobile-nav__icon${selected ? " is-filled" : ""}`} aria-hidden="true" />
                          <span className="mobile-nav__label">{label}</span>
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

        <div className="mobile-nav__utilities" role="group" aria-label="Application utilities">
          <Link href="/docs" className="mobile-nav__utility" onClick={onClose}>
            <Icon name="menu_book" size={20} aria-hidden="true" /><span>Docs</span>
          </Link>
          <button type="button" className="mobile-nav__utility" onClick={onOpenChangelog}>
            <Icon name="history" size={20} aria-hidden="true" /><span>Change Log</span>
          </button>
          <div className="mobile-nav__utility-row">
            <ThemeToggle className="mobile-nav__icon-action" />
            <button type="button" className="mobile-nav__icon-action" aria-label="Language" title="Language" onClick={onOpenLanguage}>
              <Icon name="translate" size={20} aria-hidden="true" />
            </button>
            <HeaderMenu onLogout={onLogout} />
          </div>
          {updateInfo ? (
            <Link href={updateHref} className="mobile-nav__utility" onClick={onClose}>
              <Icon name="download" size={20} aria-hidden="true" />
              <span>Update available v{updateInfo.latestVersion}</span>
            </Link>
          ) : (
            <div className="mobile-nav__status" role="status">
              <Icon name="check_circle" size={20} aria-hidden="true" /><span>Version v{APP_CONFIG.version}</span>
            </div>
          )}
          <button type="button" className="mobile-nav__utility mobile-nav__utility--danger" onClick={onOpenShutdown}>
            <Icon name="power_settings_new" size={20} aria-hidden="true" /><span>Shutdown</span>
          </button>
        </div>
      </aside>
    </>
  );
}

export default function DashboardLayout({ children }) {
  const pathname = usePathname();
  const notifications = useNotificationStore((state) => state.notifications);
  const removeNotification = useNotificationStore((state) => state.removeNotification);
  const isPlayground = pathname === "/dashboard/basic-chat";
  const gateway = useGatewayHealth();

  const [railCollapsed, setRailCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [enableTranslator, setEnableTranslator] = useState(false);
  const [updateInfo, setUpdateInfo] = useState(null);
  const [changelogOpen, setChangelogOpen] = useState(false);
  const [languageOpen, setLanguageOpen] = useState(false);
  const [shutdownOpen, setShutdownOpen] = useState(false);
  const [isShuttingDown, setIsShuttingDown] = useState(false);

  const shellRef = useRef(null);
  const topStackRef = useRef(null);
  const dockRef = useRef(null);
  const sheetRef = useRef(null);
  const mobileTriggerRef = useRef(null);

  useEffect(() => {
    document.documentElement.classList.add("dashboard-scroll-lock");

    return () => {
      document.documentElement.classList.remove("dashboard-scroll-lock");
    };
  }, []);

  // Preload heavy usage charts in background when browser is idle
  useEffect(() => {
    const preload = () => {
      import("@/shared/components/UsageStats").catch(() => {});
      import("@/app/(dashboard)/dashboard/usage/components/UsageChart").catch(() => {});
    };
    if (typeof window !== "undefined") {
      if ("requestIdleCallback" in window) {
        const id = window.requestIdleCallback(preload, { timeout: 4000 });
        return () => window.cancelIdleCallback(id);
      }
      const timer = setTimeout(preload, 2500);
      return () => clearTimeout(timer);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    useSettingsStore.getState().fetchSettings().then((data) => {
      if (!cancelled && data) setEnableTranslator(data.enableTranslator === true);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!mobileNavOpen || updateInfo) return undefined;
    let cancelled = false;
    fetch("/api/version")
      .then((response) => response.json())
      .then((data) => {
        if (!cancelled && data?.hasUpdate) setUpdateInfo(data);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [mobileNavOpen, updateInfo]);

  // Publish measured top-stack and dock heights for scroll padding (DESIGN.md 6.3).
  useEffect(() => {
    const shell = shellRef.current;
    if (!shell || typeof window === "undefined") return undefined;

    const publish = () => {
      const topStack = topStackRef.current;
      if (topStack) {
        shell.style.setProperty("--shell-top-offset", `${Math.round(topStack.getBoundingClientRect().height)}px`);
      }
      const dock = dockRef.current;
      if (dock) {
        const rect = dock.getBoundingClientRect();
        const style = window.getComputedStyle(dock);
        const visible = style.display !== "none" && rect.height > 0;
        shell.style.setProperty("--dock-offset", `${visible ? Math.round(rect.height) : 0}px`);
      } else {
        shell.style.setProperty("--dock-offset", "0px");
      }
    };

    publish();
    let observer;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(publish);
      if (topStackRef.current) observer.observe(topStackRef.current);
      if (dockRef.current) observer.observe(dockRef.current);
    }
    window.addEventListener("resize", publish);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", publish);
    };
  }, []);

  // A route change always closes the mobile navigation sheet.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMobileNavOpen(false);
  }, [pathname]);

  const openMobileNav = useCallback((trigger) => {
    mobileTriggerRef.current = trigger || (typeof document !== "undefined" ? document.activeElement : null);
    setMobileNavOpen(true);
  }, []);

  const closeMobileNav = useCallback(() => {
    setMobileNavOpen(false);
    const trigger = mobileTriggerRef.current;
    mobileTriggerRef.current = null;
    if (trigger && typeof trigger.focus === "function") trigger.focus();
  }, []);

  // Crossing into the desktop rail closes the More sheet.
  useEffect(() => {
    if (!mobileNavOpen || typeof window === "undefined" || typeof window.matchMedia !== "function") return undefined;
    const media = window.matchMedia("(min-width: 1024px)");
    const closeOnDesktop = () => {
      if (media.matches) setMobileNavOpen(false);
    };
    if (media.addEventListener) media.addEventListener("change", closeOnDesktop);
    else media.addListener?.(closeOnDesktop);
    return () => {
      if (media.removeEventListener) media.removeEventListener("change", closeOnDesktop);
      else media.removeListener?.(closeOnDesktop);
    };
  }, [mobileNavOpen]);

  const handleLogout = async () => {
    try {
      const res = await fetch("/api/auth/logout", { method: "POST" });
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      if (res.ok) window.location.assign("/login");
    } catch (err) {
      console.error("Failed to logout:", err);
    }
  };

  const handleShutdown = async () => {
    setIsShuttingDown(true);
    try { await fetch("/api/version/shutdown", { method: "POST" }); } catch {}
    setIsShuttingDown(false);
    setShutdownOpen(false);
  };

  const openChangelogFromSheet = () => {
    setMobileNavOpen(false);
    setChangelogOpen(true);
  };

  const openLanguageFromSheet = () => {
    setMobileNavOpen(false);
    setLanguageOpen(true);
  };

  const openShutdownFromSheet = () => {
    setMobileNavOpen(false);
    setShutdownOpen(true);
  };

  const dockActive = MOBILE_DOCK.some((item) => isNavDestinationActive(pathname, item.href));
  const moreActive = Boolean(pathname) && !dockActive;
  const updateHref = UPDATER_CONFIG.installCmdLatest ? "/dashboard/profile#updates" : "/dashboard/profile";

  return (
    <div ref={shellRef} className={`route-shell${railCollapsed ? " route-shell--collapsed" : ""}`}>
      <a href="#dashboard-main" className="skip-link">Skip to main content</a>

      <Sidebar onCollapsedChange={setRailCollapsed} />

      <div className="route-shell__workspace">
        <div ref={topStackRef} className="shell-top-stack">
          <Header
            key={pathname}
            gatewayState={gateway.state}
            onOpenChangelog={() => setChangelogOpen(true)}
            onOpenNav={openMobileNav}
          />
          <ServiceBanner state={gateway.state} browserOffline={gateway.browserOffline} onRetry={gateway.retry} />
        </div>

        <main id="dashboard-main" tabIndex={0} className={isPlayground ? "instrument-field instrument-field--playground" : "instrument-field custom-scrollbar"}>
          <div className={isPlayground ? "flex h-full min-h-0 w-full flex-1 flex-col" : "mx-auto w-full max-w-[var(--layout-content-max)]"}>{children}</div>
        </main>
      </div>

      <MobileDock
        pathname={pathname}
        moreActive={moreActive}
        navOpen={mobileNavOpen}
        onOpenMore={openMobileNav}
        dockRef={dockRef}
      />

      {mobileNavOpen ? (
        <MoreSheet
          sheetRef={sheetRef}
          pathname={pathname}
          enableTranslator={enableTranslator}
          updateInfo={updateInfo}
          updateHref={updateHref}
          onClose={closeMobileNav}
          onOpenChangelog={openChangelogFromSheet}
          onOpenLanguage={openLanguageFromSheet}
          onOpenShutdown={openShutdownFromSheet}
          onLogout={handleLogout}
        />
      ) : null}

      <ToastStack notifications={notifications} onDismiss={removeNotification} />
      <ChangelogModal isOpen={changelogOpen} onClose={() => setChangelogOpen(false)} />
      <LanguageSwitcher hideTrigger isOpen={languageOpen} onClose={() => setLanguageOpen(false)} />
      <ConfirmModal
        isOpen={shutdownOpen}
        onClose={() => setShutdownOpen(false)}
        onConfirm={handleShutdown}
        title="Shutdown KRouter9?"
        message="Active gateway requests will be interrupted. The server must be started again from the host."
        confirmText="Shutdown"
        cancelText="Cancel"
        variant="danger"
        loading={isShuttingDown}
      />
    </div>
  );
}
