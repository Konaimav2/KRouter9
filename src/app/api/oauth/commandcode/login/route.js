import { NextResponse } from "next/server";
import { startCommandCodeLogin } from "@/lib/oauth/commandcodeAuth.js";

export async function GET(request) {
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
