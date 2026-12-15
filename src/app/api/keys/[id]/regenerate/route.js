import { NextResponse } from "next/server";
import { getApiKeyById, rotateApiKey, sanitizeApiKeyRow } from "@/lib/localDb";
import { hasValidDashboardSession, REVEAL_NO_STORE_HEADERS } from "@/lib/proxyRevealGuard.js";
import { getConsistentMachineId } from "@/shared/utils/machineId";
import { getClientIp } from "@/lib/auth/loginLimiter.js";
import { checkRevealRateLimit } from "@/lib/revealRateLimit.js";

export const dynamic = "force-dynamic";

// Strict dashboard/CLI auth INDEPENDENT of settings.requireLogin — same
// controls as the reveal/rotate guards (session or CLI token + IP rate limit).
async function authorizeKeyRegenerate(request) {
  let authed = false;
  try {
    authed = await hasValidDashboardSession(request);
  } catch {
    authed = false;
  }
  if (!authed) {
    try {
      const token = request.headers.get("x-9r-cli-token");
      authed = !!token && token === (await getConsistentMachineId("9r-cli-auth"));
    } catch {
      authed = false;
    }
  }
  if (!authed) return { error: "Unauthorized", status: 401 };
  const ip = getClientIp(request);
  const rl = checkRevealRateLimit(`key-regenerate:${ip}`);
  if (!rl.ok) {
    return {
      error: "Too many attempts. Try again shortly.",
      status: 429,
      retryAfter: rl.retryAfterSec,
      ip,
    };
  }
  return { ip };
}

// POST /api/keys/[id]/regenerate — replace the key's secret in place, keeping
// the record (id, name, limits, usage). The fresh raw string is returned ONCE;
// afterwards only the guarded reveal endpoint can read it back. Responses carry
// Cache-Control: no-store.
export async function POST(request, { params }) {
  const auth = await authorizeKeyRegenerate(request);
  if (auth.error) {
    const headers = { ...REVEAL_NO_STORE_HEADERS };
    if (auth.retryAfter) headers["Retry-After"] = String(auth.retryAfter);
    return NextResponse.json({ error: auth.error }, { status: auth.status, headers });
  }
  try {
    const { id } = await params;
    if (typeof id !== "string" || !id || id.length > 128 || id.includes("/") || id.includes("..")) {
      return NextResponse.json(
        { error: "Key not found" },
        { status: 404, headers: REVEAL_NO_STORE_HEADERS }
      );
    }
    const existing = await getApiKeyById(id);
    if (!existing) {
      return NextResponse.json(
        { error: "Key not found" },
        { status: 404, headers: REVEAL_NO_STORE_HEADERS }
      );
    }
    const regenerated = await rotateApiKey(id);
    if (!regenerated) {
      return NextResponse.json(
        { error: "Key not found" },
        { status: 404, headers: REVEAL_NO_STORE_HEADERS }
      );
    }
    const sanitized = sanitizeApiKeyRow(regenerated);
    return NextResponse.json(
      {
        ...sanitized,
        key: regenerated.key,
        regenerated: true,
        keyPrefix: regenerated.key.slice(0, 8),
        rotatedMeta: sanitized,
      },
      { headers: REVEAL_NO_STORE_HEADERS }
    );
  } catch (error) {
    console.log("Error regenerating key:", error);
    return NextResponse.json(
      { error: "Failed to regenerate key" },
      { status: 500, headers: REVEAL_NO_STORE_HEADERS }
    );
  }
}
