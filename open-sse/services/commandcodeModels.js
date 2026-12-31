/**
 * CommandCode model discovery.
 *
 * CommandCode publishes the same catalog its own CLI polls — a public endpoint
 * (no auth, ETag = catalogVersion, refreshAfterSeconds: 900) that the CLI keeps
 * in ~/.commandcode/cache/model-catalog. The registry's static `models` array is
 * only an offline fallback: it lags every vendor release, so both the dashboard
 * provider page and GET /v1/models resolve the catalog live.
 */

import commandcodeProvider from "../providers/registry/commandcode.js";
import { proxyAwareFetch } from "../utils/proxyFetch.js";

export const COMMANDCODE_MODELS_URL = "https://api.commandcode.ai/provider/v1/models?view=client";

export const COMMANDCODE_MODELS_TIMEOUT_MS = 10_000;
export const COMMANDCODE_MODELS_MAX_BODY_BYTES = 512 * 1024;
export const COMMANDCODE_MODELS_CACHE_TTL_MS = 60 * 1000;

/**
 * Catalog rows carry display copy plus capability flags. `hidden` entries are
 * the free/stealth aliases the vendor CLI keeps out of its own picker.
 */
export function parseCommandCodeModels(data) {
  const models = Array.isArray(data?.data) ? data.data : [];
  return models
    .filter((model) => model?.id && !model.hidden)
    .map((model) => {
      const modalities = Array.isArray(model.inputModalities) ? model.inputModalities : [];
      const efforts = Array.isArray(model.reasoningEfforts) ? model.reasoningEfforts : [];
      return {
        id: model.id,
        name: model.display?.label || model.name || model.id,
        description: model.display?.description || null,
        contextLength: model.context_length,
        maxOutputTokens: model.maxOutputTokens ?? undefined,
        isVL: modalities.includes("image"),
        isReasoning: efforts.length > 0
      };
    });
}

/**
 * Cache slots are keyed by the fetch implementation so tests (and callers that
 * inject a fetch) stay isolated while production shares one slot for the
 * process-lifetime global fetch. Proxy-routed calls share one separate slot.
 */
let byFetcher = new WeakMap();
const proxySlot = {};

function cacheSlotFor(fetchImpl, useProxy) {
  if (useProxy) return proxySlot;
  if (!fetchImpl || (typeof fetchImpl !== "function" && typeof fetchImpl !== "object")) {
    return proxySlot;
  }
  let slot = byFetcher.get(fetchImpl);
  if (!slot) {
    slot = {};
    byFetcher.set(fetchImpl, slot);
  }
  return slot;
}

async function cancelBody(response) {
  try {
    await response?.body?.cancel?.();
  } catch {
    // body already consumed/locked — nothing left to release
  }
}

/**
 * Read a JSON body with a hard byte ceiling. Streams chunks so an oversized
 * response is cancelled as soon as it crosses the limit instead of buffering
 * the whole payload.
 */
async function readBoundedJson(response, maxBytes) {
  const rawLength = Number(response?.headers?.get?.("content-length"));
  if (Number.isFinite(rawLength) && rawLength > maxBytes) {
    await cancelBody(response);
    return null;
  }
  if (response?.body && typeof response.body.getReader === "function") {
    const reader = response.body.getReader();
    const chunks = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = typeof value === "string" ? new TextEncoder().encode(value) : value;
        total += chunk?.byteLength ?? chunk?.length ?? 0;
        if (total > maxBytes) {
          await reader.cancel().catch(() => {});
          return null;
        }
        chunks.push(chunk);
      }
    } finally {
      try {
        reader.releaseLock?.();
      } catch {
        // already released
      }
    }
    const merged = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    try {
      return JSON.parse(new TextDecoder().decode(merged));
    } catch {
      return null;
    }
  }
  if (typeof response?.text === "function") {
    const text = await response.text();
    if (new TextEncoder().encode(text).byteLength > maxBytes) return null;
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  }
  if (typeof response?.json === "function") return response.json();
  return null;
}

async function fetchModels(fetchImpl, proxyOptions, timeoutMs, maxBodyBytes) {
  const init = {
    method: "GET",
    headers: { ...commandcodeProvider.transport.headers },
    signal: AbortSignal.timeout(timeoutMs),
  };
  let response;
  try {
    response = proxyOptions
      ? await proxyAwareFetch(COMMANDCODE_MODELS_URL, init, proxyOptions)
      : await fetchImpl(COMMANDCODE_MODELS_URL, init);
  } catch {
    return null;
  }
  if (!response?.ok) {
    await cancelBody(response);
    return null;
  }
  let payload;
  try {
    payload = await readBoundedJson(response, maxBodyBytes);
  } catch {
    await cancelBody(response);
    return null;
  }
  if (!payload) return null;
  const models = parseCommandCodeModels(payload);
  return models.length > 0 ? { models } : null;
}

/**
 * Fetch the live catalog. Returns null when the vendor endpoint is unreachable,
 * stalls, answers non-2xx, or sends an oversized/malformed body so callers can
 * fall back to their static list. Successful responses are cached briefly and
 * concurrent misses coalesce into one upstream request.
 */
export async function resolveCommandCodeModels(fetchImpl = fetch, options = {}) {
  const timeoutMs = Number.isFinite(Number(options?.timeoutMs)) && Number(options.timeoutMs) > 0
    ? Number(options.timeoutMs)
    : COMMANDCODE_MODELS_TIMEOUT_MS;
  const maxBodyBytes = Number.isFinite(Number(options?.maxBodyBytes)) && Number(options.maxBodyBytes) > 0
    ? Number(options.maxBodyBytes)
    : COMMANDCODE_MODELS_MAX_BODY_BYTES;
  const useProxy = Boolean(options?.proxyOptions);
  const slot = cacheSlotFor(fetchImpl, useProxy);
  const now = Date.now();
  if (slot.entry && slot.entry.expiresAt > now) {
    return slot.entry.result;
  }
  if (slot.inflight) {
    return slot.inflight;
  }
  const pending = (async () => {
    try {
      return await fetchModels(fetchImpl, useProxy ? options.proxyOptions : null, timeoutMs, maxBodyBytes);
    } finally {
      if (slot.inflight === pending) slot.inflight = null;
    }
  })();
  slot.inflight = pending;
  const result = await pending;
  if (result) {
    slot.entry = { result, expiresAt: Date.now() + COMMANDCODE_MODELS_CACHE_TTL_MS };
  }
  return result;
}

/** Test helper: drop cached catalogs and in-flight slots. */
export function _resetCommandCodeModelsCache() {
  byFetcher = new WeakMap();
  delete proxySlot.entry;
  delete proxySlot.inflight;
}
