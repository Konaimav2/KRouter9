import { NextResponse } from "next/server";
import { pollOpenCodeDeviceSession } from "@/lib/oauth/opencodeDevice.js";
import { checkOAuthRateLimit } from "@/lib/oauth/oauthRateLimit.js";

function rateLimitPoll(request) {
  const rl = checkOAuthRateLimit(request, "opencode-poll", "poll");
  if (rl.ok) return null;
  return NextResponse.json(
    { error: "Too many poll requests. Try again shortly." },
    { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } },
  );
}

async function readBody(request) {
  try {
    const text = await request.text();
    if (!text) return null;
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function handlePoll(state, { modalShape }) {
  if (!state) {
    return NextResponse.json(
      { error: "Missing state parameter" },
      { status: 400 },
    );
  }
  try {
    const result = await pollOpenCodeDeviceSession(state);
    if (modalShape) {
      if (result.status === "ok") {
        return NextResponse.json({
          success: true,
          status: "ok",
          connection: { id: result.provider.id, provider: "opencode" },
          provider: result.provider,
        });
      }
      return NextResponse.json({
        success: false,
        status: "pending",
        error: result.error ? "expired_token" : "authorization_pending",
        errorDescription: result.error,
        pending: !result.error,
      });
    }
    if (result.error) {
      return NextResponse.json({ status: "pending", error: result.error });
    }
    if (result.status === "ok") {
      return NextResponse.json({ status: "ok", provider: result.provider });
    }
    return NextResponse.json({ status: "pending" });
  } catch (error) {
    if (modalShape) {
      const isExpired = /expired/i.test(error?.message || "");
      return NextResponse.json({
        success: false,
        error: isExpired ? "expired_token" : (error?.message || "OpenCode device token poll failed"),
        errorDescription: error?.message,
        pending: false,
      });
    }
    const status = Number(error?.status) || 500;
    return NextResponse.json({ error: error?.message || "OpenCode device token poll failed" }, { status });
  }
}

export async function GET(request) {
  const limited = rateLimitPoll(request);
  if (limited) return limited;
  const { searchParams } = new URL(request.url);
  return handlePoll(searchParams.get("state"), { modalShape: false });
}

export async function POST(request) {
  const limited = rateLimitPoll(request);
  if (limited) return limited;
  const { searchParams } = new URL(request.url);
  const body = await readBody(request);
  if (body && typeof body === "object" && ("deviceCode" in body || "codeVerifier" in body)) {
    const state = body.state || body.deviceCode || searchParams.get("state");
    return handlePoll(state, { modalShape: true });
  }
  const state = body?.state || searchParams.get("state");
  return handlePoll(state, { modalShape: false });
}
