import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { exportDb, getSettings, importDb } from "@/lib/localDb";
import { applyOutboundProxyEnv } from "@/lib/network/outboundProxy";
import { verifyDashboardPassword } from "@/lib/auth/dashboardSession";
import { getConsistentMachineId } from "@/shared/utils/machineId";
import {
  compressBackup,
  decompressIfGzip,
  exportFilename,
  getMaxCompressedBytes,
  getMaxRestoredBytes,
  isGzipBuffer,
} from "@/lib/db/transfer";

const CLI_TOKEN_HEADER = "x-9r-cli-token";
const PASSWORD_HEADER = "x-9r-password";
const CLI_TOKEN_SALT = "9r-cli-auth";
const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

function jsonNoStore(body, init = {}) {
  return NextResponse.json(body, {
    ...init,
    headers: { ...NO_STORE_HEADERS, ...(init.headers || {}) },
  });
}

function timingSafeEqualStrings(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  try {
    return crypto.timingSafeEqual(bufA, bufB);
  } catch {
    return false;
  }
}

// CLI token requests are trusted only when the header matches the local
// machine's CLI secret; a merely present (or forged) header must still pass
// the dashboard password re-auth.
async function isCliRequest(request) {
  const token = request.headers.get(CLI_TOKEN_HEADER);
  if (!token) return false;
  try {
    const expected = await getConsistentMachineId(CLI_TOKEN_SALT);
    return timingSafeEqualStrings(token, expected);
  } catch {
    return false;
  }
}

function wantsPlainJson(request) {
  try {
    const format = (new URL(request.url).searchParams.get("format") || "").toLowerCase();
    if (format === "json" || format === "plain") return true;
    if (format === "gzip" || format === "gz") return false;
  } catch { /* relative URL in tests: fall through to Accept */ }
  const accept = (request.headers.get("accept") || "").toLowerCase();
  if (accept.includes("application/gzip")) return false;
  if (accept.includes("application/json")) return true;
  return false;
}

function bodyTooLargeError() {
  const error = new Error("Request body too large");
  error.status = 413;
  error.code = "BACKUP_TOO_LARGE";
  return error;
}

function isTooLargeError(error) {
  return error?.status === 413 || error?.code === "BACKUP_TOO_LARGE";
}

async function readRequestBodyCapped(request, maxBytes) {
  let contentLength = null;
  try {
    contentLength = request.headers.get("content-length");
  } catch { /* ignore */ }
  if (contentLength != null && contentLength !== "") {
    const declared = Number(contentLength);
    if (Number.isFinite(declared) && declared > maxBytes) throw bodyTooLargeError();
  }

  if (request.body && typeof request.body.getReader === "function") {
    const reader = request.body.getReader();
    const chunks = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value) continue;
        const chunk = Buffer.from(value);
        total += chunk.length;
        if (total > maxBytes) {
          try { await reader.cancel(); } catch { /* ignore */ }
          throw bodyTooLargeError();
        }
        chunks.push(chunk);
      }
    } finally {
      try { reader.releaseLock?.(); } catch { /* ignore */ }
    }
    return Buffer.concat(chunks, total);
  }

  if (typeof request.arrayBuffer === "function") {
    const buffer = Buffer.from(await request.arrayBuffer());
    if (buffer.length > maxBytes) throw bodyTooLargeError();
    return buffer;
  }

  return Buffer.alloc(0);
}

export async function GET(request) {
  try {
    if (!(await isCliRequest(request)) && !(await verifyDashboardPassword(request.headers.get(PASSWORD_HEADER)))) {
      return jsonNoStore({ error: "Invalid password" }, { status: 401 });
    }
    const payload = await exportDb();
    if (wantsPlainJson(request)) return jsonNoStore(payload);

    const bytes = compressBackup(payload);
    return new Response(bytes, {
      status: 200,
      headers: {
        "Content-Type": "application/gzip",
        "Content-Disposition": `attachment; filename="${exportFilename()}"`,
        "Content-Length": String(bytes.length),
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.log("Error exporting database:", error);
    return jsonNoStore({ error: "Failed to export database" }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const maxCompressedBytes = getMaxCompressedBytes();
    const maxRestoredBytes = getMaxRestoredBytes();

    const cliAuthed = await isCliRequest(request);
    const headerPassword = request.headers.get(PASSWORD_HEADER);
    let passwordPreVerified = false;
    if (!cliAuthed && headerPassword) {
      if (!(await verifyDashboardPassword(headerPassword))) {
        return jsonNoStore({ error: "Invalid password" }, { status: 401 });
      }
      passwordPreVerified = true;
    }

    let raw;
    try {
      raw = await readRequestBodyCapped(request, maxCompressedBytes);
    } catch (error) {
      if (isTooLargeError(error)) {
        return jsonNoStore({ error: "Request body too large" }, { status: 413 });
      }
      return jsonNoStore({ error: "Invalid request body" }, { status: 400 });
    }

    let decoded;
    if (isGzipBuffer(raw)) {
      // Compressed uploads must authenticate before decompression: a password
      // embedded in the archive can only be read by inflating it, so it cannot
      // be used as the pre-decompression credential.
      if (!cliAuthed && !passwordPreVerified) {
        return jsonNoStore({ error: "Invalid password" }, { status: 401 });
      }
      try {
        decoded = await decompressIfGzip(raw, { maxBytes: maxRestoredBytes });
      } catch (error) {
        if (isTooLargeError(error)) {
          return jsonNoStore({ error: error.message }, { status: 413 });
        }
        return jsonNoStore(
          { error: error?.message || "could not decompress the uploaded database" },
          { status: 400 }
        );
      }
    } else {
      decoded = raw;
    }

    let parsed;
    try {
      parsed = JSON.parse(decoded.toString("utf8"));
    } catch (error) {
      return jsonNoStore(
        { error: error?.message || "Invalid JSON body" },
        { status: 400 }
      );
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return jsonNoStore({ error: "Invalid database payload" }, { status: 400 });
    }

    const { password: bodyPassword, ...payload } = parsed;
    if (!cliAuthed && !passwordPreVerified) {
      const password = bodyPassword ?? headerPassword;
      if (!(await verifyDashboardPassword(password))) {
        return jsonNoStore({ error: "Invalid password" }, { status: 401 });
      }
    }
    await importDb(payload);

    // Ensure proxy settings take effect immediately after a DB import.
    try {
      const settings = await getSettings();
      applyOutboundProxyEnv(settings);
    } catch (err) {
      console.warn("[Settings][DatabaseImport] Failed to re-apply outbound proxy env:", err);
    }

    return jsonNoStore({ success: true });
  } catch (error) {
    console.log("Error importing database:", error);
    return jsonNoStore(
      { error: error?.message || "Failed to import database" },
      { status: 400 }
    );
  }
}
