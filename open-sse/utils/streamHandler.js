// Stream handler with disconnect detection - shared for all providers
import { STREAM_STALL_TIMEOUT_MS } from "../config/runtimeConfig.js";
import { dbg, isDebugEnabled } from "./debugLog.js";
import { getUpstreamResetCode } from "./networkError.js";
import { getSseEventBoundaryPrefix } from "./streamHelpers.js";

// Get HH:MM:SS timestamp
function getTimeString() {
  return new Date().toLocaleTimeString("en-US", { hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

/**
 * Create stream controller with abort and disconnect detection
 * @param {object} options
 * @param {function} options.onDisconnect - Callback when client disconnects
 * @param {object} options.log - Logger instance
 * @param {string} options.provider - Provider name
 * @param {string} options.model - Model name
 */
export function createStreamController({ onDisconnect, onError, log, provider, model, reqTag = "" } = {}) {
  const abortController = new AbortController();
  const startTime = Date.now();
  let disconnected = false;
  let abortTimeout = null;

  // Only abnormal terminations are logged; normal completion is covered by "📊 done".
  // Wave 0 stall instrumentation also logs complete/disconnect at INFO so a hung
  // session's tail is visible in prod (fail-open, never throws).
  // isError uses errorLine (always shown, ignores LOG_LEVEL) so failures survive quiet levels.
  const logStream = (symbol, status, isError = false) => {
    try {
      const duration = Date.now() - startTime;
      const emit = isError ? log?.errorLine : log?.line;
      if (emit) emit(reqTag, symbol, `${status} · ${provider}/${model} · ${duration}ms`);
      else console.log(`[${getTimeString()}] ${symbol} ${provider}/${model} · ${status} · ${duration}ms`);
    } catch { /* logging must never break streams */ }
  };

  return {
    signal: abortController.signal,
    startTime,

    isConnected: () => !disconnected,

    // Call when client disconnects
    handleDisconnect: (reason = "client_closed") => {
      if (disconnected) return;
      disconnected = true;

      // Debug-only: Responses API has no [DONE] sentinel, so codex/droid close the
      // socket on every completed request. "📊 done" is the authoritative outcome line.
      dbg("CTRL", `${provider}/${model} | disconnect=${reason} | dur=${Date.now() - startTime}ms`);

      // Delay abort to allow cleanup
      abortTimeout = setTimeout(() => {
        abortController.abort();
      }, 500);

      onDisconnect?.({ reason, duration: Date.now() - startTime });
    },

    // Call when stream completes normally (no line here — "📊 done" is authoritative)
    handleComplete: () => {
      if (disconnected) return;
      disconnected = true;

      if (abortTimeout) {
        clearTimeout(abortTimeout);
        abortTimeout = null;
      }
    },

    // Call on error
    handleError: (error) => {
      if (disconnected) return;
      disconnected = true;

      if (abortTimeout) {
        clearTimeout(abortTimeout);
        abortTimeout = null;
      }

      if (error.name === "AbortError") {
        logStream("⚡", "ABORTED");
        return;
      }

      logStream("✗", `ERROR: ${error.message}${error.stack ? `\n    ${error.stack}` : ""}`, true);
      onError?.(error);
    },

    abort: () => abortController.abort()
  };
}

/**
 * Create transform stream with disconnect detection
 * Wraps existing transform stream and adds abort capability.
 *
 * Stall detection lives in pipeWithDisconnect (tied to upstream byte
 * activity), not here — output of the transform stream may be silent
 * for long periods while raw bytes still flow (e.g. Kiro EventStream
 * binary frames buffering, Claude reasoning streams).
 */
export function createDisconnectAwareStream(transformStream, streamController, onAbortTerminal = null, onUpstreamEnd = null) {
  const reader = transformStream.readable.getReader();
  const writer = transformStream.writable.getWriter();
  let terminalEmitted = false;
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

  // Emit a synthesized terminal payload (e.g. Responses response.failed + [DONE]) once
  const emitTerminal = (controller) => {
    if (terminalEmitted || !onAbortTerminal) return;
    terminalEmitted = true;
    try {
      const bytes = onAbortTerminal();
      if (bytes) {
        const prefix = getSseEventBoundaryPrefix(outputTail);
        if (prefix) enqueueOutput(controller, prefix);
        enqueueOutput(controller, bytes);
      }
    } catch { /* best-effort terminal */ }
  };

  return new ReadableStream({
    async pull(controller) {
      if (!streamController.isConnected()) {
        emitTerminal(controller);
        controller.close();
        return;
      }

      try {
        const { done, value } = await reader.read();

        if (done) {
          streamController.handleComplete();
          controller.close();
          return;
        }
        enqueueOutput(controller, value);
      } catch (error) {
        const wasConnected = streamController.isConnected();
        // Controller already closed = downstream ended; not an upstream error, skip noisy log.
        const msg0 = error?.message || "";
        const isControllerClosed = msg0.includes("already closed") || msg0.includes("Invalid state");
        if (!isControllerClosed) streamController.handleError(error);
        reader.cancel().catch(() => {});
        writer.abort().catch(() => {});

        // Treat network resets / socket hang up / abort as graceful close.
        // The reset classification itself lives in utils/networkError.js (shared
        // with BaseExecutor and chatCore). The local abort/timeout checks stay
        // here: a client cancel is a "graceful close" on this path, while it is
        // never a reset on the executor path.
        const msg = error?.message || "";
        const code = error?.code || error?.cause?.code || "";
        const isNetworkClose =
          error.name === "AbortError" ||
          msg.includes("aborted") ||
          getUpstreamResetCode(error) !== null ||
          msg.includes("ETIMEDOUT") ||
          code === "ETIMEDOUT";

        // Durable termination ledger: record abnormal upstream endings (network
        // reset / stall abort / hard error) with stream stats. Skipped when the
        // client already left — the disconnect path recorded it.
        if (onUpstreamEnd && wasConnected) {
          try {
            onUpstreamEnd(error, { wasConnected, isNetworkClose });
          } catch { /* ledger must never break the stream */ }
        }

        // Graceful close on network/abort, or when a structured terminal is available
        // (Responses passthrough prefers response.failed + [DONE] over a raw transport error)
        try {
          if (!wasConnected || isNetworkClose || onAbortTerminal) {
            emitTerminal(controller);
            controller.close();
          } else {
            controller.error(error);
          }
        } catch (e) { /* already closed or cancelled */ }
      }
    },

    cancel(reason) {
      streamController.handleDisconnect(reason || "cancelled");
      reader.cancel();
      writer.abort();
    }
  });
}

/**
 * Pipe provider response through transform with disconnect detection.
 *
 * Stall watchdog tracks raw upstream byte activity, not transform output.
 * Reasoning models (Claude thinking via Kiro, etc.) can produce zero SSE
 * output for long stretches while partial EventStream frames keep arriving.
 * Measuring stall on the transform output caused false stalls and the
 * "failed to pipe response" error in Next.
 *
 * Any upstream chunk resets the timer. If no bytes arrive for
 * STREAM_STALL_TIMEOUT_MS, abort the underlying fetch via the controller.
 *
 * @param {Response} providerResponse - Response from provider
 * @param {TransformStream} transformStream - Transform stream for SSE
 * @param {object} streamController - Stream controller from createStreamController
 */
export function pipeWithDisconnect(providerResponse, transformStream, streamController, onAbortTerminal = null, stallTimeoutMs = STREAM_STALL_TIMEOUT_MS, streamMeta = null) {
  let stallTimer = null;
  let chunkCount = 0;
  let totalBytes = 0;
  let lastChunkAt = Date.now();
  const t0 = Date.now();
  const tag = "STREAM";
  const clearStall = () => {
    if (stallTimer) { clearTimeout(stallTimer); stallTimer = null; }
  };
  const armStall = () => {
    clearStall();
    stallTimer = setTimeout(() => {
      stallTimer = null;
      const idleFor = Date.now() - lastChunkAt;
      const dur = Date.now() - t0;
      dbg(tag, `STALL TIMEOUT ${stallTimeoutMs}ms | chunks=${chunkCount} | bytes=${totalBytes} | sinceLast=${idleFor}ms`);
      // Production-visible: handleError logs via errorLine (always shown), so
      // enrich the message — a hung session's log shows exactly where it died.
      let err;
      try {
        err = new Error(`stream stall timeout after ${stallTimeoutMs}ms (chunks=${chunkCount} bytes=${totalBytes} idle=${idleFor}ms dur=${dur}ms)`);
      } catch {
        err = new Error("stream stall timeout");
      }
      streamController.handleError?.(err);
      streamController.abort?.();
    }, stallTimeoutMs);
  };

  // Durable termination ledger (survives pruneLogSessions). Normal completion
  // (handleComplete) must never be recorded here — only ends without a terminal.
  const metaReqLogger = streamMeta?.reqLogger || null;
  const logTermination = (reason, error = null) => {
    try {
      metaReqLogger?.logStreamTermination?.({
        reason,
        provider: streamMeta?.provider || null,
        model: streamMeta?.model || null,
        sourceFormat: streamMeta?.sourceFormat || null,
        targetFormat: streamMeta?.targetFormat || null,
        bytes: totalBytes,
        chunks: chunkCount,
        durationMs: Date.now() - t0,
        lastChunk: null,
        error: error?.message || null,
        stack: (error?.stack || "").slice(0, 800),
      });
    } catch { /* ledger must never break the stream */ }
  };
  const handleUpstreamEnd = (error, meta) => {
    if (!meta?.wasConnected) return;
    logTermination(meta.isNetworkClose ? "upstream_network_close" : "upstream_error", error);
  };

  // Intercept the RAW streamController's handleDisconnect so client-side
  // terminations are recorded no matter which layer emits them: chatCore calls
  // the raw controller on client-signal abort / deadline, while the downstream
  // reader-cancel path flows through the wrapper below. Both land here.
  // Gated on isConnected() so it fires exactly once and never for a stream
  // that already completed (handleComplete) or errored first.
  if (typeof streamController.handleDisconnect === "function") {
    const origHandleDisconnect = streamController.handleDisconnect.bind(streamController);
    streamController.handleDisconnect = (r) => {
      const wasConnected = streamController.isConnected?.() ?? true;
      const out = origHandleDisconnect(r);
      if (wasConnected) {
        clearStall();
        const ledgerReason = r === "cancelled"
          ? "client_cancelled"
          : r === "deadline_exceeded"
            ? "deadline_exceeded"
            : "client_disconnected";
        logTermination(ledgerReason);
      }
      return out;
    };
  }

  // Wrap controller so every termination path clears the stall timer.
  // Without this, abort/cancel/downstream-error paths leave the timer armed
  // and a stale abort could fire after the request has already ended.
  const wrappedController = {
    signal: streamController.signal,
    startTime: streamController.startTime,
    isConnected: () => streamController.isConnected(),
    handleComplete: () => { dbg(tag, `complete | chunks=${chunkCount} | bytes=${totalBytes} | dur=${Date.now() - t0}ms`); clearStall(); streamController.handleComplete(); },
    handleError: (e) => { dbg(tag, `error: ${e?.message} | chunks=${chunkCount} | bytes=${totalBytes} | dur=${Date.now() - t0}ms`); clearStall(); streamController.handleError(e); },
    handleDisconnect: (r) => { dbg(tag, `disconnect: ${r} | chunks=${chunkCount} | bytes=${totalBytes} | dur=${Date.now() - t0}ms`); clearStall(); streamController.handleDisconnect(r); },
    abort: () => { clearStall(); streamController.abort(); }
  };

  armStall();
  dbg(tag, `pipe start | stallTimeout=${stallTimeoutMs}ms`);

  const upstreamTap = new TransformStream({
    transform(chunk, controller) {
      chunkCount++;
      const sz = chunk?.byteLength || chunk?.length || 0;
      totalBytes += sz;
      const now = Date.now();
      const gap = now - lastChunkAt;
      lastChunkAt = now;
      if (isDebugEnabled && (chunkCount <= 5 || chunkCount % 20 === 0 || gap > 5000)) {
        dbg(tag, `chunk #${chunkCount} | size=${sz}B | gap=${gap}ms | total=${totalBytes}B`);
      }
      armStall();
      controller.enqueue(chunk);
    },
    flush() { dbg(tag, `upstream EOF | chunks=${chunkCount} | bytes=${totalBytes} | dur=${Date.now() - t0}ms`); clearStall(); }
  });

  // Accept either a full Response or a bare ReadableStream. The streaming
  // handler passes a re-wrapped stream (post first-chunk probe) sometimes, and
  // `providerResponse.body` is undefined on a plain stream — that was the
  // "Cannot read properties of undefined (reading 'pipeThrough')" crash.
  const source = providerResponse?.body ?? providerResponse;
  if (!source || typeof source.pipeThrough !== "function") {
    throw new TypeError(`pipeWithDisconnect: expected a Response or ReadableStream, got ${typeof providerResponse}`);
  }

  const transformedBody = source
    .pipeThrough(upstreamTap)
    .pipeThrough(transformStream);

  return createDisconnectAwareStream(
    { readable: transformedBody, writable: { getWriter: () => ({ abort: () => Promise.resolve() }) } },
    wrappedController,
    onAbortTerminal,
    handleUpstreamEnd
  );
}

