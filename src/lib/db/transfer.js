// Database backup transfer helpers (gzip compression + bounded restore).
import zlib from "node:zlib";

// How far a compressed upload may expand. A 25 MiB backup can decode to
// gigabytes, so decompression is bounded rather than trusting the archive.
export const MAX_RESTORED_BYTES = 2 * 1024 * 1024 * 1024;

export function isGzipBuffer(buffer) {
  return Boolean(buffer) && buffer.length >= 2 && buffer[0] === 0x1f && buffer[1] === 0x8b;
}

/** Compress an export payload (object) as best-compression gzip JSON. */
export function compressBackup(payload) {
  const json = typeof payload === "string" ? payload : JSON.stringify(payload);
  return zlib.gzipSync(Buffer.from(json, "utf8"), { level: zlib.constants.Z_BEST_COMPRESSION });
}

/**
 * Decompress an upload that arrived gzipped, in place semantics (returns the
 * decoded buffer). The magic bytes decide, not the filename: a `.json` that is
 * really a `.json.gz` still imports, and an export made before compression
 * keeps working untouched.
 */
export function decompressIfGzip(buffer, { maxBytes = MAX_RESTORED_BYTES } = {}) {
  const input = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer || []);
  if (!isGzipBuffer(input)) return input;
  try {
    return zlib.gunzipSync(input, { maxOutputLength: maxBytes });
  } catch (error) {
    if (error?.code === "ERR_BUFFER_TOO_LARGE") {
      const mb = Math.round(maxBytes / (1024 * 1024));
      throw new Error(`the uploaded backup expands beyond the ${mb} MB limit`);
    }
    throw new Error(`could not decompress the uploaded database: ${error?.message || error}`);
  }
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
