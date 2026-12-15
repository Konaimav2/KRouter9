import { NextResponse } from "next/server";
import { startOpenCodeDeviceFlow } from "@/lib/oauth/opencodeDevice.js";

export async function GET() {
  try {
    const data = await startOpenCodeDeviceFlow();
    return NextResponse.json(data);
  } catch (error) {
    const status = Number(error?.status) || 500;
    return NextResponse.json({ error: error?.message || "OpenCode device authorization failed" }, { status });
  }
}
