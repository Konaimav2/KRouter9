import { NextResponse } from "next/server";
import { startCommandCodeLogin } from "@/lib/oauth/commandcodeAuth.js";

/**
 * OAuthModal device-flow entry point for the Command Code dashboard sign-in.
 * The modal opens `verification_uri_complete` (the studio URL) and polls `/poll`
 * with our state token; no upstream device code exists.
 */
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const callbackParam = searchParams.has("callback")
      ? searchParams.get("callback")
      : undefined;
    const login = startCommandCodeLogin({
      requestUrl: request.url,
      callbackParam,
    });
    return NextResponse.json({
      ...login,
      device_code: login.state,
      verification_uri_complete: login.authorize_url,
      expires_in: 600,
      interval: 2,
    });
  } catch (error) {
    const status = Number(error?.status) || 500;
    return NextResponse.json(
      { error: error?.message || "Failed to start Command Code sign-in" },
      { status },
    );
  }
}
