import { NextResponse } from "next/server";
import { updateSettings } from "@/lib/localDb";
import { isLocalRequest } from "@/dashboardGuard";
import { hasValidCliToken, isDashboardRequestAuthorized } from "@/lib/auth/dashboardSession";

// Reset dashboard password to default by clearing the stored hash.
// Local-only (enforced by dashboardGuard and repeated here for defense-in-depth).
// Requires a real credential: a valid CLI token, or a local request carrying a
// valid dashboard JWT. requireLogin=false never satisfies reset. Never returns
// the default literal.
export async function POST(request) {
  try {
    const isCli = await hasValidCliToken(request);
    const localAuthed =
      !isCli &&
      request &&
      isLocalRequest(request) &&
      (await isDashboardRequestAuthorized(request, { allowDisabledLogin: false }));
    if (!isCli && !localAuthed) {
      return NextResponse.json({ error: "Local only: CLI token required" }, { status: 403 });
    }
    await updateSettings({ password: null });
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
