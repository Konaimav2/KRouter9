import { translateResponse, initState } from "../translator/index.js";
import { FORMATS } from "../translator/formats.js";
import { toResponsesUsage } from "../translator/concerns/usage.js";
import { PROVIDERS } from "../config/providers.js";
import { liftReasoningAliases } from "../translator/concerns/reasoning.js";
import { trackPendingRequest, appendRequestLog } from "@/lib/usageDb.js";
import { extractUsage, mergeUsage, hasValidUsage, estimateUsage, logUsage, addBufferToUsage, filterUsageForFormat, COLORS } from "./usageTracking.js";
import { parseSSELine, hasValuableContent, fixInvalidId, formatSSE, ensureStreamToolCallIds, getSseEventBoundaryPrefix } from "./streamHelpers.js";
import { restoreToolNames } from "./opencodeFingerprint.js";
import { getOpenAIResponsesEventName, isOpenAIResponsesTerminalEvent, isOpenAIResponsesFailureEvent, extractOpenAIResponsesFailure, formatIncompleteOpenAIResponsesStreamFailure } from "./responsesStreamHelpers.js";
import { dbg, isDebugEnabled } from "./debugLog.js";

import { SSE_DONE, SSE_HEADERS, SSE_HEADERS_NO_BUFFER } from "./sseConstants.js";

export { COLORS, formatSSE };
export { SSE_DONE, SSE_HEADERS, SSE_HEADERS_NO_BUFFER };

// sharedEncoder is stateless — safe to share across streams
const sharedEncoder = new TextEncoder();

/**
 * Stream modes
 */
const STREAM_MODE = {
  TRANSLATE: "translate",    // Full translation between formats
  PASSTHROUGH: "passthrough" // No translation, normalize output, extract usage
};

/**
 * Create unified SSE transform stream
 * @param {object} options
 * @param {string} options.mode - Stream mode: translate, passthrough
 * @param {string} options.targetFormat - Provider format (for translate mode)
 * @param {string} options.sourceFormat - Client format (for translate mode)
 * @param {string} options.provider - Provider name
 * @param {object} options.reqLogger - Request logger instance
 * @param {string} options.model - Model name
 * @param {string} options.connectionId - Connection ID for usage tracking
 * @param {object} options.body - Request body (for input token estimation)
 * @param {function} options.onStreamComplete - Callback when stream completes (content, usage)
 * @param {string} options.apiKey - API key for usage tracking
 */
export function needsDoneSentinelForClient(clientFormat) {
  return clientFormat === FORMATS.OPENAI || clientFormat === FORMATS.OPENAI_RESPONSES;
}

export function createSSEStream(options = {}) {
  const {
    mode = STREAM_MODE.TRANSLATE,
    targetFormat,
    sourceFormat,
    provider = null,
    reqLogger = null,
    toolNameMap = null,
    customToolNames = null,
    model = null,
    connectionId = null,
    body = null,
    onStreamComplete = null,
    apiKey = null,
    credentials = null,
    // Called when flush() detects upstream_eof_without_terminal: fn(controller) → Uint8Array|null.
    // The returned bytes (client-format error terminal) are enqueued before [DONE].
    // Must NOT be called on normal completions.
    onPrematureEof = null
  } = options;

  // Wave 0 stall instrumentation: throttled tool-use/thinking boundary log.
  // Production-visible via log.line (INFO); throttled to first 3 + every 50th
  // to avoid log spam on long streams. Fail-open: never throws.
  const streamLog = options.log || null;
  const streamReqTag = options.reqTag || "";
  const streamT0 = Date.now();
  let toolChunkCount = 0;
  let thinkChunkCount = 0;
  const noteBoundary = (kind) => {
    try {
      const n = kind === "tool" ? ++toolChunkCount : ++thinkChunkCount;
      if (n <= 3 || n % 50 === 0) {
        const emit = streamLog?.line;
        const msg = `SSE ${kind} #${n} · ${provider}/${model} · ${Date.now() - streamT0}ms`;
        if (emit) emit(streamReqTag, "🔧", msg);
      }
    } catch { /* logging must never break streams */ }
  };

  let buffer = "";
  let usage = null;

  // Per-stream decoder with stream:true to correctly handle multi-byte chars split across chunks
  // Tool-call ids already sent to the client, keyed by index (#4992).
  const seenToolCallIds = new Map();

  const decoder = new TextDecoder("utf-8", { fatal: false });

  const state = mode === STREAM_MODE.TRANSLATE
    ? { ...initState(sourceFormat), provider, toolNameMap, customToolNames: new Set(customToolNames || []), model, sessionId: credentials?._clientSessionId || null,
        // Which upstream format this stream came from, so a translator reached as the
        // second hop of a pivot (where the terminal null chunk is dropped) can tell
        // whether flush() will ever run. Absent/undefined means unknown: do not defer.
        targetFormat }
    : null;

  let totalContentLength = 0;
  // P3: bound in-memory accumulation of the full completion. Long/streaming
  // responses no longer hold the entire output; past the cap we stop appending.
  // One shared budget covers content+thinking so the aggregate is bounded.
  const accumulateCap = Number(process.env.STREAM_ACCUMULATE_CAP_BYTES) > 0
    ? Number(process.env.STREAM_ACCUMULATE_CAP_BYTES)
    : 65536;
  let accumulatedBytes = 0;
  let contentTruncated = false;
  const utf8Len = typeof Buffer !== "undefined"
    ? (s) => Buffer.byteLength(s, "utf8")
    : (s) => new TextEncoder().encode(s).length;
  // Returns the (possibly truncated) accumulated string. Mutates the shared
  // byte budget + truncation flag so content and thinking share one limit.
  const capAppend = (current, addition) => {
    if (accumulatedBytes >= accumulateCap) { contentTruncated = true; return current; }
    const room = accumulateCap - accumulatedBytes;
    let take = addition;
    if (utf8Len(addition) > room) {
      // Slice conservatively by code units until it fits the byte budget.
      let lo = 0, hi = addition.length;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (utf8Len(addition.slice(0, mid)) <= room) lo = mid; else hi = mid - 1;
      }
      take = addition.slice(0, lo);
      contentTruncated = true;
    }
    accumulatedBytes += utf8Len(take);
    return current + take;
  };
  let accumulatedContent = "";
  let accumulatedThinking = "";
  let ttftAt = null;
  let sseLineCount = 0;
  let sseEmittedCount = 0;
  const eventTypeCounts = {};
  // Tail of the last non-empty upstream text chunk, for premature-termination
  // records (bounded: never more than 200 chars).
  let lastChunkTail = "";

  // Last bytes written to the client (capped at 4) so synthesized terminals
  // always start a fresh SSE event instead of gluing onto an unfinished one.
  let outputTail = [];
  const rememberOutput = (bytes) => {
    if (!bytes || !bytes.length) return;
    const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    for (let i = Math.max(0, view.length - 4); i < view.length; i++) outputTail.push(view[i]);
    if (outputTail.length > 4) outputTail = outputTail.slice(-4);
  };
  const enqueueOutput = (controller, bytes) => {
    if (!bytes || !bytes.length) return;
    controller.enqueue(bytes);
    rememberOutput(bytes);
  };
  const enqueueTerminal = (controller, bytes) => {
    if (!bytes || !bytes.length) return;
    const prefix = getSseEventBoundaryPrefix(outputTail);
    if (prefix) enqueueOutput(controller, prefix);
    enqueueOutput(controller, bytes);
  };

  // Track Responses API event framing for same-format passthrough (codex)
  let currentOpenAIResponsesEvent = null;
  let openAIResponsesTerminalSeen = false;
  let openAIResponsesDoneSent = false;
  let streamDoneSent = false;  // track duplicate [DONE] across transform + flush
  // Passthrough mode: true once the raw upstream stream shows a terminal
  // ([DONE] / non-null finish_reason / Ollama done / Responses terminal event
  // / Claude message_stop). Content without this = premature EOF.
  let passthroughTerminalSeen = false;
  let passthroughChunkCount = 0;
  // Raw upstream chars seen in passthrough mode (content-agnostic: OpenAI
  // content, Claude text deltas, Ollama NDJSON, keepalives all count).
  let passthroughContentChars = 0;
  // OpenAI chat completions and the Responses API both require the SSE sentinel; Claude,
  // Gemini and Ollama streams do not (Gemini even rejects it). The sentinel is what the
  // CLIENT receives, so it follows the client (source) format, not the provider's.
  const clientFormat = sourceFormat || targetFormat;
  const needsDoneSentinel = needsDoneSentinelForClient(clientFormat);
  // Track whether a proper finish_reason / stop token arrived from the provider.
  // Used to detect upstream_eof_without_terminal: content bytes received but no
  // finish chunk and no [DONE] — the three DeepSeek log traces are exactly this.
  let providerTerminalSeen = false;
  let finalized = false;
  // Client-visible failure seen inside the stream (a Responses `error` /
  // `response.failed` event, or a translator that set state.error). The stream
  // still terminates normally, so without this the requestDetails row is written
  // as "success" for a turn the client saw fail - see issue #4104.
  let streamFailure = null;

  // Lane quirk: upstream streams thinking under the OpenRouter aliases
  // (`reasoning` / `reasoning_details[]`) instead of reasoning_content — OpenCode
  // Free's MiMo route does. Lift it on every passthrough delta so OpenAI-shaped
  // clients, the thinking accumulation below and usage accounting see the text.
  const liftAliases = mode === STREAM_MODE.PASSTHROUGH && !!PROVIDERS[provider]?.quirks?.reasoningAliasFields;

  // Responses API clients (Codex, sub2api /v1/responses): usage lives on
  // response.completed → response.usage. Same buffer/estimate policy as chat usage.
  const isRealUsage = (u) => hasValidUsage(u) && u?.estimated !== true;

  const applyResponsesCompletedUsage = (item) => {
    const completedResponse = item?.event === "response.completed" ? item.data?.response : null;
    if (!completedResponse || typeof completedResponse !== "object") return;
    if (isRealUsage(state.usage)) {
      completedResponse.usage = toResponsesUsage(addBufferToUsage(state.usage)) ?? completedResponse.usage;
    } else if (!completedResponse.usage && totalContentLength > 0) {
      const estimated = estimateUsage(body, totalContentLength, FORMATS.OPENAI);
      completedResponse.usage = toResponsesUsage(estimated);
      state.usage = estimated;
    }
  };

  // Usage/logging tail, callable from transform() as well as flush(): a client that
  // closes right after the terminal event cancels the reader, and flush() never runs.
  const finalizeStream = () => {
    if (finalized) return;
    finalized = true;

    const isPassthrough = mode === STREAM_MODE.PASSTHROUGH;
    let finalUsage = isPassthrough ? usage : state?.usage;

    if (!hasValidUsage(finalUsage) && totalContentLength > 0) {
      finalUsage = estimateUsage(body, totalContentLength, isPassthrough ? FORMATS.OPENAI : sourceFormat);
      if (isPassthrough) usage = finalUsage; else state.usage = finalUsage;
    }

    if (hasValidUsage(finalUsage)) {
      logUsage(isPassthrough ? provider : (state?.provider || targetFormat), finalUsage, model, connectionId, apiKey);
    } else {
      appendRequestLog({ model, provider, connectionId, tokens: null, status: "200 OK" }).catch(() => { });
    }

    if (onStreamComplete) {
      onStreamComplete({
        content: accumulatedContent,
        thinking: accumulatedThinking,
        truncated: contentTruncated,
        contentBytes: totalContentLength
      }, finalUsage, ttftAt, streamFailure ? { error: streamFailure } : null);
    }
  };

  return new TransformStream({
    transform(chunk, controller) {
      if (!ttftAt) ttftAt = Date.now();
      const text = decoder.decode(chunk, { stream: true });
      if (text.trim()) lastChunkTail = text.length > 200 ? text.slice(-200) : text;
      buffer += text;
      reqLogger?.appendProviderChunk?.(text);

      const lines = buffer.split("\n");
      buffer = lines.pop() || "";

      for (const line of lines) {
        const trimmed = line.trim();
        if (isDebugEnabled && trimmed) {
          sseLineCount++;
          if (trimmed.startsWith("event:")) {
            const evt = trimmed.slice(6).trim();
            eventTypeCounts[evt] = (eventTypeCounts[evt] || 0) + 1;
          }
        }

        // Capture Responses API event name to preserve framing in same-format passthrough
        if (mode === STREAM_MODE.TRANSLATE && targetFormat === FORMATS.OPENAI_RESPONSES && trimmed.startsWith("event:")) {
          currentOpenAIResponsesEvent = trimmed.slice(6).trim();
        }

        // Passthrough mode: normalize and forward
        if (mode === STREAM_MODE.PASSTHROUGH) {
          passthroughContentChars += text.length;
          let output;
          let injectedUsage = false;
          let responsesTerminal = false;
          // Terminal detection runs regardless of the usage injection below: a
          // [DONE] sentinel or Claude message_stop event line is the upstream
          // terminal for premature-EOF detection. When the client actually
          // receives the forwarded [DONE] sentinel, mark it sent so flush()
          // does not synthesize a second one (exactly one [DONE] per stream).
          if (trimmed.startsWith("data:") && trimmed.slice(5).trim() === "[DONE]") {
            passthroughTerminalSeen = true;
            streamDoneSent = true;
          } else if (trimmed.startsWith("event:") && trimmed.slice(6).trim() === "message_stop") {
            passthroughTerminalSeen = true;
          }

          if (trimmed.startsWith("data:") && trimmed.slice(5).trim() !== "[DONE]") {
            try {
              let parsed = JSON.parse(trimmed.slice(5).trim());

              // Passthrough terminal tracking: a non-null finish_reason, an
              // Ollama final chunk, a Responses terminal event, or a Claude
              // message_stop item means the upstream reached its terminal.
              if (parsed.choices?.[0]?.finish_reason || parsed.done === true
                || parsed.type === "message_stop"
                || isOpenAIResponsesTerminalEvent(currentOpenAIResponsesEvent, parsed)) {
                passthroughTerminalSeen = true;
              }

              const idFixed = fixInvalidId(parsed);

              // A fragment that opens a new tool-call index without an id breaks
              // strict OpenAI-compatible clients; mint/reuse one (#4992).
              const toolCallIdFixed = ensureStreamToolCallIds(parsed, seenToolCallIds);

              // The fingerprint pass renames a colliding caller tool (read -> read_client).
              // On this path nothing restored it, so the client received a tool it never
              // declared (#4986).
              let toolNameRestored = false;
              if (toolNameMap?.size) {
                const restored = restoreToolNames(parsed, toolNameMap);
                if (restored !== parsed) {
                  parsed = restored;
                  toolNameRestored = true;
                }
              }

              // Ensure OpenAI-required fields are present on streaming chunks (Letta compat)
              let fieldsInjected = false;
              if (parsed.choices !== undefined) {
                if (!parsed.object) { parsed.object = "chat.completion.chunk"; fieldsInjected = true; }
                if (!parsed.created) { parsed.created = Math.floor(Date.now() / 1000); fieldsInjected = true; }
              }

              // Strip Azure-specific non-standard fields from streaming chunks
              if (parsed.prompt_filter_results !== undefined) {
                delete parsed.prompt_filter_results;
                fieldsInjected = true;
              }
              if (parsed?.choices) {
                for (const choice of parsed.choices) {
                  if (choice.content_filter_results !== undefined) {
                    delete choice.content_filter_results;
                    fieldsInjected = true;
                  }
                }
              }

              // Alias lanes: expose thinking as reasoning_content (additive) before
              // the valuable-content check, so reasoning-only chunks survive.
              if (liftAliases && parsed?.choices) {
                for (const choice of parsed.choices) {
                  if (choice?.delta) {
                    const lifted = liftReasoningAliases(choice.delta);
                    if (lifted !== choice.delta) {
                      choice.delta = lifted;
                      fieldsInjected = true;
                    }
                  }
                }
              }

              // Strip empty tool_calls arrays that break AI SDK reasoning tracking.
              // Some providers (e.g. CodeBuddy CN) include `"tool_calls": []` in
              // every streaming delta. @ai-sdk/openai-compatible checks
              // `delta.tool_calls != null` — an empty array passes this check,
              // causing premature `reasoning-end` on every chunk.
              if (parsed?.choices) {
                for (const choice of parsed.choices) {
                  if (choice.delta?.tool_calls && Array.isArray(choice.delta.tool_calls) && choice.delta.tool_calls.length === 0) {
                    delete choice.delta.tool_calls;
                    fieldsInjected = true;
                  }
                }
              }

              if (!hasValuableContent(parsed, FORMATS.OPENAI)) {
                continue;
              }

              const delta = parsed.choices?.[0]?.delta;
              const content = delta?.content;
              const reasoning = delta?.reasoning_content;
              if (delta?.tool_calls && Array.isArray(delta.tool_calls) && delta.tool_calls.length > 0) noteBoundary("tool");
              if (content && typeof content === "string") {
                totalContentLength += content.length;
                accumulatedContent = capAppend(accumulatedContent, content);
              }
              if (reasoning && typeof reasoning === "string") {
                totalContentLength += reasoning.length;
                accumulatedThinking = capAppend(accumulatedThinking, reasoning);
                noteBoundary("think");
              }

              const extracted = extractUsage(parsed);
              if (extracted) {
                usage = mergeUsage(usage, extracted);
              }

              responsesTerminal = isOpenAIResponsesTerminalEvent(currentOpenAIResponsesEvent, parsed);

              const isFinishChunk = parsed.choices?.[0]?.finish_reason
                || parsed.choices?.[0]?.delta?.finish_reason;
              if (isFinishChunk && isRealUsage(usage)) {
                const buffered = addBufferToUsage(usage);
                parsed.usage = filterUsageForFormat(buffered, FORMATS.OPENAI);
                output = `data: ${JSON.stringify(parsed)}\n`;
                injectedUsage = true;
              } else if (isFinishChunk && !hasValidUsage(parsed.usage)) {
                const estimated = estimateUsage(body, totalContentLength, FORMATS.OPENAI);
                parsed.usage = filterUsageForFormat(estimated, FORMATS.OPENAI);
                output = `data: ${JSON.stringify(parsed)}\n`;
                usage = estimated;
                injectedUsage = true;
              } else if (isFinishChunk && usage) {
                const buffered = usage?.estimated === true ? usage : addBufferToUsage(usage);
                parsed.usage = filterUsageForFormat(buffered, FORMATS.OPENAI);
                output = `data: ${JSON.stringify(parsed)}\n`;
                injectedUsage = true;
              } else if (idFixed || fieldsInjected || toolCallIdFixed || toolNameRestored) {
                output = `data: ${JSON.stringify(parsed)}\n`;
                injectedUsage = true;
              }
            } catch {
              // Skip non-JSON data lines silently — don't forward garbage to clients.
              // Upstream providers sometimes return plain-text errors (HTML, rate-limit
              // messages) in the SSE stream that would break downstream JSON decoders.
              continue;
            }
          }

          if (!injectedUsage) {
            if (line.startsWith("data:") && !line.startsWith("data: ")) {
              output = "data: " + line.slice(5) + "\n";
            } else {
              output = line + "\n";
            }
          }

          reqLogger?.appendConvertedChunk?.(output);
          enqueueOutput(controller, sharedEncoder.encode(output));
          passthroughChunkCount++;
          // Responses clients (codex CLI) close on response.completed instead of [DONE]
          if (responsesTerminal) finalizeStream();
          continue;
        }

        // Translate mode
        if (!trimmed) continue;

        const parsed = parseSSELine(trimmed, targetFormat);
        if (!parsed) continue;

        // Responses API same-format passthrough: preserve event framing + track terminal state
        const isOpenAIResponsesStream = targetFormat === FORMATS.OPENAI_RESPONSES;
        const keepsOpenAIResponsesFormat = isOpenAIResponsesStream && sourceFormat === FORMATS.OPENAI_RESPONSES;
        const openAIResponsesEventName = isOpenAIResponsesStream
          ? getOpenAIResponsesEventName(currentOpenAIResponsesEvent, parsed)
          : null;

        if (isOpenAIResponsesStream && isOpenAIResponsesTerminalEvent(openAIResponsesEventName, parsed)) {
          openAIResponsesTerminalSeen = true;
        }

        // For Ollama: done=true is the final chunk with finish_reason/usage, must translate
        // For other formats: done=true is the [DONE] sentinel, skip
        if (parsed && parsed.done && targetFormat !== FORMATS.OLLAMA) {
          // Synthesize response.failed if the Responses stream never sent a terminal event
          if (keepsOpenAIResponsesFormat && !openAIResponsesTerminalSeen) {
            const failedOutput = formatIncompleteOpenAIResponsesStreamFailure();
            reqLogger?.appendConvertedChunk?.(failedOutput);
            enqueueTerminal(controller, sharedEncoder.encode(failedOutput));
            openAIResponsesTerminalSeen = true;
            sseEmittedCount++;
          }

          // Direct chat→Responses: [DONE] ends the usage-wait window. Flush the deferred
          // completion BEFORE the sentinel, or clients that stop at [DONE] lose it.
          if (targetFormat === FORMATS.OPENAI && sourceFormat === FORMATS.OPENAI_RESPONSES
              && state?.completionPending && !state.completedSent) {
            const pending = translateResponse(targetFormat, sourceFormat, null, state);
            for (const item of pending || []) {
              if (item === null || item === undefined) continue;
              applyResponsesCompletedUsage(item);
              const output = formatSSE(item, sourceFormat);
              reqLogger?.appendConvertedChunk?.(output);
              enqueueOutput(controller, sharedEncoder.encode(output));
              sseEmittedCount++;
            }
          }

          if (needsDoneSentinel && !streamDoneSent) {
            const doneOutput = "data: [DONE]\n\n";
            reqLogger?.appendConvertedChunk?.(doneOutput);
            enqueueTerminal(controller, sharedEncoder.encode(doneOutput));
          }
          streamDoneSent = true;
          providerTerminalSeen = true;
          if (keepsOpenAIResponsesFormat) openAIResponsesDoneSent = true;
          continue;
        }

        // Claude format - content
        if (parsed.delta?.text) {
          totalContentLength += parsed.delta.text.length;
          accumulatedContent = capAppend(accumulatedContent, parsed.delta.text);
        }
        // Claude format - thinking
        if (parsed.delta?.thinking) {
          totalContentLength += parsed.delta.thinking.length;
          accumulatedThinking = capAppend(accumulatedThinking, parsed.delta.thinking);
          noteBoundary("think");
        }
        // OpenAI format - tool calls
        if (parsed.choices?.[0]?.delta?.tool_calls?.length > 0) noteBoundary("tool");
        
        // OpenAI format - content
        if (parsed.choices?.[0]?.delta?.content) {
          totalContentLength += parsed.choices[0].delta.content.length;
          accumulatedContent = capAppend(accumulatedContent, parsed.choices[0].delta.content);
        }
        // OpenAI format - reasoning
        if (parsed.choices?.[0]?.delta?.reasoning_content) {
          totalContentLength += parsed.choices[0].delta.reasoning_content.length;
          accumulatedThinking = capAppend(accumulatedThinking, parsed.choices[0].delta.reasoning_content);
          noteBoundary("think");
        }
        
        // Gemini format
        if (parsed.candidates?.[0]?.content?.parts) {
          for (const part of parsed.candidates[0].content.parts) {
            if (part.text && typeof part.text === "string") {
              totalContentLength += part.text.length;
              // Check if this is thinking content
              if (part.thought === true) {
                accumulatedThinking = capAppend(accumulatedThinking, part.text);
              } else {
                accumulatedContent = capAppend(accumulatedContent, part.text);
              }
            }
          }
        }

        // Extract usage
        const extracted = extractUsage(parsed);
        if (extracted) state.usage = mergeUsage(state.usage, extracted); // Keep original usage for logging

        // Responses same-format passthrough: re-emit with original event framing
        if (keepsOpenAIResponsesFormat && openAIResponsesEventName) {
          if (isOpenAIResponsesFailureEvent(openAIResponsesEventName, parsed)) {
            streamFailure = extractOpenAIResponsesFailure(parsed);
          }
          const output = formatSSE({ event: openAIResponsesEventName, data: parsed }, sourceFormat);
          reqLogger?.appendConvertedChunk?.(output);
          enqueueOutput(controller, sharedEncoder.encode(output));
          currentOpenAIResponsesEvent = null;
          sseEmittedCount++;
          // Responses clients (codex) close on response.completed instead of [DONE]
          if (openAIResponsesTerminalSeen) finalizeStream();
          continue;
        }

        currentOpenAIResponsesEvent = null;

        // Translate: targetFormat -> openai -> sourceFormat
        const translated = translateResponse(targetFormat, sourceFormat, parsed, state);

        // A Responses -> OpenAI translator records the upstream failure on
        // state.error when it turns `error` / `response.failed` into an error chunk.
        if (!streamFailure && state.error) streamFailure = state.error;

        // Log OpenAI intermediate chunks (if available)
        if (translated?._openaiIntermediate) {
          for (const item of translated._openaiIntermediate) {
            const openaiOutput = formatSSE(item, FORMATS.OPENAI);
            reqLogger?.appendOpenAIChunk?.(openaiOutput);
          }
        }

        if (translated?.length > 0) {
          for (const item of translated) {
            if (item === null || item === undefined) continue;
            // Filter empty chunks
            if (!hasValuableContent(item, sourceFormat)) {
              continue; // Skip this empty chunk
            }

            // Inject estimated usage if finish chunk has no valid usage. Real usage
            // always wins: never replace it with an estimate or double-buffer one.
            const isFinishChunk = item.type === "message_delta" || item.choices?.[0]?.finish_reason;
            if (state.finishReason && isFinishChunk && isRealUsage(state.usage)) {
              // Add buffer and filter usage for client (but keep original in state.usage for logging)
              const buffered = addBufferToUsage(state.usage);
              item.usage = filterUsageForFormat(buffered, sourceFormat);
            } else if (state.finishReason && isFinishChunk && !hasValidUsage(item.usage) && totalContentLength > 0) {
              const estimated = estimateUsage(body, totalContentLength, sourceFormat);
              item.usage = filterUsageForFormat(estimated, sourceFormat); // Filter + already has buffer
              state.usage = estimated;
            } else if (state.finishReason && isFinishChunk && state.usage) {
              const buffered = state.usage?.estimated === true ? state.usage : addBufferToUsage(state.usage);
              item.usage = filterUsageForFormat(buffered, sourceFormat);
            }

            // A finish chunk from the translator signals a proper terminal was received.
            if (isFinishChunk) providerTerminalSeen = true;

            applyResponsesCompletedUsage(item);

            const output = formatSSE(item, sourceFormat);
            reqLogger?.appendConvertedChunk?.(output);
            enqueueOutput(controller, sharedEncoder.encode(output));
            sseEmittedCount++;
          }
        }
      }
    },

    flush(controller) {
      const evtSummary = Object.entries(eventTypeCounts).map(([k, v]) => `${k}=${v}`).join(",") || "none";
      dbg("SSE", `flush | provider=${provider} | model=${model} | recvLines=${sseLineCount} | emitted=${sseEmittedCount} | events=[${evtSummary}]`);
      trackPendingRequest(model, provider, connectionId, false);
      try {
        const remaining = decoder.decode();
        if (remaining) buffer += remaining;

        if (mode === STREAM_MODE.PASSTHROUGH) {
          // An unterminated trailing "data: [DONE]" is the upstream sentinel: do not
          // forward it raw (it would glue onto the properly framed one appended below).
          const tail = buffer.trim();
          const tailIsDone = tail.startsWith("data:") && tail.slice(5).trim() === "[DONE]";
          // The tail IS the upstream terminal; record it so the premature-EOF detector
          // does not report a stream that actually completed. The framed sentinel is
          // appended below (streamDoneSent stays false).
          if (tailIsDone) passthroughTerminalSeen = true;
          if (buffer && !tailIsDone) {
            let output = buffer;
            if (buffer.startsWith("data:") && !buffer.startsWith("data: ")) {
              output = "data: " + buffer.slice(5);
            }
            // A tail carrying a terminal shape is the provider terminal: mark it and
            // frame it, otherwise the premature-EOF frame glues onto the same line
            // and the client loses both the last chunk and the error. Same helper the
            // transform path uses: it covers finish_reason, done:true, message_stop,
            // the Responses terminal events (incl. `error`) and response.status.
            const tailLines = tail.split("\n").map((l) => l.trim());
            const tailData = tailLines.find((l) => l.startsWith("data:"));
            if (tailData) {
              try {
                const tailChunk = JSON.parse(tailData.slice(5).trim());
                // Passthrough tails never carry an `event:` line (buffer is the
                // newline-split remainder), so the chunk's own type is the signal.
                if (tailChunk?.choices?.[0]?.finish_reason || tailChunk?.done === true
                  || tailChunk?.type === "message_stop"
                  || isOpenAIResponsesTerminalEvent(null, tailChunk)) {
                  passthroughTerminalSeen = true;
                }
              } catch { /* partial JSON — leave unmarked */ }
            }
            if (!output.endsWith("\n\n")) output = output.endsWith("\n") ? `${output}\n` : `${output}\n\n`;
            reqLogger?.appendConvertedChunk?.(output);
            enqueueOutput(controller, sharedEncoder.encode(output));
          }

          // Gemini-family clients (Antigravity, Vertex, Gemini) reject the
          // data: [DONE] sentinel with 400 syntax errors.
          const isGeminiFamily = provider === "antigravity" || provider === "gemini" || provider === "vertex";

          // Detect upstream_eof_without_terminal in passthrough mode: content
          // was forwarded but the raw stream never showed a terminal ([DONE],
          // non-null finish_reason, Ollama done, Responses terminal event or
          // Claude message_stop). This is the exact shape of the three
          // DeepSeek production traces — mid-reasoning chunks, clean EOF, no
          // terminal.
          if (passthroughContentChars > 0 && !passthroughTerminalSeen) {
            reqLogger?.logStreamTermination?.({
              reason: "upstream_eof_without_terminal",
              provider,
              model,
              sourceFormat,
              targetFormat,
              bytes: totalContentLength,
              chunks: passthroughChunkCount,
              durationMs: Date.now() - streamT0,
              lastChunk: lastChunkTail || null,
              error: "stream ended without terminal (passthrough)",
              stack: "",
            });
            if (!isGeminiFamily && onPrematureEof) {
              try {
                const terminalBytes = onPrematureEof();
                if (terminalBytes) {
                  reqLogger?.appendConvertedChunk?.(new TextDecoder().decode(getSseEventBoundaryPrefix(outputTail) || new Uint8Array(0)) + new TextDecoder().decode(terminalBytes));
                  enqueueTerminal(controller, terminalBytes);
                  // Builder includes the [DONE] where the format needs it.
                  streamDoneSent = true;
                }
              } catch { /* best-effort terminal */ }
            }
          }

          // IMPORTANT: In passthrough mode we still must terminate the SSE stream.
          // Some clients (e.g. OpenClaw) expect the OpenAI-style sentinel:
          //   data: [DONE]\n\n
          // Without it they can hang until timeout and trigger failover.
          if (!streamDoneSent && !isGeminiFamily) {
            const doneOutput = "data: [DONE]\n\n";
            reqLogger?.appendConvertedChunk?.(doneOutput);
            enqueueTerminal(controller, sharedEncoder.encode(doneOutput));
          }

          finalizeStream();
          return;
        }

        if (buffer.trim()) {
          // Same parse as the transform loop: without targetFormat this only
          // accepts "data: " lines, so an NDJSON provider (Ollama) lost whatever
          // arrived without its closing newline.
          const parsed = parseSSELine(buffer.trim(), targetFormat);
          // parseSSELine turns the SSE sentinel "data: [DONE]" into { done: true },
          // which must not be translated. An Ollama chunk also carries done:true,
          // but it is the real final chunk — it holds finish_reason and the token
          // counts — so it has to go through.
          const isDoneSentinel = parsed?.done && targetFormat !== FORMATS.OLLAMA;
          if (parsed && !isDoneSentinel) {
            // Same accumulation the transform loop does, so finalizeStream() can
            // log a tail chunk's tokens instead of falling back to null.
            const extracted = extractUsage(parsed);
            if (extracted) state.usage = mergeUsage(state.usage, extracted);

            const translated = translateResponse(targetFormat, sourceFormat, parsed, state);

            if (translated?._openaiIntermediate) {
              for (const item of translated._openaiIntermediate) {
                const openaiOutput = formatSSE(item, FORMATS.OPENAI);
                reqLogger?.appendOpenAIChunk?.(openaiOutput);
              }
            }

            if (translated?.length > 0) {
              for (const item of translated) {
                if (item === null || item === undefined) continue;
                const output = formatSSE(item, sourceFormat);
                reqLogger?.appendConvertedChunk?.(output);
                enqueueOutput(controller, sharedEncoder.encode(output));
              }
            }
          }
        }

        const flushed = translateResponse(targetFormat, sourceFormat, null, state);

        if (flushed?._openaiIntermediate) {
          for (const item of flushed._openaiIntermediate) {
            const openaiOutput = formatSSE(item, FORMATS.OPENAI);
            reqLogger?.appendOpenAIChunk?.(openaiOutput);
          }
        }

        if (flushed?.length > 0) {
          for (const item of flushed) {
            if (item === null || item === undefined) continue;
            // Terminal emitted from the translator's flush tail also counts as
            // a proper terminal (prevents a false premature-EOF detection).
            if (item.type === "message_delta" || item.choices?.[0]?.finish_reason) {
              providerTerminalSeen = true;
            }
            const output = formatSSE(item, sourceFormat);
            reqLogger?.appendConvertedChunk?.(output);
            enqueueOutput(controller, sharedEncoder.encode(output));
          }
        }

        // Detect upstream_eof_without_terminal: content arrived but the provider
        // never sent a finish_reason / [DONE] / terminal event. This is what all
        // three DeepSeek log traces show — mid-reasoning chunks, then clean EOF,
        // no terminal, client sees a silently truncated stream.
        // Must run BEFORE the synthesized closings below: the client-format
        // failure terminal has to precede the [DONE] sentinel.
        const keepsOpenAIResponsesFormat = targetFormat === FORMATS.OPENAI_RESPONSES && sourceFormat === FORMATS.OPENAI_RESPONSES;
        const prematureEof = totalContentLength > 0 && !providerTerminalSeen && !openAIResponsesTerminalSeen;
        if (prematureEof) {
          // Log to the durable ledger so this survives pruneLogSessions.
          reqLogger?.logStreamTermination?.({
            reason: "upstream_eof_without_terminal",
            provider,
            model,
            sourceFormat,
            targetFormat,
            bytes: totalContentLength,
            chunks: sseEmittedCount,
            durationMs: Date.now() - streamT0,
            lastChunk: lastChunkTail || null,
            error: "stream ended without finish_reason or [DONE]",
            stack: "",
          });
          let prematureTerminalEmitted = false;
          if (onPrematureEof) {
            try {
              const terminalBytes = onPrematureEof();
              if (terminalBytes) {
                const prefix = getSseEventBoundaryPrefix(outputTail);
                reqLogger?.appendConvertedChunk?.((prefix ? new TextDecoder().decode(prefix) : "") + new TextDecoder().decode(terminalBytes));
                enqueueTerminal(controller, terminalBytes);
                prematureTerminalEmitted = true;
              }
            } catch { /* best-effort terminal */ }
          }
          // The builder is a complete client terminal (failure event + [DONE]
          // where the format carries the sentinel) — suppress the synthesized
          // closings below so nothing is emitted twice.
          if (prematureTerminalEmitted) {
            if (keepsOpenAIResponsesFormat) openAIResponsesTerminalSeen = true;
            if (needsDoneSentinel) streamDoneSent = true;
          }
        }

        // Synthesize response.failed if a Responses passthrough stream never reached a terminal event
        if (keepsOpenAIResponsesFormat && !openAIResponsesTerminalSeen) {
          const failedOutput = formatIncompleteOpenAIResponsesStreamFailure();
          reqLogger?.appendConvertedChunk?.(failedOutput);
          enqueueTerminal(controller, sharedEncoder.encode(failedOutput));
          openAIResponsesTerminalSeen = true;
        }

        // Emit the sentinel for every OpenAI-format downstream, not only Responses
        // passthrough. A codex upstream (Responses) translated to chat completions used to
        // close without it, so clients waited for a terminator that never arrived.
        if (needsDoneSentinel && !streamDoneSent) {
          const doneOutput = "data: [DONE]\n\n";
          reqLogger?.appendConvertedChunk?.(doneOutput);
          enqueueTerminal(controller, sharedEncoder.encode(doneOutput));
          openAIResponsesDoneSent = true;
          streamDoneSent = true;
        }

        finalizeStream();
      } catch (error) {
        console.log("Error in flush:", error);
        finalizeStream();
      }
    }
  });
}

export function createSSETransformStreamWithLogger(targetFormat, sourceFormat, provider = null, reqLogger = null, toolNameMap = null, model = null, connectionId = null, body = null, onStreamComplete = null, apiKey = null, customToolNames = null, credentials = null, log = null, reqTag = "", onPrematureEof = null) {
  return createSSEStream({
    mode: STREAM_MODE.TRANSLATE,
    targetFormat,
    sourceFormat,
    provider,
    reqLogger,
    toolNameMap,
    customToolNames,
    model,
    connectionId,
    body,
    onStreamComplete,
    apiKey,
    credentials,
    log,
    reqTag,
    onPrematureEof
  });
}

export function createPassthroughStreamWithLogger(provider = null, reqLogger = null, model = null, connectionId = null, body = null, onStreamComplete = null, apiKey = null, toolNameMap = null, log = null, reqTag = "", onPrematureEof = null, sourceFormat = null, targetFormat = null) {
  return createSSEStream({
    mode: STREAM_MODE.PASSTHROUGH,
    provider,
    reqLogger,
    toolNameMap,
    model,
    connectionId,
    body,
    onStreamComplete,
    apiKey,
    log,
    reqTag,
    onPrematureEof,
    sourceFormat,
    targetFormat
  });
}
