"use client";

import Icon from "./Icon";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import HeaderMenu from "@/shared/components/HeaderMenu";
import HeaderLanguage from "@/shared/components/HeaderLanguage";
import ThemeToggle from "@/shared/components/ThemeToggle";
import ChangelogModal from "@/shared/components/ChangelogModal";
import GatewayStatusPill from "./GatewayStatusPill";
import { APP_CONFIG, OAUTH_PROVIDERS, APIKEY_PROVIDERS } from "@/shared/constants/config";
import { MEDIA_PROVIDER_KINDS, AI_PROVIDERS } from "@/shared/constants/providers";
import { getProviderIconSrc } from "@/shared/utils/providerIcon";
import { translate } from "@/i18n/runtime";

// Gateway health polling contract (DESIGN.md 6.1): poll /api/health every 15s
// while the tab is visible, guard stale responses by sequence, and treat a
// previous success older than 30s (or a resumed tab after missed polls) as stale.
export const GATEWAY_POLL_MS = 15000;
export const GATEWAY_TIMEOUT_MS = 4000;
export const GATEWAY_STALE_MS = 30000;

const MEDIA_HUB_HREF = "/dashboard/media-providers/web";
const MEDIA_COMBO_TITLE = "Media combo";
// The media hub route segment "web" has no MEDIA_PROVIDER_KINDS entry; give it
// a display label instead of the raw segment.
const MEDIA_HUB_LABEL = "Web";
const mediaKindLabel = (kindId, kindConfig) => kindConfig?.label || (kindId === "web" ? MEDIA_HUB_LABEL : kindId);

const STATIC_PAGE_INFO = [
  { match: (pathname) => pathname.includes("/providers") && !pathname.includes("/media-providers"), info: { title: "Providers", description: "Manage your AI provider connections", icon: "dns", breadcrumbs: [] } },
  { match: (pathname) => pathname.includes("/combos"), info: { title: "Combos", description: "Model combos with fallback", icon: "layers", breadcrumbs: [] } },
  { match: (pathname) => pathname.includes("/usage"), info: { title: "Usage & Analytics", description: "Monitor your API usage, token consumption, and request logs", icon: "bar_chart", breadcrumbs: [] } },
  { match: (pathname) => pathname.includes("/auth-files"), info: { title: "Auth Files", description: "Map provider credentials stored in the local database", icon: "vpn_key", breadcrumbs: [] } },
  { match: (pathname) => pathname.includes("/quota"), info: { title: "Quota Tracker", description: "Track and manage your API quota limits", icon: "data_usage", breadcrumbs: [] } },
  { match: (pathname) => pathname.includes("/mitm"), info: { title: "MITM Proxy", description: "Intercept CLI tool traffic and route through KRouter9", icon: "security", breadcrumbs: [] } },
  { match: (pathname) => pathname.includes("/pxpipe"), info: { title: "PXPIPE", description: "Image compression module status, savings and history", icon: "image", breadcrumbs: [] } },
  { match: (pathname) => pathname.includes("/token-saver"), info: { title: "Token Saver", description: "Compress prompts and outputs to save tokens", icon: "savings", breadcrumbs: [] } },
  { match: (pathname) => pathname.includes("/cli-tools"), info: { title: "CLI Tools", description: "Configure CLI tools", icon: "terminal", breadcrumbs: [] } },
  { match: (pathname) => pathname.includes("/proxy-pools"), info: { title: "Proxy Pools", description: "Manage your proxy pool configurations", icon: "lan", breadcrumbs: [] } },
  { match: (pathname) => pathname.includes("/skills"), info: { title: "Agent Skills", description: "Copy a link and paste to your AI to use KRouter9. No install needed", icon: "extension", breadcrumbs: [] } },
  { match: (pathname) => pathname.includes("/endpoint"), info: { title: "Endpoint", description: "API endpoint configuration", icon: "api", breadcrumbs: [] } },
  { match: (pathname) => pathname.includes("/profile"), info: { title: "Settings", description: "Manage your preferences", icon: "settings", breadcrumbs: [] } },
  { match: (pathname) => pathname.includes("/translator"), info: { title: "Translator", description: "Debug translation flow between formats", icon: "translate", breadcrumbs: [] } },
  { match: (pathname) => pathname.includes("/console-log"), info: { title: "Console Log", description: "Live server console output", icon: "monitor", breadcrumbs: [] } },
];

const getPageInfo = (pathname) => {
  if (!pathname) return { title: "", description: "", breadcrumbs: [] };

  // Media combo detail: /dashboard/media-providers/combo/[id]. Handled before the
  // generic [kind]/[id] match: "combo" has no index route, and the id is a UUID
  // that must never be shown. The header swaps in the combo name once loaded.
  const mediaComboMatch = pathname.match(/\/media-providers\/combo\/([^/]+)$/);
  if (mediaComboMatch) {
    return {
      title: MEDIA_COMBO_TITLE,
      description: "",
      comboId: decodeURIComponent(mediaComboMatch[1]),
      breadcrumbs: [
        { label: "Media", href: MEDIA_HUB_HREF },
        { label: MEDIA_COMBO_TITLE, current: true },
      ],
    };
  }

  // Media provider detail: /dashboard/media-providers/[kind]/[id]
  const mediaDetailMatch = pathname.match(/\/media-providers\/([^/]+)\/([^/]+)$/);
  if (mediaDetailMatch) {
    const kindId = mediaDetailMatch[1];
    const providerId = mediaDetailMatch[2];
    const kindConfig = MEDIA_PROVIDER_KINDS.find((k) => k.id === kindId);
    const provider = AI_PROVIDERS[providerId];
    return {
      title: provider?.name || providerId,
      description: "",
      breadcrumbs: [
        { label: "Media", href: MEDIA_HUB_HREF },
        { label: kindConfig?.label || kindId, href: `/dashboard/media-providers/${kindId}` },
        { label: provider?.name || providerId, image: getProviderIconSrc(providerId) },
      ],
    };
  }

  // Media provider kind: /dashboard/media-providers/[kind]
  const mediaKindMatch = pathname.match(/\/media-providers\/([^/]+)$/);
  if (mediaKindMatch) {
    const kindId = mediaKindMatch[1];
    const kindConfig = MEDIA_PROVIDER_KINDS.find((k) => k.id === kindId);
    const label = mediaKindLabel(kindId, kindConfig);
    return {
      title: label,
      description: `Manage your ${label} providers`,
      icon: kindConfig?.icon || "perm_media",
      breadcrumbs: [],
    };
  }

  // Provider detail page: /dashboard/providers/[id]
  const providerMatch = pathname.match(/\/providers\/([^/]+)$/);
  if (providerMatch) {
    const providerId = providerMatch[1];
    const providerInfo = OAUTH_PROVIDERS[providerId] || APIKEY_PROVIDERS[providerId];
    if (providerInfo) {
      return {
        title: providerInfo.name,
        description: "",
        breadcrumbs: [
          { label: "Providers", href: "/dashboard/providers" },
          { label: providerInfo.name, image: getProviderIconSrc(providerInfo.id) },
        ],
      };
    }
  }

  if (pathname === "/dashboard") return { title: "Endpoint", description: "API endpoint configuration", icon: "api", breadcrumbs: [] };

  const staticMatch = STATIC_PAGE_INFO.find((entry) => entry.match(pathname));
  if (staticMatch) return staticMatch.info;

  return { title: "", description: "", breadcrumbs: [] };
};

// Polls /api/health for the gateway pill and service banner (DESIGN.md 6.1/6.3).
// States: checking, healthy, stale, degraded, unreachable.
export function useGatewayHealth(enabled = true) {
  const [state, setState] = useState("checking");
  const [browserOffline, setBrowserOffline] = useState(false);
  const checkRef = useRef({ seq: 0, mounted: true, lastSuccessAt: 0, controller: null });

  const checkGateway = useCallback(async ({ trigger = "manual" } = {}) => {
    if (!enabled) return;
    const check = checkRef.current;
    const seq = ++check.seq;
    let timer;
    let controller;
    let nextState = "unreachable";
    let successAt = 0;
    try {
      check.controller?.abort?.();
      controller = new AbortController();
      check.controller = controller;
      timer = setTimeout(() => controller.abort(), GATEWAY_TIMEOUT_MS);
      const response = await fetch("/api/health", {
        cache: "no-store",
        signal: controller.signal,
      });
      if (response.ok) {
        nextState = "healthy";
        successAt = Date.now();
      } else {
        nextState = "degraded";
      }
    } catch {
      if (trigger === "interval" && check.lastSuccessAt) {
        nextState = "stale";
      } else if (check.lastSuccessAt && Date.now() - check.lastSuccessAt > GATEWAY_STALE_MS) {
        nextState = "stale";
      } else {
        nextState = "unreachable";
      }
    } finally {
      if (timer) clearTimeout(timer);
      if (check.controller === controller) check.controller = null;
    }
    if (!check.mounted || seq !== check.seq) return;
    if (nextState === "healthy") check.lastSuccessAt = successAt;
    setState(nextState);
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return undefined;
    const check = checkRef.current;
    check.mounted = true;
    check.seq += 1;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setBrowserOffline(typeof navigator !== "undefined" && navigator.onLine === false);
    checkGateway({ trigger: "initial" });

    const poll = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      checkGateway({ trigger: "interval" });
    }, GATEWAY_POLL_MS);

    const staleTick = setInterval(() => {
      if (!check.mounted) return;
      if (check.lastSuccessAt && Date.now() - check.lastSuccessAt > GATEWAY_STALE_MS) {
        setState((current) => (current === "healthy" ? "stale" : current));
      }
    }, 5000);

    const handleVisibility = () => {
      if (typeof document === "undefined" || document.visibilityState !== "visible") return;
      if (check.lastSuccessAt && Date.now() - check.lastSuccessAt > GATEWAY_STALE_MS) {
        setState((current) => (current === "healthy" ? "stale" : current));
      }
      checkGateway({ trigger: "resume" });
    };
    const handleOnline = () => {
      setBrowserOffline(false);
      checkGateway({ trigger: "resume" });
    };
    const handleOffline = () => {
      setBrowserOffline(true);
    };

    if (typeof document !== "undefined") document.addEventListener("visibilitychange", handleVisibility);
    if (typeof window !== "undefined") {
      window.addEventListener("online", handleOnline);
      window.addEventListener("offline", handleOffline);
    }

    return () => {
      check.mounted = false;
      check.seq += 1;
      check.controller?.abort?.();
      check.controller = null;
      clearInterval(poll);
      clearInterval(staleTick);
      if (typeof document !== "undefined") document.removeEventListener("visibilitychange", handleVisibility);
      if (typeof window !== "undefined") {
        window.removeEventListener("online", handleOnline);
        window.removeEventListener("offline", handleOffline);
      }
    };
  }, [enabled, checkGateway]);

  const retry = useCallback(() => {
    if (typeof navigator !== "undefined") setBrowserOffline(navigator.onLine === false);
    checkGateway({ trigger: "manual" });
  }, [checkGateway]);

  return { state, browserOffline, retry, checkGateway };
}

function Breadcrumb({ breadcrumbs }) {
  return (
    <nav aria-label="Breadcrumb" className="topbar__breadcrumb">
      {breadcrumbs.map((crumb, index) => {
        const label = crumb.raw ? crumb.label : translate(crumb.label);
        const isLast = index === breadcrumbs.length - 1;
        return (
          <div
            key={`${crumb.href || "current"}-${index}`}
            className={`topbar__crumb min-w-0 ${isLast ? "topbar__crumb--current" : "topbar__crumb--ancestor"}`}
          >
            {index > 0 ? <span aria-hidden="true" className="topbar__crumb-sep">/</span> : null}
            {crumb.href ? (
              <Link href={crumb.href} className="topbar__crumb-link inline-flex min-h-11 min-w-11 items-center justify-center whitespace-nowrap">{label}</Link>
            ) : (
              <span
                className="topbar__crumb-current min-w-0 truncate"
                title={label}
                aria-current={isLast ? "page" : undefined}
              >
                {label}
              </span>
            )}
          </div>
        );
      })}
    </nav>
  );
}

// Top bar (DESIGN.md 6.1): three grid zones - truncated page context on the
// inline start, the non-interactive gateway pill truly centered, and the
// action cluster (Docs, Change Log, Theme, Language, Account) on the inline end.
export default function Header({ gatewayState: controlledGatewayState, onOpenChangelog, onOpenNav }) {
  const pathname = usePathname();
  const [displayName, setDisplayName] = useState("");
  const [loginMethod, setLoginMethod] = useState("");
  const health = useGatewayHealth(controlledGatewayState == null);
  const gatewayState = controlledGatewayState ?? health.state;
  const [changelogOpen, setChangelogOpen] = useState(false);

  const pageInfo = useMemo(() => getPageInfo(pathname), [pathname]);
  const { title, description, comboId } = pageInfo;
  const [comboLabel, setComboLabel] = useState({ id: "", name: "" });

  // Media combo pages: resolve the display name from the existing combo API.
  useEffect(() => {
    if (!comboId) return undefined;
    let cancelled = false;
    fetch(`/api/combos/${encodeURIComponent(comboId)}`, { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((combo) => {
        if (!cancelled && typeof combo?.name === "string" && combo.name.trim()) setComboLabel({ id: comboId, name: combo.name.trim() });
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [comboId]);

  const comboName = comboId && comboLabel.id === comboId ? comboLabel.name : "";
  const breadcrumbs = comboName
    ? pageInfo.breadcrumbs.map((crumb) => (crumb.current ? { ...crumb, label: comboName, raw: true } : crumb))
    : pageInfo.breadcrumbs;

  useEffect(() => {
    let cancelled = false;

    async function loadAuthStatus() {
      try {
        const res = await fetch("/api/auth/status", { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled) {
          setDisplayName(data?.displayName || data?.samlName || data?.samlEmail || data?.oidcName || data?.oidcEmail || "");
          setLoginMethod(data?.loginMethod || "");
        }
      } catch {
        if (!cancelled) {
          setDisplayName("");
          setLoginMethod("");
        }
      }
    }

    loadAuthStatus();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleLogout = async () => {
    try {
      const res = await fetch("/api/auth/logout", { method: "POST" });
      if (res.ok) {
        window.location.assign("/login");
      }
    } catch (err) {
      console.error("Failed to logout:", err);
    }
  };

  const openChangelog = () => {
    if (onOpenChangelog) onOpenChangelog();
    else setChangelogOpen(true);
  };

  const identityLabel = displayName
    ? `${displayName}${loginMethod ? ` (${loginMethod})` : ""}`
    : "";

  return (
    <>
      <header className="topbar" aria-label="Route context">
        <div className="topbar__zone topbar__zone--start">
          <button
            type="button"
            className="topbar__menu"
            aria-label="Open navigation"
            title="Open navigation"
            onClick={(event) => onOpenNav?.(event.currentTarget)}
          >
            <Icon name="menu" size={20} aria-hidden="true" />
          </button>
          <div className="topbar__context">
            {breadcrumbs.length > 0 ? (
              <Breadcrumb breadcrumbs={breadcrumbs} />
            ) : title ? <span className="topbar__title" title={translate(title)}>{translate(title)}</span> : null}
            {description ? <span className="sr-only">{translate(description)}</span> : null}
            {identityLabel ? <span className="sr-only" data-auth-identity={identityLabel}>{identityLabel}</span> : null}
          </div>
        </div>

        <div className="topbar__center">
          <GatewayStatusPill state={gatewayState} version={APP_CONFIG.version} />
        </div>

        <div className="topbar__zone topbar__zone--end">
          <div className="topbar__actions" role="group" aria-label="Application actions">
            <Link href="/docs" className="topbar__action" aria-label="Docs" title="Docs">
              <Icon name="menu_book" size={18} aria-hidden="true" />
              <span className="topbar__action-label">Docs</span>
            </Link>
            <button type="button" onClick={openChangelog} className="topbar__action" aria-label="Change Log" title="Change Log">
              <Icon name="history" size={18} aria-hidden="true" />
              <span className="topbar__action-label">Change Log</span>
            </button>
            <ThemeToggle className="topbar__icon-action" />
            <HeaderLanguage />
            <HeaderMenu onLogout={handleLogout} />
          </div>
          <span className="topbar__spacer" aria-hidden="true" />
        </div>
      </header>
      {onOpenChangelog ? null : (
        <ChangelogModal isOpen={changelogOpen} onClose={() => setChangelogOpen(false)} />
      )}
    </>
  );
}
