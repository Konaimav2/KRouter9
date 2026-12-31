const SESSION_ID_RE = /^[A-Za-z0-9_.:-]{1,160}$/;
const MAX_SESSION_BYTES = 25 * 1024 * 1024;
const MAX_MESSAGES_PER_SESSION = 500;
const MAX_BULK_SESSIONS = 200;

export function isValidSessionId(id) {
  return typeof id === "string" && SESSION_ID_RE.test(id);
}

function stringOr(value, fallback = "") {
  return typeof value === "string" ? value : fallback;
}

function normalizeAttachment(attachment) {
  if (!attachment || typeof attachment !== "object") return null;
  const out = {
    ...attachment,
    id: stringOr(attachment.id).slice(0, 160),
    name: stringOr(attachment.name).slice(0, 500),
    type: stringOr(attachment.type).slice(0, 160),
  };
  if (typeof attachment.dataUrl === "string") out.dataUrl = attachment.dataUrl;
  if (typeof attachment.text === "string") out.text = attachment.text.slice(0, 2 * 1024 * 1024);
  if (Number.isFinite(attachment.size)) out.size = attachment.size;
  if (attachment.kind === "text") out.kind = "text";
  return out;
}

function normalizeMessage(message) {
  if (!message || typeof message !== "object") return null;
  const role = message.role === "user" || message.role === "assistant" ? message.role : null;
  if (!role) return null;
  const out = {
    ...message,
    id: stringOr(message.id).slice(0, 160) || `msg_${Date.now()}`,
    role,
    content: stringOr(message.content),
  };
  if (message.status === "streaming" || message.status === "done" || message.status === "error") out.status = message.status;
  if (typeof message.createdAt === "string") out.createdAt = message.createdAt;
  if (typeof message.modelId === "string") out.modelId = message.modelId.slice(0, 256);
  if (typeof message.modelName === "string") out.modelName = message.modelName.slice(0, 256);
  if (typeof message.reasoning === "string") out.reasoning = message.reasoning.slice(0, 1024 * 1024);
  if (Number.isFinite(message.reasoningMs)) out.reasoningMs = Math.max(0, Math.round(message.reasoningMs));
  if (typeof message.error === "string") out.error = message.error.slice(0, 4000);
  if (message.metrics && typeof message.metrics === "object") out.metrics = message.metrics;
  if (Array.isArray(message.attachments)) {
    out.attachments = message.attachments.map(normalizeAttachment).filter(Boolean);
  } else {
    delete out.attachments;
  }
  return out;
}

export function validatePlaygroundSession(input, forcedId = null) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, error: "Session must be an object" };
  }
  const rawId = forcedId ?? input.id;
  if (!isValidSessionId(rawId)) {
    return { ok: false, error: "Invalid session id" };
  }
  if (forcedId && input.id && input.id !== forcedId) {
    return { ok: false, error: "Session id mismatch" };
  }
  if (input.messages != null && !Array.isArray(input.messages)) {
    return { ok: false, error: "Session messages must be an array" };
  }
  const messages = (input.messages || []).slice(0, MAX_MESSAGES_PER_SESSION).map(normalizeMessage).filter(Boolean);
  const now = new Date().toISOString();
  const createdAt = typeof input.createdAt === "string" && input.createdAt ? input.createdAt : now;
  const session = {
    ...input,
    id: rawId,
    title: stringOr(input.title, "New chat").slice(0, 500) || "New chat",
    createdAt,
    updatedAt: typeof input.updatedAt === "string" && input.updatedAt ? input.updatedAt : createdAt,
    messages,
  };
  let serialized;
  try {
    serialized = JSON.stringify(session);
  } catch {
    return { ok: false, error: "Session is not serializable" };
  }
  if (serialized.length > MAX_SESSION_BYTES) {
    return { ok: false, error: "Session is too large" };
  }
  return { ok: true, session };
}

export function validatePlaygroundSessionBulk(input) {
  if (!Array.isArray(input)) return { ok: false, error: "sessions must be an array" };
  if (input.length > MAX_BULK_SESSIONS) return { ok: false, error: "Too many sessions" };
  const sessions = [];
  for (const item of input) {
    const result = validatePlaygroundSession(item);
    if (!result.ok) return { ok: false, error: result.error };
    sessions.push(result.session);
  }
  return { ok: true, sessions };
}
