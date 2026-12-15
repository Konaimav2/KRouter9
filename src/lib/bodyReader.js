// Bounded request-body readers shared by the SSE HTTP handlers.
//
// The entry guards must reject oversized bodies BEFORE consuming/buffering
// them: a declared Content-Length over the cap is rejected from the header
// alone; an unknown-length (chunked) body is read through a byte-counting
// stream reader that cancels as soon as the limit is crossed.
import { checkBodyLimit, MAX_BODY_BYTES } from "./bodyLimit.js";

function tooLargeMessage(maxBytes) {
  return `Request body too large: limit is ${maxBytes} bytes`;
}

function cancelRequestBody(request) {
  try {
    const result = request?.body?.cancel?.();
    if (result && typeof result.catch === "function") result.catch(() => {});
  } catch { /* body may be locked or already consumed */ }
}

function toUint8Array(value) {
  if (typeof value === "string") return new TextEncoder().encode(value);
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) {
    return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  }
  return new Uint8Array(0);
}

/**
 * Read the request body as bytes with a hard byte cap.
 * @returns {Promise<{ok:true, bytes:Uint8Array} | {ok:false, status:number, message:string}>}
 */
export async function readBytesBodyWithLimit(request, maxBytes = MAX_BODY_BYTES) {
  const contentLength = request?.headers?.get?.("content-length");
  const headerCheck = checkBodyLimit(contentLength, maxBytes);
  if (!headerCheck.ok) {
    cancelRequestBody(request);
    return { ok: false, status: 413, message: tooLargeMessage(maxBytes) };
  }

  const stream = request?.body;
  if (stream && typeof stream.getReader === "function") {
    const reader = stream.getReader();
    const chunks = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value == null) continue;
        const chunk = toUint8Array(value);
        total += chunk.byteLength;
        if (total > maxBytes) {
          try { await reader.cancel(); } catch { /* already closed */ }
          return { ok: false, status: 413, message: tooLargeMessage(maxBytes) };
        }
        chunks.push(chunk);
      }
    } catch {
      try { await reader.cancel(); } catch { /* already closed */ }
      return { ok: false, status: 400, message: "Unreadable request body" };
    } finally {
      try { reader.releaseLock(); } catch { /* already released */ }
    }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return { ok: true, bytes };
  }

  // Fallback for pre-buffered/test request mocks that only expose text()/arrayBuffer().
  try {
    if (typeof request?.arrayBuffer === "function") {
      const buffer = await request.arrayBuffer();
      const bytes = toUint8Array(buffer);
      if (bytes.byteLength > maxBytes) {
        return { ok: false, status: 413, message: tooLargeMessage(maxBytes) };
      }
      return { ok: true, bytes };
    }
    if (typeof request?.text === "function") {
      const text = await request.text();
      const bytes = new TextEncoder().encode(text ?? "");
      if (bytes.byteLength > maxBytes) {
        return { ok: false, status: 413, message: tooLargeMessage(maxBytes) };
      }
      return { ok: true, bytes };
    }
  } catch {
    return { ok: false, status: 400, message: "Unreadable request body" };
  }
  return { ok: true, bytes: new Uint8Array(0) };
}

/**
 * Read the request body as UTF-8 text with a hard byte cap.
 * @returns {Promise<{ok:true, text:string} | {ok:false, status:number, message:string}>}
 */
export async function readTextBodyWithLimit(request, maxBytes = MAX_BODY_BYTES) {
  const result = await readBytesBodyWithLimit(request, maxBytes);
  if (!result.ok) return result;
  return { ok: true, text: new TextDecoder().decode(result.bytes) };
}

/**
 * Read and JSON-parse the request body with a hard byte cap; the cap is
 * enforced before any allocation-sized parse happens.
 * @returns {Promise<{ok:true, body:any} | {ok:false, status:number, message:string}>}
 */
export async function readJsonBodyWithLimit(request, maxBytes = MAX_BODY_BYTES) {
  const result = await readTextBodyWithLimit(request, maxBytes);
  if (!result.ok) return result;
  try {
    return { ok: true, body: JSON.parse(result.text) };
  } catch {
    return { ok: false, status: 400, message: "Invalid JSON body" };
  }
}
