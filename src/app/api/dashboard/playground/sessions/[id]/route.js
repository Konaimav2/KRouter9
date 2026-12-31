import { NextResponse } from "next/server";
import { getPlaygroundSession, savePlaygroundSession, deletePlaygroundSession } from "@/lib/localDb";
import { isValidSessionId, validatePlaygroundSession } from "@/lib/playgroundSessions.js";

export const dynamic = "force-dynamic";

export async function GET(request, { params }) {
  try {
    const { id } = await params;
    if (!isValidSessionId(id)) {
      return NextResponse.json({ error: "Invalid session id" }, { status: 400 });
    }
    const session = await getPlaygroundSession(id);
    if (!session) return NextResponse.json({ error: "Session not found" }, { status: 404 });
    return NextResponse.json({ session });
  } catch (error) {
    console.log("Error fetching playground session:", error);
    return NextResponse.json({ error: "Failed to fetch playground session" }, { status: 500 });
  }
}

export async function PUT(request, { params }) {
  try {
    const { id } = await params;
    if (!isValidSessionId(id)) {
      return NextResponse.json({ error: "Invalid session id" }, { status: 400 });
    }
    const body = await request.json().catch(() => null);
    const candidate = body?.session ?? body;
    const result = validatePlaygroundSession(candidate, id);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }
    const session = await savePlaygroundSession(result.session);
    return NextResponse.json({ session });
  } catch (error) {
    console.log("Error saving playground session:", error);
    return NextResponse.json({ error: "Failed to save playground session" }, { status: 500 });
  }
}

export async function DELETE(request, { params }) {
  try {
    const { id } = await params;
    if (!isValidSessionId(id)) {
      return NextResponse.json({ error: "Invalid session id" }, { status: 400 });
    }
    await deletePlaygroundSession(id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.log("Error deleting playground session:", error);
    return NextResponse.json({ error: "Failed to delete playground session" }, { status: 500 });
  }
}
