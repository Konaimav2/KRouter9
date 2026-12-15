import { NextResponse } from "next/server";
import { pollCommandCodeSession } from "@/lib/oauth/commandcodeAuth.js";
import { checkOAuthRateLimit } from "@/lib/oauth/oauthRateLimit.js";

function rateLimitPoll(request) {
  const rl = checkOAuthRateLimit(request, "commandcode-poll", "poll");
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
  try {
    const result = await pollCommandCodeSession(state);
    if (modalShape) {
      if (result.status === "ok") {
        return NextResponse.json({
          success: true,
          status: "ok",
          connection: { id: result.provider.id, provider: "commandcode" },
          provider: result.provider,
        });
      }
      if (result.error) {
        return NextResponse.json({
          success: false,
          status: "pending",
          error: "expired_token",
          errorDescription: result.error,
          pending: false,
        });
      }
      return NextResponse.json({
        success: false,
        status: "pending",
        error: "authorization_pending",
        pending: true,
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
      return NextResponse.json({
        success: false,
        error: /expired|invalid/i.test(error?.message || "") ? "expired_token" : "authorization_pending",
        errorDescription: error?.message,
        pending: false,
      });
    }
    const status = Number(error?.status) || 500;
    return NextResponse.json(
      { error: error?.message || "Command Code sign-in poll failed" },
      { status },
    );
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
    return handlePoll(body.state || body.deviceCode || searchParams.get("state"), { modalShape: true });
  }
  return handlePoll(body?.state || searchParams.get("state"), { modalShape: false });
}
