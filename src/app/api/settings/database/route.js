import { NextResponse } from "next/server";
import { exportDb, getSettings, importDb } from "@/lib/localDb";
import { applyOutboundProxyEnv } from "@/lib/network/outboundProxy";
import { verifyDashboardPassword } from "@/lib/auth/dashboardSession";
import {
  compressBackup,
  decompressIfGzip,
  exportFilename,
} from "@/lib/db/transfer";

const CLI_TOKEN_HEADER = "x-9r-cli-token";
const PASSWORD_HEADER = "x-9r-password";

// CLI token requests are already trusted (local machine); skip password re-auth.
function isCliRequest(request) {
  return Boolean(request.headers.get(CLI_TOKEN_HEADER));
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

export async function GET(request) {
  try {
    if (!isCliRequest(request) && !(await verifyDashboardPassword(request.headers.get(PASSWORD_HEADER)))) {
      return NextResponse.json({ error: "Invalid password" }, { status: 401 });
    }
    const payload = await exportDb();
    if (wantsPlainJson(request)) return NextResponse.json(payload);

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
    return NextResponse.json({ error: "Failed to export database" }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    let raw;
    try {
      raw = Buffer.from(await request.arrayBuffer());
    } catch {
      raw = Buffer.alloc(0);
    }
    let decoded;
    try {
      decoded = decompressIfGzip(raw);
    } catch (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    let parsed;
    try {
      parsed = JSON.parse(decoded.toString("utf8"));
    } catch (error) {
      return NextResponse.json(
        { error: error?.message || "Invalid JSON body" },
        { status: 400 }
      );
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return NextResponse.json({ error: "Invalid database payload" }, { status: 400 });
    }

    const { password: bodyPassword, ...payload } = parsed;
    const password = bodyPassword ?? request.headers.get(PASSWORD_HEADER);
    if (!isCliRequest(request) && !(await verifyDashboardPassword(password))) {
      return NextResponse.json({ error: "Invalid password" }, { status: 401 });
    }
    await importDb(payload);

    // Ensure proxy settings take effect immediately after a DB import.
    try {
      const settings = await getSettings();
      applyOutboundProxyEnv(settings);
    } catch (err) {
      console.warn("[Settings][DatabaseImport] Failed to re-apply outbound proxy env:", err);
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.log("Error importing database:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to import database" },
      { status: 400 }
    );
  }
}
