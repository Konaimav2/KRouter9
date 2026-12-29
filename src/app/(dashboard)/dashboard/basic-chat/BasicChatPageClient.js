"use client";

import Icon from "@/shared/components/Icon";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Badge, Button, LoadFailedState } from "@/shared/components";
import { getModelsByProviderId } from "@/shared/constants/models";
import { getThinkingLevels } from "open-sse/providers/thinkingLevels.js";
import { isAnthropicCompatibleProvider, isOpenAICompatibleProvider } from "@/shared/constants/providers";
import {
  getProviderGroupLabel,
  requestPrefixFor,
  normalizeStaticModel,
  normalizeCuratedModel,
  selectConnectionCuratedIds,
  dedupeModels,
  filterDisabledPickerModels,
  buildComboGroup,
  filterModelGroups,
  PLAYGROUND_PREFS_KEY,
  nowPerf,
  normalizeGenerationParams,
  readAssistantReasoning,
  updateMessageContent,
  removeMessageFromList,
  buildRegeneratePrefix,
  findMessageIndex,
  findPreviousUserMessage,
  lastUserMessageText,
  filterPlaygroundSessions,
} from "@/shared/utils/playgroundModels.js";


const NEW_CHAT_COOLDOWN_SECONDS = 3;
const NEW_CHAT_COOLDOWN_MS = NEW_CHAT_COOLDOWN_SECONDS * 1000;

const EXAMPLE_PROMPTS = [
  "Summarize these notes in three bullet points.",
  "Explain how fallback routing picks the next model.",
  "Draft a concise release note for a routing change.",
];

export function canCreateChat(lastCreatedAtMs, nowMs, cooldownMs = 3000) {
  return nowMs - lastCreatedAtMs >= cooldownMs;
}

// Legacy browser-only history (pre server-sync). Read once to migrate, then
// cleared, so the server is the only source of truth going forward.
const LEGACY_STORAGE_KEYS = {
  sessions: "basic-chat.sessions",
  activeSessionId: "basic-chat.activeSessionId",
  activeProviderId: "basic-chat.activeProviderId",
  draft: "basic-chat.draft",
};

function readLegacyLocalSessions() {
  try {
    const storage = globalThis.localStorage;
    if (!storage) return [];
    const saved = safeParse(storage.getItem(LEGACY_STORAGE_KEYS.sessions), []);
    if (!Array.isArray(saved)) return [];
    return saved
      .map((session) => ({
        ...session,
        messages: Array.isArray(session.messages) ? session.messages : [],
      }))
      // Abandoned empty composers never carried real history; skip them.
      .filter((session) => session.messages.length > 0);
  } catch {
    return [];
  }
}

function clearLegacyLocalSessions() {
  try {
    const storage = globalThis.localStorage;
    if (!storage) return;
    for (const key of Object.values(LEGACY_STORAGE_KEYS)) storage.removeItem(key);
  } catch {
    // Ignore storage errors; migration already copied what it could read.
  }
}

async function fetchServerSessions() {
  const response = await fetch("/api/dashboard/playground/sessions", { cache: "no-store" });
  if (!response.ok) throw new Error(`Failed to load sessions (HTTP ${response.status})`);
  const data = await response.json().catch(() => ({}));
  return Array.isArray(data.sessions) ? data.sessions : [];
}

async function importLegacySessions(sessions) {
  const response = await fetch("/api/dashboard/playground/sessions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessions }),
  });
  if (!response.ok) throw new Error(`Failed to import sessions (HTTP ${response.status})`);
  const data = await response.json().catch(() => ({}));
  return Array.isArray(data.sessions) ? data.sessions : [];
}

async function persistSessionRemote(session) {
  const response = await fetch(`/api/dashboard/playground/sessions/${encodeURIComponent(session.id)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ session }),
  });
  if (!response.ok) throw new Error(`Failed to save session (HTTP ${response.status})`);
}

async function deleteSessionRemote(sessionId) {
  const response = await fetch(`/api/dashboard/playground/sessions/${encodeURIComponent(sessionId)}`, {
    method: "DELETE",
  });
  if (!response.ok && response.status !== 404) throw new Error(`Failed to delete session (HTTP ${response.status})`);
}

function createId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `chat_${Date.now()}_${Math.random().toString(16).slice(2)}`;
}

function safeParse(value, fallback) {
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function textValue(value) {
  if (typeof value === "string") return value;
  if (value == null) return "";
  if (Array.isArray(value)) return value.map(textValue).filter(Boolean).join(" ");
  if (typeof value === "object") {
    if (typeof value.message === "string") return value.message;
    if (typeof value.error === "string") return value.error;
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }
  return String(value);
}

function humanize(value = "") {
  return String(value)
    .replace(/[-_]/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase())
    .trim() || "Unknown";
}

function formatRelativeTime(value) {
  if (!value) return "Now";
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) return "Now";
  const diffMinutes = Math.max(1, Math.round((Date.now() - time) / 60000));
  if (diffMinutes < 60) return `${diffMinutes}m`;
  const diffHours = Math.round(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h`;
  return `${Math.round(diffHours / 24)}d`;
}

function makeSessionTitle(text = "") {
  const normalized = textValue(text).replace(/\s+/g, " ").trim();
  if (!normalized) return "New chat";
  return normalized.length > 52 ? `${normalized.slice(0, 52).trimEnd()}…` : normalized;
}

function buildUserContent(message) {
  const text = textValue(message.content).trim();
  const attachments = Array.isArray(message.attachments) ? message.attachments : [];

  if (attachments.length === 0) return text;

  const content = [];
  if (text) content.push({ type: "text", text });

  for (const attachment of attachments) {
    if (attachment?.dataUrl) {
      content.push({ type: "image_url", image_url: { url: attachment.dataUrl } });
    } else if (attachment?.kind === "text" && typeof attachment?.text === "string" && attachment.text.trim() !== "") {
      content.push({ type: "text", text: `File: ${attachment.name}\n\`\`\`\n${attachment.text.slice(0, 60000)}\n\`\`\`` });
    }
  }

  return content.length > 0 ? content : text;
}

function readAssistantText(chunk) {
  if (!chunk || typeof chunk !== "object") return "";
  const choice = chunk.choices?.[0];
  const delta = choice?.delta || {};
  const pieces = [delta.content, choice?.message?.content, chunk.output_text, chunk.text]
    .map(textValue)
    .filter(Boolean);
  return pieces[0] || "";
}

async function fileToDataUrl(file) {
  return await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error || new Error("Failed to read file"));
    reader.readAsDataURL(file);
  });
}

function cloneSession(session) {
  return {
    ...session,
    messages: Array.isArray(session.messages) ? session.messages.map((message) => ({ ...message })) : [],
  };
}

function MessageActionButton({ children, onClick, icon, danger = false, disabled = false }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex min-h-11 items-center gap-1 rounded-[var(--radius-compact)] px-2.5 text-xs font-medium transition-colors disabled:opacity-50 ${danger ? "text-[var(--danger)] hover:bg-[var(--danger-wash)]" : "text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"}`}
    >
      {icon ? <Icon name={icon} className="text-[16px]" /> : null}
      <span>{children}</span>
    </button>
  );
}

export default function BasicChatPageClient() {
  const [providerGroups, setProviderGroups] = useState([]);
  const [loadingData, setLoadingData] = useState(true);
  const [loadError, setLoadError] = useState("");
  // SSR-safe initial values: the server and the first client render must
  // match. Session history loads from the server-synced endpoints in the
  // mount effect below (async fetch never runs during the first render).
  const [sessions, setSessions] = useState([]);
  const [activeSessionId, setActiveSessionId] = useState("");
  const [activeProviderId, setActiveProviderId] = useState("");
  const [activeModelId, setActiveModelId] = useState("");
  const [draft, setDraft] = useState("");
  const [attachments, setAttachments] = useState([]);
  const [composerExpanded, setComposerExpanded] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [streamingMessageId, setStreamingMessageId] = useState("");
  const [streamingText, setStreamingText] = useState("");
  const [sessionsLoaded, setSessionsLoaded] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [historyRetrying, setHistoryRetrying] = useState(false);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [modelSearch, setModelSearch] = useState("");
  const [pickerScopeId, setPickerScopeId] = useState("");
  const [searchAllConfigured, setSearchAllConfigured] = useState(false);
  const [thinkingLevel, setThinkingLevel] = useState("auto");
  const [streamingReasoning, setStreamingReasoning] = useState("");
  const [generationParams, setGenerationParams] = useState({ temperature: "", top_p: "", max_tokens: "" });
  const [editingMessageId, setEditingMessageId] = useState("");
  const [editDraft, setEditDraft] = useState("");
  const [inspectedMessageId, setInspectedMessageId] = useState("");
  const [copiedMessageId, setCopiedMessageId] = useState("");
  const [sessionQuery, setSessionQuery] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [renamingSessionId, setRenamingSessionId] = useState("");
  const [renameDraft, setRenameDraft] = useState("");
  const [deleteSessionId, setDeleteSessionId] = useState("");
  const [newChatCooldown, setNewChatCooldown] = useState(0);
  const fileInputRef = useRef(null);
  const textFileInputRef = useRef(null);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const abortRef = useRef(null);
  const initializedRef = useRef(false);
  const modelMenuRef = useRef(null);
  const modelDialogRef = useRef(null);
  const modelTriggerRef = useRef(null);
  const historyMenuRef = useRef(null);
  const historyTriggerRef = useRef(null);
  const renameDialogRef = useRef(null);
  const renameTriggerRef = useRef(null);
  const deleteDialogRef = useRef(null);
  const deleteTriggerRef = useRef(null);
  const newChatCreationRef = useRef(false);
  const lastChatCreatedAtRef = useRef(0);
  const composerRef = useRef(null);
  const messageListRef = useRef(null);
  const lastScrolledSessionRef = useRef("");

  const restoreFocus = useCallback((ref) => {
    globalThis.requestAnimationFrame?.(() => ref.current?.focus());
  }, []);
  const closeModelMenu = useCallback(() => {
    setModelMenuOpen(false);
    setModelSearch("");
    setSearchAllConfigured(false);
    restoreFocus(modelTriggerRef);
  }, [restoreFocus]);
  const closeHistory = useCallback(() => {
    setHistoryOpen(false);
    setSessionQuery("");
    restoreFocus(historyTriggerRef);
  }, [restoreFocus]);
  const closeRename = useCallback(() => {
    setRenamingSessionId("");
    setRenameDraft("");
    restoreFocus(renameTriggerRef);
  }, [restoreFocus]);
  const closeDelete = useCallback(() => {
    setDeleteSessionId("");
    restoreFocus(deleteTriggerRef);
  }, [restoreFocus]);

  useEffect(() => {
    // History is server-synced (authenticated GET/POST/PUT/DELETE endpoints),
    // never sourced from localStorage. A one-time migration imports any
    // legacy browser-only sessions from before server sync shipped, then
    // clears them so the server stays the only source of truth.
    let cancelled = false;

    async function loadSessions() {
      setHistoryError("");
      try {
        const rawPrefs = globalThis.localStorage?.getItem(PLAYGROUND_PREFS_KEY);
        if (rawPrefs) {
          const saved = safeParse(rawPrefs, {});
          setGenerationParams({
            temperature: saved?.temperature === undefined || saved?.temperature === null ? "" : String(saved.temperature),
            top_p: saved?.top_p === undefined || saved?.top_p === null ? "" : String(saved.top_p),
            max_tokens: saved?.max_tokens === undefined || saved?.max_tokens === null ? "" : String(saved.max_tokens),
          });
        }
      } catch {
        /* preferences are optional */
      }
      try {
        const legacy = readLegacyLocalSessions();
        if (legacy.length > 0) {
          await importLegacySessions(legacy).catch(() => {
            // Import failure is non-fatal: the legacy copy stays in
            // localStorage so a later retry can migrate it again.
          });
          clearLegacyLocalSessions();
        }
        const serverSessions = await fetchServerSessions();
        if (cancelled) return;
        setSessions(serverSessions);
        setSessionsLoaded(true);
      } catch (error) {
        if (cancelled) return;
        setHistoryError(textValue(error?.message) || "Failed to load session history.");
        setSessionsLoaded(true);
      }
    }

    loadSessions();
    return () => {
      cancelled = true;
    };
  }, []);

  const retryHistoryLoad = useCallback(async () => {
    setHistoryRetrying(true);
    setHistoryError("");
    try {
      const serverSessions = await fetchServerSessions();
      setSessions(serverSessions);
    } catch (error) {
      setHistoryError(textValue(error?.message) || "Failed to load session history.");
    } finally {
      setHistoryRetrying(false);
    }
  }, []);

  useEffect(() => {
    if (newChatCooldown <= 0) return undefined;
    newChatCreationRef.current = false;
    const timer = globalThis.setTimeout(() => {
      setNewChatCooldown((seconds) => Math.max(0, seconds - 1));
    }, 1000);
    return () => globalThis.clearTimeout(timer);
  }, [newChatCooldown]);

  useEffect(() => {
    let cancelled = false;

    async function loadData() {
      setLoadingData(true);
      setLoadError("");

      try {
        const providersRes = await fetch("/api/providers?mode=full", { cache: "no-store" });
        if (providersRes.status === 401) {
          if (!cancelled) {
            setProviderGroups([]);
            setLoadError("Session expired. Please log in again.");
          }
          return;
        }
        if (!providersRes.ok) {
          if (!cancelled) {
            setProviderGroups([]);
            setLoadError(`Could not load providers (HTTP ${providersRes.status}).`);
          }
          return;
        }
        const providersData = await providersRes.json().catch(() => ({}));
        const connections = Array.isArray(providersData.connections)
          ? providersData.connections.filter((connection) => connection?.isActive !== false)
          : [];

        if (connections.length === 0) {
          if (!cancelled) {
            setProviderGroups([]);
            setLoadError("No providers connected yet.");
          }
          return;
        }

        let customModels = [];
        try {
          const customModelsRes = await fetch("/api/models/custom");
          const customModelsData = await customModelsRes.json().catch(() => ({}));
          if (customModelsRes.ok && Array.isArray(customModelsData.models)) {
            customModels = customModelsData.models;
          }
        } catch {
          // Custom-model store unavailable: static catalogs remain usable.
        }

        let modelAliases = {};
        try {
          const modelAliasesRes = await fetch("/api/models/alias");
          const modelAliasesData = await modelAliasesRes.json().catch(() => ({}));
          if (modelAliasesRes.ok && modelAliasesData.aliases && typeof modelAliasesData.aliases === "object") {
            modelAliases = modelAliasesData.aliases;
          }
        } catch {
          // Alias store unavailable: static catalogs remain usable.
        }

        let disabledByAlias = {};
        try {
          const disabledRes = await fetch("/api/models/disabled", { cache: "no-store" });
          const disabledData = await disabledRes.json().catch(() => ({}));
          if (disabledRes.ok && disabledData.disabled && typeof disabledData.disabled === "object") {
            disabledByAlias = disabledData.disabled;
          }
        } catch {
          // Disabled-map unavailable: fail open so the picker remains usable.
        }

        const providerMap = new Map();

        for (const connection of connections) {
          const providerId = connection.provider || connection.id;
          // Per-provider label (U1) - key names never reach the picker.
          const providerName = getProviderGroupLabel(connection, providerId);
          const providerType = isOpenAICompatibleProvider(providerId)
            ? "openai-compatible"
            : isAnthropicCompatibleProvider(providerId)
              ? "anthropic-compatible"
              : providerId;

          if (!providerMap.has(providerId)) {
            providerMap.set(providerId, {
              providerId,
              providerName,
              providerType,
              connections: [],
              models: [],
            });
          }

          const group = providerMap.get(providerId);
          group.providerName = group.providerName || providerName;
          group.providerType = group.providerType || providerType;
          group.connections.push(connection);

          const staticModels = getModelsByProviderId(providerId)
            .map((model) => normalizeStaticModel(model, connection))
            .filter(Boolean);
          group.models.push(...staticModels);
          group.curatedCache = group.curatedCache || [];
          const { ids: curatedIds, outputAlias } = selectConnectionCuratedIds(
            customModels,
            modelAliases,
            connection
          );
          for (const entry of curatedIds) {
            const m = normalizeCuratedModel(entry, connection, outputAlias);
            if (m) group.curatedCache.push(m);
          }
        }

        for (const group of providerMap.values()) {
          group.models.push(...(group.curatedCache || []));
          delete group.curatedCache;
        }

        const normalized = Array.from(providerMap.values())
          .map((group) => {
            const models = dedupeModels(filterDisabledPickerModels(group.models, disabledByAlias))
              .sort((a, b) => String(a.name).localeCompare(String(b.name)));
            // Stamp the provider label on every model so no per-key name leaks
            // through normalize* helpers (U1).
            for (const model of models) model.providerName = group.providerName;
            // No fabricated placeholder ids: fake `<prefix>/model-id` entries leak
            // into selection and error paths. Keep empty scopes reachable so their
            // model-policy recovery link can be shown in the picker.
            return { ...group, models };
          })
          .sort((a, b) => String(a.providerName).localeCompare(String(b.providerName)));

        // Combos live outside connections, so static catalogs and curated models
        // can never surface them - prepend as their own group (fail-open: a combos
        // fetch failure only hides the group, never the providers).
        try {
          const combosRes = await fetch("/api/combos", { cache: "no-store" });
          const combosData = await combosRes.json().catch(() => ({}));
          const comboGroup = combosRes.ok
            ? buildComboGroup(combosData.combos || combosData)
            : null;
          if (comboGroup) normalized.unshift(comboGroup);
        } catch {
          // combos group omitted; providers still listed.
        }

        if (!cancelled) {
          setProviderGroups(normalized);
          if (!normalized.some((group) => group.models.length > 0)) {
            setLoadError("Providers connected but no models available.");
          }
        }
      } catch (error) {
        if (!cancelled) {
          setLoadError(textValue(error?.message) || "Failed to load providers/models.");
          setProviderGroups([]);
        }
      } finally {
        if (!cancelled) setLoadingData(false);
      }
    }

    loadData();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (renamingSessionId || deleteSessionId) return;
      if (modelMenuOpen && modelMenuRef.current && !modelMenuRef.current.contains(event.target)) closeModelMenu();
      if (historyOpen && historyMenuRef.current && !historyMenuRef.current.contains(event.target)) closeHistory();
      if (attachMenuOpen && !event.target.closest("[data-attach-menu]")) setAttachMenuOpen(false);
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [attachMenuOpen, closeHistory, closeModelMenu, deleteSessionId, historyOpen, modelMenuOpen, renamingSessionId]);

  useEffect(() => {
    const activeOverlay = deleteSessionId
      ? { ref: deleteDialogRef, close: closeDelete }
      : renamingSessionId
        ? { ref: renameDialogRef, close: closeRename }
        : modelMenuOpen
          ? { ref: modelDialogRef, close: closeModelMenu }
          : historyOpen
            ? { ref: historyMenuRef, close: closeHistory }
            : null;
    if (!activeOverlay) return undefined;
    const container = activeOverlay.ref.current;
    if (!container) return undefined;

    const focusableSelector = [
      "button:not([disabled])",
      "input:not([disabled])",
      "select:not([disabled])",
      "textarea:not([disabled])",
      "[href]",
      "[tabindex]:not([tabindex='-1'])",
    ].join(",");
    const focusables = () => Array.from(container.querySelectorAll(focusableSelector))
      .filter((element) => element.getClientRects().length > 0);
    const focusFrame = globalThis.requestAnimationFrame?.(() => {
      if (!container.contains(document.activeElement)) {
        (container.querySelector("[data-autofocus]") || focusables()[0])?.focus();
      }
    });
    const handleOverlayKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        activeOverlay.close();
        return;
      }
      if (event.key !== "Tab") return;
      const elements = focusables();
      if (elements.length === 0) {
        event.preventDefault();
        return;
      }
      const first = elements[0];
      const last = elements[elements.length - 1];
      if (!container.contains(document.activeElement)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleOverlayKeyDown, true);
    return () => {
      if (focusFrame != null) globalThis.cancelAnimationFrame?.(focusFrame);
      document.removeEventListener("keydown", handleOverlayKeyDown, true);
    };
  }, [closeDelete, closeHistory, closeModelMenu, closeRename, deleteSessionId, historyOpen, modelMenuOpen, renamingSessionId]);

  const modelIndex = useMemo(() => {
    const map = new Map();
    for (const group of providerGroups) {
      for (const model of group.models) {
        map.set(model.id, {
          ...model,
          providerId: group.providerId,
          providerName: group.providerName,
        });
      }
    }
    return map;
  }, [providerGroups]);

  const visibleGroups = useMemo(() => {
    const scopeId = pickerScopeId || activeProviderId || providerGroups[0]?.providerId || "";
    const scoped = searchAllConfigured
      ? providerGroups
      : providerGroups.filter((group) => group.providerId === scopeId);
    return filterModelGroups(scoped, modelSearch);
  }, [providerGroups, modelSearch, pickerScopeId, activeProviderId, searchAllConfigured]);

  const pickerScope = useMemo(
    () => providerGroups.find((group) => group.providerId === (pickerScopeId || activeProviderId)) || providerGroups[0] || null,
    [providerGroups, pickerScopeId, activeProviderId]
  );

  const activeProviderGroup = useMemo(() => {
    return providerGroups.find((group) => group.providerId === activeProviderId && group.models.length > 0)
      || providerGroups.find((group) => group.models.length > 0) || null;
  }, [providerGroups, activeProviderId]);

  const activeModel = useMemo(() => {
    if (activeModelId && modelIndex.has(activeModelId)) return modelIndex.get(activeModelId);
    if (activeSessionId) {
      const session = sessions.find((item) => item.id === activeSessionId);
      if (session?.modelId && modelIndex.has(session.modelId)) return modelIndex.get(session.modelId);
    }
    return activeProviderGroup?.models?.[0] || null;
  }, [activeModelId, modelIndex, activeProviderGroup, sessions, activeSessionId]);

  const currentSession = useMemo(() => sessions.find((session) => session.id === activeSessionId) || null, [sessions, activeSessionId]);

  // Reasoning variants for the active model (W11). Levels come from the shared
  // thinking-level table; "auto" sends nothing (server default applies).
  const activeThinkingLevels = useMemo(() => {
    const rm = activeModel?.requestModel || activeModel?.id || "";
    const slash = rm.indexOf("/");
    const prefix = slash > 0 ? rm.slice(0, slash) : "";
    const bare = slash > 0 ? rm.slice(slash + 1) : rm;
    if (!bare) return null;
    const fromPrefix = prefix ? getThinkingLevels(prefix, bare) : null;
    if (fromPrefix) return fromPrefix;
    const pid = activeModel?.providerId || "";
    return pid ? getThinkingLevels(pid, activeModel?.id || bare) : null;
  }, [activeModel]);
  const currentMessages = currentSession?.messages || [];
  const sessionItems = useMemo(() => [...sessions].sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()), [sessions]);
  const visibleSessionItems = useMemo(() => filterPlaygroundSessions(sessionItems, sessionQuery), [sessionItems, sessionQuery]);
  const canSend = !isSending && !!activeModel && (draft.trim().length > 0 || attachments.length > 0);

  const scrollMessagesToEnd = useCallback((behavior = "auto") => {
    const list = messageListRef.current;
    if (!list) return;
    globalThis.requestAnimationFrame?.(() => {
      list.scrollTo({ top: list.scrollHeight, behavior });
    });
  }, []);

  // Autoscroll during streaming: follow the growing assistant response.
  useEffect(() => {
    if (!isSending) return;
    scrollMessagesToEnd("auto");
  }, [isSending, streamingText, scrollMessagesToEnd]);

  // Selecting a session (old or new) lands at its last response, not the top.
  useEffect(() => {
    if (!activeSessionId || lastScrolledSessionRef.current === activeSessionId) return;
    lastScrolledSessionRef.current = activeSessionId;
    scrollMessagesToEnd("auto");
  }, [activeSessionId, currentMessages.length, scrollMessagesToEnd]);

  useEffect(() => {
    if (!sessionsLoaded || loadingData || initializedRef.current) return;
    if (providerGroups.length === 0) return;

    const savedProvider = providerGroups.find((group) => group.providerId === activeProviderId && group.models.length > 0)
      || providerGroups.find((group) => group.models.length > 0);
    if (!savedProvider) return;
    const savedModel = activeModelId && modelIndex.has(activeModelId)
      ? modelIndex.get(activeModelId)
      : savedProvider.models[0];
    if (!savedModel) return;

    if (sessions.length > 0) {
      // Land on a fresh composer, not the latest session (W09): history stays
      // in the list (History menu), but relog/navigation starts a new chat.
      // Selecting an old session (handleSelectSession) still lands on its
      // last response; this only affects the default landing state.
      const session = {
        id: createId(),
        title: "New chat",
        providerId: savedProvider.providerId,
        providerName: savedProvider.providerName,
        modelId: savedModel.id,
        modelName: savedModel.name,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        messages: [],
      };
      initializedRef.current = true;
      // A fresh empty composer is never persisted to the server (it would
      // spam history with abandoned chats); it only joins the server-synced
      // list once the first message sends.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSessions((prev) => [session, ...prev]);
      setActiveSessionId(session.id);
      setActiveProviderId(savedProvider.providerId);
      setActiveModelId(savedModel.id);
      return;
    }

    const session = {
      id: createId(),
      title: "New chat",
      providerId: savedProvider.providerId,
      providerName: savedProvider.providerName,
      modelId: savedModel.id,
      modelName: savedModel.name,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      messages: [],
    };

    initializedRef.current = true;
    setSessions([session]);
    setActiveSessionId(session.id);
    setActiveProviderId(savedProvider.providerId);
    setActiveModelId(savedModel.id);
  }, [sessionsLoaded, loadingData, providerGroups, modelIndex, sessions, activeSessionId, activeProviderId, activeModelId]);

  const updateSession = (sessionId, updater) => {
    setSessions((prev) => prev.map((session) => (session.id === sessionId ? updater(cloneSession(session)) : session)));
  };

  // Server-synced persistence (PUT/DELETE) for a session, after the local
  // state update has already applied so the composer stays responsive.
  // Failures surface through historyError without rolling back local state,
  // since the in-memory copy stays correct for the rest of this browser tab.
  const syncSessionRemote = useCallback((session) => {
    if (!session) return;
    persistSessionRemote(session).catch((error) => {
      setHistoryError(textValue(error?.message) || "Failed to save session to history.");
    });
  }, []);

  const ensureSessionForModel = (model) => {
    if (!model) return null;
    return {
      id: createId(),
      title: "New chat",
      providerId: model.providerId,
      providerName: model.providerName,
      modelId: model.id,
      modelName: model.name,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      messages: [],
    };
  };

  const handleNewChat = () => {
    const nowMs = Date.now();
    if (!activeModel || newChatCreationRef.current
      || !canCreateChat(lastChatCreatedAtRef.current, nowMs, NEW_CHAT_COOLDOWN_MS)) return false;
    newChatCreationRef.current = true;
    const session = ensureSessionForModel(activeModel);
    if (!session) {
      newChatCreationRef.current = false;
      return false;
    }
    setSessions((prev) => [session, ...prev]);
    setActiveSessionId(session.id);
    setActiveProviderId(session.providerId);
    setActiveModelId(session.modelId);
    setDraft("");
    setAttachments([]);
    setStreamingMessageId("");
    setStreamingText("");
    lastChatCreatedAtRef.current = nowMs;
    setNewChatCooldown(NEW_CHAT_COOLDOWN_SECONDS);
    return true;
  };

  const handleSelectSession = (sessionId) => {
    const session = sessions.find((item) => item.id === sessionId);
    if (!session) return;
    setActiveSessionId(sessionId);
    setActiveProviderId(session.providerId || activeProviderId);
    setActiveModelId(session.modelId || activeModelId);
    closeHistory();
  };

  const removeSessionById = (sessionId) => {
    if (!sessionId) return;
    const nextSessions = sessions.filter((session) => session.id !== sessionId);
    setSessions(nextSessions);
    deleteSessionRemote(sessionId).catch((error) => {
      setHistoryError(textValue(error?.message) || "Failed to delete session from history.");
    });
    if (activeSessionId !== sessionId) return;
    const fallback = nextSessions[0] || null;
    if (fallback) {
      setActiveSessionId(fallback.id);
      setActiveProviderId(fallback.providerId);
      setActiveModelId(fallback.modelId);
    } else {
      setActiveSessionId("");
      setActiveProviderId("");
      setActiveModelId("");
    }
  };

  const handleDeleteCurrentChat = (trigger = document.activeElement) => {
    if (!activeSessionId) return;
    deleteTriggerRef.current = trigger;
    setDeleteSessionId(activeSessionId);
  };

  const beginRenameSession = (session, trigger = document.activeElement) => {
    renameTriggerRef.current = trigger;
    setRenamingSessionId(session.id);
    setRenameDraft(session.title || "New chat");
  };

  const commitRenameSession = (sessionId) => {
    const title = makeSessionTitle(renameDraft);
    const updatedAt = new Date().toISOString();
    updateSession(sessionId, (session) => ({ ...session, title, updatedAt }));
    const renamed = sessions.find((session) => session.id === sessionId);
    if (renamed) syncSessionRemote({ ...renamed, title, updatedAt });
    closeRename();
  };

  const handleSelectProvider = (providerId) => {
    const group = providerGroups.find((item) => item.providerId === providerId);
    if (!group || group.models.length === 0) return;
    const nextModel = group.models[0];

    const current = sessions.find((session) => session.id === activeSessionId);
    if (current && current.messages.length > 0) {
      const session = ensureSessionForModel(nextModel);
      if (!session) return;
      setSessions((prev) => [session, ...prev]);
      setActiveSessionId(session.id);
    } else if (current) {
      setSessions((prev) => prev.map((item) => (item.id === current.id ? {
        ...item,
        providerId: group.providerId,
        providerName: group.providerName,
        modelId: nextModel.id,
        modelName: nextModel.name,
      } : item)));
      setActiveSessionId(current.id);
    }

    setActiveProviderId(group.providerId);
    setActiveModelId(nextModel.id);
    closeModelMenu();
  };

  const handleSelectModel = (modelId) => {
    const model = modelIndex.get(modelId);
    if (!model) return;

    const current = sessions.find((session) => session.id === activeSessionId);
    if (current && current.messages.length > 0) {
      const session = ensureSessionForModel(model);
      if (!session) return;
      setSessions((prev) => [session, ...prev]);
      setActiveSessionId(session.id);
    } else if (current) {
      setSessions((prev) => prev.map((item) => (item.id === current.id ? {
        ...item,
        providerId: model.providerId,
        providerName: model.providerName,
        modelId: model.id,
        modelName: model.name,
      } : item)));
      setActiveSessionId(current.id);
    } else {
      const session = ensureSessionForModel(model);
      if (!session) return;
      setSessions((prev) => [session, ...prev]);
      setActiveSessionId(session.id);
    }

    setActiveProviderId(model.providerId);
    setActiveModelId(model.id);
    closeModelMenu();
    setThinkingLevel("auto");
  };

  const handleAttachFiles = async (event) => {
    const files = Array.from(event.target.files || []);
    if (files.length === 0) return;

    const images = files.filter((file) => file.type.startsWith("image/"));
    if (images.length === 0) {
      event.target.value = "";
      return;
    }

    const converted = await Promise.all(images.map(async (file) => ({
      id: createId(),
      name: file.name,
      type: file.type,
      size: file.size,
      dataUrl: await fileToDataUrl(file),
    })));

    setAttachments((prev) => [...prev, ...converted]);
    event.target.value = "";
  };

  const removeAttachment = (attachmentId) => {
    setAttachments((prev) => prev.filter((attachment) => attachment.id !== attachmentId));
  };

  const MAX_TEXT_BYTES = 256 * 1024;

  const readFileAsText = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("read failed"));
    reader.readAsText(file);
  });

  const handleAttachTextFiles = async (event) => {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    if (files.length === 0) return;
    const converted = [];
    for (const file of files) {
      if (file.size > MAX_TEXT_BYTES) continue;
      try {
        converted.push({
          id: createId(),
          name: file.name,
          type: file.type || "text/plain",
          kind: "text",
          text: await readFileAsText(file),
        });
      } catch {
        // unreadable file skipped, like unsupported types below.
      }
    }
    if (converted.length > 0) setAttachments((prev) => [...prev, ...converted]);
  };

  const handleStop = () => {
    abortRef.current?.abort();
  };

  const sendFromContext = async ({ sessionId, session, model, contextMessages, titleSeed = "" }) => {
    if (!session || !model || !Array.isArray(contextMessages)) return;

    const assistantMessageId = createId();
    const assistantMessage = {
      id: assistantMessageId,
      role: "assistant",
      content: "",
      reasoning: "",
      modelId: model.requestModel || model.id,
      modelName: model.name,
      createdAt: new Date().toISOString(),
      status: "streaming",
    };
    const nextMessages = [...contextMessages, assistantMessage];
    const derivedTitleSeed = titleSeed || lastUserMessageText(contextMessages) || "Attachment";
    const sessionAfterMessage = {
      ...session,
      providerId: model.providerId,
      providerName: model.providerName,
      modelId: model.id,
      modelName: model.name,
      messages: nextMessages,
      updatedAt: new Date().toISOString(),
      title: session.title === "New chat" ? makeSessionTitle(derivedTitleSeed) : session.title,
    };
    setSessions((prev) => {
      const exists = prev.some((item) => item.id === sessionId);
      return exists
        ? prev.map((item) => (item.id === sessionId ? sessionAfterMessage : item))
        : [sessionAfterMessage, ...prev];
    });
    setActiveSessionId(sessionId);
    syncSessionRemote(sessionAfterMessage);
    setIsSending(true);
    setStreamingMessageId(assistantMessageId);
    setStreamingText("");
    setStreamingReasoning("");
    setInspectedMessageId("");
    abortRef.current?.abort();
    abortRef.current = new AbortController();
    const startedAt = nowPerf();

    const requestMessages = contextMessages.map((message) => ({
      role: message.role,
      content: message.role === "user" ? buildUserContent(message) : message.content,
    }));

    try {
      const response = await fetch("/api/dashboard/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
        },
        body: JSON.stringify({
          model: model.requestModel || model.id,
          messages: requestMessages,
          stream: true,
          ...(thinkingLevel !== "auto" ? { reasoning_effort: thinkingLevel } : {}),
          ...normalizeGenerationParams(generationParams),
        }),
        signal: abortRef.current.signal,
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(textValue(errorData.error || errorData.message || `Request failed (${response.status})`));
      }

      const reader = response.body?.getReader();
      if (!reader) {
        const data = await response.json().catch(() => ({}));
        const fallbackText = textValue(data?.choices?.[0]?.message?.content || data?.output_text || data?.error || data?.message || "");
        const finishedAt = new Date().toISOString();
        const finishedMessages = nextMessages.map((message) => (message.id === assistantMessageId
          ? { ...message, content: fallbackText, status: "done" }
          : message));
        updateSession(sessionId, (currentSession) => ({ ...currentSession, messages: finishedMessages, updatedAt: finishedAt }));
        syncSessionRemote({ ...sessionAfterMessage, messages: finishedMessages, updatedAt: finishedAt });
        return;
      }

      const decoder = new TextDecoder();
      let buffer = "";
      let assistantText = "";
      let reasoningText = "";
      let usage = null;
      let firstTokenAt = null;
      let reasoningStartedAt = null;
      let reasoningEndedAt = null;

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() || "";

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data:")) continue;

          const payload = trimmed.slice(5).trim();
          if (!payload || payload === "[DONE]") continue;

          try {
            const chunk = JSON.parse(payload);
            if (chunk?.usage) usage = chunk.usage;

            const reasoningDelta = readAssistantReasoning(chunk);
            if (reasoningDelta) {
              const now = nowPerf();
              if (reasoningStartedAt == null) reasoningStartedAt = now;
              reasoningEndedAt = now;
              reasoningText += reasoningDelta;
              setStreamingReasoning(reasoningText);
              updateSession(sessionId, (currentSession) => ({
                ...currentSession,
                messages: currentSession.messages.map((message) => (
                  message.id === assistantMessageId
                    ? { ...message, reasoning: reasoningText, status: "streaming" }
                    : message
                )),
                updatedAt: new Date().toISOString(),
              }));
            }

            const text = readAssistantText(chunk);
            if (!text) continue;
            const now = nowPerf();
            if (firstTokenAt == null) firstTokenAt = now;
            if (reasoningStartedAt != null && reasoningEndedAt == null) reasoningEndedAt = now;
            assistantText += text;
            setStreamingText(assistantText);
            updateSession(sessionId, (currentSession) => ({
              ...currentSession,
              messages: currentSession.messages.map((message) => (
                message.id === assistantMessageId
                  ? { ...message, content: assistantText, status: "streaming" }
                  : message
              )),
              updatedAt: new Date().toISOString(),
            }));
          } catch {
            // Ignore malformed chunks.
          }
        }
      }

      const totalMs = Math.round(nowPerf() - startedAt);
      const ttftMs = firstTokenAt != null ? Math.round(firstTokenAt - startedAt) : null;
      const reasoningMs = reasoningStartedAt != null
        ? Math.round((reasoningEndedAt ?? nowPerf()) - reasoningStartedAt)
        : null;
      const doneAt = new Date().toISOString();
      const title = sessionAfterMessage.title === "New chat" ? makeSessionTitle(derivedTitleSeed) : sessionAfterMessage.title;
      const doneMessages = nextMessages.map((message) => (message.id === assistantMessageId ? {
        ...message,
        content: assistantText || message.content,
        reasoning: reasoningText || message.reasoning || "",
        reasoningMs,
        status: "done",
        metrics: { ttftMs, totalMs, usage },
      } : message));
      updateSession(sessionId, (currentSession) => ({ ...currentSession, messages: doneMessages, updatedAt: doneAt, title }));
      syncSessionRemote({ ...sessionAfterMessage, messages: doneMessages, updatedAt: doneAt, title });
    } catch (error) {
      if (error.name !== "AbortError") {
        const errorText = textValue(error?.message || error);
        const erroredAt = new Date().toISOString();
        const erroredMessages = nextMessages.map((message) => (message.id === assistantMessageId
          ? { ...message, status: "error", error: errorText, content: "" }
          : message));
        updateSession(sessionId, (currentSession) => ({ ...currentSession, messages: erroredMessages, updatedAt: erroredAt }));
        syncSessionRemote({ ...sessionAfterMessage, messages: erroredMessages, updatedAt: erroredAt });
      }
    } finally {
      setIsSending(false);
      setStreamingMessageId("");
      setStreamingText("");
      setStreamingReasoning("");
      abortRef.current = null;
    }
  };

  const sendMessage = async () => {
    const model = activeModel || activeProviderGroup?.models?.[0] || null;
    if (!model) return;

    const userText = draft.trim();
    if (!userText && attachments.length === 0) return;

    let sessionId = activeSessionId;
    let session = sessions.find((item) => item.id === sessionId);
    if (!session) {
      session = ensureSessionForModel(model);
      if (!session) return;
      sessionId = session.id;
    }

    const userMessage = {
      id: createId(),
      role: "user",
      content: userText,
      attachments: attachments.map((attachment) => ({
        id: attachment.id,
        name: attachment.name,
        type: attachment.type,
        dataUrl: attachment.dataUrl,
        ...(attachment.kind === "text" ? { kind: "text", text: attachment.text } : {}),
      })),
      createdAt: new Date().toISOString(),
    };

    const contextMessages = [...(session.messages || []), userMessage];
    const titleSeed = userText || attachments[0]?.name || "Attachment";
    setDraft("");
    setAttachments([]);
    await sendFromContext({ sessionId, session, model, contextMessages, titleSeed });
  };

  const copyMessage = async (message) => {
    if (!message || isSending) return;
    const text = textValue(message.content);
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMessageId(message.id);
      setTimeout(() => setCopiedMessageId((current) => (current === message.id ? "" : current)), 1800);
    } catch {
      /* clipboard may be unavailable */
    }
  };

  const startEditMessage = (message) => {
    if (!message || isSending) return;
    setEditingMessageId(message.id);
    setEditDraft(textValue(message.content));
    setInspectedMessageId("");
  };

  const cancelEditMessage = () => {
    setEditingMessageId("");
    setEditDraft("");
  };

  const saveEditedMessage = async (messageId, submit) => {
    if (!currentSession || isSending) return;
    const index = findMessageIndex(currentSession.messages, messageId);
    if (index < 0) return;
    const target = currentSession.messages[index];
    const nextContent = editDraft.trim();
    const targetAttachments = Array.isArray(target.attachments) ? target.attachments : [];
    if (target.role === "assistant" && !nextContent) return;
    if (target.role === "user" && !nextContent && targetAttachments.length === 0) return;

    if (submit && target.role === "user") {
      const model = activeModel;
      if (!model) return;
      const updatedMessages = updateMessageContent(currentSession.messages, messageId, nextContent);
      const contextMessages = updatedMessages.slice(0, index + 1);
      setEditingMessageId("");
      setEditDraft("");
      await sendFromContext({
        sessionId: currentSession.id,
        session: { ...currentSession, messages: updatedMessages },
        model,
        contextMessages,
        titleSeed: nextContent || targetAttachments[0]?.name || "Attachment",
      });
      return;
    }

    const updatedMessages = updateMessageContent(currentSession.messages, messageId, nextContent);
    const updatedAt = new Date().toISOString();
    updateSession(currentSession.id, (session) => ({ ...session, messages: updatedMessages, updatedAt }));
    syncSessionRemote({ ...currentSession, messages: updatedMessages, updatedAt });
    setEditingMessageId("");
    setEditDraft("");
  };

  const regenerateFromMessage = async (messageId) => {
    if (!currentSession || isSending) return;
    const model = activeModel;
    if (!model) return;
    const contextMessages = buildRegeneratePrefix(currentSession.messages, messageId);
    if (!contextMessages) return;
    setEditingMessageId("");
    setEditDraft("");
    setInspectedMessageId("");
    await sendFromContext({
      sessionId: currentSession.id,
      session: { ...currentSession, messages: contextMessages, updatedAt: new Date().toISOString() },
      model,
      contextMessages,
      titleSeed: lastUserMessageText(contextMessages),
    });
  };

  const deleteMessage = (messageId) => {
    if (!currentSession || isSending) return;
    const updatedMessages = removeMessageFromList(currentSession.messages, messageId);
    const updatedAt = new Date().toISOString();
    updateSession(currentSession.id, (session) => ({ ...session, messages: updatedMessages, updatedAt }));
    syncSessionRemote({ ...currentSession, messages: updatedMessages, updatedAt });
    setEditingMessageId((current) => (current === messageId ? "" : current));
    setEditDraft("");
    setInspectedMessageId((current) => (current === messageId ? "" : current));
  };

  const editErrorPrompt = (messageId) => {
    if (!currentSession) return;
    const index = findMessageIndex(currentSession.messages, messageId);
    const previousUser = findPreviousUserMessage(currentSession.messages, index);
    if (previousUser) startEditMessage(previousUser);
  };

  const toggleInspectMessage = (messageId) => {
    setInspectedMessageId((current) => (current === messageId ? "" : messageId));
  };

  const updateGenerationParam = (key, value) => {
    const next = { ...generationParams, [key]: value };
    setGenerationParams(next);
    try {
      globalThis.localStorage?.setItem(PLAYGROUND_PREFS_KEY, JSON.stringify(next));
    } catch {
      /* storage may be unavailable */
    }
  };

  const resetGenerationParams = () => {
    const next = { temperature: "", top_p: "", max_tokens: "" };
    setGenerationParams(next);
    try {
      globalThis.localStorage?.setItem(PLAYGROUND_PREFS_KEY, JSON.stringify(next));
    } catch {
      /* storage may be unavailable */
    }
  };
  const handleKeyDown = (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (canSend) sendMessage();
    }
  };

  const applyExamplePrompt = (prompt) => {
    setDraft(prompt);
    globalThis.requestAnimationFrame?.(() => composerRef.current?.focus());
  };

  const handleScopeKeyDown = (event, index) => {
    let next = index;
    if (event.key === "Home") next = 0;
    else if (event.key === "End") next = providerGroups.length - 1;
    else if (event.key === "ArrowDown" || event.key === "ArrowRight") next = (index + 1) % providerGroups.length;
    else if (event.key === "ArrowUp" || event.key === "ArrowLeft") next = (index - 1 + providerGroups.length) % providerGroups.length;
    else return;
    event.preventDefault();
    setPickerScopeId(providerGroups[next].providerId);
    setSearchAllConfigured(false);
    event.currentTarget.parentElement.querySelectorAll("button")[next]?.focus();
  };

  const modelLabel = activeModel ? `${activeModel.name}` : "Select model";
  const modelSubLabel = activeModel ? activeModel.requestModel : "Choose from connected providers";
  const configProviderName = loadingData ? "Loading" : activeModel?.providerName || activeProviderGroup?.providerName || "N/A";
  const configModelName = loadingData ? "Loading" : activeModel?.name || "N/A";
  const configRequestModel = loadingData ? "Loading" : activeModel?.requestModel || activeModel?.id || "N/A";
  const configThinkingLevel = activeThinkingLevels ? thinkingLevel : "N/A";
  const configSessionTitle = currentSession?.title || "New chat";
  const configSessionUpdated = currentSession?.updatedAt
    ? `Updated ${formatRelativeTime(currentSession.updatedAt)} ago`
    : "Not recorded";

  return (
    <div className="playground-shell relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-[var(--bg)] text-[var(--text)]" role="region" aria-label="Playground routing instrument">
      <div className="playground-split relative mx-auto grid h-full min-h-0 w-full max-w-[var(--layout-content-max)] flex-1 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_19rem] xl:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="relative flex min-h-0 min-w-0 flex-col lg:col-start-1 lg:row-start-1">
          <header className="playground-header flex shrink-0 flex-col gap-3 border-b border-[var(--border)] bg-[var(--surface)] px-4 py-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <p className="m-0 text-micro font-semibold uppercase tracking-[0.04em] text-[var(--accent)]">Playground</p>
              <h1 className="page-title text-title font-semibold tracking-[-0.02em] text-[var(--text)]">Playground</h1>
              <p className="mt-1 max-w-prose text-sm leading-5 text-[var(--text-muted)]">Send a prompt through a connected model and inspect the response.</p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <button ref={historyTriggerRef} type="button" onClick={() => setHistoryOpen(true)} className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface-raised)] px-3 text-sm font-medium text-[var(--text)] transition-colors hover:bg-[var(--surface-hover)]" aria-label="Open session history">
                <Icon name="history" className="text-[18px]" />
                <span>History</span>
              </button>
              <Button variant="secondary" size="sm" icon="add" onClick={handleNewChat} disabled={!activeModel || newChatCooldown > 0}>{newChatCooldown > 0 ? `New (${newChatCooldown}s)` : "New chat"}</Button>
            </div>
          </header>
          <div className="playground-controls flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface)] px-4 py-3">
            <div ref={modelMenuRef} className="relative min-w-0 max-w-full">
              <button ref={modelTriggerRef} type="button" aria-haspopup="dialog" aria-expanded={modelMenuOpen} onClick={() => { if (modelMenuOpen) closeModelMenu(); else { setPickerScopeId(activeProviderId || providerGroups[0]?.providerId || ""); setModelMenuOpen(true); } }} className="flex min-h-11 max-w-[min(62vw,32rem)] items-center gap-3 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface-raised)] px-3 text-left text-[var(--text)] hover:bg-[var(--surface-hover)]">
                <Icon name="route" className="text-[18px] text-[var(--accent)]" /><span className="min-w-0"><span className="block truncate text-sm font-semibold">{modelLabel}</span><span className="data-text block truncate text-micro text-[var(--text-muted)]">{modelSubLabel}</span></span><Icon name="expand_more" className="text-[18px]" />
              </button>
              {modelMenuOpen ? <div ref={modelDialogRef} role="dialog" aria-modal="true" aria-label="Choose a model" className="fixed inset-4 z-[var(--z-popover)] flex min-h-0 flex-col overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border-strong)] bg-[var(--surface-raised)] shadow-[var(--shadow-modal)] sm:absolute sm:inset-auto sm:start-0 sm:top-[calc(100%+8px)] sm:h-[min(66vh,620px)] sm:w-[min(680px,calc(100vw-2rem))]">
                <div className="flex items-center gap-2 border-b border-[var(--border)] p-3"><label className="sr-only" htmlFor="playground-model-search">Search models</label><input id="playground-model-search" autoFocus value={modelSearch} onChange={(e) => setModelSearch(e.target.value)} placeholder={searchAllConfigured ? "Search all configured models" : `Search ${pickerScope?.providerName || "current scope"}`} className="h-11 min-w-0 flex-1 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm text-[var(--text)] outline-none focus:border-[var(--accent)]" /><button type="button" onClick={closeModelMenu} className="grid size-11 shrink-0 place-items-center rounded-[var(--radius-control)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]" aria-label="Close model picker"><Icon name="close" /></button></div>
                <label className="flex min-h-11 items-center gap-2 border-b border-[var(--border)] px-3 text-xs text-[var(--text-muted)]"><input type="checkbox" checked={searchAllConfigured} onChange={(event) => setSearchAllConfigured(event.target.checked)} />Search all configured</label>
                <div className="grid min-h-0 flex-1 grid-cols-[minmax(120px,34%)_minmax(0,1fr)]">
                  <nav aria-label="Model provider scopes" className="overflow-y-auto border-e border-[var(--border)] bg-[var(--surface-muted)] p-2">{providerGroups.map((group, index) => <button key={group.providerId} type="button" onKeyDown={(event) => handleScopeKeyDown(event, index)} aria-pressed={!searchAllConfigured && pickerScope?.providerId === group.providerId} onClick={() => { setPickerScopeId(group.providerId); setSearchAllConfigured(false); }} className={`mb-1 flex min-h-11 w-full items-center justify-between gap-2 rounded-[var(--radius-compact)] px-2 text-left text-sm ${pickerScope?.providerId === group.providerId && !searchAllConfigured ? "bg-[var(--accent-wash)] text-[var(--accent)]" : "text-[var(--text-muted)] hover:bg-[var(--surface-hover)]"}`}><span className="min-w-0 break-words">{group.providerName}</span><span className="data-text text-micro tabular-nums">{group.models.length}</span></button>)}</nav>
                  <div className="min-h-0 overflow-y-auto p-2">{loadingData ? <div className="space-y-2" role="status" aria-busy="true"><span className="sr-only">Loading models</span>{Array.from({ length: 5 }, (_, index) => <div key={index} className="h-12 rounded-[var(--radius-compact)] opacity-100 starting:opacity-50 motion-reduce:transition-none transition-opacity duration-[var(--duration-fast)] ease-[var(--ease-enter)] bg-[var(--surface-muted)]" />)}</div> : !visibleGroups.some((group) => group.models.length > 0) ? <div className="p-4 text-sm text-[var(--text-muted)]"><p>{modelSearch ? "No models match this search." : "No picked models in this provider."}</p>{!modelSearch ? <Link href="/dashboard/providers" className="mt-3 inline-flex min-h-11 items-center text-[var(--accent)] underline underline-offset-2">Open provider model policy</Link> : null}</div> : visibleGroups.map((group) => <section key={group.providerId} className="mb-3"><header className="flex items-center justify-between border-b border-[var(--border)] px-2 py-2"><h3 className="text-sm font-semibold text-[var(--text)]">{group.providerName}</h3><span className="data-text text-micro text-[var(--text-muted)]">{group.models.length} picked</span></header>{group.models.map((model, index) => <button key={model.id} type="button" onClick={() => handleSelectModel(model.id)} className={`flex min-h-12 w-full items-center gap-3 rounded-[var(--radius-compact)] px-2 py-2 text-left ${model.id === activeModelId ? "bg-[var(--accent-wash)]" : "hover:bg-[var(--surface-hover)]"}`}><span className="data-text w-6 text-micro text-[var(--text-muted)]">{String(index + 1).padStart(2, "0")}</span><span className="min-w-0 flex-1"><span className="block break-words text-sm text-[var(--text)]">{model.name}</span><span title={model.requestModel} className="data-text block truncate text-micro text-[var(--text-muted)]">{model.requestModel}</span></span><span className="text-micro text-[var(--text-muted)]">{model.source === "combo" ? "Route" : "Chat"}</span>{model.id === activeModelId ? <Icon name="check_circle" className="text-[18px] text-[var(--accent)]" /> : null}</button>)}</section>)}</div>
                </div>
              </div> : null}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {activeThinkingLevels ? <select value={thinkingLevel} onChange={(e) => setThinkingLevel(e.target.value)} aria-label="Thinking level" className="h-11 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm text-[var(--text)]"><option value="auto">Thinking: Auto</option>{activeThinkingLevels.map((level) => <option key={level} value={level}>{level}</option>)}</select> : null}
              <span className="data-text hidden max-w-[16rem] truncate rounded-[var(--radius-pill)] border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-1 text-micro text-[var(--text-muted)] sm:inline-flex" title={activeModel ? `${activeModel.providerName} / ${activeModel.requestModel || activeModel.id}` : "No model selected"}>
                {activeModel ? `${activeModel.providerName} / ${activeModel.requestModel || activeModel.id}` : "No model selected"}
              </span>
            </div>
          </div>

          {historyOpen ? <div className="fixed inset-0 z-[var(--z-drawer)]"><button type="button" aria-label="Close history" onClick={closeHistory} className="absolute inset-0 bg-[var(--overlay)]" /><div ref={historyMenuRef} role="dialog" aria-modal="true" aria-label="Session history" className="playground-history-sheet absolute inset-y-0 start-0 flex w-[min(88vw,320px)] flex-col border-e border-[var(--border-strong)] bg-[var(--surface-raised)] shadow-[var(--shadow-modal)]"><div className="flex min-h-16 items-center justify-between border-b border-[var(--border)] px-4"><h2 className="text-lg font-semibold text-[var(--text)]">Sessions</h2><button type="button" aria-label="Close history" onClick={closeHistory} className="grid size-11 place-items-center rounded-[var(--radius-control)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"><Icon name="close" /></button></div><div className="border-b border-[var(--border)] p-3"><Button fullWidth icon="add" disabled={!activeModel || newChatCooldown > 0} onClick={() => { if (handleNewChat()) closeHistory(); }}>{newChatCooldown > 0 ? `New chat (${newChatCooldown}s)` : "New chat"}</Button><label className="relative mt-2 block"><span className="sr-only">Search sessions</span><input id="playground-session-search" type="search" value={sessionQuery} onChange={(event) => setSessionQuery(event.target.value)} placeholder="Search sessions" className="min-h-11 w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm text-[var(--text)] placeholder:text-[var(--input-placeholder)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring-color)]" /></label></div><div className="flex-1 overflow-y-auto p-2">{visibleSessionItems.length === 0 ? <p className="px-3 py-4 text-sm text-[var(--text-muted)]">{sessionItems.length ? "No sessions match your search." : "No sessions yet. Choose a model and start a new chat."}</p> : null}{visibleSessionItems.map((session) => <div key={session.id} className="flex items-center gap-1 px-2 py-2"><button type="button" onClick={() => handleSelectSession(session.id)} className="min-h-11 min-w-0 flex-1 rounded-[var(--radius-compact)] px-1 text-left"><span className="block truncate text-sm font-medium text-[var(--text)]">{session.title}</span><span className="data-text text-micro text-[var(--text-muted)]">{formatRelativeTime(session.updatedAt)} · {session.modelName}</span></button><button type="button" onClick={(event) => beginRenameSession(session, event.currentTarget)} aria-label={`Rename ${session.title}`} className="grid size-11 shrink-0 place-items-center rounded-[var(--radius-compact)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"><Icon name="edit" className="text-[18px]" /></button><button type="button" onClick={(event) => { deleteTriggerRef.current = event.currentTarget; setDeleteSessionId(session.id); }} aria-label={`Delete ${session.title}`} className="grid size-11 shrink-0 place-items-center rounded-[var(--radius-compact)] text-[var(--danger)] hover:bg-[var(--danger-wash)]"><Icon name="delete" className="text-[18px]" /></button></div>)}</div></div></div> : null}
                  {historyError ? (
          <LoadFailedState
            className="mx-4 mt-4"
            title="Couldn't load session history"
            message={historyError}
            onRetry={retryHistoryLoad}
            retrying={historyRetrying}
          />
        ) : null}

                  {loadError ? (
          <div role="alert" className="mx-4 mt-4 rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-wash)] px-4 py-3 text-[var(--danger)]">
            <div className="flex items-start gap-3">
              <Icon name="error" className="text-[20px]" />
              <div><p className="text-sm leading-6">{loadError}</p>{loadError.includes("expired") ? <Link href="/login" className="mt-2 inline-flex min-h-11 items-center font-medium underline">Log in again</Link> : loadError.startsWith("No providers") ? <Link href="/dashboard/providers" className="mt-2 inline-flex min-h-11 items-center font-medium underline">Open providers</Link> : <button type="button" onClick={() => window.location.reload()} className="mt-2 inline-flex min-h-11 items-center font-medium underline">Retry</button>}</div>
            </div>
          </div>
        ) : null}

                  <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <div ref={messageListRef} className="flex-1 overflow-y-auto py-4">
            {currentMessages.length === 0 ? (
              <div className="playground-empty flex min-h-[46vh] items-center justify-center px-4 py-8 text-center">
                <div className="w-full max-w-xl min-w-0">
                  <div className="mx-auto flex size-12 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-raised)] text-[var(--accent)] shadow-[var(--shadow-panel)]">
                    <Icon name="chat" className="text-[30px]" />
                  </div>
                  <div className="mt-4 space-y-2">
                    <h2 className="m-0 text-xl font-semibold text-[var(--text)]">Start a conversation</h2>
                    <p className="mx-auto m-0 max-w-md text-sm leading-6 text-[var(--text-muted)]">
                      Choose a connected model, attach supported input, then inspect response timing and token metrics.
                    </p>
                  </div>
                  <section className="mt-5" aria-labelledby="playground-examples-title">
                    <h3 id="playground-examples-title" className="m-0 text-micro font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">Example prompts</h3>
                    <div className="mt-2 grid gap-2 text-start sm:grid-cols-3">
                      {EXAMPLE_PROMPTS.map((prompt, index) => (
                        <button
                          key={prompt}
                          type="button"
                          onClick={() => applyExamplePrompt(prompt)}
                          className="playground-example group min-h-11 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] p-3 text-start transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)] hover:border-[var(--accent)] hover:bg-[var(--surface-hover)]"
                        >
                          <span className="data-text mb-1 block text-micro text-[var(--accent)]" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
                          <span className="block break-words text-sm leading-5 text-[var(--text)]">{prompt}</span>
                        </button>
                      ))}
                    </div>
                  </section>
                </div>
              </div>
            ) : null}

            <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4">
              {currentMessages.map((message) => {
                const isUser = message.role === "user";
                const isAssistant = message.role === "assistant";
                const isStreaming = isAssistant && message.id === streamingMessageId && message.status === "streaming";
                const isEditing = editingMessageId === message.id;
                const content = textValue(message.content) || (isAssistant && isStreaming ? streamingText : "");
                const reasoning = textValue(message.reasoning) || (isAssistant && isStreaming ? streamingReasoning : "");
                const errorText = message.status === "error" ? (textValue(message.error) || content) : "";
                const canRegenerate = !isSending && !!buildRegeneratePrefix(currentMessages, message.id);
                const actorName = isUser ? "You" : (message.modelName || activeModel?.name || "Assistant");
                const inspectData = {
                  id: message.id,
                  role: message.role,
                  model: message.modelName || message.modelId || null,
                  status: message.status || "done",
                  createdAt: message.createdAt || null,
                  metrics: message.metrics || null,
                  reasoningMs: message.reasoningMs ?? null,
                  content: textValue(message.content),
                  reasoning: textValue(message.reasoning) || null,
                };

                return (
                  <div key={message.id} className={`mb-5 flex w-full ${isUser ? "justify-end" : "justify-start"}`}>
                    <div className={`max-w-[min(88%,42rem)] min-w-0 ${isUser ? "rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-muted)] px-4 py-3 text-[var(--text)]" : "text-[var(--text)]"}`}>
                      <div className="mb-1 flex items-center justify-between gap-3">
                        <span className="text-xs font-semibold text-[var(--text-muted)]">{actorName}</span>
                        {isAssistant && message.modelId ? <span className="data-text truncate text-micro text-[var(--text-muted)]">{message.modelId}</span> : null}
                      </div>

                      {message.attachments?.length ? (
                        <div className="mb-3 mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                          {message.attachments.map((attachment) => (
                            attachment?.dataUrl ? (
                            <a key={attachment.id} href={attachment.dataUrl} target="_blank" rel="noreferrer" className="block min-h-11 overflow-hidden rounded-[var(--radius-compact)] border border-[var(--border)] bg-[var(--surface-muted)]">
                              <img src={attachment.dataUrl} alt={attachment.name} className="h-28 w-full object-cover" loading="lazy" decoding="async" />
                            </a>
                            ) : (
                            <span key={attachment.id} title={attachment.name} className="flex min-h-11 items-center gap-2 overflow-hidden rounded-[var(--radius-compact)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-xs text-[var(--text-muted)]">
                              <Icon name="description" className="text-[16px]" />
                              <span className="truncate">{attachment.name}</span>
                            </span>
                            )
                          ))}
                        </div>
                      ) : null}

                      {reasoning ? (
                        <details className="mb-2 rounded-[var(--radius-compact)] border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3 py-2" open={isStreaming && !content}>
                          <summary className="cursor-pointer text-xs font-medium text-[var(--text-muted)]">
                            Reasoning{Number.isFinite(message.reasoningMs) ? ` · ${(message.reasoningMs / 1000).toFixed(1)}s` : ""}
                          </summary>
                          <div className="mt-2 whitespace-pre-wrap break-words font-[var(--font-data)] text-xs leading-5 text-[var(--text-muted)]">{reasoning}</div>
                        </details>
                      ) : null}

                      {isEditing ? (
                        <div className="space-y-2">
                          <label className="sr-only" htmlFor={`playground-edit-${message.id}`}>Edit message</label>
                          <textarea
                            id={`playground-edit-${message.id}`}
                            value={editDraft}
                            onChange={(event) => setEditDraft(event.target.value)}
                            rows={Math.min(8, Math.max(2, editDraft.split("\n").length))}
                            className="min-h-[88px] w-full resize-y rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2 text-sm leading-6 text-[var(--text)] outline-none focus:border-[var(--accent)]"
                          />
                          <div className="flex flex-wrap items-center gap-2">
                            <Button size="sm" variant="secondary" onClick={() => saveEditedMessage(message.id, false)} disabled={isSending}>Save</Button>
                            {isUser ? <Button size="sm" onClick={() => saveEditedMessage(message.id, true)} disabled={isSending}>Save & submit</Button> : null}
                            <Button size="sm" variant="ghost" onClick={cancelEditMessage}>Cancel</Button>
                          </div>
                        </div>
                      ) : message.status === "error" ? (
                        <div className="rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-wash)] px-3 py-2 text-sm text-[var(--danger)]" role="alert">
                          <p className="m-0 whitespace-pre-wrap break-words">{errorText || "Request failed."}</p>
                          <div className="mt-2 flex flex-wrap items-center gap-0.5">
                            {canRegenerate ? <MessageActionButton icon="refresh" onClick={() => regenerateFromMessage(message.id)}>Retry</MessageActionButton> : null}
                            {isAssistant ? <MessageActionButton icon="edit" onClick={() => editErrorPrompt(message.id)}>Edit prompt</MessageActionButton> : null}
                            <MessageActionButton icon="delete" danger onClick={() => deleteMessage(message.id)}>Delete</MessageActionButton>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="whitespace-pre-wrap break-words text-md text-[var(--text)]">
                            {content || (isAssistant && isStreaming && reasoning ? "Thinking…" : "")}
                            {isAssistant && isStreaming && !streamingText ? <span aria-hidden="true" className="data-text ml-0.5 inline-block text-[var(--accent)]">▋</span> : null}
                          </div>
                          {isAssistant && message.status === "done" && message.metrics ? (
                            <div className="data-text mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-micro text-[var(--text-muted)]">
                              {message.metrics.ttftMs != null ? <span>TTFT {message.metrics.ttftMs}ms</span> : null}
                              <span>Total {message.metrics.totalMs}ms</span>
                              {message.metrics.usage ? (
                                <span>
                                  in {message.metrics.usage.prompt_tokens ?? message.metrics.usage.input_tokens ?? 0}
                                  {" · "}
                                  out {message.metrics.usage.completion_tokens ?? message.metrics.usage.output_tokens ?? 0}
                                </span>
                              ) : null}
                            </div>
                          ) : null}
                          {!isStreaming ? (
                            <div className="mt-2 flex flex-wrap items-center gap-0.5">
                              {content || reasoning ? (
                                <MessageActionButton icon={copiedMessageId === message.id ? "check" : "content_copy"} onClick={() => copyMessage(message)}>
                                  {copiedMessageId === message.id ? "Copied" : "Copy"}
                                </MessageActionButton>
                              ) : null}
                              <MessageActionButton icon="edit" onClick={() => startEditMessage(message)}>Edit</MessageActionButton>
                              {isAssistant && canRegenerate ? <MessageActionButton icon="refresh" onClick={() => regenerateFromMessage(message.id)}>Regenerate</MessageActionButton> : null}
                              {isUser && canRegenerate ? <MessageActionButton icon="refresh" onClick={() => regenerateFromMessage(message.id)}>Resend</MessageActionButton> : null}
                              <MessageActionButton icon={inspectedMessageId === message.id ? "expand_less" : "info"} onClick={() => toggleInspectMessage(message.id)}>Inspect</MessageActionButton>
                              <MessageActionButton icon="delete" danger onClick={() => deleteMessage(message.id)}>Delete</MessageActionButton>
                            </div>
                          ) : null}
                          {inspectedMessageId === message.id ? (
                            <pre className="mt-2 max-h-72 overflow-auto rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-muted)] p-3 font-[var(--font-data)] text-xs leading-5 text-[var(--text-muted)]">{JSON.stringify(inspectData, null, 2)}</pre>
                          ) : null}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

                      <div className="playground-composer-wrap sticky bottom-0 z-[var(--z-sticky)] shrink-0 border-t border-[var(--border)] bg-[var(--bg)] pb-[env(safe-area-inset-bottom)] pt-2">
            {attachments.length > 0 ? (
              <div className="mx-auto mb-3 flex w-full max-w-3xl flex-wrap gap-2 px-4">
                {attachments.map((attachment) => (
                  <div key={attachment.id} className="flex items-center gap-2 rounded-[var(--radius-pill)] border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-1.5">
                    <span className="data-text max-w-[12rem] truncate text-xs text-[var(--text-muted)]">{attachment.name}</span>
                    <button type="button" onClick={() => removeAttachment(attachment.id)} className="-my-2 -me-2 grid size-11 place-items-center text-[var(--text-muted)] hover:text-[var(--text)]" aria-label="Remove attachment">
                      <Icon name="close" className="text-[18px]" />
                    </button>
                  </div>
                ))}
              </div>
            ) : null}

            <div className="playground-composer-dock mx-auto w-full max-w-3xl px-4 pb-2">
              <div className="playground-composer rounded-[var(--radius-surface)] border border-[var(--border-strong)] bg-[var(--surface-raised)] px-3 pb-2 pt-3 shadow-[var(--shadow-panel)] focus-within:border-[var(--accent)]">
                <label htmlFor="playground-composer" className="sr-only">Message</label>
                <textarea
                  id="playground-composer"
                  ref={composerRef}
                  aria-label="Message"
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="Message the selected model"
                  // rows tracks the actual draft line count so the box grows
                  // with real content; the min-h-[96px] floor below (not rows)
                  // is what guarantees a comfortably multi-line box even when
                  // empty, on both mobile and desktop. max-height caps growth
                  // so a very long draft scrolls inside the composer instead
                  // of pushing the send row offscreen.
                  rows={composerExpanded ? 10 : Math.min(8, Math.max(1, draft.split("\n").length))}
                  className={`min-h-[96px] w-full resize-none bg-transparent px-3 py-3 text-md leading-7 text-[var(--text)] outline-none placeholder:text-[var(--input-placeholder)] custom-scrollbar overflow-y-auto ${composerExpanded ? "max-h-[40vh]" : "max-h-[35vh]"}`}
                />

                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1">
                    <div className="relative" data-attach-menu>
                      <button type="button" onClick={() => setAttachMenuOpen((v) => !v)} disabled={!activeModel || loadingData} aria-label="Attach" className="grid size-11 place-items-center rounded-full text-[var(--text-muted)] transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]">
                        <Icon name="add" className="text-[20px]" />
                      </button>
                      {attachMenuOpen ? (
                        <div className="absolute bottom-[calc(100%+8px)] start-0 z-[var(--z-popover)] w-44 overflow-hidden rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface-raised)] opacity-100 shadow-[var(--shadow-menu)] starting:opacity-0 transition-opacity duration-[var(--duration-standard)] ease-[var(--ease-enter)] motion-reduce:transition-none [&:has(:focus-visible)]:transition-none">
                          <button type="button" onClick={() => { setAttachMenuOpen(false); fileInputRef.current?.click(); }} className="flex min-h-11 w-full items-center gap-2 px-3 text-left text-sm text-[var(--text)] hover:bg-[var(--surface-hover)]">
                            <Icon name="image" className="text-[18px]" /> Images
                          </button>
                          <button type="button" title="Plain text, Markdown, JSON, CSV, logs (max 256KB each)" onClick={() => { setAttachMenuOpen(false); textFileInputRef.current?.click(); }} className="flex min-h-11 w-full items-center gap-2 px-3 text-left text-sm text-[var(--text)] hover:bg-[var(--surface-hover)]">
                            <Icon name="description" className="text-[18px]" /> Text files
                          </button>
                        </div>
                      ) : null}
                    </div>
                    <input ref={fileInputRef} type="file" accept="image/*" multiple className="hidden" onChange={handleAttachFiles} />
                    <input ref={textFileInputRef} type="file" accept=".txt,.md,.json,.csv,.log,.yaml,.yml,.xml,text/plain" multiple className="hidden" onChange={handleAttachTextFiles} />
                    <span className="data-text min-w-0 max-w-[120px] truncate text-xs font-medium text-[var(--text-muted)]">{activeModel ? activeModel.name : "No model"}</span>
                  </div>

                  <div className="flex items-center gap-1">
                    <button type="button" aria-label={composerExpanded ? "Collapse composer" : "Expand composer"} aria-expanded={composerExpanded} aria-controls="playground-composer" onClick={() => setComposerExpanded((value) => !value)} className="grid size-11 shrink-0 place-items-center rounded-full text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"><Icon name={composerExpanded ? "close_fullscreen" : "open_in_full"} className="text-[18px]" /></button>
                    {isSending ? (
                      <button type="button" onClick={handleStop} aria-label="Stop generating" className="grid h-11 w-11 place-items-center rounded-full border border-[var(--danger)] bg-[var(--danger-wash)] text-[var(--danger)] transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)] hover:bg-[var(--danger-pill-bg)]">
                        <Icon name="stop" className="text-[16px]" />
                      </button>
                    ) : null}
                    <button type="button" aria-label="Send message" onClick={sendMessage} disabled={!canSend} className={`h-11 w-11 shrink-0 rounded-full flex items-center justify-center transition-colors duration-[var(--duration-fast)] ease-[var(--ease-standard)] ${canSend ? "bg-[var(--accent)] text-[var(--on-accent)] hover:bg-[var(--accent-hover)]" : "bg-[var(--surface-muted)] text-[var(--text-subtle)] cursor-not-allowed"}`}>
                      <Icon name="arrow_upward" className="text-[16px]" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          
          </div>

          {renamingSessionId ? <div className="fixed inset-0 z-[var(--z-modal)] flex items-center justify-center p-4"><button type="button" aria-label="Cancel rename" className="absolute inset-0 bg-[var(--overlay)]" onClick={closeRename} /><form ref={renameDialogRef} role="dialog" aria-modal="true" aria-labelledby="rename-session-label" className="relative w-full max-w-sm rounded-[var(--radius-surface)] border border-[var(--border-strong)] bg-[var(--surface-raised)] p-5 shadow-[var(--shadow-modal)]" onSubmit={(event) => { event.preventDefault(); commitRenameSession(renamingSessionId); }}><label id="rename-session-label" htmlFor="rename-session" className="mb-2 block text-sm font-medium">Session name</label><input id="rename-session" autoFocus value={renameDraft} onChange={(e) => setRenameDraft(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") closeRename(); }} className="h-11 w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3" /><div className="mt-4 flex justify-end gap-2"><Button type="button" variant="secondary" onClick={closeRename}>Cancel</Button><Button type="submit">Rename</Button></div></form></div> : null}
        {deleteSessionId ? <div className="fixed inset-0 z-[var(--z-modal)] flex items-center justify-center p-4"><button type="button" aria-label="Cancel deletion" className="absolute inset-0 bg-[var(--overlay)]" onClick={closeDelete} /><div ref={deleteDialogRef} role="dialog" aria-modal="true" aria-labelledby="delete-chat-title" className="relative w-full max-w-sm rounded-[var(--radius-surface)] border border-[var(--border-strong)] bg-[var(--surface-raised)] p-5 shadow-[var(--shadow-modal)]"><h2 id="delete-chat-title" className="text-lg font-semibold text-[var(--text)]">Delete this session?</h2><p className="mt-2 text-sm text-[var(--text-muted)]">Messages in this session will be removed from your synced history.</p><div className="mt-4 flex justify-end gap-2"><Button data-autofocus variant="secondary" onClick={closeDelete}>Cancel</Button><Button variant="danger" onClick={() => { removeSessionById(deleteSessionId); closeDelete(); }}>Delete</Button></div></div></div> : null}
        </div>

        <aside className="playground-pane hidden min-h-0 min-w-0 flex-col overflow-y-auto border-s border-[var(--border)] bg-[var(--surface)] lg:col-start-2 lg:row-start-1 lg:flex" aria-label="Run configuration">
          <div className="border-b border-[var(--border)] px-4 py-3">
            <p className="m-0 text-micro font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">Config pane</p>
            <h2 className="m-0 text-lg font-semibold text-[var(--text)]">Configuration</h2>
            <p className="mt-1 text-xs leading-4 text-[var(--text-muted)]">Active model and session for this run.</p>
          </div>
          <dl className="playground-meta m-0">
            <div className="border-b border-[var(--border-subtle)] px-4 py-3">
              <dt className="text-micro font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">Provider</dt>
              <dd className="data-text mt-1 break-words font-[var(--font-data)] text-[13px] leading-[18px] tabular-nums slashed-zero text-[var(--text)]">{configProviderName}</dd>
            </div>
            <div className="border-b border-[var(--border-subtle)] px-4 py-3">
              <dt className="text-micro font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">Model</dt>
              <dd className="data-text mt-1 break-words font-[var(--font-data)] text-[13px] leading-[18px] tabular-nums slashed-zero text-[var(--text)]">{configModelName}</dd>
            </div>
            <div className="border-b border-[var(--border-subtle)] px-4 py-3">
              <dt className="text-micro font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">Request model</dt>
              <dd className="data-text mt-1 break-all font-[var(--font-data)] text-[13px] leading-[18px] tabular-nums slashed-zero text-[var(--text)]">{configRequestModel}</dd>
            </div>
            <div className="border-b border-[var(--border-subtle)] px-4 py-3">
              <dt className="text-micro font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">Thinking level</dt>
              <dd className="data-text mt-1 font-[var(--font-data)] text-[13px] leading-[18px] tabular-nums slashed-zero text-[var(--text)]">{configThinkingLevel}</dd>
            </div>
            <div className="border-b border-[var(--border-subtle)] px-4 py-3">
              <dt className="text-micro font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">Run state</dt>
              <dd className="mt-1 inline-flex items-center gap-2 rounded-[var(--radius-pill)] border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-1 text-xs text-[var(--text)]">
                <span aria-hidden="true" className={`size-1.5 rounded-full ${isSending ? "bg-[var(--accent)]" : "bg-[var(--border-strong)]"}`} />
                {isSending ? "Streaming" : "Idle"}
              </dd>
            </div>
            <div className="border-b border-[var(--border-subtle)] px-4 py-3">
              <dt className="text-micro font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">Messages</dt>
              <dd className="data-text mt-1 font-[var(--font-data)] text-[13px] leading-[18px] tabular-nums slashed-zero text-[var(--text)]">{currentMessages.length}</dd>
            </div>
            <div className="border-b border-[var(--border-subtle)] px-4 py-3">
              <dt className="text-micro font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">Session</dt>
              <dd className="mt-1 break-words text-sm text-[var(--text)]">{configSessionTitle}</dd>
              <dd className="data-text mt-1 text-micro text-[var(--text-muted)]">{configSessionUpdated}</dd>
              {sessionItems.length === 0 ? <dd className="mt-1 text-xs text-[var(--text-muted)]">No sessions yet. Choose a model and start a new chat.</dd> : null}
            </div>
          </dl>
          <div className="border-b border-[var(--border-subtle)] px-4 py-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="m-0 text-micro font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">Generation settings</h3>
              <button type="button" onClick={resetGenerationParams} className="min-h-11 rounded-[var(--radius-compact)] px-2 text-xs font-medium text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]">Reset</button>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">Temperature
                <input type="number" min="0" max="2" step="0.1" value={generationParams.temperature} onChange={(event) => updateGenerationParam("temperature", event.target.value)} placeholder="auto" aria-label="Temperature" className="min-h-11 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-sm text-[var(--text)]" />
              </label>
              <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">Top P
                <input type="number" min="0" max="1" step="0.05" value={generationParams.top_p} onChange={(event) => updateGenerationParam("top_p", event.target.value)} placeholder="auto" aria-label="Top P" className="min-h-11 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-sm text-[var(--text)]" />
              </label>
              <label className="col-span-2 flex flex-col gap-1 text-xs text-[var(--text-muted)]">Max tokens
                <input type="number" min="1" step="1" value={generationParams.max_tokens} onChange={(event) => updateGenerationParam("max_tokens", event.target.value)} placeholder="auto" aria-label="Max tokens" className="min-h-11 w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-sm text-[var(--text)]" />
              </label>
            </div>
            <p className="mb-0 mt-2 text-xs leading-4 text-[var(--text-muted)]">Blank fields use the provider default. Restored on this browser.</p>
          </div>
          <p className="mt-auto border-t border-[var(--border)] px-4 py-3 text-xs leading-4 text-[var(--text-muted)]">Enter sends the message. Shift+Enter adds a new line. Sessions sync to your account.</p>
        </aside>
      </div>
    </div>
  );
}
