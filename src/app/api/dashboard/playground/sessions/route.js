import { NextResponse } from "next/server";
import { getPlaygroundSessions, savePlaygroundSessions } from "@/lib/localDb";
import { validatePlaygroundSessionBulk } from "@/lib/playgroundSessions.js";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const sessions = await getPlaygroundSessions();
    return NextResponse.json({ sessions });
  } catch (error) {
    console.log("Error fetching playground sessions:", error);
    return NextResponse.json({ error: "Failed to fetch playground sessions" }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const body = await request.json().catch(() => null);
    const result = validatePlaygroundSessionBulk(body?.sessions);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }
    const sessions = await savePlaygroundSessions(result.sessions);
    return NextResponse.json({ sessions, count: sessions.length });
  } catch (error) {
    console.log("Error importing playground sessions:", error);
    return NextResponse.json({ error: "Failed to import playground sessions" }, { status: 500 });
  }
}
