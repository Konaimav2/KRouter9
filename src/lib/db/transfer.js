// Database backup transfer helpers (gzip compression + bounded async restore).
import zlib from "node:zlib";

const DEFAULT_MAX_COMPRESSED_BYTES = 25 * 1024 * 1024;
const DEFAULT_MAX_RESTORED_BYTES = 256 * 1024 * 1024;

function parseByteLimit(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

export const MAX_COMPRESSED_BYTES = parseByteLimit(
  process.env.KROUTER9_MAX_COMPRESSED_BYTES,
  DEFAULT_MAX_COMPRESSED_BYTES
);
export const MAX_RESTORED_BYTES = parseByteLimit(
  process.env.KROUTER9_MAX_RESTORED_BYTES,
  DEFAULT_MAX_RESTORED_BYTES
);

export function getMaxCompressedBytes() {
  return parseByteLimit(process.env.KROUTER9_MAX_COMPRESSED_BYTES, MAX_COMPRESSED_BYTES);
}

export function getMaxRestoredBytes() {
  return parseByteLimit(process.env.KROUTER9_MAX_RESTORED_BYTES, MAX_RESTORED_BYTES);
}

export function isGzipBuffer(buffer) {
  return Boolean(buffer) && buffer.length >= 2 && buffer[0] === 0x1f && buffer[1] === 0x8b;
}

/** Compress an export payload (object) as best-compression gzip JSON. */
export function compressBackup(payload) {
  const json = typeof payload === "string" ? payload : JSON.stringify(payload);
  return zlib.gzipSync(Buffer.from(json, "utf8"), { level: zlib.constants.Z_BEST_COMPRESSION });
}

function tooLargeError(maxBytes) {
  const mb = Math.round(maxBytes / (1024 * 1024));
  const error = new Error(`the uploaded backup expands beyond the ${mb} MB limit`);
  error.code = "BACKUP_TOO_LARGE";
  error.status = 413;
  return error;
}

function corruptError(cause) {
  const error = new Error(
    `could not decompress the uploaded database: ${cause?.message || cause}`
  );
  error.code = "BACKUP_CORRUPT";
  error.status = 400;
  return error;
}

// Bounded async gunzip: streams into a chunk list and stops as soon as the
// decoded size crosses maxBytes, so a small gzip bomb cannot block the event
// loop or force a multi-gigabyte allocation.
function gunzipBounded(input, maxBytes) {
  return new Promise((resolve, reject) => {
    const gunzip = zlib.createGunzip();
    const chunks = [];
    let total = 0;
    let settled = false;

    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      fn(value);
    };

    gunzip.on("data", (chunk) => {
      if (settled) return;
      total += chunk.length;
      if (total > maxBytes) {
        try { gunzip.destroy(); } catch { /* ignore */ }
        finish(reject, tooLargeError(maxBytes));
        return;
      }
      chunks.push(chunk);
    });
    gunzip.on("error", (error) => {
      finish(reject, corruptError(error));
    });
    gunzip.on("end", () => {
      finish(resolve, Buffer.concat(chunks, total));
    });

    try {
      gunzip.end(input);
    } catch (error) {
      try { gunzip.destroy(); } catch { /* ignore */ }
      finish(reject, corruptError(error));
    }
  });
}

/**
 * Decompress an upload that arrived gzipped. The magic bytes decide, not the
 * filename: a `.json` that is really a `.json.gz` still imports, and an export
 * made before compression keeps working untouched (non-gzip buffers are
 * returned unchanged).
 *
 * Gzip input returns a Promise resolved with the bounded decoded buffer. The
 * gzip trailer's declared uncompressed size (ISIZE) is checked first for a
 * fast bounded rejection when it clearly exceeds the limit; the streaming
 * byte counter remains the authoritative bound.
 */
export function decompressIfGzip(buffer, { maxBytes = getMaxRestoredBytes() } = {}) {
  const input = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer || []);
  if (!isGzipBuffer(input)) return input;

  // Valid gzip header with a readable ISIZE trailer that already exceeds the
  // ceiling: reject before starting any decompression work.
  if (input.length >= 18 && input[2] === 0x08) {
    const declaredSize = input.readUInt32LE(input.length - 4);
    if (declaredSize > maxBytes) return Promise.reject(tooLargeError(maxBytes));
  }

  return gunzipBounded(input, maxBytes);
}

export function utcStamp14(nowMs = Date.now()) {
  const d = new Date(nowMs);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}`;
}

/** The export filename, `krouter9-backup-<14 digits>.json.gz`. */
export function exportFilename(nowMs = Date.now()) {
  return `krouter9-backup-${utcStamp14(nowMs)}.json.gz`;
}
