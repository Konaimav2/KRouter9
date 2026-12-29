// Pure helpers for the dashboard Playground (client-safe, no Node imports).

export const PLAYGROUND_PREFS_KEY = "basic-chat.preferences.v1";

export function nowPerf() {
  return typeof performance !== "undefined" && typeof performance.now === "function"
    ? performance.now()
    : Date.now();
}

export function normalizeGenerationParams(params = {}) {
  const out = {};
  const parse = (raw) => {
    if (raw === "" || raw === null || raw === undefined) return null;
    const value = typeof raw === "number" ? raw : Number(String(raw).trim());
    return Number.isFinite(value) ? value : null;
  };
  const temperature = parse(params.temperature);
  if (temperature !== null && temperature >= 0 && temperature <= 2) out.temperature = temperature;
  const topP = parse(params.top_p);
  if (topP !== null && topP >= 0 && topP <= 1) out.top_p = topP;
  const maxTokens = parse(params.max_tokens);
  if (maxTokens !== null && maxTokens >= 1) out.max_tokens = Math.floor(maxTokens);
  return out;
}

export function readAssistantReasoning(chunk) {
  if (!chunk || typeof chunk !== "object") return "";
  const choice = chunk?.choices?.[0];
  const delta = choice?.delta || {};
  const candidates = [
    delta.reasoning_content,
    delta.reasoning,
    delta.thinking,
    choice?.message?.reasoning_content,
    choice?.message?.reasoning,
    choice?.message?.thinking,
    chunk.output?.reasoning,
    chunk.reasoning_content,
    chunk.reasoning,
  ];
  for (const piece of candidates) {
    if (typeof piece === "string" && piece) return piece;
    if (Array.isArray(piece)) {
      const text = piece.map((item) => (typeof item === "string" ? item : item?.text || item?.content || "")).join("");
      if (text) return text;
    }
  }
  return "";
}

export function findMessageIndex(messages, messageId) {
  if (!Array.isArray(messages)) return -1;
  return messages.findIndex((message) => message?.id === messageId);
}

export function updateMessageContent(messages, messageId, content) {
  if (!Array.isArray(messages)) return [];
  return messages.map((message) => (
    message?.id === messageId ? { ...message, content: String(content ?? "") } : message
  ));
}

export function removeMessageFromList(messages, messageId) {
  if (!Array.isArray(messages)) return [];
  return messages.filter((message) => message?.id !== messageId);
}

// Build the message prefix to resend for a regenerate/retry action.
// Assistant target: drop it and everything after. User target: keep it and drop the tail.
export function buildRegeneratePrefix(messages, messageId) {
  if (!Array.isArray(messages)) return null;
  const index = findMessageIndex(messages, messageId);
  if (index < 0) return null;
  const target = messages[index];
  const prefix = target.role === "assistant"
    ? messages.slice(0, index)
    : messages.slice(0, index + 1);
  if (!prefix.some((message) => message?.role === "user")) return null;
  return prefix;
}

export function findPreviousUserMessage(messages, beforeIndex) {
  if (!Array.isArray(messages)) return null;
  for (let index = Math.min(beforeIndex - 1, messages.length - 1); index >= 0; index -= 1) {
    if (messages[index]?.role === "user") return messages[index];
  }
  return null;
}

export function lastUserMessageText(messages) {
  if (!Array.isArray(messages)) return "";
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    if (messages[index]?.role === "user") {
      const content = messages[index].content;
      if (typeof content === "string") return content;
      if (Array.isArray(content)) {
        return content.map((part) => (typeof part === "string" ? part : part?.text || "")).join(" ");
      }
    }
  }
  return "";
}

export function filterPlaygroundSessions(sessions, query) {
  const list = Array.isArray(sessions) ? sessions : [];
  const needle = String(query || "").trim().toLowerCase();
  if (!needle) return list;
  return list.filter((session) => {
    const haystack = [
      session?.title,
      session?.modelName,
      session?.providerName,
      ...(Array.isArray(session?.messages) ? session.messages.map((message) => message?.content) : []),
    ].filter(Boolean).join(" ").toLowerCase();
    return haystack.includes(needle);
  });
}
