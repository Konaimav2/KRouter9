import { NextResponse } from "next/server";
import { importCommandCodeToken } from "@/lib/oauth/commandcodeAuth.js";

export async function POST(request) {
  let payload;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  try {
    const result = await importCommandCodeToken(payload);
    return NextResponse.json(result);
  } catch (error) {
    const status = Number(error?.status) || 500;
    return NextResponse.json(
      { error: error?.message || "Failed to import Command Code key" },
      { status },
    );
  }
}
