"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Icon from "@/shared/components/Icon";
import Button from "@/shared/components/Button";
import LoadFailedState from "@/shared/components/LoadFailedState";
import Modal, { ConfirmModal } from "@/shared/components/Modal";
import Drawer from "@/shared/components/Drawer";
import { Skeleton } from "@/shared/components/Loading";
import { cn } from "@/shared/utils/cn";
import { getModelsByProviderId } from "@/shared/constants/models";
import { getThinkingLevels } from "open-sse/providers/thinkingLevels.js";
import { isAnthropicCompatibleProvider, isOpenAICompatibleProvider } from "@/shared/constants/providers";
import {
  getProviderGroupLabel,
  normalizeStaticModel,
  normalizeCuratedModel,
  selectConnectionCuratedIds,
  dedupeModels,
  filterDisabledPickerModels,
  buildComboGroup,
  filterModelGroups,
} from "@/shared/utils/playgroundModels.js";

const NEW_CHAT_COOLDOWN_SECONDS = 3;
const NEW_CHAT_COOLDOWN_MS = NEW_CHAT_COOLDOWN_SECONDS * 1000;

const EXAMPLE_PROMPTS = [
  "Summarize these notes in three bullet points.",
  "Explain how fallback routing picks the next model.",
  "Draft a concise release note for a routing change.",
];

// DESIGN.md 11.4: textarea floor/ceiling (px), not rows-by-newline-count.
const COMPOSER_MIN_HEIGHT = 96;
const COMPOSER_MAX_HEIGHT_RATIO = 0.35;
const COMPOSER_MAX_HEIGHT_EXPANDED_RATIO = 0.4;

export function canCreateChat(lastCreatedAtMs, nowMs, cooldownMs = 3000) {
  return nowMs - lastCreatedAtMs >= cooldownMs;
}

// Legacy browser-only history, pre server-sync. Read once to migrate, then
// cleared, so the server stays the only source of truth going forward.
// DESIGN.md 11.2.
const LEGACY_STORAGE_KEYS = {
  sessions: "basic-chat.sessions",
  activeSessionId: "basic-chat.activeSessionId",
  activeProviderId: "basic-chat.activeProviderId",
  draft: "basic-chat.draft",
};

function safeParse(value, fallback) {
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function readLegacyLocalSessions() {
  try {
    const storage = globalThis.localStorage;
    if (!storage) return [];
    const saved = safeParse(storage.getItem(LEGACY_STORAGE_KEYS.sessions), []);
    if (!Array.isArray(saved)) return [];
    return saved
      .map((session) => ({ ...session, messages: Array.isArray(session.messages) ? session.messages : [] }))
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
    // Migration already copied what it could read.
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
  const response = await fetch(`/api/dashboard/playground/sessions/${encodeURIComponent(sessionId)}`, { method: "DELETE" });
  if (!response.ok && response.status !== 404) throw new Error(`Failed to delete session (HTTP ${response.status})`);
}

function createId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `chat_${Date.now()}_${Math.random().toString(16).slice(2)}`;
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
  return normalized.length > 52 ? `${normalized.slice(0, 52).trimEnd()}...` : normalized;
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
  const pieces = [delta.content, choice?.message?.content, chunk.output_text, chunk.text].map(textValue).filter(Boolean);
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

export default function BasicChatPageClient() {
  const [providerGroups, setProviderGroups] = useState([]);
  const [loadingData, setLoadingData] = useState(true);
  const [loadError, setLoadError] = useState("");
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
  const [historyOpen, setHistoryOpen] = useState(false);
  const [renamingSessionId, setRenamingSessionId] = useState("");
  const [renameDraft, setRenameDraft] = useState("");
  const [deleteSessionId, setDeleteSessionId] = useState("");
  const [newChatCooldown, setNewChatCooldown] = useState(0);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);

  const fileInputRef = useRef(null);
  const textFileInputRef = useRef(null);
  const abortRef = useRef(null);
  const initializedRef = useRef(false);
  const modelTriggerRef = useRef(null);
  const historyTriggerRef = useRef(null);
  const newChatCreationRef = useRef(false);
  const lastChatCreatedAtRef = useRef(0);
  const composerRef = useRef(null);
  const messageListRef = useRef(null);
  const lastScrolledSessionRef = useRef("");

  // --- server-synced history (no localStorage source of truth) ------------
  useEffect(() => {
    let cancelled = false;

    async function loadSessions() {
      setHistoryError("");
      try {
        const legacy = readLegacyLocalSessions();
        if (legacy.length > 0) {
          await importLegacySessions(legacy).catch(() => {});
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
    const timer = setTimeout(() => setNewChatCooldown((seconds) => Math.max(0, seconds - 1)), 1000);
    return () => clearTimeout(timer);
  }, [newChatCooldown]);

  // --- providers/models load -----------------------------------------------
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
          if (customModelsRes.ok && Array.isArray(customModelsData.models)) customModels = customModelsData.models;
        } catch {
          // Static catalogs remain usable without the custom-model store.
        }

        let modelAliases = {};
        try {
          const modelAliasesRes = await fetch("/api/models/alias");
          const modelAliasesData = await modelAliasesRes.json().catch(() => ({}));
          if (modelAliasesRes.ok && modelAliasesData.aliases && typeof modelAliasesData.aliases === "object") {
            modelAliases = modelAliasesData.aliases;
          }
        } catch {
          // Static catalogs remain usable without the alias store.
        }

        let disabledByAlias = {};
        try {
          const disabledRes = await fetch("/api/models/disabled", { cache: "no-store" });
          const disabledData = await disabledRes.json().catch(() => ({}));
          if (disabledRes.ok && disabledData.disabled && typeof disabledData.disabled === "object") {
            disabledByAlias = disabledData.disabled;
          }
        } catch {
          // Fail open: the picker stays usable without the disabled-map.
        }

        const providerMap = new Map();
        for (const connection of connections) {
          const providerId = connection.provider || connection.id;
          const providerName = getProviderGroupLabel(connection, providerId);
          const providerType = isOpenAICompatibleProvider(providerId)
            ? "openai-compatible"
            : isAnthropicCompatibleProvider(providerId)
              ? "anthropic-compatible"
              : providerId;

          if (!providerMap.has(providerId)) {
            providerMap.set(providerId, { providerId, providerName, providerType, connections: [], models: [] });
          }

          const group = providerMap.get(providerId);
          group.providerName = group.providerName || providerName;
          group.providerType = group.providerType || providerType;
          group.connections.push(connection);

          const staticModels = getModelsByProviderId(providerId).map((model) => normalizeStaticModel(model, connection)).filter(Boolean);
          group.models.push(...staticModels);
          group.curatedCache = group.curatedCache || [];
          const { ids: curatedIds, outputAlias } = selectConnectionCuratedIds(customModels, modelAliases, connection);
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
            for (const model of models) model.providerName = group.providerName;
            return { ...group, models };
          })
          .sort((a, b) => String(a.providerName).localeCompare(String(b.providerName)));

        try {
          const combosRes = await fetch("/api/combos", { cache: "no-store" });
          const combosData = await combosRes.json().catch(() => ({}));
          const comboGroup = combosRes.ok ? buildComboGroup(combosData.combos || combosData) : null;
          if (comboGroup) normalized.unshift(comboGroup);
        } catch {
          // Combos group omitted; providers still listed.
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

  const modelIndex = useMemo(() => {
    const map = new Map();
    for (const group of providerGroups) {
      for (const model of group.models) map.set(model.id, { ...model, providerId: group.providerId, providerName: group.providerName });
    }
    return map;
  }, [providerGroups]);

  const visibleGroups = useMemo(() => {
    const scopeId = pickerScopeId || activeProviderId || providerGroups[0]?.providerId || "";
    const scoped = searchAllConfigured ? providerGroups : providerGroups.filter((group) => group.providerId === scopeId);
    return filterModelGroups(scoped, modelSearch);
  }, [providerGroups, modelSearch, pickerScopeId, activeProviderId, searchAllConfigured]);

  const pickerScope = useMemo(
    () => providerGroups.find((group) => group.providerId === (pickerScopeId || activeProviderId)) || providerGroups[0] || null,
    [providerGroups, pickerScopeId, activeProviderId]
  );

  const activeProviderGroup = useMemo(() => {
    return (
      providerGroups.find((group) => group.providerId === activeProviderId && group.models.length > 0)
      || providerGroups.find((group) => group.models.length > 0)
      || null
    );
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
  const sessionItems = useMemo(
    () => [...sessions].sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()),
    [sessions]
  );
  const canSend = !isSending && !!activeModel && (draft.trim().length > 0 || attachments.length > 0);

  const scrollMessagesToEnd = useCallback((behavior = "auto") => {
    const list = messageListRef.current;
    if (!list) return;
    requestAnimationFrame(() => list.scrollTo({ top: list.scrollHeight, behavior }));
  }, []);

  // DESIGN.md 11.6: auto-scroll during streaming.
  useEffect(() => {
    if (!isSending) return;
    scrollMessagesToEnd("auto");
  }, [isSending, streamingText, scrollMessagesToEnd]);

  // DESIGN.md 11.6: selecting any session lands at its last response.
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
    const savedModel = activeModelId && modelIndex.has(activeModelId) ? modelIndex.get(activeModelId) : savedProvider.models[0];
    if (!savedModel) return;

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
    // One-time initial-session bootstrap once providers/models and server
    // history have both loaded; not a reactive cascade.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSessions((prev) => [session, ...prev]);
    setActiveSessionId(session.id);
    setActiveProviderId(savedProvider.providerId);
    setActiveModelId(savedModel.id);
  }, [sessionsLoaded, loadingData, providerGroups, modelIndex, activeProviderId, activeModelId]);

  const updateSession = (sessionId, updater) => {
    setSessions((prev) => prev.map((session) => (session.id === sessionId ? updater(cloneSession(session)) : session)));
  };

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
    if (!activeModel || newChatCreationRef.current || !canCreateChat(lastChatCreatedAtRef.current, nowMs, NEW_CHAT_COOLDOWN_MS)) return false;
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
    setHistoryOpen(false);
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

  const commitRenameSession = (sessionId) => {
    const title = makeSessionTitle(renameDraft);
    const updatedAt = new Date().toISOString();
    updateSession(sessionId, (session) => ({ ...session, title, updatedAt }));
    const renamed = sessions.find((session) => session.id === sessionId);
    if (renamed) syncSessionRemote({ ...renamed, title, updatedAt });
    setRenamingSessionId("");
    setRenameDraft("");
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
      setSessions((prev) => prev.map((item) => (item.id === current.id ? { ...item, providerId: model.providerId, providerName: model.providerName, modelId: model.id, modelName: model.name } : item)));
      setActiveSessionId(current.id);
    } else {
      const session = ensureSessionForModel(model);
      if (!session) return;
      setSessions((prev) => [session, ...prev]);
      setActiveSessionId(session.id);
    }

    setActiveProviderId(model.providerId);
    setActiveModelId(model.id);
    setModelMenuOpen(false);
    setModelSearch("");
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
    const converted = await Promise.all(
      images.map(async (file) => ({ id: createId(), name: file.name, type: file.type, size: file.size, dataUrl: await fileToDataUrl(file) }))
    );
    setAttachments((prev) => [...prev, ...converted]);
    event.target.value = "";
  };

  const removeAttachment = (attachmentId) => setAttachments((prev) => prev.filter((attachment) => attachment.id !== attachmentId));

  const MAX_TEXT_BYTES = 256 * 1024;
  const readFileAsText = (file) =>
    new Promise((resolve, reject) => {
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
        converted.push({ id: createId(), name: file.name, type: file.type || "text/plain", kind: "text", text: await readFileAsText(file) });
      } catch {
        // Unreadable file skipped, like unsupported types above.
      }
    }
    if (converted.length > 0) setAttachments((prev) => [...prev, ...converted]);
  };

  const handleStop = () => abortRef.current?.abort();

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
      setSessions((prev) => [session, ...prev]);
      setActiveSessionId(sessionId);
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

    const assistantMessageId = createId();
    const assistantMessage = { id: assistantMessageId, role: "assistant", content: "", createdAt: new Date().toISOString(), status: "streaming" };

    const nextMessages = [...(session.messages || []), userMessage, assistantMessage];
    const sessionAfterUserMessage = {
      ...session,
      providerId: model.providerId,
      providerName: model.providerName,
      modelId: model.id,
      modelName: model.name,
      messages: nextMessages,
      updatedAt: new Date().toISOString(),
      title: session.title === "New chat" ? makeSessionTitle(userText) : session.title,
    };
    setSessions((prev) => prev.map((item) => (item.id === sessionId ? sessionAfterUserMessage : item)));
    // DESIGN.md 11.2: persist as soon as the user turn lands, before streaming starts.
    syncSessionRemote(sessionAfterUserMessage);
    setDraft("");
    setAttachments([]);
    setIsSending(true);
    setStreamingMessageId(assistantMessageId);
    setStreamingText("");
    abortRef.current?.abort();
    abortRef.current = new AbortController();
    const startedAt = performance.now();

    const requestMessages = nextMessages
      .filter((message) => !(message.role === "assistant" && message.id === assistantMessageId))
      .map((message) => ({ role: message.role, content: message.role === "user" ? buildUserContent(message) : message.content }));

    try {
      const response = await fetch("/api/dashboard/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
        body: JSON.stringify({
          model: model.requestModel || model.id,
          messages: requestMessages,
          stream: true,
          ...(thinkingLevel !== "auto" ? { reasoning_effort: thinkingLevel } : {}),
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
        const finishedMessages = nextMessages.map((message) => (message.id === assistantMessageId ? { ...message, content: fallbackText, status: "done" } : message));
        updateSession(sessionId, (current) => ({ ...current, messages: finishedMessages, updatedAt: finishedAt }));
        syncSessionRemote({ ...sessionAfterUserMessage, messages: finishedMessages, updatedAt: finishedAt });
        return;
      }

      const decoder = new TextDecoder();
      let buffer = "";
      let assistantText = "";
      let usage = null;
      let firstTokenAt = null;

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
            const text = readAssistantText(chunk);
            if (!text) continue;
            if (firstTokenAt == null) firstTokenAt = performance.now();

            assistantText += text;
            setStreamingText(assistantText);
            updateSession(sessionId, (current) => ({
              ...current,
              messages: current.messages.map((message) => (message.id === assistantMessageId ? { ...message, content: assistantText, status: "streaming" } : message)),
              updatedAt: new Date().toISOString(),
            }));
          } catch {
            // Malformed chunk ignored; stream continues.
          }
        }
      }

      const totalMs = Math.round(performance.now() - startedAt);
      const ttftMs = firstTokenAt != null ? Math.round(firstTokenAt - startedAt) : null;
      const doneAt = new Date().toISOString();
      const title = sessionAfterUserMessage.title === "New chat" ? makeSessionTitle(userText) : sessionAfterUserMessage.title;
      const doneMessages = nextMessages.map((message) => (message.id === assistantMessageId ? { ...message, content: assistantText || message.content, status: "done", metrics: { ttftMs, totalMs, usage } } : message));
      updateSession(sessionId, (current) => ({ ...current, messages: doneMessages, updatedAt: doneAt, title }));
      syncSessionRemote({ ...sessionAfterUserMessage, messages: doneMessages, updatedAt: doneAt, title });
    } catch (error) {
      if (error.name !== "AbortError") {
        const errorText = textValue(error?.message || error);
        const erroredAt = new Date().toISOString();
        const erroredMessages = nextMessages.map((message) => (message.id === assistantMessageId ? { ...message, content: message.content || `Error: ${errorText}`, status: "error" } : message));
        updateSession(sessionId, (current) => ({ ...current, messages: erroredMessages, updatedAt: erroredAt }));
        syncSessionRemote({ ...sessionAfterUserMessage, messages: erroredMessages, updatedAt: erroredAt });
        setLoadError(errorText || "Failed to send message.");
      }
    } finally {
      setIsSending(false);
      setStreamingMessageId("");
      setStreamingText("");
      abortRef.current = null;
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
    requestAnimationFrame(() => composerRef.current?.focus());
  };

  // DESIGN.md 11.4: real scrollHeight-based auto-grow, 96px floor, capped
  // max-height with internal scroll past the cap. Runs on draft change and
  // on expand/collapse toggle.
  const resizeComposer = useCallback(() => {
    const el = composerRef.current;
    if (!el) return;
    const ratio = composerExpanded ? COMPOSER_MAX_HEIGHT_EXPANDED_RATIO : COMPOSER_MAX_HEIGHT_RATIO;
    const maxHeight = Math.max(COMPOSER_MIN_HEIGHT, Math.floor(window.innerHeight * ratio));
    el.style.height = "auto";
    const next = Math.min(maxHeight, Math.max(COMPOSER_MIN_HEIGHT, el.scrollHeight));
    el.style.height = `${next}px`;
    el.style.overflowY = el.scrollHeight > maxHeight ? "auto" : "hidden";
  }, [composerExpanded]);

  useEffect(() => {
    resizeComposer();
  }, [draft, composerExpanded, resizeComposer]);

  useEffect(() => {
    window.addEventListener("resize", resizeComposer);
    return () => window.removeEventListener("resize", resizeComposer);
  }, [resizeComposer]);

  const modelLabel = activeModel ? activeModel.name : "Select model";
  const modelSubLabel = activeModel ? activeModel.requestModel : "Choose from connected providers";
  const configProviderName = loadingData ? "Loading" : activeModel?.providerName || activeProviderGroup?.providerName || "N/A";
  const configModelName = loadingData ? "Loading" : activeModel?.name || "N/A";
  const configRequestModel = loadingData ? "Loading" : activeModel?.requestModel || activeModel?.id || "N/A";
  const configThinkingLevel = activeThinkingLevels ? thinkingLevel : "N/A";
  const configSessionTitle = currentSession?.title || "New chat";
  const configSessionUpdated = currentSession?.updatedAt ? `Updated ${formatRelativeTime(currentSession.updatedAt)} ago` : "Not recorded";

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-[var(--bg)] text-[var(--text)]" role="region" aria-label="Playground routing instrument">
      <div className="mx-auto grid h-full min-h-0 w-full max-w-[var(--layout-content-max)] flex-1 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_19rem] xl:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="relative flex min-h-0 min-w-0 flex-col lg:col-start-1 lg:row-start-1">
          <header className="flex shrink-0 flex-col gap-3 border-b border-[var(--border)] bg-[var(--surface)] px-4 py-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <p className="m-0 text-micro font-semibold uppercase tracking-[0.04em] text-[var(--accent)]">Playground</p>
              <h1 className="page-title">Playground</h1>
              <p className="mt-1 max-w-prose text-sm leading-5 text-[var(--text-muted)]">Send a prompt through a connected model and inspect the response.</p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <button
                ref={historyTriggerRef}
                type="button"
                onClick={() => setHistoryOpen(true)}
                className="hit-target inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface-raised)] px-3 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-hover)]"
                aria-label="Open session history"
              >
                <Icon name="history" size={18} />
                <span>History</span>
              </button>
              <Button variant="secondary" size="sm" icon="add" onClick={handleNewChat} disabled={!activeModel || newChatCooldown > 0}>
                {newChatCooldown > 0 ? `New (${newChatCooldown}s)` : "New chat"}
              </Button>
            </div>
          </header>

          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface)] px-4 py-3">
            <div className="relative min-w-0 max-w-full">
              <button
                ref={modelTriggerRef}
                type="button"
                aria-haspopup="dialog"
                aria-expanded={modelMenuOpen}
                onClick={() => {
                  if (modelMenuOpen) {
                    setModelMenuOpen(false);
                  } else {
                    setPickerScopeId(activeProviderId || providerGroups[0]?.providerId || "");
                    setModelMenuOpen(true);
                  }
                }}
                className="hit-target flex min-h-11 max-w-[min(62vw,32rem)] items-center gap-3 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface-raised)] px-3 text-start text-[var(--text)] hover:bg-[var(--surface-hover)]"
              >
                <Icon name="route" size={18} className="text-[var(--accent)]" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{modelLabel}</span>
                  <span className="data-text block truncate text-micro text-[var(--text-muted)]">{modelSubLabel}</span>
                </span>
                <Icon name="expand_more" size={18} />
              </button>

              {modelMenuOpen ? (
                <div
                  role="dialog"
                  aria-modal="true"
                  aria-label="Choose a model"
                  className="fixed inset-4 z-[var(--z-popover)] flex min-h-0 flex-col overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border-strong)] bg-[var(--surface-raised)] shadow-[var(--shadow-modal)] sm:absolute sm:inset-auto sm:start-0 sm:top-[calc(100%+8px)] sm:h-[min(66vh,620px)] sm:w-[min(680px,calc(100vw-2rem))]"
                >
                  <div className="flex items-center gap-2 border-b border-[var(--border)] p-3">
                    <label className="sr-only" htmlFor="playground-model-search">Search models</label>
                    <input
                      id="playground-model-search"
                      autoFocus
                      value={modelSearch}
                      onChange={(event) => setModelSearch(event.target.value)}
                      placeholder={searchAllConfigured ? "Search all configured models" : `Search ${pickerScope?.providerName || "current scope"}`}
                      className="h-11 min-w-0 flex-1 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm text-[var(--text)] outline-none placeholder:text-[var(--input-placeholder)] focus:border-[var(--accent)]"
                    />
                    <button type="button" onClick={() => setModelMenuOpen(false)} className="hit-target grid size-11 shrink-0 place-items-center rounded-[var(--radius-control)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]" aria-label="Close model picker">
                      <Icon name="close" />
                    </button>
                  </div>
                  <label className="flex min-h-11 items-center gap-2 border-b border-[var(--border)] px-3 text-xs text-[var(--text-muted)]">
                    <input type="checkbox" checked={searchAllConfigured} onChange={(event) => setSearchAllConfigured(event.target.checked)} />
                    Search all configured
                  </label>
                  <div className="grid min-h-0 flex-1 grid-cols-[minmax(120px,34%)_minmax(0,1fr)]">
                    <nav aria-label="Model provider scopes" className="overflow-y-auto border-e border-[var(--border)] bg-[var(--surface-muted)] p-2">
                      {providerGroups.map((group) => (
                        <button
                          key={group.providerId}
                          type="button"
                          aria-pressed={!searchAllConfigured && pickerScope?.providerId === group.providerId}
                          onClick={() => {
                            setPickerScopeId(group.providerId);
                            setSearchAllConfigured(false);
                          }}
                          className={cn(
                            "mb-1 flex min-h-11 w-full items-center justify-between gap-2 rounded-[var(--radius-compact)] px-2 text-start text-sm",
                            pickerScope?.providerId === group.providerId && !searchAllConfigured ? "bg-[var(--accent-wash)] text-[var(--accent)]" : "text-[var(--text-muted)] hover:bg-[var(--surface-hover)]"
                          )}
                        >
                          <span className="min-w-0 break-words">{group.providerName}</span>
                          <span className="data-text text-micro tabular-nums">{group.models.length}</span>
                        </button>
                      ))}
                    </nav>
                    <div className="min-h-0 overflow-y-auto p-2">
                      {loadingData ? (
                        <div className="space-y-2" role="status" aria-busy="true">
                          <span className="sr-only">Loading models</span>
                          {Array.from({ length: 5 }, (_, index) => <Skeleton key={index} className="h-12" />)}
                        </div>
                      ) : !visibleGroups.some((group) => group.models.length > 0) ? (
                        <div className="p-4 text-sm text-[var(--text-muted)]">
                          <p>{modelSearch ? "No models match this search." : "No picked models in this provider."}</p>
                          {!modelSearch ? (
                            <Link href="/dashboard/providers" className="mt-3 inline-flex min-h-11 items-center text-[var(--accent)] underline underline-offset-2">
                              Open provider model policy
                            </Link>
                          ) : null}
                        </div>
                      ) : (
                        visibleGroups.map((group) => (
                          <section key={group.providerId} className="mb-3">
                            <header className="flex items-center justify-between border-b border-[var(--border)] px-2 py-2">
                              <h3 className="text-sm font-semibold text-[var(--text)]">{group.providerName}</h3>
                              <span className="data-text text-micro text-[var(--text-muted)]">{group.models.length} picked</span>
                            </header>
                            {group.models.map((model, index) => (
                              <button
                                key={model.id}
                                type="button"
                                onClick={() => handleSelectModel(model.id)}
                                className={cn(
                                  "flex min-h-12 w-full items-center gap-3 rounded-[var(--radius-compact)] px-2 py-2 text-start",
                                  model.id === activeModelId ? "bg-[var(--accent-wash)]" : "hover:bg-[var(--surface-hover)]"
                                )}
                              >
                                <span className="data-text w-6 text-micro text-[var(--text-muted)]">{String(index + 1).padStart(2, "0")}</span>
                                <span className="min-w-0 flex-1">
                                  <span className="block break-words text-sm text-[var(--text)]">{model.name}</span>
                                  <span title={model.requestModel} className="data-text block truncate text-micro text-[var(--text-muted)]">{model.requestModel}</span>
                                </span>
                                <span className="text-micro text-[var(--text-muted)]">{model.source === "combo" ? "Route" : "Chat"}</span>
                                {model.id === activeModelId ? <Icon name="check_circle" size={18} className="text-[var(--accent)]" /> : null}
                              </button>
                            ))}
                          </section>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {activeThinkingLevels ? (
                <select value={thinkingLevel} onChange={(event) => setThinkingLevel(event.target.value)} aria-label="Thinking level" className="h-11 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm text-[var(--text)]">
                  <option value="auto">Thinking: Auto</option>
                  {activeThinkingLevels.map((level) => (
                    <option key={level} value={level}>{level}</option>
                  ))}
                </select>
              ) : null}
            </div>
          </div>

          {historyError ? (
            <LoadFailedState className="mx-4 mt-4" title="Couldn't load session history" message={historyError} onRetry={retryHistoryLoad} retrying={historyRetrying} />
          ) : null}

          {loadError ? (
            <div role="alert" className="mx-4 mt-4 rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-wash)] px-4 py-3 text-[var(--danger)]">
              <div className="flex items-start gap-3">
                <Icon name="error" size={20} />
                <div>
                  <p className="text-sm leading-6">{loadError}</p>
                  {loadError.includes("expired") ? (
                    <Link href="/login" className="mt-2 inline-flex min-h-11 items-center font-medium underline">Log in again</Link>
                  ) : loadError.startsWith("No providers") ? (
                    <Link href="/dashboard/providers" className="mt-2 inline-flex min-h-11 items-center font-medium underline">Open providers</Link>
                  ) : (
                    <button type="button" onClick={() => window.location.reload()} className="mt-2 inline-flex min-h-11 items-center font-medium underline">Retry</button>
                  )}
                </div>
              </div>
            </div>
          ) : null}

          <div ref={messageListRef} className="min-h-0 flex-1 overflow-y-auto py-4">
            {currentMessages.length === 0 ? (
              <div className="flex min-h-[46vh] items-center justify-center px-4 py-8 text-center">
                <div className="w-full max-w-xl min-w-0">
                  <div className="mx-auto flex size-12 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-raised)] text-[var(--accent)] shadow-[var(--shadow-panel)]">
                    <Icon name="chat" size={30} />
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
                          className="hit-target min-h-11 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] p-3 text-start transition-colors duration-[var(--duration-fast)] hover:border-[var(--accent)] hover:bg-[var(--surface-hover)]"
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
                const content = textValue(message.content) || (isAssistant ? streamingText : "");

                return (
                  <div key={message.id} className={cn("mb-5 flex w-full", isUser ? "justify-end" : "justify-start")}>
                    <div className={cn("min-w-0 max-w-[min(88%,42rem)]", isUser ? "rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-muted)] px-4 py-3 text-[var(--text)]" : "text-[var(--text)]")}>
                      <div className="mb-1 flex items-center justify-between gap-3">
                        <span className="text-xs font-semibold text-[var(--text-muted)]">{isUser ? "You" : activeModel?.name || "Assistant"}</span>
                      </div>

                      {message.attachments?.length ? (
                        <div className="mb-3 mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                          {message.attachments.map((attachment) =>
                            attachment?.dataUrl ? (
                              <a key={attachment.id} href={attachment.dataUrl} target="_blank" rel="noreferrer" className="block min-h-11 overflow-hidden rounded-[var(--radius-compact)] border border-[var(--border)] bg-[var(--surface-muted)]">
                                {/* data: URL thumbnail; next/image cannot optimize inline base64 sources. */}
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={attachment.dataUrl} alt={attachment.name} className="h-28 w-full object-cover" loading="lazy" decoding="async" />
                              </a>
                            ) : (
                              <span key={attachment.id} title={attachment.name} className="flex min-h-11 items-center gap-2 overflow-hidden rounded-[var(--radius-compact)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-xs text-[var(--text-muted)]">
                                <Icon name="description" size={16} />
                                <span className="truncate">{attachment.name}</span>
                              </span>
                            )
                          )}
                        </div>
                      ) : null}

                      <div className="whitespace-pre-wrap break-words text-base text-[var(--text)]">
                        {content}
                        {isAssistant && isStreaming && !streamingText ? <span aria-hidden="true" className="data-text ml-0.5 inline-block text-[var(--accent)]">|</span> : null}
                      </div>
                      {isAssistant && message.status === "done" && message.metrics ? (
                        <div className="data-text mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-micro text-[var(--text-muted)]">
                          {message.metrics.ttftMs != null ? <span>TTFT {message.metrics.ttftMs}ms</span> : null}
                          <span>Total {message.metrics.totalMs}ms</span>
                          {message.metrics.usage ? (
                            <span>
                              in {message.metrics.usage.prompt_tokens ?? message.metrics.usage.input_tokens ?? 0}
                              {" / "}
                              out {message.metrics.usage.completion_tokens ?? message.metrics.usage.output_tokens ?? 0}
                            </span>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* DESIGN.md 11.5: pinned mobile composer, flush above the bottom
              dock via --dock-offset (the same variable the shell publishes),
              never under it and never floating with a gap above it. */}
          <div
            className="sticky bottom-0 z-[var(--z-sticky)] shrink-0 border-t border-[var(--border)] bg-[var(--bg)] pt-2"
            style={{ paddingBottom: "max(env(safe-area-inset-bottom), var(--dock-offset, 0px))" }}
          >
            {attachments.length > 0 ? (
              <div className="mx-auto mb-3 flex w-full max-w-3xl flex-wrap gap-2 px-4">
                {attachments.map((attachment) => (
                  <div key={attachment.id} className="flex items-center gap-2 rounded-[var(--radius-pill)] border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-1.5">
                    <span className="data-text max-w-[12rem] truncate text-xs text-[var(--text-muted)]">{attachment.name}</span>
                    <button type="button" onClick={() => removeAttachment(attachment.id)} className="hit-target -my-2 -me-2 grid size-11 place-items-center text-[var(--text-muted)] hover:text-[var(--text)]" aria-label="Remove attachment">
                      <Icon name="close" size={18} />
                    </button>
                  </div>
                ))}
              </div>
            ) : null}

            <div className="mx-auto w-full max-w-3xl px-4 pb-2">
              <div className="rounded-[var(--radius-surface)] border border-[var(--border-strong)] bg-[var(--surface-raised)] px-3 pb-2 pt-3 shadow-[var(--shadow-panel)] focus-within:border-[var(--accent)]">
                <label htmlFor="playground-composer" className="sr-only">Message</label>
                <textarea
                  id="playground-composer"
                  ref={composerRef}
                  aria-label="Message"
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="Message the selected model"
                  rows={1}
                  style={{ minHeight: COMPOSER_MIN_HEIGHT }}
                  className="custom-scrollbar w-full resize-none bg-transparent px-3 py-3 text-base leading-7 text-[var(--text)] outline-none placeholder:text-[var(--input-placeholder)]"
                />

                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1">
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setAttachMenuOpen((v) => !v)}
                        disabled={!activeModel || loadingData}
                        aria-label="Attach"
                        className="hit-target grid size-11 place-items-center rounded-full text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
                      >
                        <Icon name="add" size={20} />
                      </button>
                      {attachMenuOpen ? (
                        <div className="absolute bottom-[calc(100%+8px)] start-0 z-[var(--z-popover)] w-44 overflow-hidden rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface-raised)] shadow-[var(--shadow-menu)]">
                          <button type="button" onClick={() => { setAttachMenuOpen(false); fileInputRef.current?.click(); }} className="flex min-h-11 w-full items-center gap-2 px-3 text-start text-sm text-[var(--text)] hover:bg-[var(--surface-hover)]">
                            <Icon name="image" size={18} /> Images
                          </button>
                          <button type="button" title="Plain text, Markdown, JSON, CSV, logs (max 256KB each)" onClick={() => { setAttachMenuOpen(false); textFileInputRef.current?.click(); }} className="flex min-h-11 w-full items-center gap-2 px-3 text-start text-sm text-[var(--text)] hover:bg-[var(--surface-hover)]">
                            <Icon name="description" size={18} /> Text files
                          </button>
                        </div>
                      ) : null}
                    </div>
                    <input ref={fileInputRef} type="file" accept="image/*" multiple className="hidden" onChange={handleAttachFiles} />
                    <input ref={textFileInputRef} type="file" accept=".txt,.md,.json,.csv,.log,.yaml,.yml,.xml,text/plain" multiple className="hidden" onChange={handleAttachTextFiles} />
                    <span className="data-text min-w-0 max-w-[120px] truncate text-xs font-medium text-[var(--text-muted)]">{activeModel ? activeModel.name : "No model"}</span>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label={composerExpanded ? "Collapse composer" : "Expand composer"}
                      aria-expanded={composerExpanded}
                      aria-controls="playground-composer"
                      onClick={() => setComposerExpanded((value) => !value)}
                      className="hit-target grid size-11 shrink-0 place-items-center rounded-full text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
                    >
                      <Icon name={composerExpanded ? "close_fullscreen" : "open_in_full"} size={18} />
                    </button>
                    {isSending ? (
                      <button type="button" onClick={handleStop} aria-label="Stop generating" className="hit-target grid size-11 place-items-center rounded-full border border-[var(--danger)] bg-[var(--danger-wash)] text-[var(--danger)] hover:bg-[var(--danger-pill-bg)]">
                        <Icon name="stop" size={16} />
                      </button>
                    ) : null}
                    <button
                      type="button"
                      aria-label="Send message"
                      onClick={sendMessage}
                      disabled={!canSend}
                      className={cn(
                        "hit-target flex size-11 shrink-0 items-center justify-center rounded-full transition-colors duration-[var(--duration-fast)]",
                        canSend ? "bg-[var(--accent)] text-[var(--on-accent)] hover:bg-[var(--accent-hover)]" : "cursor-not-allowed bg-[var(--surface-muted)] text-[var(--text-subtle)]"
                      )}
                    >
                      <Icon name="arrow_upward" size={16} />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <aside className="hidden min-h-0 min-w-0 flex-col overflow-y-auto border-s border-[var(--border)] bg-[var(--surface)] lg:col-start-2 lg:row-start-1 lg:flex" aria-label="Run configuration">
          <div className="border-b border-[var(--border)] px-4 py-3">
            <p className="m-0 text-micro font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">Config pane</p>
            <h2 className="m-0 text-lg font-semibold text-[var(--text)]">Configuration</h2>
            <p className="mt-1 text-xs leading-4 text-[var(--text-muted)]">Active model and session for this run.</p>
          </div>
          <dl className="m-0">
            <div className="border-b border-[var(--border-subtle)] px-4 py-3">
              <dt className="text-micro font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">Provider</dt>
              <dd className="data-text mt-1 break-words text-[13px] leading-[18px] text-[var(--text)]">{configProviderName}</dd>
            </div>
            <div className="border-b border-[var(--border-subtle)] px-4 py-3">
              <dt className="text-micro font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">Model</dt>
              <dd className="data-text mt-1 break-words text-[13px] leading-[18px] text-[var(--text)]">{configModelName}</dd>
            </div>
            <div className="border-b border-[var(--border-subtle)] px-4 py-3">
              <dt className="text-micro font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">Request model</dt>
              <dd className="data-text mt-1 break-all text-[13px] leading-[18px] text-[var(--text)]">{configRequestModel}</dd>
            </div>
            <div className="border-b border-[var(--border-subtle)] px-4 py-3">
              <dt className="text-micro font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">Thinking level</dt>
              <dd className="data-text mt-1 text-[13px] leading-[18px] text-[var(--text)]">{configThinkingLevel}</dd>
            </div>
            <div className="border-b border-[var(--border-subtle)] px-4 py-3">
              <dt className="text-micro font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">Run state</dt>
              <dd className="mt-1 inline-flex items-center gap-2 rounded-[var(--radius-pill)] border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-1 text-xs text-[var(--text)]">
                <span aria-hidden="true" className={cn("size-1.5 rounded-full", isSending ? "bg-[var(--accent)]" : "bg-[var(--border-strong)]")} />
                {isSending ? "Streaming" : "Idle"}
              </dd>
            </div>
            <div className="border-b border-[var(--border-subtle)] px-4 py-3">
              <dt className="text-micro font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">Messages</dt>
              <dd className="data-text mt-1 text-[13px] leading-[18px] text-[var(--text)]">{currentMessages.length}</dd>
            </div>
            <div className="border-b border-[var(--border-subtle)] px-4 py-3">
              <dt className="text-micro font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">Session</dt>
              <dd className="mt-1 break-words text-sm text-[var(--text)]">{configSessionTitle}</dd>
              <dd className="data-text mt-1 text-micro text-[var(--text-muted)]">{configSessionUpdated}</dd>
              {sessionItems.length === 0 ? <dd className="mt-1 text-xs text-[var(--text-muted)]">No sessions yet. Choose a model and start a new chat.</dd> : null}
            </div>
          </dl>
          <p className="mt-auto border-t border-[var(--border)] px-4 py-3 text-xs leading-4 text-[var(--text-muted)]">Enter sends the message. Shift+Enter adds a new line. Sessions sync to your account.</p>
        </aside>
      </div>

      <Drawer open={historyOpen} onClose={() => setHistoryOpen(false)} title="Sessions" returnFocusRef={historyTriggerRef}>
        <Button fullWidth icon="add" disabled={!activeModel || newChatCooldown > 0} onClick={() => { if (handleNewChat()) setHistoryOpen(false); }} className="mb-3">
          {newChatCooldown > 0 ? `New chat (${newChatCooldown}s)` : "New chat"}
        </Button>
        {sessionItems.length === 0 ? (
          <p className="px-1 py-4 text-sm text-[var(--text-muted)]">No sessions yet. Choose a model and start a new chat.</p>
        ) : (
          sessionItems.map((session) => (
            <div key={session.id} className="flex items-center gap-1 px-1 py-1">
              <button type="button" onClick={() => handleSelectSession(session.id)} className="hit-target min-h-11 min-w-0 flex-1 rounded-[var(--radius-compact)] px-1 text-start">
                <span className="block truncate text-sm font-medium text-[var(--text)]">{session.title}</span>
                <span className="data-text text-micro text-[var(--text-muted)]">{formatRelativeTime(session.updatedAt)} - {session.modelName}</span>
              </button>
              <button
                type="button"
                onClick={() => { setRenamingSessionId(session.id); setRenameDraft(session.title || "New chat"); }}
                aria-label={`Rename ${session.title}`}
                className="hit-target grid size-11 shrink-0 place-items-center rounded-[var(--radius-compact)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
              >
                <Icon name="edit" size={18} />
              </button>
              <button
                type="button"
                onClick={() => setDeleteSessionId(session.id)}
                aria-label={`Delete ${session.title}`}
                className="hit-target grid size-11 shrink-0 place-items-center rounded-[var(--radius-compact)] text-[var(--danger)] hover:bg-[var(--danger-wash)]"
              >
                <Icon name="delete" size={18} />
              </button>
            </div>
          ))
        )}
      </Drawer>

      <Modal
        open={Boolean(renamingSessionId)}
        onClose={() => { setRenamingSessionId(""); setRenameDraft(""); }}
        title="Rename session"
        footer={
          <>
            <button type="button" data-autofocus onClick={() => { setRenamingSessionId(""); setRenameDraft(""); }} className="hit-target inline-flex min-h-11 items-center rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-4 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-hover)]">
              Cancel
            </button>
            <button type="submit" form="playground-rename-form" className="hit-target inline-flex min-h-11 items-center rounded-[var(--radius-control)] bg-[var(--accent)] px-4 text-sm font-medium text-[var(--on-accent)] hover:bg-[var(--accent-hover)]">
              Rename
            </button>
          </>
        }
      >
        <form id="playground-rename-form" onSubmit={(event) => { event.preventDefault(); commitRenameSession(renamingSessionId); }}>
          <label htmlFor="playground-rename-input" className="mb-2 block text-sm font-medium text-[var(--text)]">Session name</label>
          <input
            id="playground-rename-input"
            autoFocus
            value={renameDraft}
            onChange={(event) => setRenameDraft(event.target.value)}
            className="h-11 w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm text-[var(--text)] outline-none focus:border-[var(--accent)]"
          />
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteSessionId)}
        onClose={() => setDeleteSessionId("")}
        onConfirm={() => { removeSessionById(deleteSessionId); setDeleteSessionId(""); }}
        danger
        title="Delete this session?"
        message="Messages in this session will be removed from your synced history."
        confirmLabel="Delete"
      />
    </div>
  );
}
