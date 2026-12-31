"use client";

import Icon from "@/shared/components/Icon";
import { useState, useEffect, useMemo } from "react";
import PropTypes from "prop-types";
import {
  CardSkeleton,
  Button,
  Toggle,
  ConfirmModal,
} from "@/shared/components";
import ProviderIcon from "@/shared/components/ProviderIcon";
import { getProviderIconSrc } from "@/shared/utils/providerIcon";
import { OAUTH_PROVIDERS, APIKEY_PROVIDERS } from "@/shared/constants/config";
import {
  FREE_PROVIDERS,
  FREE_TIER_PROVIDERS,
  OPENAI_COMPATIBLE_PREFIX,
  ANTHROPIC_COMPATIBLE_PREFIX,
} from "@/shared/constants/providers";
import Link from "next/link";
import { getErrorCode, getRelativeTime } from "@/shared/utils";
import { useNotificationStore } from "@/store/notificationStore";
import { useHeaderSearchStore } from "@/store/headerSearchStore";
import ModelAvailabilityBadge from "./components/ModelAvailabilityBadge";
import AddCompatibleModal from "./components/AddCompatibleModal";
import { buildCustomProviderDisplaySlugs, buildCustomProviderRouteSlugs, matchesStatusFilter } from "./utils";
import { normalizeErrorClass, errorClassLabel } from "@/shared/utils/errorClass";

function getConnectionErrorTag(connection) {
  if (!connection) return null;

  const explicitType = connection.lastErrorType;
  if (explicitType === "runtime_error") return "RUNTIME";
  if (
    explicitType === "upstream_auth_error" ||
    explicitType === "auth_missing" ||
    explicitType === "token_refresh_failed" ||
    explicitType === "token_expired"
  )
    return "AUTH";
  if (explicitType === "upstream_rate_limited") return "429";
  if (explicitType === "upstream_unavailable") return "5XX";
  if (explicitType === "network_error") return "NET";

  const numericCode = Number(connection.errorCode);
  if (Number.isFinite(numericCode) && numericCode >= 400)
    return String(numericCode);

  const fromMessage = getErrorCode(connection.lastError);
  if (fromMessage === "401" || fromMessage === "403") return "AUTH";
  if (fromMessage && fromMessage !== "ERR") return fromMessage;

  const msg = (connection.lastError || "").toLowerCase();
  if (
    msg.includes("runtime") ||
    msg.includes("not runnable") ||
    msg.includes("not installed")
  )
    return "RUNTIME";
  if (
    msg.includes("invalid api key") ||
    msg.includes("token invalid") ||
    msg.includes("revoked") ||
    msg.includes("unauthorized")
  )
    return "AUTH";

  return "ERR";
}

const APIKEY_INITIAL_VISIBLE = 20;

export default function ProvidersPage() {
  const [connections, setConnections] = useState([]);
  const [providerNodes, setProviderNodes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showAllApikey, setShowAllApikey] = useState(false);
  const [showAddCompatibleModal, setShowAddCompatibleModal] = useState(false);
  const [showAddAnthropicCompatibleModal, setShowAddAnthropicCompatibleModal] =
    useState(false);
  const [testingMode, setTestingMode] = useState(null);
  const [testResults, setTestResults] = useState(null);
  const [statusFilter, setStatusFilter] = useState("all");
  // U1c: group providers by normalized error class.
  const [errorClassFilter, setErrorClassFilter] = useState("all");
  // U9: bulk disable asks for confirmation before flipping N connections.
  const [pendingToggle, setPendingToggle] = useState(null);
  const [fetchError, setFetchError] = useState("");
  const [toggleError, setToggleError] = useState("");
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [pinnedOpen, setPinnedOpen] = useState(null);
  const notify = useNotificationStore();
  // Page-level search reads the store query without registering top-bar
  // visibility; the shell no longer owns a global search field.
  const searchQuery = useHeaderSearchStore((s) => s.query) || "";
  const setSearchQuery = useHeaderSearchStore((s) => s.setQuery);

  useEffect(() => {
    if (!addMenuOpen) return undefined;
    if (typeof document === "undefined") return undefined;
    const handleKeyDown = (event) => {
      if (event.key !== "Escape") return;
      setAddMenuOpen(false);
      document.getElementById("add-endpoint-trigger")?.focus();
    };
    const handlePointerDown = (event) => {
      const menu = document.getElementById("add-endpoint-menu");
      const trigger = document.getElementById("add-endpoint-trigger");
      if (menu && event.target && menu.contains(event.target)) return;
      if (trigger && event.target && trigger.contains(event.target)) return;
      setAddMenuOpen(false);
    };
    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("pointerdown", handlePointerDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [addMenuOpen]);

  const handleAddMenuKeyDown = (event) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const items = Array.from(event.currentTarget.querySelectorAll('[role="menuitem"]'));
    if (items.length === 0) return;
    event.preventDefault();
    const currentIndex = items.indexOf(document.activeElement);
    const step = event.key === "ArrowDown" ? 1 : -1;
    const nextIndex = currentIndex < 0
      ? (event.key === "ArrowDown" ? 0 : items.length - 1)
      : (currentIndex + step + items.length) % items.length;
    items[nextIndex].focus();
  };

  const clearSearch = () => {
    if (typeof setSearchQuery === "function") setSearchQuery("");
  };

  const clearFilters = () => {
    setStatusFilter("all");
    setErrorClassFilter("all");
    if (typeof setSearchQuery === "function") setSearchQuery("");
  };

  const matchSearch = (name) => {
    if (!searchQuery.trim()) return true;
    if (!name) return false;
    return name.toLowerCase().includes(searchQuery.trim().toLowerCase());
  };

  const sortByPriority = (entries, authType) =>
    [...entries].sort(([ka, a], [kb, b]) => {
      const pa = a.priority ?? 999;
      const pb = b.priority ?? 999;
      if (pa !== pb) return pa - pb;
      const sa = getProviderStats(ka, authType);
      const sb = getProviderStats(kb, authType);
      const ca = sa.connected > 0 ? 1 : 0;
      const cb = sb.connected > 0 ? 1 : 0;
      if (ca !== cb) return cb - ca;
      return (a.name || "").localeCompare(b.name || "");
    });

  const sortItemsByPriority = (items, authType) =>
    [...items].sort((a, b) => {
      const pa = a.priority ?? 999;
      const pb = b.priority ?? 999;
      if (pa !== pb) return pa - pb;
      const sa = getProviderStats(a.id, authType);
      const sb = getProviderStats(b.id, authType);
      const ca = sa.connected > 0 ? 1 : 0;
      const cb = sb.connected > 0 ? 1 : 0;
      if (ca !== cb) return cb - ca;
      return (a.name || "").localeCompare(b.name || "");
    });

  const fetchProviders = async () => {
    setFetchError("");
    setLoading(true);
    try {
      const [connectionsRes, nodesRes] = await Promise.all([
        fetch("/api/providers?mode=full"),
        fetch("/api/provider-nodes"),
      ]);
      const connectionsData = await connectionsRes.json();
      const nodesData = await nodesRes.json();
      if (!connectionsRes.ok || !nodesRes.ok) setFetchError("Provider registry could not be loaded. Check the gateway and retry.");
      if (connectionsRes.ok) setConnections(connectionsData.connections || []);
      if (nodesRes.ok) setProviderNodes(nodesData.nodes || []);
    } catch (error) {
      console.log("Error fetching data:", error);
      setFetchError("Provider registry could not be loaded. Check the gateway and retry.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // Initial load intentionally synchronizes remote state after mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchProviders();
  }, []);

  // P2 scaling: group connections by provider ONCE per connections change so
  // getProviderStats is O(group) instead of O(all connections) on every call.
  // The list page calls it in many filter/sort comparators per keystroke.
  const connectionsByProvider = useMemo(() => {
    const map = new Map();
    for (const c of connections) {
      let arr = map.get(c.provider);
      if (!arr) { arr = []; map.set(c.provider, arr); }
      arr.push(c);
    }
    return map;
  }, [connections]);

  const getEffectiveStatus = (conn) => {
    const isCooldown = Object.entries(conn).some(
      ([k, v]) =>
        k.startsWith("modelLock_") && v && new Date(v).getTime() > Date.now(),
    );
    return conn.testStatus === "unavailable" && !isCooldown
      ? "active"
      : conn.testStatus;
  };
  const isErrorStatus = (conn) =>
    ["error", "expired", "unavailable", "refresh-invalid"].includes(getEffectiveStatus(conn));

  const getProviderStats = (providerId, authType) => {
    const authTypes = Array.isArray(authType) ? authType : [authType];
    const providerConnections = (connectionsByProvider.get(providerId) || []).filter(
      (c) => authTypes.includes(c.authType),
    );

    const connected = providerConnections.filter((c) => {
      const status = getEffectiveStatus(c);
      return status === "active" || status === "success";
    }).length;

    const errorConns = providerConnections.filter(isErrorStatus);

    const error = errorConns.length;
    const total = providerConnections.length;
    const allDisabled =
      total > 0 && providerConnections.every((c) => c.isActive === false);

    const latestError = errorConns.sort(
      (a, b) => new Date(b.lastErrorAt || 0) - new Date(a.lastErrorAt || 0),
    )[0];
    const errorCode = latestError ? getConnectionErrorTag(latestError) : null;
    const errorClass = latestError ? normalizeErrorClass(latestError) : null;
    // Normalized classes present on this provider (for the error-class filter).
    const errorClasses = [...new Set(
      errorConns.map((c) => normalizeErrorClass(c)).filter((c) => c !== "unknown")
    )];
    const errorTime = latestError?.lastErrorAt
      ? getRelativeTime(latestError.lastErrorAt)
      : null;

    return { connected, error, total, errorCode, errorClass, errorClasses, errorTime, allDisabled, providerConnections };
  };

  // Collect the same provider/auth-type lanes that the grid considers, before
  // the active tile filter narrows them. Error counts stay selectable.
  const eligibleConnections = new Set();
  const matchStatus = (stats, isNoAuth) => {
    for (const connection of stats.providerConnections) eligibleConnections.add(connection);
    return matchesStatusFilter(statusFilter, stats, isNoAuth) &&
      (errorClassFilter === "all" || stats.errorClasses.includes(errorClassFilter));
  };

  // Toggle all connections for a provider on/off. authType may be a single
  // string or an array (kiro counts oauth + api_key/apikey together).
  // Disabling is bulk-destructive (U9) -> confirm first; enabling applies now.
  const handleToggleProvider = (providerId, authType, newActive) => {
    if (newActive === false) {
      const authTypes = Array.isArray(authType) ? authType : [authType];
      const count = connections.filter(
        (c) => c.provider === providerId && authTypes.includes(c.authType) && c.isActive !== false
      ).length;
      setPendingToggle({ providerId, authTypes, count });
      return;
    }
    doToggleProvider(providerId, authType, newActive);
  };

  const doToggleProvider = async (providerId, authType, newActive) => {
    const authTypes = Array.isArray(authType) ? authType : [authType];
    const matches = (c) =>
      c.provider === providerId && authTypes.includes(c.authType);
    const previous = connections
      .filter(matches)
      .map((c) => ({ id: c.id, isActive: c.isActive }));
    setConnections((prev) =>
      prev.map((c) => (matches(c) ? { ...c, isActive: newActive } : c)),
    );
    // Single bulk call instead of N parallel PUTs (3000 conns would storm).
    try {
      const res = await fetch("/api/providers/toggle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: providerId, authType: authTypes, isActive: newActive }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setToggleError("");
    } catch (error) {
      setConnections((prev) =>
        prev.map((c) => {
          const before = previous.find((entry) => entry.id === c.id);
          return before ? { ...c, isActive: before.isActive } : c;
        }),
      );
      setToggleError(
        `Could not ${newActive ? "enable" : "disable"} ${providerId}: ${error.message}. The previous state was restored.`,
      );
    }
  };

  const handleBatchTest = async (mode, providerId = null) => {
    if (testingMode) return;
    setTestingMode(mode === "provider" ? providerId : mode);
    setTestResults(null);
    try {
      const res = await fetch("/api/providers/test-batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode, providerId }),
      });
      const data = await res.json();
      setTestResults(data);
      if (data.summary) {
        const { passed, failed, total } = data.summary;
        if (failed === 0) notify.success(`All ${total} tests passed`);
        else notify.warning(`${passed}/${total} passed, ${failed} failed`);
      }
    } catch (error) {
      setTestResults({ error: "Test request failed" });
      notify.error("Provider test failed");
    } finally {
      setTestingMode(null);
    }
  };

  const customProviderSlugs = buildCustomProviderDisplaySlugs(providerNodes);
  const customProviderRouteSlugs = buildCustomProviderRouteSlugs(providerNodes);

  const compatibleProviders = providerNodes
    .filter((node) => node.type === "openai-compatible")
    .map((node) => ({
      id: node.id,
      name: node.name || "OpenAI Compatible",
      color: "var(--info)",
      textIcon: "OC",
      apiType: node.apiType,
      displaySlug: customProviderSlugs.get(node.id),
      routeSlug: customProviderRouteSlugs.get(node.id),
    }))
    .filter(
      (p) => matchSearch(p.name) && matchStatus(getProviderStats(p.id, "apikey")),
    );

  const anthropicCompatibleProviders = providerNodes
    .filter((node) => node.type === "anthropic-compatible")
    .map((node) => ({
      id: node.id,
      name: node.name || "Anthropic Compatible",
      color: "var(--accent)",
      textIcon: "AC",
      displaySlug: customProviderSlugs.get(node.id),
      routeSlug: customProviderRouteSlugs.get(node.id),
    }))
    .filter(
      (p) => matchSearch(p.name) && matchStatus(getProviderStats(p.id, "apikey")),
    );

  // Dual-auth providers (oauth + apikey) store API keys as authType "apikey"
  // (and sometimes "api_key"). Card stats must count both so totals match detail.
  // kiro has no authModes in registry but accepts both (headless uses "api_key").
  const dualAuthTypes = (info, key) => {
    if (key === "kiro") return ["oauth", "apikey", "api_key"];
    const modes = info?.authModes;
    // Free-tier and API-key providers default to supporting apikey even when the
    // registry entry omits authModes (e.g. cloudflare-ai, byteplus, ollama,
    // vertex) so their apikey connections are invisible on the grid card.
    if (!Array.isArray(modes)) {
      return key in FREE_TIER_PROVIDERS || key in APIKEY_PROVIDERS
        ? ["oauth", "apikey", "api_key"]
        : "oauth";
    }
    if (!modes.includes("apikey")) return "oauth";
    return ["oauth", "apikey", "api_key"];
  };

  const oauthEntries = sortByPriority(
    Object.entries(OAUTH_PROVIDERS).filter(
      ([key, info]) =>
        !info.hidden &&
        matchSearch(info.name) &&
        matchStatus(getProviderStats(key, dualAuthTypes(info, key)), info.noAuth),
    ),
    "oauth",
  );
  const freeEntries = Object.entries(FREE_PROVIDERS)
    .filter(
      ([key, info]) =>
        !info.hidden &&
        matchSearch(info.name) &&
        matchStatus(getProviderStats(key, dualAuthTypes(info, key)), info.noAuth),
    )
    .sort(([, a], [, b]) => (b.noAuth ? 1 : 0) - (a.noAuth ? 1 : 0));
  // Free Tier cards may be oauth-only (e.g. kimchi) or dual-auth, so count via
  // dualAuthTypes per provider instead of a fixed "apikey" — otherwise oauth
  // connections are invisible here (mismatch with the detail page).
  const freeTierEntries = Object.entries(FREE_TIER_PROVIDERS)
    .filter(
      ([key, info]) =>
        !info.hidden &&
        matchSearch(info.name) &&
        (info.serviceKinds ?? ["llm"]).includes("llm") &&
        matchStatus(getProviderStats(key, dualAuthTypes(info, key)), info.noAuth),
    )
    .sort(([ka, a], [kb, b]) => {
      const pa = a.priority ?? 999;
      const pb = b.priority ?? 999;
      if (pa !== pb) return pa - pb;
      const noAuthDiff = (b.noAuth ? 1 : 0) - (a.noAuth ? 1 : 0);
      if (noAuthDiff !== 0) return noAuthDiff;
      const ca = getProviderStats(ka, dualAuthTypes(a, ka)).connected > 0 ? 0 : 1;
      const cb = getProviderStats(kb, dualAuthTypes(b, kb)).connected > 0 ? 0 : 1;
      if (ca !== cb) return ca - cb;
      return (a.name || "").localeCompare(b.name || "");
    });
  // API Key: connected providers first, then alphabetical by name.
  // Dual-variant lane (mirrors the card stats below): API keys are stored as
  // "apikey" or "api_key" — count both so the grid matches the error tiles.
  const apikeyEntries = Object.entries(APIKEY_PROVIDERS)
    .filter(
      ([key, info]) =>
        !info.hidden &&
        (info.serviceKinds ?? ["llm"]).includes("llm") &&
        matchSearch(info.name) &&
        matchStatus(getProviderStats(key, ["apikey", "api_key"]), info.noAuth),
    )
    .sort(([ka, a], [kb, b]) => {
      const ca = getProviderStats(ka, ["apikey", "api_key"]).total > 0 ? 0 : 1;
      const cb = getProviderStats(kb, ["apikey", "api_key"]).total > 0 ? 0 : 1;
      if (ca !== cb) return ca - cb;
      return (a.name || "").localeCompare(b.name || "");
    });
  const isApikeySearching = !!searchQuery.trim() || statusFilter !== "all" || errorClassFilter !== "all";
  const visibleApikeyEntries =
    isApikeySearching || showAllApikey
      ? apikeyEntries
      : apikeyEntries.slice(0, APIKEY_INITIAL_VISIBLE);
  const hiddenApikeyCount = apikeyEntries.length - APIKEY_INITIAL_VISIBLE;

  const registryGroups = [
    {
      id: "oauth",
      testMode: "oauth",
      label: "OAuth",
      entries: oauthEntries.map(([providerId, provider]) => ({ providerId, provider, stats: getProviderStats(providerId, dualAuthTypes(provider, providerId)), authType: "oauth", toggleAuthType: dualAuthTypes(provider, providerId) })),
    },
    {
      id: "free",
      testMode: "free",
      label: "Free tier",
      entries: [
        ...freeEntries.map(([providerId, provider]) => ({ providerId, provider, stats: getProviderStats(providerId, dualAuthTypes(provider, providerId)), authType: "free", toggleAuthType: dualAuthTypes(provider, providerId) })),
        ...freeTierEntries.map(([providerId, provider]) => ({ providerId, provider, stats: getProviderStats(providerId, dualAuthTypes(provider, providerId)), authType: "free", toggleAuthType: dualAuthTypes(provider, providerId), apiKey: true })),
      ],
    },
    {
      id: "apikey",
      testMode: "apikey",
      label: "API key",
      entries: visibleApikeyEntries.map(([providerId, provider]) => ({ providerId, provider, stats: getProviderStats(providerId, ["apikey", "api_key"]), authType: "apikey", toggleAuthType: "apikey", apiKey: true })),
    },
  ];

  const hasAnyResult =
    registryGroups.some((group) => group.entries.length > 0) ||
    compatibleProviders.length > 0 ||
    anthropicCompatibleProviders.length > 0;

  const healthCounts = connections.reduce((acc, connection) => {
    if (connection.isActive === false) acc.disabled += 1;
    else if (["active", "success"].includes(connection.testStatus)) acc.connected += 1;
    const eligibleError = eligibleConnections.has(connection) && isErrorStatus(connection);
    if (eligibleError) acc.errors += 1;
    if (!eligibleError) return acc;
    const errorClass = normalizeErrorClass(connection);
    if (errorClass === "auth-invalid") acc.authInvalid += 1;
    if (errorClass === "refresh-invalid") acc.refreshInvalid += 1;
    if (errorClass === "ratelimited") acc.ratelimited += 1;
    if (errorClass === "network") acc.network += 1;
    return acc;
  }, { connected: 0, disabled: 0, errors: 0, authInvalid: 0, refreshInvalid: 0, ratelimited: 0, network: 0 });

  const statusFilters = [
    { id: "all", label: "All", count: null, glyph: "unknown" },
    { id: "connected", label: "Connected", count: healthCounts.connected, glyph: "connected" },
    { id: "disabled", label: "Disabled", count: healthCounts.disabled, glyph: "disabled" },
    { id: "none", label: "No connection", count: null, glyph: "unknown" },
  ];
  const errorClassFilters = [
    { id: "auth-invalid", label: "Auth invalid", count: healthCounts.authInvalid },
    { id: "refresh-invalid", label: "Refresh invalid", count: healthCounts.refreshInvalid },
    { id: "ratelimited", label: "Rate limited", count: healthCounts.ratelimited },
    { id: "network", label: "Network", count: healthCounts.network },
  ];
  const visibleErrorClassFilters = errorClassFilters.filter(
    (filter) => filter.count > 0 || errorClassFilter === filter.id,
  );

  // Fleet summary: unique registered providers (excluding hidden and non-LLM
  // service kinds) plus every pinned custom endpoint node.
  const fleetProviderKeys = new Set();
  for (const [key, info] of Object.entries(OAUTH_PROVIDERS)) {
    if (!info.hidden) fleetProviderKeys.add(`oauth:${key}`);
  }
  for (const [key, info] of Object.entries(FREE_PROVIDERS)) {
    if (!info.hidden) fleetProviderKeys.add(`free:${key}`);
  }
  for (const [key, info] of Object.entries(FREE_TIER_PROVIDERS)) {
    if (!info.hidden && (info.serviceKinds ?? ["llm"]).includes("llm")) fleetProviderKeys.add(`free-tier:${key}`);
  }
  for (const [key, info] of Object.entries(APIKEY_PROVIDERS)) {
    if (!info.hidden && (info.serviceKinds ?? ["llm"]).includes("llm")) fleetProviderKeys.add(`apikey:${key}`);
  }

  const customEndpointNodes = providerNodes.filter(
    (node) => node.type === "openai-compatible" || node.type === "anthropic-compatible",
  );
  const pinnedTotal = customEndpointNodes.length;
  // Custom endpoint health is summarized over every pinned node, independent of
  // the active search or status filters, so a collapsed disclosure never hides
  // failing endpoints behind a filter.
  const pinnedSummary = customEndpointNodes
    .map((node) => getProviderStats(node.id, "apikey"))
    .reduce(
      (acc, stats) => {
        if (stats.error > 0) acc.errors += 1;
        if (stats.allDisabled) acc.disabled += 1;
        return acc;
      },
      { errors: 0, disabled: 0 },
    );
  const fleetProviderCount = fleetProviderKeys.size + pinnedTotal;
  const pinnedRows = [...compatibleProviders, ...anthropicCompatibleProviders];
  const pinnedExpanded = pinnedOpen === null ? pinnedTotal <= 3 : pinnedOpen;

  if (loading) {
    return (
      <div className="providers-page flex min-w-0 flex-col gap-5" role="status" aria-busy="true">
        <span className="sr-only">Loading providers</span>
        <div aria-hidden="true" className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-col gap-2">
            <div className="h-8 w-44 rounded-[var(--radius-compact)] bg-[var(--surface-muted)]" />
            <div className="h-4 w-72 max-w-full rounded-[var(--radius-compact)] bg-[var(--surface-muted)]" />
          </div>
          <div className="h-11 w-32 rounded-[var(--radius-control)] bg-[var(--surface-muted)]" />
        </div>
        <div aria-hidden="true" className="providers-summary">
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="providers-summary__cell">
              <div className="h-3 w-16 rounded-[var(--radius-compact)] bg-[var(--surface-muted)]" />
              <div className="h-6 w-10 rounded-[var(--radius-compact)] bg-[var(--surface-muted)]" />
            </div>
          ))}
        </div>
        <div aria-hidden="true" className="flex flex-col gap-4">
          {Array.from({ length: 3 }, (_, index) => <CardSkeleton key={index} />)}
        </div>
      </div>
    );
  }

  return (
    <div className="providers-page flex min-w-0 flex-col gap-5">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className="page-title text-title font-semibold tracking-[-0.02em] text-[var(--text)]">Providers</h1>
          <p className="mt-1 max-w-2xl text-sm text-[var(--text-muted)]">Live fleet health by lane. Open a provider to manage its connections.</p>
        </div>
        <div className="relative flex flex-wrap items-center gap-2 sm:justify-end" onKeyDown={handleAddMenuKeyDown}>
          <Button size="sm" variant="secondary" icon="play_arrow" loading={testingMode === "all"} onClick={() => handleBatchTest("all")}>Test all lanes</Button>
          <Button size="sm" icon="add" id="add-endpoint-trigger" aria-haspopup="menu" aria-expanded={addMenuOpen} aria-controls="add-endpoint-menu" onClick={() => setAddMenuOpen((open) => !open)}>Add endpoint</Button>
          {addMenuOpen && (
            <div id="add-endpoint-menu" role="menu" aria-label="Add endpoint" className="add-endpoint-menu absolute end-0 top-full z-[var(--z-popover)] mt-2 w-56 overflow-hidden rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface-raised)] py-1 shadow-[var(--shadow-menu)]">
              <button type="button" role="menuitem" onClick={() => { setAddMenuOpen(false); setShowAddCompatibleModal(true); }} className="flex min-h-11 w-full items-center px-3 text-start text-sm text-[var(--text)] hover:bg-[var(--surface-hover)]">OpenAI compatible</button>
              <button type="button" role="menuitem" onClick={() => { setAddMenuOpen(false); setShowAddAnthropicCompatibleModal(true); }} className="flex min-h-11 w-full items-center border-t border-[var(--border-subtle)] px-3 text-start text-sm text-[var(--text)] hover:bg-[var(--surface-hover)]">Anthropic compatible</button>
            </div>
          )}
        </div>
      </header>

      <section className="min-w-0" aria-labelledby="providers-summary-title">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 id="providers-summary-title" className="text-sm font-semibold text-[var(--text-muted)]">Fleet summary</h2>
          <p className="text-xs text-[var(--text-muted)]">{healthCounts.disabled} disabled connection{healthCounts.disabled === 1 ? "" : "s"} included</p>
        </div>
        <div className="providers-summary">
          <div className="providers-summary__cell">
            <span className="providers-summary__label">Providers</span>
            <span className="providers-summary__value">{fleetProviderCount}</span>
            <span className="text-xs text-[var(--text-muted)]">Registered lanes</span>
          </div>
          <div className="providers-summary__cell">
            <span className="providers-summary__label">Connections</span>
            <span className="providers-summary__value">{connections.length}</span>
            <span className="text-xs text-[var(--text-muted)]">Saved accounts</span>
          </div>
          <div className="providers-summary__cell">
            <span className="providers-summary__label">Ready</span>
            <span className="providers-summary__value">{healthCounts.connected}</span>
            <span className="text-xs text-[var(--text-muted)]">Passing last test</span>
          </div>
          <div className="providers-summary__cell">
            <span className="providers-summary__label">Errors</span>
            <span className={`providers-summary__value${healthCounts.errors > 0 ? " providers-summary__value--danger" : ""}`}>{healthCounts.errors}</span>
            <span className="text-xs text-[var(--text-muted)]">{healthCounts.errors > 0 ? "Needs attention" : "No active errors"}</span>
          </div>
        </div>
      </section>

      <div className="flex min-w-0 flex-col gap-3 rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] p-3 shadow-[var(--shadow-panel)] sm:p-4" role="group" aria-label="Provider filters">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <div className="relative min-w-0 flex-1 basis-full sm:basis-60">
            <label htmlFor="providers-search" className="sr-only">Search providers</label>
            <div className="pointer-events-none absolute inset-y-0 start-0 flex items-center ps-3 text-[var(--text-muted)]">
              <Icon name="search" className="text-[18px]" />
            </div>
            <input
              id="providers-search"
              type="search"
              value={searchQuery}
              onChange={(event) => { if (typeof setSearchQuery === "function") setSearchQuery(event.target.value); }}
              placeholder="Search providers"
              autoComplete="off"
              className="providers-search min-h-11 w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] ps-10 pe-3 text-sm text-[var(--text)] placeholder:text-[var(--input-placeholder)] focus:border-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring-color)]"
            />
          </div>
          {searchQuery ? (
            <button type="button" onClick={clearSearch} aria-label="Clear provider search" className="providers-search-clear inline-flex min-h-11 min-w-11 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]">
              <Icon name="close" className="text-[18px]" />
            </button>
          ) : null}
          <div className="ms-auto"><ModelAvailabilityBadge /></div>
        </div>
        <div className="flex min-w-0 flex-col gap-2 border-t border-[var(--border-subtle)] pt-3">
          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-1.5" role="group" aria-label="Connection status filter">
            <span className="me-1 text-micro font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">Status</span>
            {statusFilters.map((filter) => {
              const active = filter.id === "all"
                ? statusFilter === "all" && errorClassFilter === "all"
                : statusFilter === filter.id;
              return (
                <button key={filter.id} type="button" aria-pressed={active} onClick={() => {
                  if (filter.id === "all") { setStatusFilter("all"); setErrorClassFilter("all"); return; }
                  setStatusFilter(active ? "all" : filter.id);
                  setErrorClassFilter("all");
                }} className={`providers-filter-chip inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-compact)] border px-2.5 py-1 text-start transition-colors ${active ? "border-[var(--accent)] bg-[var(--accent-pill-bg)]" : "border-[var(--border-strong)] bg-[var(--surface)] hover:bg-[var(--surface-hover)]"}`}>
                  <StatusGlyph type={filter.glyph} />
                  {filter.count !== null ? (
                    <>
                      <span className={`self-end font-mono text-data leading-none tabular-nums ${active ? "text-[var(--accent)]" : "text-[var(--text)]"}`}>{filter.count}</span>
                      <span className={`min-w-0 truncate text-xs ${active ? "text-[var(--accent)]" : "text-[var(--text-muted)]"}`}>{filter.label}</span>
                    </>
                  ) : (
                    <span className={`min-w-0 truncate text-xs ${active ? "text-[var(--accent)]" : "text-[var(--text-muted)]"}`}>{filter.label}</span>
                  )}
                </button>
              );
            })}
          </div>
          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-1.5" role="group" aria-label="Error class filter">
            <span className="me-1 text-micro font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">Errors</span>
            {visibleErrorClassFilters.length > 0 ? visibleErrorClassFilters.map((filter) => {
              const active = errorClassFilter === filter.id;
              return (
                <button key={filter.id} type="button" aria-pressed={active} onClick={() => {
                  setErrorClassFilter(active ? "all" : filter.id);
                  setStatusFilter("all");
                }} className={`providers-filter-chip inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-compact)] border px-2.5 py-1 text-start transition-colors ${active ? "border-[var(--accent)] bg-[var(--accent-pill-bg)]" : "border-[var(--border-strong)] bg-[var(--surface)] hover:bg-[var(--surface-hover)]"}`}>
                  <StatusGlyph type="error" />
                  <span className={`self-end font-mono text-data leading-none tabular-nums ${active ? "text-[var(--accent)]" : "text-[var(--text)]"}`}>{filter.count}</span>
                  <span className={`min-w-0 truncate text-xs ${active ? "text-[var(--accent)]" : "text-[var(--text-muted)]"}`}>{filter.label}</span>
                </button>
              );
            }) : (
              <span className="text-xs text-[var(--text-muted)]">No errors</span>
            )}
          </div>
        </div>
      </div>

      {fetchError && (
        <div className="flex flex-col gap-3 rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-pill-bg)] p-4 sm:flex-row sm:items-center sm:justify-between" role="alert">
          <span className="flex items-center gap-2 text-sm text-[var(--danger)]"><Icon name="error" />{fetchError}</span>
          <Button size="sm" variant="secondary" icon="refresh" onClick={fetchProviders}>Retry</Button>
        </div>
      )}
      {toggleError && (
        <div className="flex flex-col gap-3 rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-pill-bg)] p-4 sm:flex-row sm:items-center sm:justify-between" role="alert">
          <span className="flex items-center gap-2 text-sm text-[var(--danger)]"><Icon name="error" />{toggleError}</span>
          <Button size="sm" variant="secondary" icon="close" onClick={() => setToggleError("")}>Dismiss</Button>
        </div>
      )}

      <section className="flex min-w-0 flex-col gap-3" aria-labelledby="provider-lanes-title">
        <header className="flex flex-wrap items-end justify-between gap-2">
          <div className="min-w-0">
            <h2 id="provider-lanes-title" className="text-lg font-semibold text-[var(--text)]">Provider lanes</h2>
            <p className="text-sm text-[var(--text-muted)]">Connected-first matrix grouped by authentication.</p>
          </div>
          <p className="font-mono text-micro tabular-nums text-[var(--text-muted)]">{registryGroups.reduce((sum, group) => sum + group.entries.length, 0)} lanes shown</p>
        </header>
        {!hasAnyResult ? (
          <div className="flex flex-col items-center overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] px-4 py-10 text-center shadow-[var(--shadow-panel)]">
            <Icon name="search_off" size={28} className="text-[var(--text-muted)]" />
            <p className="mt-3 font-semibold text-[var(--text)]">No providers match</p>
            <p className="mt-1 text-sm text-[var(--text-muted)]">Clear the active search or status filters to restore the registry.</p>
            <Button variant="secondary" className="mt-4" onClick={clearFilters}>Clear filters</Button>
          </div>
        ) : (
          <div className="flex min-w-0 flex-col gap-4">
            {registryGroups.map((group) => group.entries.length > 0 && (
              <ProviderGroup key={group.id} label={group.label} count={group.id === "apikey" ? apikeyEntries.length : group.entries.length} onTest={() => handleBatchTest(group.id)} testing={testingMode === group.id}>
                {group.entries.map((entry, index) => (
                  entry.apiKey ? <ApiKeyProviderCard key={entry.providerId} position={index + 1} {...entry} onToggle={(active) => handleToggleProvider(entry.providerId, entry.toggleAuthType, active)} /> : <ProviderCard key={entry.providerId} position={index + 1} {...entry} onToggle={(active) => handleToggleProvider(entry.providerId, entry.toggleAuthType, active)} />
                ))}
                {group.id === "apikey" && !isApikeySearching && !showAllApikey && hiddenApikeyCount > 0 && (
                  <button type="button" onClick={() => setShowAllApikey(true)} className="flex min-h-12 w-full items-center justify-center gap-2 border-t border-dashed border-[var(--border-strong)] text-sm font-medium text-[var(--accent)] hover:bg-[var(--surface-hover)]">
                    <Icon name="expand_more" />Show all {apikeyEntries.length} providers
                  </button>
                )}
              </ProviderGroup>
            ))}
          </div>
        )}
      </section>

      <section className="providers-custom-endpoints overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-panel)]" aria-labelledby="pinned-route-lanes-title" data-component="Disclosure">
        <header className="flex min-h-14 flex-wrap items-center justify-between gap-3 px-4 py-2">
          <button type="button" onClick={() => setPinnedOpen(!pinnedExpanded)} aria-expanded={pinnedExpanded} aria-controls="pinned-route-lanes-list" className="providers-custom-summary inline-flex min-h-11 items-center gap-2 text-start text-sm font-semibold text-[var(--text)]">
            <span aria-hidden="true" className={`providers-custom-chevron inline-flex ${pinnedExpanded ? "rotate-90" : ""}`}><Icon name="chevron_right" className="text-[20px] text-[var(--text-muted)]" /></span>
            <span id="pinned-route-lanes-title">Custom endpoints</span>
          </button>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex min-h-5 items-center rounded-[var(--radius-compact)] bg-[var(--surface-muted)] px-1.5 font-mono text-data tabular-nums text-[var(--text-muted)]">{pinnedTotal}</span>
            <span className={`inline-flex min-h-5 items-center gap-1 rounded-[var(--radius-pill)] px-2 py-0.5 text-xs font-semibold ${pinnedSummary.errors > 0 ? "bg-[var(--danger-pill-bg)] text-[var(--danger)]" : "bg-[var(--surface-muted)] text-[var(--text-muted)]"}`}>
              <StatusGlyph type={pinnedSummary.errors > 0 ? "error" : "unknown"} />
              {pinnedSummary.errors} {pinnedSummary.errors === 1 ? "error" : "errors"}
            </span>
            <span className={`inline-flex min-h-5 items-center gap-1 rounded-[var(--radius-pill)] px-2 py-0.5 text-xs font-semibold ${pinnedSummary.disabled > 0 ? "bg-[var(--warning-pill-bg)] text-[var(--warning)]" : "bg-[var(--surface-muted)] text-[var(--text-muted)]"}`}>
              <StatusGlyph type={pinnedSummary.disabled > 0 ? "warning" : "unknown"} />
              {pinnedSummary.disabled} disabled
            </span>
          </div>
        </header>
        <p className="border-t border-[var(--border-subtle)] px-4 py-2 text-xs text-[var(--text-muted)]">OpenAI and Anthropic compatible endpoints.</p>
        {pinnedExpanded && (
          <div id="pinned-route-lanes-list" className="border-t border-[var(--border-subtle)]">
            {pinnedTotal === 0 ? (
              <div className="flex flex-col items-center px-4 py-8 text-center"><Icon name="extension" size={26} className="text-[var(--text-muted)]" /><p className="mt-3 text-sm text-[var(--text-muted)]">No custom endpoints configured.</p></div>
            ) : pinnedRows.length === 0 ? (
              <div className="px-4 py-8 text-center"><p className="text-sm text-[var(--text-muted)]">No custom endpoints match the active filters.</p></div>
            ) : (
              <div className="divide-y divide-[var(--border-subtle)]">
                {pinnedRows.map((provider, index) => <ApiKeyProviderCard key={provider.id} position={index + 1} providerId={provider.id} provider={provider} stats={getProviderStats(provider.id, "apikey")} authType="compatible" onToggle={(active) => handleToggleProvider(provider.id, "apikey", active)} />)}
              </div>
            )}
          </div>
        )}
      </section>

      <AddCompatibleModal variant="openai" isOpen={showAddCompatibleModal} onClose={() => setShowAddCompatibleModal(false)} onCreated={(node) => { setProviderNodes((prev) => [...prev, node]); setShowAddCompatibleModal(false); }} />
      <AddCompatibleModal variant="anthropic" isOpen={showAddAnthropicCompatibleModal} onClose={() => setShowAddAnthropicCompatibleModal(false)} onCreated={(node) => { setProviderNodes((prev) => [...prev, node]); setShowAddAnthropicCompatibleModal(false); }} />
      {testResults && <TestResultsDialog results={testResults} onClose={() => setTestResults(null)} />}
      <ConfirmModal isOpen={!!pendingToggle} onClose={() => setPendingToggle(null)} onConfirm={() => { const pending = pendingToggle; setPendingToggle(null); if (pending) doToggleProvider(pending.providerId, pending.authTypes, false); }} title="Disable provider connections?" message={`This will disable ${pendingToggle?.count ?? 0} active connection${(pendingToggle?.count ?? 0) === 1 ? "" : "s"}. Disabled accounts stay disabled until you toggle them back.`} confirmText="Disable" cancelText="Cancel" variant="danger" />
    </div>
  );
}

function ProviderGroup({ label, count, onTest, testing, children }) {
  const [open, setOpen] = useState(true);
  return (
    <section className="overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-panel)]">
      <header className="flex min-h-14 flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--surface-muted)] px-4 py-2">
        <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} className="inline-flex min-h-11 items-center gap-2 text-start text-sm font-semibold text-[var(--text)]">
          <Icon name={open ? "expand_more" : "chevron_right"} className="text-[20px] text-[var(--text-muted)]" />
          <span>{label}</span>
          <span className="inline-flex min-h-5 items-center rounded-[var(--radius-compact)] bg-[var(--surface)] px-1.5 font-mono text-data tabular-nums text-[var(--text-muted)]">{count}</span>
        </button>
        <Button size="sm" variant="ghost" icon="play_arrow" loading={testing} onClick={onTest}>Test</Button>
      </header>
      {open && <div className="divide-y divide-[var(--border-subtle)]">{children}</div>}
    </section>
  );
}

function StatusGlyph({ type = "unknown" }) {
  const styles = {
    connected: "rounded-full border-[var(--success)] bg-[var(--success)]",
    disabled: "border-[var(--text-muted)]",
    error: "rounded-full border-[var(--danger)] bg-[var(--danger)]",
    warning: "rotate-45 border-[var(--warning)] bg-[var(--warning)]",
    unknown: "rounded-full border-[var(--text-muted)]",
  };
  return <span aria-hidden="true" className={`size-2.5 shrink-0 border ${styles[type] || styles.unknown}`} />;
}

function TestResultsDialog({ results, onClose }) {
  return (
    <div className="fixed inset-0 z-[var(--z-modal)] flex items-start justify-center px-3 pt-[8vh]" onClick={onClose}>
      <div className="absolute inset-0 bg-[var(--overlay)]" />
      <div role="dialog" aria-modal="true" aria-label="Provider test results" className="relative max-h-[82vh] w-full max-w-[640px] overflow-y-auto rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface-raised)] shadow-[var(--shadow-modal)]" onClick={(event) => event.stopPropagation()}>
        <header className="sticky top-0 flex min-h-14 items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--surface-raised)] px-5 py-2">
          <h3 className="text-lg font-semibold text-[var(--text)]">Test results</h3>
          <button type="button" onClick={onClose} className="inline-flex size-11 items-center justify-center rounded-[var(--radius-control)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]" aria-label="Close test results"><Icon name="close" /></button>
        </header>
        <div className="p-5"><ProviderTestResultsView results={results} /></div>
      </div>
    </div>
  );
}

function ProviderCard(props) {
  return <ProviderSignalRow {...props} />;
}

function ApiKeyProviderCard(props) {
  return <ProviderSignalRow {...props} apiKey />;
}

function ProviderSignalRow({ position, providerId, provider, stats, authType, onToggle, apiKey = false }) {
  const { connected, error, errorCode, errorClass, errorTime, allDisabled, total } = stats;
  const providerHref = `/dashboard/providers/${provider.routeSlug || providerId}`;
  const isCompatible = providerId.startsWith(OPENAI_COMPATIBLE_PREFIX);
  const isAnthropicCompatible = providerId.startsWith(ANTHROPIC_COMPATIBLE_PREFIX);
  const iconPath = apiKey
    ? (isCompatible && provider.apiType ? (provider.apiType === "responses" ? "/providers/oai-r.png" : "/providers/oai-cc.png") : isAnthropicCompatible ? "/providers/anthropic-m.png" : getProviderIconSrc(provider.id))
    : `/providers/${provider.id}.png`;
  const partial = !allDisabled && connected > 0 && error > 0;
  const errorLabel = errorClass && errorClass !== "unknown" ? errorClassLabel(errorClass) : "Error";
  const state = allDisabled ? "disabled" : partial ? "warning" : error > 0 ? "error" : connected > 0 || provider.noAuth ? "connected" : "unknown";
  const stateLabel = allDisabled
    ? "Disabled"
    : partial
      ? `Partial: ${connected}/${total} ready (${errorLabel})`
      : error > 0
        ? errorLabel
        : connected > 0 || provider.noAuth
          ? "Connected"
          : "Not connected";
  const authLabel = authType === "oauth" ? "OAuth" : authType === "free" ? "Free tier" : authType === "compatible" ? "Compatible" : "API key";
  const pillClass = state === "connected"
    ? "bg-[var(--success-pill-bg)] text-[var(--success)]"
    : state === "warning"
      ? "bg-[var(--warning-pill-bg)] text-[var(--warning)]"
      : state === "error"
        ? "bg-[var(--danger-pill-bg)] text-[var(--danger)]"
        : "bg-[var(--surface-muted)] text-[var(--text-muted)]";

  return (
    <div className={`provider-row grid min-h-[var(--row-h-default)] grid-cols-[2.5rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-3 py-2 sm:grid-cols-[2.5rem_minmax(0,1fr)_minmax(190px,auto)_auto] ${allDisabled ? "bg-[var(--surface-muted)]" : "hover:bg-[var(--surface-hover)]"}`}>
      <span className="row-span-2 self-stretch border-e border-[var(--border-subtle)] pe-3 text-center font-mono text-xs leading-[3.5rem] tabular-nums text-[var(--accent)] sm:row-span-1 sm:self-auto sm:leading-normal">{String(position).padStart(2, "0")}</span>
      <Link href={providerHref} className="hit-target flex min-w-0 items-center gap-3 rounded-[var(--radius-compact)]">
        <ProviderIcon src={iconPath} alt={provider.name} size={30} className="size-8 shrink-0 rounded-[var(--radius-compact)] object-contain" fallbackText={provider.textIcon || provider.id.slice(0, 2).toUpperCase()} fallbackColor={provider.color} />
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold text-[var(--text)]" title={provider.name}>{provider.name}</span>
          {provider.displaySlug ? <span className="block break-all font-mono text-xs text-[var(--text-muted)]">{provider.displaySlug}</span> : <span className="block text-xs text-[var(--text-muted)]">{authLabel}</span>}
        </span>
      </Link>
      <Link href={providerHref} className="hit-target col-start-2 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 ps-[2.75rem] text-xs sm:col-start-3 sm:ps-0">
        <span className={`provider-pill inline-flex items-center gap-1.5 rounded-[var(--radius-pill)] px-2 py-0.5 font-medium ${pillClass}`}>
          <StatusGlyph type={state} />
          <span>{stateLabel}</span>
        </span>
        <span className="inline-grid grid-flow-col auto-cols-max items-baseline gap-3 text-[var(--text-muted)]">
          <span className="inline-grid grid-cols-[auto_auto] items-baseline gap-1"><span className="font-mono tabular-nums text-[var(--text)]">{connected}</span><span>ready</span></span>
          <span className="inline-grid grid-cols-[auto_auto] items-baseline gap-1"><span className={`font-mono tabular-nums ${error > 0 ? "text-[var(--danger)]" : "text-[var(--text)]"}`}>{error}</span><span>error</span></span>
          <span className="inline-grid grid-cols-[auto_auto] items-baseline gap-1"><span className="font-mono tabular-nums text-[var(--text)]">{total}</span><span>total</span></span>
        </span>
        {errorCode && <span className="font-mono text-[var(--danger)]">{errorCode}</span>}
        {errorTime && <span className="text-[var(--text-muted)]">{errorTime}</span>}
        {isCompatible && <span className="rounded-[var(--radius-compact)] bg-[var(--surface-muted)] px-1.5 py-0.5 text-micro text-[var(--text-muted)]">{provider.apiType === "responses" ? "Responses" : "Chat"}</span>}
        {isAnthropicCompatible && <span className="rounded-[var(--radius-compact)] bg-[var(--surface-muted)] px-1.5 py-0.5 text-micro text-[var(--text-muted)]">Messages</span>}
      </Link>
      <div className="col-start-3 row-start-1 flex items-center justify-end gap-2 sm:col-start-4 sm:row-start-auto">
        {total > 0 && <Toggle size="sm" checked={!allDisabled} onChange={(active) => onToggle(active)} title={allDisabled ? "Enable provider" : "Disable provider"} />}
        <span aria-hidden="true" className="flex size-11 items-center justify-center rounded-[var(--radius-compact)] text-[var(--text-muted)]"><Icon name="chevron_right" /></span>
      </div>
    </div>
  );
}

ProviderSignalRow.propTypes = {
  position: PropTypes.number.isRequired,
  providerId: PropTypes.string.isRequired,
  provider: PropTypes.shape({ id: PropTypes.string.isRequired, name: PropTypes.string.isRequired, color: PropTypes.string, textIcon: PropTypes.string, apiType: PropTypes.string, displaySlug: PropTypes.string, routeSlug: PropTypes.string, noAuth: PropTypes.bool }).isRequired,
  stats: PropTypes.shape({ connected: PropTypes.number, error: PropTypes.number, total: PropTypes.number, errorCode: PropTypes.string, errorClass: PropTypes.string, errorTime: PropTypes.string, allDisabled: PropTypes.bool }).isRequired,
  authType: PropTypes.string,
  onToggle: PropTypes.func,
  apiKey: PropTypes.bool,
};

function ProviderTestResultsView({ results }) {
  if (results.error && !results.results) {
    return (
      <div className="flex flex-col items-center gap-2 py-6 text-center">
        <Icon name="error" className="text-[32px] text-[var(--danger)]" />
        <p className="text-sm text-[var(--danger)]">{results.error}</p>
      </div>
    );
  }

  const { summary, mode } = results;
  const items = results.results || [];
  const modeLabel =
    {
      oauth: "OAuth",
      free: "Free",
      apikey: "API Key",
      provider: "Provider",
      all: "All",
    }[mode] || mode;

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {summary && (
        <div className="flex flex-wrap items-center gap-2 text-xs sm:gap-3">
          <span className="text-[var(--text-muted)]">{modeLabel} Test</span>
          <span className="rounded-[var(--radius-pill)] bg-[var(--success-pill-bg)] px-2 py-0.5 font-medium text-[var(--success)]">
            {summary.passed} passed
          </span>
          {summary.failed > 0 && (
            <span className="rounded-[var(--radius-pill)] bg-[var(--danger-pill-bg)] px-2 py-0.5 font-medium text-[var(--danger)]">
              {summary.failed} failed
            </span>
          )}
          <span className="text-[var(--text-muted)] sm:ms-auto">
            {summary.total} tested
          </span>
        </div>
      )}
      {items.map((r, i) => (
        <div
          key={r.connectionId || i}
          className="flex min-w-0 flex-wrap items-center gap-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3 py-2 text-xs sm:flex-nowrap"
        >
          <Icon name={r.valid ? "check_circle" : "error"} size={16} className={r.valid ? "text-[var(--success)]" : "text-[var(--danger)]"} />
          <div className="min-w-0 flex-[1_1_160px]">
            <span className="block truncate font-medium text-[var(--text)] sm:inline">
              {r.connectionName}
            </span>
            <span className="block truncate text-[var(--text-muted)] sm:ms-1.5 sm:inline">
              ({r.provider})
            </span>
          </div>
          {r.latencyMs !== undefined && (
            <span className="shrink-0 font-mono tabular-nums text-[var(--text-muted)]">
              {r.latencyMs}ms
            </span>
          )}
          <span
            className={`shrink-0 rounded-[var(--radius-compact)] px-1.5 py-0.5 text-micro font-semibold uppercase ${
              r.valid
                ? "bg-[var(--success-pill-bg)] text-[var(--success)]"
                : "bg-[var(--danger-pill-bg)] text-[var(--danger)]"
            }`}
          >
            {r.valid ? "OK" : r.diagnosis?.type || "ERROR"}
          </span>
        </div>
      ))}
      {items.length === 0 && (
        <div className="py-4 text-center text-sm text-[var(--text-muted)]">
          No active connections found for this group.
        </div>
      )}
    </div>
  );
}

ProviderTestResultsView.propTypes = {
  results: PropTypes.shape({
    mode: PropTypes.string,
    results: PropTypes.array,
    summary: PropTypes.shape({
      total: PropTypes.number,
      passed: PropTypes.number,
      failed: PropTypes.number,
    }),
    error: PropTypes.string,
  }).isRequired,
};
