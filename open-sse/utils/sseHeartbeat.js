// Long-lived SSE keep-alive.
//
// Proxies and edges cut an idle response after ~125 s. An LLM upstream can sit
// quiet far longer (long reasoning, slow tool calls), so the gateway writes its
// own SSE comment frame on a fixed cadence. Clients ignore the comment; the edge
// sees a byte.
//
// A heartbeat may only land on an SSE line boundary: forwarding a chunk can
// stop mid-line, and a comment inserted into that line would corrupt the
// `data:` payload the client is assembling.

export const SSE_HEARTBEAT_INTERVAL_MS = 15_000;

/** Comment frame emitted by the gateway while an upstream is quiet. */
export const SSE_HEARTBEAT_BYTES = new TextEncoder().encode(": keep-alive\n\n");

/**
 * Tracks whether the bytes already written to a client ended on an SSE line
 * boundary. An empty chunk cannot move the boundary.
 */
export class SseLineBoundary {
  constructor() {
    this.atBoundary = true;
  }

  observe(bytes) {
    if (!bytes || bytes.length === 0) return;
    this.atBoundary = bytes[bytes.length - 1] === 0x0a;
  }

  isAtBoundary() {
    return this.atBoundary;
  }
}

// Detects `data: [DONE]` in outbound bytes, including one split across reads.
// Once the terminal sentinel has passed, the stream is over: heartbeating
// after it would keep a finished response open.
class SseDoneScanner {
  constructor() {
    this.decoder = new TextDecoder("utf-8", { fatal: false });
    this.buffer = "";
    this.done = false;
  }

  observe(bytes) {
    if (this.done) return;
    this.buffer += this.decoder.decode(bytes, { stream: true });
    const lines = this.buffer.split("\n");
    this.buffer = lines.pop() || "";
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith("data:")) continue;
      if (line.slice(5).trim() === "[DONE]") {
        this.done = true;
        return;
      }
    }
  }

  sawDone() {
    return this.done;
  }
}

const encoder = new TextEncoder();

/**
 * Wrap an SSE response body stream with:
 *   - one leading heartbeat so the edge sees a byte before the first event;
 *   - periodic comment frames while the source is quiet, only on an SSE line
 *     boundary and never after `data: [DONE]`.
 */
export function withSseHeartbeat(source, { intervalMs = SSE_HEARTBEAT_INTERVAL_MS, initialHeartbeat = true } = {}) {
  const reader = source.getReader();
  const boundary = new SseLineBoundary();
  const done = new SseDoneScanner();
  let cancelled = false;
  let activeTimer = null;

  const emit = (controller, bytes) => {
    if (cancelled) return;
    controller.enqueue(bytes);
    boundary.observe(bytes);
    done.observe(bytes);
  };

  return new ReadableStream({
    async start(controller) {
      if (initialHeartbeat) emit(controller, SSE_HEARTBEAT_BYTES);
      let pendingRead = null;
      try {
        while (!cancelled) {
          if (!pendingRead) pendingRead = reader.read();
          const timeout = new Promise((resolve) => {
            activeTimer = setTimeout(() => resolve({ type: "heartbeat" }), intervalMs);
          });
          const winner = await Promise.race([
            pendingRead.then((result) => ({ type: "read", result })),
            timeout,
          ]);
          if (activeTimer) {
            clearTimeout(activeTimer);
            activeTimer = null;
          }
          if (cancelled) break;
          if (winner.type === "heartbeat") {
            if (!done.sawDone() && boundary.isAtBoundary()) {
              emit(controller, SSE_HEARTBEAT_BYTES);
            }
            continue;
          }
          pendingRead = null;
          if (winner.result.done) break;
          const value = winner.result.value;
          const bytes = typeof value === "string" ? encoder.encode(value) : value;
          if (bytes && bytes.length) emit(controller, bytes);
        }
        if (!cancelled) {
          try { controller.close(); } catch { /* already closed */ }
        }
      } catch (error) {
        if (!cancelled) {
          try { controller.error(error); } catch { /* already closed */ }
        }
      } finally {
        if (activeTimer) {
          clearTimeout(activeTimer);
          activeTimer = null;
        }
        try { reader.releaseLock?.(); } catch { /* cancelled or already released */ }
      }
    },
    cancel(reason) {
      cancelled = true;
      if (activeTimer) {
        clearTimeout(activeTimer);
        activeTimer = null;
      }
      try { reader.cancel(reason).catch(() => {}); } catch { /* noop */ }
    },
  });
}
