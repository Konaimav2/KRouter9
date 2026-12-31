import "open-sse/index.js";

import {
  getProviderCredentials,
  markAccountUnavailable,
  clearAccountError,
  extractApiKey,
  isValidApiKey,
} from "../services/auth.js";
import { handleAntigravityQuotaError, clearAntigravityStrikes } from "../services/antigravityQuota.js";
import { circuitBreaker } from "open-sse/utils/circuitBreaker.js";
import { isClientFault, isContentPolicyRefusal } from "open-sse/services/accountFallback.js";
import { getCachedSettings, getCombos } from "@/lib/localDb";
import { getModelInfo, getComboModels } from "../services/model.js";
import { handleChatCore } from "open-sse/handlers/chatCore.js";
import { DEFAULT_HEADROOM_URL } from "@/lib/headroom/detect";
import { upstreamResponseHeaders } from "open-sse/utils/upstreamHeaders.js";
import { getTransform as getPxpipeTransform } from "@/lib/pxpipe/loader.js";
import { appendPxpipeEvent } from "@/lib/pxpipe/events.js";
import { errorResponse, unavailableResponse } from "open-sse/utils/error.js";
import {
  ACCOUNT_ROTATION_DEADLINE_MS,
} from "open-sse/config/runtimeConfig.js";
import { saveRequestError } from "open-sse/handlers/chatCore/requestDetail.js";
import {
  buildCacheKey,
  isCacheableRequest,
  isCacheEntryLive,
  DEFAULT_RESPONSE_CACHE_TTL_MS,
} from "open-sse/services/responseCache.js";
import {
  getResponseCacheEntry,
  setResponseCacheEntry,
} from "@/lib/db/repos/responseCacheRepo.js";
import { readTextBodyWithLimit } from "@/lib/bodyReader.js";
import { getApiKeyByKey } from "@/lib/localDb";
import { checkRateLimit, checkTpmLimit } from "@/lib/rateLimit.js";
import { isModelAllowedForKey } from "@/lib/apiKeyPolicy.js";
import { reserveBudget } from "@/lib/budget.js";
import {
  checkKeyAdmissionLimits,
  recordKeyAdmission,
  acquireConcurrencySlot,
  attachReleaseToResponse,
} from "@/lib/keyLimits.js";
import { handleComboChat, handleFusionChat, detectRequiredCapabilities, partitionComboMembers } from "open-sse/services/combo.js";
import { augmentModelsWithCapacityAdapter, withCapacityAdapterStripping, getActiveAdapterStrategy } from "open-sse/services/capacityAdapter.js";
import { handleBypassRequest } from "open-sse/utils/bypassHandler.js";
import { HTTP_STATUS } from "open-sse/config/runtimeConfig.js";
import { getOpencodeRetirement } from "open-sse/providers/opencodeFreeStatus.js";
import { detectFormatByEndpoint } from "open-sse/translator/formats.js";
import * as log from "../utils/logger.js";
import { updateProviderCredentials, checkAndRefreshToken } from "../services/tokenRefresh.js";
import { getProjectIdForConnection } from "open-sse/services/projectId.js";
import { stripModelContextMarker } from "open-sse/utils/modelMarkers.js";

/**
 * Approximate character count of a request body WITHOUT a full JSON.stringify.
 * Sums string lengths recursively. Saturates at ESTIMATE_CEILING instead of
 * silently dropping content past a cutoff: for billing enforcement an
 * overestimate is safe, an underestimate is a bypass. Depth cap (64) only
 * guards call-stack depth; every reachable string is counted.
 */
const ESTIMATE_CEILING = 100_000_000;

// Default per-request token budget reserved on an API key when the request
// carries no max_tokens (same constant the Node chat controller reserves).
const DEFAULT_RESERVED_TOKENS = 4096;

// Capacity-adapter pools may name combos (slash-less) instead of models.
// Load combo defs only then, so plain model pools cost no extra DB read.
async function getAdapterCombosData(settings) {
  const pools = settings?.capacityAdapter;
  if (!pools || typeof pools !== "object") return [];
  const hasComboRef = Object.values(pools).some((entry) =>
    Array.isArray(entry?.models) && entry.models.some((m) => typeof m === "string" && !m.includes("/"))
  );
  if (!hasComboRef) return [];
  try {
    return await getCombos();
  } catch {
    return [];
  }
}

function estimateBodyChars(value, depth = 0) {
  if (value == null) return 0;
  if (typeof value === "string") return Math.min(value.length, ESTIMATE_CEILING);
  if (typeof value === "number" || typeof value === "boolean") return 8;
  if (typeof value !== "object") return 0;
  if (depth > 64) return 0;
  let total = 2; // braces/brackets overhead
  const add = (n) => {
    total += n;
    return total >= ESTIMATE_CEILING;
  };
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      if (add(estimateBodyChars(value[i], depth + 1))) return ESTIMATE_CEILING;
    }
    return total;
  }
  for (const k of Object.keys(value)) {
    if (add(k.length + 4 + estimateBodyChars(value[k], depth + 1))) return ESTIMATE_CEILING;
  }
  return total;
}

function estimateChatReserveTokens(body) {
  const estimatedTokens = Math.max(1, Math.ceil(estimateBodyChars(body) / 4)) + 1024;
  const requestedMax = Number(body?.max_tokens ?? body?.max_completion_tokens);
  const requestedBudget = Number.isFinite(requestedMax) && requestedMax > 0
    ? Math.floor(requestedMax)
    : DEFAULT_RESERVED_TOKENS;
  // Reserve at least the caller's requested completion budget (default 4096)
  // so /v1/messages and /v1/chat/completions cannot overshoot the lifetime
  // quota with an already in-flight request; keep the body estimate as a
  // floor for long prompts.
  return Math.max(estimatedTokens, requestedBudget);
}

/**
 * Per-call prepaid reservation hook for fusion fan-out. Fusion issues N panel
 * calls (+ one judge call) from one request; only the first call is covered by
 * handleChat's upfront reservation, so every later call reserves its own
 * budget before hitting upstream (each upstream result settles one reservation).
 */
function createFusionReserveCall({ keyRow, apiKey, estTokens }) {
  if (!apiKey || !keyRow) return null;
  const cl = Number(keyRow.creditLimit) || 0;
  const ql = Number(keyRow.quotaLimit) || 0;
  if (cl <= 0 && ql <= 0) return null;
  let calls = 0;
  return async () => {
    calls += 1;
    if (calls === 1) return { ok: true };
    return reserveBudget(keyRow, { apiKey, estTokens });
  };
}

async function resolveFusionReserveCall({ keyRow, apiKey, body }) {
  if (!apiKey) return null;
  let row = keyRow || null;
  if (!row) {
    try { row = await getApiKeyByKey(apiKey); } catch { return null; }
  }
  return createFusionReserveCall({ keyRow: row, apiKey, estTokens: estimateChatReserveTokens(body) });
}

/**
 * Handle chat completion request
 * Supports: OpenAI, Claude, Gemini, OpenAI Responses API formats
 * Format detection and translation handled by translator
 */
export async function handleChat(request, clientRawRequest = null, options = {}) {
  // Entry body-size guard (25 MB, byte-accurate on RECEIVED bytes). The
  // Content-Length header is checked BEFORE any body read; unknown-length /
  // chunked bodies stream through a byte-counting reader that cancels on
  // overflow, so an oversized request never allocates unbounded memory first.
  const bodyRead = await readTextBodyWithLimit(request);
  if (!bodyRead.ok) {
    if (bodyRead.status === HTTP_STATUS.PAYLOAD_TOO_LARGE) {
      log.warn("CHAT", `Request body too large: ${request.headers.get("content-length")} bytes`);
    } else {
      log.warn("CHAT", "Unreadable request body");
    }
    return errorResponse(bodyRead.status, bodyRead.message);
  }
  const rawText = bodyRead.text;
  let body;
  try {
    body = JSON.parse(rawText);
  } catch {
    log.warn("CHAT", "Invalid JSON body");
    return errorResponse(HTTP_STATUS.BAD_REQUEST, "Invalid JSON body");
  }

  // Client IP: custom-server stamps the unspoofable socket-derived address
  // (XFF trusted only from a loopback reverse proxy). Used for request logs.
  const clientIp = request.headers.get("x-9r-real-ip") || "";

  // Build clientRawRequest for logging (if not provided)
  if (!clientRawRequest) {
    const url = new URL(request.url);
    clientRawRequest = {
      endpoint: url.pathname,
      body,
      headers: Object.fromEntries(request.headers.entries())
    };
  }
  // Claude Code marks a 1M-context request as `<model>[1m]`; the marker matches
  // no combo, alias or provider/model pair, so it must not reach resolution.
  // The capability travels in the anthropic-beta header, forwarded as-is.
  const { model: modelStr, contextMarker } = stripModelContextMarker(body.model);
  if (contextMarker) body.model = modelStr;

  // Request summary is emitted as the unified "▶" line in chatCore (has fmt/thinking/account)

  // Log API key (masked)
  const authHeader = request.headers.get("Authorization");
  const apiKey = extractApiKey(request);
  if (authHeader && apiKey) {
    const masked = log.maskKey(apiKey);
    log.debug("AUTH", `API Key: ${masked}`);
  } else {
    log.debug("AUTH", "No API key provided (local mode)");
  }

  // Enforce API key if enabled in settings.
  // `options.internal` (dashboard playground) is same-origin + auth-gated by the
  // dashboard guard, so it skips the end-user API key requirement.
  const settings = await getCachedSettings();
  if (apiKey === null && settings.requireApiKey && !options.internal) {
    return errorResponse(HTTP_STATUS.UNAUTHORIZED, "Missing API key");
  }

  // Explicit credentials are authoritative even in optional/internal mode.
  // Mandatory lookup/active/expiry failures must not clear the enforcement row
  // and dispatch unbilled provider work. Policy semantics remain unchanged.
  // The budget reservation is prepaid AFTER the cheap validation checks below so
  // an invalid/bypass request never charges the key.
  let enforcementKeyRow = null;
  if (apiKey !== null) {
    if (!apiKey) return errorResponse(HTTP_STATUS.UNAUTHORIZED, "Invalid API key");
    try {
      enforcementKeyRow = await getApiKeyByKey(apiKey);
      if (!enforcementKeyRow?.isActive || !await isValidApiKey(apiKey)) {
        return errorResponse(HTTP_STATUS.UNAUTHORIZED, "Invalid API key");
      }
    } catch {
      return errorResponse(HTTP_STATUS.SERVICE_UNAVAILABLE, "API key lookup unavailable");
    }
    const keyRow = enforcementKeyRow;
    try {
      if (!isModelAllowedForKey(keyRow, modelStr)) {
        return errorResponse(HTTP_STATUS.FORBIDDEN, "Model not allowed for this API key");
      }
      const rpm = checkRateLimit(keyRow.id, clientIp, keyRow.rpmLimit || 0);
      if (!rpm.ok) {
        log.warn("AUTH", `API key RPM exceeded (limit ${rpm.limit})`);
        const retryIso = new Date(Date.now() + (rpm.retryAfterSec || 60) * 1000).toISOString();
        return unavailableResponse(HTTP_STATUS.RATE_LIMITED, `API key rate limit exceeded (${rpm.limit}/min)`, retryIso, `retry after ${rpm.retryAfterSec}s`);
      }
      const tpmLimit = keyRow.tpmLimit || 0;
      // Skip the estimate entirely when unlimited: no full-body stringify.
      const estTokens = tpmLimit > 0
        ? Math.max(1, Math.ceil(estimateBodyChars(body) / 4))
        : 0;
      const tpm = checkTpmLimit(keyRow.id, estTokens, tpmLimit);
      if (!tpm.ok) {
        log.warn("AUTH", `API key TPM exceeded (limit ${tpm.limit})`);
        const retryIso = new Date(Date.now() + (tpm.retryAfterSec || 60) * 1000).toISOString();
        return unavailableResponse(HTTP_STATUS.RATE_LIMITED, `API key token limit exceeded (${tpm.limit}/min)`, retryIso, `retry after ${tpm.retryAfterSec}s`);
      }
      const admission = await checkKeyAdmissionLimits(keyRow);
      if (!admission.ok) {
        log.warn("AUTH", `[${keyRow.id}] ${admission.message}`);
        const retryIso = new Date(Date.now() + (admission.retryAfterSec || 60) * 1000).toISOString();
        return unavailableResponse(HTTP_STATUS.RATE_LIMITED, admission.message, retryIso, `retry after ${admission.retryAfterSec || 60}s`);
      }
    } catch {
      return errorResponse(HTTP_STATUS.SERVICE_UNAVAILABLE, "API key enforcement unavailable");
    }
  }

  if (!modelStr) {
    log.warn("CHAT", "Missing model");
    return errorResponse(HTTP_STATUS.BAD_REQUEST, "Missing model");
  }

  // Bypass naming/warmup requests before combo rotation to avoid wasting rotation slots
  const userAgent = request?.headers?.get("user-agent") || "";
  const bypassResponse = handleBypassRequest(body, modelStr, userAgent, !!settings.ccFilterNaming);
  if (bypassResponse) {
    return bypassResponse.response || bypassResponse;
  }

  // Atomic credit/quota gate (prepaid). Runs after validation so invalid/bypass
  // requests never charge the key. Fail CLOSED if a positive limit is configured
  // but the reserve step throws. Reconciled to real usage by usageRepo.
  let chatReserveTokens = 0;
  let fusionReserveCall = null;
  if (enforcementKeyRow && ((Number(enforcementKeyRow.creditLimit) || 0) > 0 || (Number(enforcementKeyRow.quotaLimit) || 0) > 0)) {
    try {
      chatReserveTokens = estimateChatReserveTokens(body);
      const res = await reserveBudget(enforcementKeyRow, { apiKey, estTokens: chatReserveTokens });
      if (!res.ok) {
        log.warn("AUTH", res.message);
        return errorResponse(res.status, res.message);
      }
      fusionReserveCall = createFusionReserveCall({
        keyRow: enforcementKeyRow,
        apiKey,
        estTokens: chatReserveTokens,
      });
    } catch (err) {
      log.warn("AUTH", `Budget check failed, failing closed: ${err?.message || err}`);
      return errorResponse(HTTP_STATUS.PAYMENT_REQUIRED, "API key budget check unavailable");
    }
  }

  // Admission tracking + in-flight concurrency cap for the calling key.
  // The slot stays held until a streaming response body ends or is cancelled.
  let concurrencySlot = null;
  if (enforcementKeyRow) {
    const slot = acquireConcurrencySlot(enforcementKeyRow.id, enforcementKeyRow.concurrencyLimit);
    if (!slot.ok) {
      log.warn("AUTH", `API key concurrency limit exceeded (${slot.current}/${slot.max})`);
      return errorResponse(HTTP_STATUS.RATE_LIMITED, `API key concurrency limit exceeded (${slot.current}/${slot.max} active)`);
    }
    concurrencySlot = slot;
    await recordKeyAdmission(enforcementKeyRow.id);
  }
  const releaseSlot = () => {
    if (!concurrencySlot) return;
    const release = concurrencySlot.release;
    concurrencySlot = null;
    release?.();
  };
  const finishWithSlot = (result) => Promise.resolve(result).then(
    (response) => {
      if (!concurrencySlot) return response;
      const release = concurrencySlot.release;
      concurrencySlot = null;
      return attachReleaseToResponse(response, release);
    },
    (error) => {
      releaseSlot();
      throw error;
    }
  );

  try {
  const requiredCapabilities = detectRequiredCapabilities(body);

  // Check if model is a combo (has multiple models with fallback)
  const comboModels = await getComboModels(modelStr);
  if (comboModels) {
    // Cycle guard: top-level entry has no parent chain — seed it with this
    // combo so a member resolving back (e.g. member "cx/gpt-5.6-sol" whose
    // tail matches combo "gpt-5.6-sol") trips the child guard instead of
    // recursing forever (papi hot-loop: 100+ lines/sec, process wedged).
    const comboKey = modelStr.includes("/") ? modelStr.split("/").pop() : modelStr;
    const visitedCombos = new Set([comboKey]);
    const childComboName = comboKey;
    // Check for combo-specific strategy first, fallback to global
    const comboStrategies = settings.comboStrategies || {};
    const comboSpecificStrategy = comboStrategies[modelStr]?.fallbackStrategy;
    const comboStrategy = comboSpecificStrategy || settings.comboStrategy || "fallback";
    const adapterCombos = await getAdapterCombosData(settings);
    const augmentedModels = await augmentModelsWithCapacityAdapter(comboModels, requiredCapabilities, settings, adapterCombos);
    // Pre-filter: drop members that resolve straight back to this combo.
    // Resolution-aware (not tail-match alone): provider-qualified members whose
    // model shares the combo's bare name resolve to their provider and are kept.
    // Without this, each self-member costs a nested combo round-trip + 503 before
    // the visited-chain guard trips — with N self-members the log still churns.
    const { safe: safeModels, self: selfMembers } = await partitionComboMembers(
      augmentedModels, new Set([comboKey]), (m) => getModelInfo(m)
    );
    if (selfMembers.length > 0) {
      log.warn("CHAT", `Combo "${modelStr}" drops self-referencing member(s): ${selfMembers.join(", ")}`);
    }
    if (safeModels.length === 0) {
      releaseSlot();
      saveRequestError({ provider: "combo", model: modelStr, status: 503, apiKey, endpoint: clientRawRequest?.endpoint });
      return errorResponse(503, `Combo "${modelStr}" has no usable models (all ${augmentedModels.length} member(s) reference the combo itself). Rename the member or combo.`);
    }
    const adapterAdded = safeModels.filter((m) => !comboModels.includes(m));

    if (comboStrategy === "fusion") {
      log.info("CHAT", `Combo "${modelStr}" with ${comboModels.length} models (strategy: fusion)`);
      return finishWithSlot(handleFusionChat({
        body,
        models: comboModels,
        handleSingleModel: (b, m, isPanel) => {
          let cleanRawReq = clientRawRequest;
          if (isPanel && clientRawRequest) {
            const { tools, tool_choice, ...cleanBody } = clientRawRequest.body || {};
            cleanRawReq = { ...clientRawRequest, body: cleanBody };
          }
          return handleSingleModelChat(b, m, cleanRawReq, request, apiKey, childComboName, clientIp);
        },
        log,
        comboName: modelStr,
        judgeModel: comboStrategies[modelStr]?.judgeModel,
        tuning: comboStrategies[modelStr]?.fusionTuning,
        reserveCall: fusionReserveCall,
      }));
    }

    const comboStickyLimit = settings.comboStickyRoundRobinLimit;
    const comboFallbackDelayMs = settings.comboFallbackDelayMs ?? 500;
    const droppedSuffix = selfMembers.length > 0 ? `, dropped ${selfMembers.length} self-referencing` : "";
    log.info("CHAT", `Combo "${modelStr}" with ${safeModels.length} of ${augmentedModels.length} models${droppedSuffix} (strategy: ${comboStrategy}, sticky: ${comboStickyLimit})`);
    return finishWithSlot(handleComboChat({
      body,
      models: safeModels,
      handleSingleModel: withCapacityAdapterStripping(
        (b, m) => handleSingleModelChat(b, m, clientRawRequest, request, apiKey, childComboName, clientIp),
        adapterAdded
      ),
      log,
      comboName: modelStr,
      comboStrategy,
      comboStickyLimit,
      comboFallbackDelayMs
    }));
  }

  // Single model request — may still switch to a capacity-adapter model if the
  // target lacks a capability the request needs (e.g. no vision, request has an image).
  const adapterCombos = await getAdapterCombosData(settings);
  const soloAugmented = await augmentModelsWithCapacityAdapter([modelStr], requiredCapabilities, settings, adapterCombos);
  if (soloAugmented.length > 1) {
    const adapterAdded = soloAugmented.filter((m) => m !== modelStr);
    log.info("CHAT", `Capacity adapter for [${[...requiredCapabilities].join(",")}] on "${modelStr}" → trying ${soloAugmented.join(", ")}`);
    return finishWithSlot(handleComboChat({
      body,
      models: soloAugmented,
      handleSingleModel: withCapacityAdapterStripping(
        (b, m) => handleSingleModelChat(b, m, clientRawRequest, request, apiKey, null, clientIp),
        adapterAdded
      ),
      log,
      comboName: modelStr,
      comboStrategy: getActiveAdapterStrategy(requiredCapabilities, settings)
    }));
  }

  return finishWithSlot(handleSingleModelChat(body, modelStr, clientRawRequest, request, apiKey, null, clientIp));
  } catch (error) {
    releaseSlot();
    throw error;
  }
}

/**
 * Handle single model chat request
 */
export async function handleSingleModelChat(body, modelStr, clientRawRequest = null, request = null, apiKey = null, comboName = null, clientIp = null) {
  const modelInfo = await getModelInfo(modelStr);

  // Unknown provider head or an unlisted bare model name: answer 404 instead of
  // forwarding to an inferred provider (which billed another vendor and returned
  // that vendor's quota error). `provider/model` remains the explicit escape hatch.
  if (modelInfo.unknownProvider || modelInfo.unknownModel) {
    log.warn("CHAT", "Model not found", { model: modelStr, reason: modelInfo.unknownProvider ? "unknown-provider" : "not-in-catalog" });
    saveRequestError({
      provider: modelInfo.provider || "unknown",
      model: modelInfo.model || modelStr,
      status: HTTP_STATUS.NOT_FOUND,
      apiKey,
      endpoint: clientRawRequest?.endpoint,
    });
    return errorResponse(
      HTTP_STATUS.NOT_FOUND,
      `Model "${modelStr}" not found. Use "provider/model" to target a provider explicitly.`
    );
  }

  // KRouter9 guardrails (fail-open, settings-gated, default OFF)
  try {
    const gs = await getCachedSettings();
    if (gs.guardrailsEnabled) {
      const { redactCredentials } = await import("@/lib/guardrails/credentialMasker.js");
      const { evaluatePromptInjection } = await import("@/lib/guardrails/promptInjection.js");
      if (gs.guardrailMaskCredentials !== false) {
        const s = JSON.stringify(body);
        const r = redactCredentials(s);
        if (r.modified) { try { body = JSON.parse(r.text); } catch (_e) {} }
      }
      if (gs.guardrailMaskPII) {
        const { maskPII } = await import("@/lib/guardrails/piiMasker.js");
        const s = JSON.stringify(body);
        const r = maskPII(s);
        if (r.text !== s) { try { body = JSON.parse(r.text); } catch (_e) {} }
      }
      const inj = evaluatePromptInjection(body, { block: !!gs.guardrailBlockInjection });
      if (inj.block) {
        saveRequestError({
          provider: modelInfo.provider || "unknown",
          model: modelInfo.model || modelStr,
          status: 400,
          apiKey,
          endpoint: clientRawRequest?.endpoint,
        });
        return errorResponse(400, "Blocked by prompt-injection guardrail");
      }
    }
  } catch (_e) {}

  // If provider is null, this might be a combo name - check and handle
  if (!modelInfo.provider) {
    const comboModels = await getComboModels(modelStr);
    if (comboModels) {
      // Cycle guard (same as handleChat path): member tail matching an
      // ancestor combo name recurses forever. Chain threads via comboName.
      const visitedCombos = new Set(
        String(comboName || "").split(">").map((s) => s.trim()).filter(Boolean)
      );
      const comboKey = modelStr.includes("/") ? modelStr.split("/").pop() : modelStr;
      if (visitedCombos.has(comboKey)) {
        log.warn("CHAT", `Combo cycle detected: "${modelStr}" already in chain [${[...visitedCombos].join(" > ")}]`);
        return errorResponse(503, `Combo cycle detected: "${modelStr}" references itself (via ${[...visitedCombos].join(" > ")}). Rename the member or combo.`);
      }
      visitedCombos.add(comboKey);
      const childComboName = [...visitedCombos].join(" > ");
      const chatSettings = await getCachedSettings();
      // Check for combo-specific strategy first, fallback to global
      const comboStrategies = chatSettings.comboStrategies || {};
      const comboSpecificStrategy = comboStrategies[modelStr]?.fallbackStrategy;
      const comboStrategy = comboSpecificStrategy || chatSettings.comboStrategy || "fallback";
      const requiredCapabilities = detectRequiredCapabilities(body);
      const adapterCombos = await getAdapterCombosData(chatSettings);
      const augmentedModels = await augmentModelsWithCapacityAdapter(comboModels, requiredCapabilities, chatSettings, adapterCombos);
      // Same pre-filter as top-level, but against the full ancestor chain.
      // Resolution-aware: only members that actually resolve back into the chain
      // are dropped; provider-qualified same-name members are kept.
      const { safe: safeModels, self: selfMembers } = await partitionComboMembers(
        augmentedModels, visitedCombos, (m) => getModelInfo(m)
      );
      if (selfMembers.length > 0) {
        log.warn("CHAT", `Combo "${modelStr}" drops cyclic member(s): ${selfMembers.join(", ")} (chain: ${[...visitedCombos].join(" > ")})`);
      }
      if (safeModels.length === 0) {
        saveRequestError({
          provider: "combo",
          model: modelInfo.model || modelStr,
          status: 503,
          apiKey,
          endpoint: clientRawRequest?.endpoint,
        });
        return errorResponse(503, `Combo cycle detected: "${modelStr}" has no usable models (all ${augmentedModels.length} member(s) revisit [${[...visitedCombos].join(" > ")}]). Rename the member or combo.`);
      }
      const adapterAdded = safeModels.filter((m) => !comboModels.includes(m));

      if (comboStrategy === "fusion") {
        log.info("CHAT", `Combo "${modelStr}" with ${comboModels.length} models (strategy: fusion)`);
        const reserveCall = await resolveFusionReserveCall({ apiKey, body });
        return handleFusionChat({
          body,
          models: comboModels,
          handleSingleModel: (b, m, isPanel) => {
            let cleanRawReq = clientRawRequest;
            if (isPanel && clientRawRequest) {
              const { tools, tool_choice, ...cleanBody } = clientRawRequest.body || {};
              cleanRawReq = { ...clientRawRequest, body: cleanBody };
            }
            return handleSingleModelChat(b, m, cleanRawReq, request, apiKey, childComboName, clientIp);
          },
          log,
          comboName: modelStr,
          judgeModel: comboStrategies[modelStr]?.judgeModel,
          tuning: comboStrategies[modelStr]?.fusionTuning,
          reserveCall,
        });
      }

      const comboStickyLimit = chatSettings.comboStickyRoundRobinLimit;
      const comboFallbackDelayMs = chatSettings.comboFallbackDelayMs ?? 500;
      const droppedSuffix = selfMembers.length > 0 ? `, dropped ${selfMembers.length} cyclic` : "";
      log.info("CHAT", `Combo "${modelStr}" with ${safeModels.length} of ${augmentedModels.length} models${droppedSuffix} (strategy: ${comboStrategy}, sticky: ${comboStickyLimit})`);
      return handleComboChat({
        body,
        models: safeModels,
        handleSingleModel: withCapacityAdapterStripping(
          (b, m) => handleSingleModelChat(b, m, clientRawRequest, request, apiKey, childComboName, clientIp),
          adapterAdded
        ),
        log,
        comboName: modelStr,
        comboStrategy,
        comboStickyLimit,
        comboFallbackDelayMs
      });
    }
    log.warn("CHAT", "Invalid model format", { model: modelStr });
    saveRequestError({
      provider: modelInfo.provider || "unknown",
      model: modelInfo.model || modelStr,
      status: HTTP_STATUS.BAD_REQUEST,
      apiKey,
      endpoint: clientRawRequest?.endpoint,
    });
    return errorResponse(HTTP_STATUS.BAD_REQUEST, "Invalid model format");
  }

  const { provider, model } = modelInfo;

  // Retired free-lane models: fail fast with the migration target instead of paying a
  // round-trip that can only answer 400/410 (verified live 2026-10-25).
  const retirement = getOpencodeRetirement(provider, model);
  if (retirement) {
    log.warn("CHAT", `[${provider}/${model}] ${retirement.message}`);
    saveRequestError({ provider, model, status: HTTP_STATUS.GONE, apiKey, endpoint: clientRawRequest?.endpoint });
    return errorResponse(HTTP_STATUS.GONE, `[${provider}/${model}] ${retirement.message}`);
  }

  // Own response cache (W14): exact-match, non-streaming only, opt-in via
  // settings.responseCacheEnabled. Identity is bound into the key; failures
  // never populate; hits still record zero-token usage rows.
  let cacheKey = null;
  let cacheTtlMs = 0;
  try {
    const cacheSettings = await getCachedSettings();
    if (cacheSettings?.responseCacheEnabled === true && body?.stream !== true) {
      const cacheable = isCacheableRequest({ body });
      if (cacheable.ok) {
        cacheTtlMs = Number(cacheSettings.responseCacheTtlMs) > 0
          ? Math.floor(Number(cacheSettings.responseCacheTtlMs))
          : DEFAULT_RESPONSE_CACHE_TTL_MS;
        cacheKey = await buildCacheKey({ provider, model, body, apiKeyId: apiKey || null });
        const hit = await getResponseCacheEntry(cacheKey);
        if (isCacheEntryLive(hit)) {
          try {
            const { saveRequestUsage } = await import("@/lib/usageDb.js");
            await saveRequestUsage({
              provider, model,
              tokens: { prompt_tokens: 0, completion_tokens: 0 },
              timestamp: new Date().toISOString(),
              apiKey: apiKey || undefined,
              endpoint: clientRawRequest?.endpoint || null,
            }).catch(() => {});
          } catch {}
          return new Response(hit.bodyText, {
            status: hit.status || 200,
            headers: { "Content-Type": hit.contentType || "application/json" },
          });
        }
      }
    }
  } catch {
    cacheKey = null;
  }

  // Routing shown in the unified "▶" line (client model → provider/model)

  // Extract userAgent from request
  const userAgent = request?.headers?.get("user-agent") || "";

  // Try with available accounts (fallback on errors)
  const excludeConnectionIds = new Set();
  let lastError = null;
  let lastStatus = null;
  // Upstream rate-limit hints from the last failed attempt, replayed on the final
  // gateway error so clients can honour the provider's retry-after.
  let lastHeaders = null;
  const rotationStartedAt = Date.now();
  let rotationAttempts = 0;

  while (true) {
    const rotationElapsedMs = Date.now() - rotationStartedAt;
    if (rotationElapsedMs >= ACCOUNT_ROTATION_DEADLINE_MS) {
      // Hand a real error back to the caller (combo layer) instead of letting the edge
      // proxy time the connection out with no response at all.
      const status = lastStatus || HTTP_STATUS.SERVICE_UNAVAILABLE;
      log.warn("CHAT", `[${provider}/${model}] account rotation budget exhausted`, {
        attempts: rotationAttempts,
        elapsedMs: rotationElapsedMs,
        deadlineMs: ACCOUNT_ROTATION_DEADLINE_MS,
      });
      saveRequestError({ provider, model, status, apiKey, endpoint: clientRawRequest?.endpoint });
      return errorResponse(status, lastError || "All accounts unavailable", lastHeaders);
    }
    rotationAttempts++;

    const credentials = await getProviderCredentials(provider, excludeConnectionIds, model);

    // All accounts unavailable
    if (!credentials || credentials.allRateLimited) {
      if (credentials?.allRateLimited) {
        const errorMsg = lastError || credentials.lastError || "Unavailable";
        // Preserve the last definitive upstream gateway status (502/503/504): a pool
        // exhausted on gateway timeouts is still reporting gateway timeouts, so
        // collapsing it to a generic 503 misreports the failure (live 2026-11-05:
        // a 504 pool answered 503). 429 rate-limit pools keep the classic 503 +
        // reset-after behavior, as do no-status and non-gateway failures.
        // lastStatus is this request's last attempt; lastErrorCode is the status
        // persisted on the earliest-cooling account (zero-attempt pool exhaustion).
        const poolErrorCode = Number(credentials.lastErrorCode) || 0;
        const status = [502, 503, 504].includes(lastStatus) ? lastStatus
          : [502, 503, 504].includes(poolErrorCode) ? poolErrorCode
          : HTTP_STATUS.SERVICE_UNAVAILABLE;
        log.warn("CHAT", `[${provider}/${model}] ${errorMsg} (${credentials.retryAfterHuman})`, { status });
        saveRequestError({ provider, model, status, apiKey, endpoint: clientRawRequest?.endpoint });
        return unavailableResponse(status, `[${provider}/${model}] ${errorMsg}`, credentials.retryAfter, credentials.retryAfterHuman, lastHeaders);
      }
      if (excludeConnectionIds.size === 0) {
        log.warn("AUTH", `No active credentials for provider: ${provider}`);
        saveRequestError({ provider, model, status: HTTP_STATUS.NOT_FOUND, apiKey, endpoint: clientRawRequest?.endpoint });
        return errorResponse(HTTP_STATUS.NOT_FOUND, `No active credentials for provider: ${provider}`);
      }
      log.warn("CHAT", "No more accounts available", { provider });
      saveRequestError({ provider, model, status: lastStatus || HTTP_STATUS.SERVICE_UNAVAILABLE, apiKey, endpoint: clientRawRequest?.endpoint });
      return errorResponse(lastStatus || HTTP_STATUS.SERVICE_UNAVAILABLE, lastError || "All accounts unavailable", lastHeaders);
    }

    // Account selection shown in the unified "▶" line (acc:...)
    const refreshedCredentials = await checkAndRefreshToken(provider, credentials);

    // Ensure real project ID is available for providers that need it (P0 fix: cold miss)
    if ((provider === "antigravity" || provider === "gemini-cli") && !refreshedCredentials.projectId) {
      const pid = await getProjectIdForConnection(credentials.connectionId, refreshedCredentials.accessToken, provider);
      if (pid) {
        refreshedCredentials.projectId = pid;
        // Persist to DB in background so subsequent requests have it immediately
        updateProviderCredentials(credentials.connectionId, { projectId: pid }).catch(() => { });
      }
    }

    // Use shared chatCore
    const chatSettings = await getCachedSettings();
    const providerThinking = (chatSettings.providerThinking || {})[provider] || null;
    // Cap this attempt by whatever remains of the rotation budget. The timer is
    // cleared as soon as handleChatCore returns: for a streaming response that is
    // when headers/stream are committed, and a committed stream must not be
    // aborted mid-turn at the rotation deadline.
    const remainingBudgetMs = Math.max(1, ACCOUNT_ROTATION_DEADLINE_MS - (Date.now() - rotationStartedAt));
    const attemptController = new AbortController();
    const attemptTimer = setTimeout(() => attemptController.abort(), remainingBudgetMs);
    let result;
    try {
      result = await handleChatCore({
        body: { ...body, model: `${provider}/${model}` },
        modelInfo: { provider, model },
        credentials: refreshedCredentials,
        comboName,
        log,
        clientRawRequest,
        clientIp,
        connectionId: credentials.connectionId,
        userAgent,
        deadlineSignal: attemptController.signal,
        apiKey,
        ccFilterNaming: !!chatSettings.ccFilterNaming,
        rtkEnabled: !!chatSettings.rtkEnabled,
        headroomEnabled: !!chatSettings.headroomEnabled,
        headroomUrl: chatSettings.headroomUrl || DEFAULT_HEADROOM_URL,
        headroomCompressUserMessages: !!chatSettings.headroomCompressUserMessages,
        headroomTimeoutMs: chatSettings.headroomTimeoutMs,
        cavemanEnabled: !!chatSettings.cavemanEnabled,
        cavemanLevel: chatSettings.cavemanLevel || "full",
        cavemanWenyanOptIn: !!chatSettings.cavemanWenyanOptIn,
        ponytailEnabled: !!chatSettings.ponytailEnabled,
        ponytailLevel: chatSettings.ponytailLevel || "full",
        pxpipeEnabled: !!chatSettings.pxpipeEnabled,
        pxpipeMinChars: chatSettings.pxpipeMinChars,
        pxpipeTimeoutMs: chatSettings.pxpipeTimeoutMs,
        // Lazily warms the in-process module on first use; null when not installed (fail-open)
        pxpipeTransform: chatSettings.pxpipeEnabled ? await getPxpipeTransform() : null,
        onPxpipeEvent: appendPxpipeEvent,
        providerThinking,
        // Per-provider user overrides (custom headers / connect timeout) from settings
        providerOverrides: (chatSettings.providerOverrides || {})[provider] || null,
        // Detect source format by endpoint + body
        sourceFormatOverride: request?.url ? detectFormatByEndpoint(new URL(request.url).pathname, body) : null,
        onCredentialsRefreshed: async (newCreds) => {
          await updateProviderCredentials(credentials.connectionId, {
            ...newCreds,
            existingProviderSpecificData: credentials.providerSpecificData,
            testStatus: "active"
          });
        },
        onRequestSuccess: async () => {
          await clearAccountError(credentials.connectionId, credentials, model);
          // "Consecutive" strikes: a success clears the breaker for this pair.
          clearAntigravityStrikes(credentials.connectionId, model);
          circuitBreaker.recordSuccess(`${provider}/${model}`);
        }
      });
    } finally {
      clearTimeout(attemptTimer);
    }

    if (result.success) {
      // Populate the own-cache on success (non-streaming JSON only, bounded size).
      if (cacheKey && cacheTtlMs > 0) {
        try {
          const contentType = result.response?.headers?.get?.("content-type") || "";
          if (result.response && result.response.ok && contentType.includes("application/json")) {
            const text = await result.response.clone().text();
            if (text && text.length <= 512 * 1024) {
              await setResponseCacheEntry(cacheKey, {
                expiresAt: Date.now() + cacheTtlMs,
                status: result.response.status || 200,
                bodyText: text,
                contentType: "application/json",
              });
            }
          }
        } catch {}
      }
      return result.response;
    }

    // Upstream pre-header socket reset in a combo: sibling accounts on the
    // same model cannot fix an endpoint that is dead at socket level —
    // rotating through all of them only burns client budget and latency.
    // Cool the failing connection down once (so a repeated client request
    // does not immediately pick it again), record the breaker failure once,
    // and hand the 502 to the combo layer so it advances to the next member
    // immediately. Standalone single-model requests keep the rotation below;
    // abort/DNS/non-reset failures never carry this marker, so they are
    // unaffected.
    if (result.failureType === "upstream_network_reset" && comboName) {
      await markAccountUnavailable(credentials.connectionId, result.status, result.error, provider, model, result.resetsAtMs);
      circuitBreaker.recordFailure(`${provider}/${model}`, result.error);
      const maskedConnectionId = String(credentials.connectionId || "").slice(0, 8);
      log.warn(
        "COMBO_RESET_HANDOFF",
        `⇄ ACCT:${maskedConnectionId} upstream reset (${result.networkResetCode}) on ${provider}/${model} → combo "${comboName}" hands off to next member`,
        { combo: comboName, model: `${provider}/${model}`, code: result.networkResetCode, connectionId: maskedConnectionId, action: "next-member" }
      );
      saveRequestError({
        provider, model, status: result.status,
        apiKey,
        connectionId: credentials.connectionId,
        endpoint: clientRawRequest?.endpoint,
      });
      return result.response;
    }

    // Antigravity 409/429: refresh live quota to get exact resetAt before locking
    let quotaResetMs = null;
    let resetsAtMs = result.resetsAtMs;
    if (provider === "antigravity" && (result.status === 409 || result.status === 429)) {
      quotaResetMs = await handleAntigravityQuotaError(
        credentials.connectionId, result.status, model,
        refreshedCredentials.accessToken, credentials.providerSpecificData
      );
      if (quotaResetMs) resetsAtMs = quotaResetMs;
    }

    // Exhausted Antigravity model is blocked only in RAM cache until upstream resetAt.
    // Do not persist a modelLock_* for this path.
    // Refusals belong to the request, not the account. Ignore reset hints too:
    // they must not persist cooldowns, rotate credentials or count as breaker failures.
    const requestScopedRefusal = result.status === 410 || isContentPolicyRefusal(result.error) ||
      (result.status === 403 && isClientFault(result.status, result.error));
    const shouldFallback = requestScopedRefusal ? false : provider === "antigravity" && quotaResetMs
      ? true
      : (await markAccountUnavailable(credentials.connectionId, result.status, result.error, provider, model, resetsAtMs)).shouldFallback;

    if (shouldFallback) {
      log.warn("FALLBACK", `⇄ ACC:${credentials.connectionName} UNAVAILABLE (${result.status}) → NEXT ACCOUNT`);
      circuitBreaker.recordFailure(`${provider}/${model}`, result.error);
      excludeConnectionIds.add(credentials.connectionId);
      lastError = result.error;
      lastStatus = result.status;
      lastHeaders = upstreamResponseHeaders(result.response?.headers);
      continue;
    }

    saveRequestError({
      provider, model, status: result.status,
      apiKey,
      connectionId: credentials.connectionId,
      endpoint: clientRawRequest?.endpoint,
    });
    return result.response;
  }
}
