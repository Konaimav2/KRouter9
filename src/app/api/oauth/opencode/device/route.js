import { NextResponse } from "next/server";
import { startOpenCodeDeviceFlow } from "@/lib/oauth/opencodeDevice.js";
import { checkOAuthRateLimit } from "@/lib/oauth/oauthRateLimit.js";

export async function GET(request) {
  const rl = checkOAuthRateLimit(request, "opencode-device");
  if (!rl.ok) {
    return NextResponse.json(
      { error: "Too many sign-in attempts. Try again shortly." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } },
    );
  }
  try {
    const data = await startOpenCodeDeviceFlow();
    return NextResponse.json(data);
  } catch (error) {
    const status = Number(error?.status) || 500;
    return NextResponse.json({ error: error?.message || "OpenCode device authorization failed" }, { status });
  }
}
