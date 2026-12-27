"use client";

import { useEffect, useRef, useState } from "react";
import Sidebar from "@/shared/components/Sidebar";
import Header, { useGatewayHealth } from "@/shared/components/Header";
import MobileDock from "@/shared/components/MobileDock";
import MoreSheet from "@/shared/components/MoreSheet";
import ServiceBanner from "@/shared/components/ServiceBanner";
import ToastStack from "@/shared/components/ToastStack";
import Icon from "@/shared/components/Icon";
import { usePathname } from "next/navigation";

/** Dashboard shell. See DESIGN.md 6. Publishes --shell-top-offset/--dock-offset. */
export default function DashboardLayout({ children }) {
  const [moreOpen, setMoreOpen] = useState(false);
  const { state: gatewayState, version: gatewayVersion, retry } = useGatewayHealth();
  const pathname = usePathname();
  const headerRef = useRef(null);
  const bannerRef = useRef(null);

  useEffect(() => {
    // Route-change close: resets a UI toggle, not a reactive data cascade.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMoreOpen(false);
  }, [pathname]);

  useEffect(() => {
    document.documentElement.classList.add("dashboard-scroll-lock-root");
    return () => document.documentElement.classList.remove("dashboard-scroll-lock-root");
  }, []);

  useEffect(() => {
    const updateOffsets = () => {
      const topHeight = (headerRef.current?.offsetHeight || 0) + (bannerRef.current?.offsetHeight || 0);
      const isMobile = window.innerWidth < 1024;
      document.documentElement.style.setProperty("--shell-top-offset", `${topHeight}px`);
      document.documentElement.style.setProperty("--dock-offset", isMobile ? "56px" : "0px");
    };
    updateOffsets();
    const observer = new ResizeObserver(updateOffsets);
    if (headerRef.current) observer.observe(headerRef.current);
    if (bannerRef.current) observer.observe(bannerRef.current);
    window.addEventListener("resize", updateOffsets);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", updateOffsets);
    };
  }, [gatewayState]);

  return (
    // Hard height (not min-height): the shell occupies exactly the viewport
    // so the nested overflow-y-auto <main> below actually bounds and scrolls
    // instead of growing the whole document (which breaks the mobile
    // pinned-composer-above-dock positioning in Playground). DESIGN.md 6.
    <div className="flex h-dvh overflow-hidden">
      <Sidebar />
      <div className="flex h-dvh min-w-0 flex-1 flex-col overflow-hidden">
        <div ref={headerRef} className="sticky top-0 z-[var(--z-sticky)]">
          <Header
            gatewayState={gatewayState}
            gatewayVersion={gatewayVersion}
            menuButton={
              <button
                type="button"
                onClick={() => setMoreOpen(true)}
                aria-label="Open navigation menu"
                className="hit-target grid size-11 shrink-0 place-items-center rounded-[var(--radius-control)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] lg:hidden"
              >
                <Icon name="menu" size={22} />
              </button>
            }
          />
          <div ref={bannerRef}>
            <ServiceBanner gatewayState={gatewayState} onRetry={retry} />
          </div>
        </div>

        {/* Unpadded scroll container: each route owns its own page padding via
            `DashboardPage` (most routes) or its own full-bleed layout
            (Playground's split-pane). Keeps "every route renders its own page
            header inside the content surface" literal per DESIGN.md 6.3. */}
        <main
          id="dashboard-main"
          tabIndex={-1}
          className="flex min-h-0 flex-1 flex-col overflow-y-auto pb-14 lg:pb-0"
          style={{ scrollPaddingTop: "calc(var(--shell-top-offset) + 12px)", scrollPaddingBottom: "calc(var(--dock-offset) + 12px)" }}
        >
          {children}
        </main>
      </div>

      <MobileDock onMore={() => setMoreOpen(true)} moreOpen={moreOpen} />
      <MoreSheet open={moreOpen} onClose={() => setMoreOpen(false)} />
      <ToastStack />
    </div>
  );
}

/** Skip link target, rendered once in the root layout ahead of the shell. */
export function SkipLink() {
  return (
    <a
      href="#dashboard-main"
      className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[var(--z-toast)] focus:rounded-[var(--radius-control)] focus:bg-[var(--surface-raised)] focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-[var(--text)] focus:shadow-[var(--shadow-modal)]"
    >
      Skip to main content
    </a>
  );
}
