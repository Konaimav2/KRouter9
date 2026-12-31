import { NextResponse } from "next/server";
import { startOpenCodeDeviceFlow } from "@/lib/oauth/opencodeDevice.js";
import { checkOAuthRateLimit } from "@/lib/oauth/oauthRateLimit.js";

/**
 * OAuthModal device-flow entry point. Returns the public device challenge plus
 * the fields the shared modal polls with: `device_code` carries our server-side
 * state token, never the upstream device code.
 */
export async function GET(request) {
  const rl = checkOAuthRateLimit(request, "opencode-device-code");
  if (!rl.ok) {
    return NextResponse.json(
      { error: "Too many sign-in attempts. Try again shortly." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } },
    );
  }
  try {
    const flow = await startOpenCodeDeviceFlow();
    return NextResponse.json({
      ...flow,
      device_code: flow.state,
      verification_uri_complete: flow.authorize_url,
      codeVerifier: "",
    });
  } catch (error) {
    const status = Number(error?.status) || 500;
    return NextResponse.json({ error: error?.message || "OpenCode device authorization failed" }, { status });
  }
}
