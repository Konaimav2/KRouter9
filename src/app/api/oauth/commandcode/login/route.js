import { NextResponse } from "next/server";
import { startCommandCodeLogin } from "@/lib/oauth/commandcodeAuth.js";
import { checkOAuthRateLimit } from "@/lib/oauth/oauthRateLimit.js";

export async function GET(request) {
  const rl = checkOAuthRateLimit(request, "commandcode-login");
  if (!rl.ok) {
    return NextResponse.json(
      { error: "Too many sign-in attempts. Try again shortly." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } },
    );
  }
  try {
    const { searchParams } = new URL(request.url);
    const callbackParam = searchParams.has("callback")
      ? searchParams.get("callback")
      : undefined;
    const response = startCommandCodeLogin({
      requestUrl: request.url,
      callbackParam,
    });
    return NextResponse.json(response);
  } catch (error) {
    const status = Number(error?.status) || 500;
    return NextResponse.json(
      { error: error?.message || "Failed to start Command Code sign-in" },
      { status },
    );
  }
}
