import { NextResponse } from "next/server";
import {
  handleCommandCodeCallback,
  studioCorsHeaders,
} from "@/lib/oauth/commandcodeAuth.js";

export async function OPTIONS(request) {
  return new NextResponse(null, {
    status: 204,
    headers: {
      ...studioCorsHeaders(request),
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Cache-Control": "no-store",
    },
  });
}

export async function POST(request) {
  const corsHeaders = studioCorsHeaders(request);
  let payload;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400, headers: corsHeaders });
  }
  try {
    const result = await handleCommandCodeCallback(payload);
    return NextResponse.json(result, { headers: corsHeaders });
  } catch (error) {
    const status = Number(error?.status) || 500;
    return NextResponse.json(
      { error: error?.message || "Command Code sign-in callback failed" },
      { status, headers: corsHeaders },
    );
  }
}
