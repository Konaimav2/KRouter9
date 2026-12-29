import { NextResponse } from "next/server";
import { getApiKeyById } from "@/lib/db/repos/apiKeysRepo.js";
import {
  getActiveShareLinkForKey,
  createOrUpdateShareLink,
  revokeShareLinksForKey,
} from "@/lib/shareLinks.js";
import { getRequestOrigin } from "@/lib/publicOrigin.js";
import { hasValidDashboardSession, REVEAL_NO_STORE_HEADERS } from "@/lib/proxyRevealGuard.js";
import { getConsistentMachineId } from "@/shared/utils/machineId";
import { getClientIp } from "@/lib/auth/loginLimiter.js";
import { checkRevealRateLimit } from "@/lib/revealRateLimit.js";

export const dynamic = "force-dynamic";

// Share links embed the raw gateway key, so every operation requires a strict
// dashboard session or CLI token independent of settings.requireLogin.
async function authorizeShare(request, scope) {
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
  const rl = checkRevealRateLimit(`key-share:${scope}:${ip}`);
  if (!rl.ok) {
    return { error: "Too many attempts. Try again shortly.", status: 429, retryAfter: rl.retryAfterSec };
  }
  return { ok: true };
}

function denied(auth) {
  const headers = { ...REVEAL_NO_STORE_HEADERS };
  if (auth.retryAfter) headers["Retry-After"] = String(auth.retryAfter);
  return NextResponse.json({ error: auth.error }, { status: auth.status, headers });
}

function validId(id) {
  return typeof id === "string" && id.length > 0 && id.length <= 128 && !id.includes("/") && !id.includes("..");
}

function sharePayload(link, request) {
  if (!link) return null;
  const origin = getRequestOrigin(request);
  return {
    ...link,
    url: origin ? `${origin}/share/${link.token}` : `/share/${link.token}`,
  };
}

function errorResponse(error, fallback) {
  const message = error?.message && /expiresAt|note/.test(error.message) ? error.message : fallback;
  return NextResponse.json({ error: message }, { status: /expiresAt|note/.test(error?.message || "") ? 400 : 500, headers: REVEAL_NO_STORE_HEADERS });
}

export async function GET(request, { params }) {
  const auth = await authorizeShare(request, "read");
  if (!auth.ok) return denied(auth);
  try {
    const { id } = await params;
    if (!validId(id)) return NextResponse.json({ error: "Key not found" }, { status: 404, headers: REVEAL_NO_STORE_HEADERS });
    const key = await getApiKeyById(id);
    if (!key) return NextResponse.json({ error: "Key not found" }, { status: 404, headers: REVEAL_NO_STORE_HEADERS });
    const link = await getActiveShareLinkForKey(id);
    return NextResponse.json({ share: sharePayload(link, request) }, { headers: REVEAL_NO_STORE_HEADERS });
  } catch (error) {
    return errorResponse(error, "Failed to load share link");
  }
}

export async function POST(request, { params }) {
  const auth = await authorizeShare(request, "write");
  if (!auth.ok) return denied(auth);
  try {
    const { id } = await params;
    if (!validId(id)) return NextResponse.json({ error: "Key not found" }, { status: 404, headers: REVEAL_NO_STORE_HEADERS });
    const key = await getApiKeyById(id);
    if (!key) return NextResponse.json({ error: "Key not found" }, { status: 404, headers: REVEAL_NO_STORE_HEADERS });

    let body = {};
    try {
      body = await request.json();
    } catch {
      body = {};
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400, headers: REVEAL_NO_STORE_HEADERS });
    }
    const link = await createOrUpdateShareLink(id, {
      note: body.note,
      expiresAt: body.expiresAt,
      regenerate: body.regenerate === true,
    });
    return NextResponse.json({ share: sharePayload(link, request) }, { headers: REVEAL_NO_STORE_HEADERS });
  } catch (error) {
    return errorResponse(error, "Failed to create share link");
  }
}

export async function DELETE(request, { params }) {
  const auth = await authorizeShare(request, "write");
  if (!auth.ok) return denied(auth);
  try {
    const { id } = await params;
    if (!validId(id)) return NextResponse.json({ error: "Key not found" }, { status: 404, headers: REVEAL_NO_STORE_HEADERS });
    const key = await getApiKeyById(id);
    if (!key) return NextResponse.json({ error: "Key not found" }, { status: 404, headers: REVEAL_NO_STORE_HEADERS });
    await revokeShareLinksForKey(id);
    return NextResponse.json({ ok: true }, { headers: REVEAL_NO_STORE_HEADERS });
  } catch (error) {
    return errorResponse(error, "Failed to revoke share link");
  }
}
