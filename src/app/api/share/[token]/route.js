import { NextResponse } from "next/server";
import { getSharePageData } from "@/lib/shareLinks.js";
import { getPublicOrigin } from "@/lib/publicOrigin.js";

export const dynamic = "force-dynamic";

const NOT_FOUND_MESSAGES = {
  not_found: "This share link is unavailable.",
  expired: "This share link has expired.",
  revoked: "This share link has been revoked.",
  disabled: "This share link is no longer active.",
};

// Public handoff link: the unguessable token is the capability. Returns only
// this one key's metadata and secret, never provider credentials.
export async function GET(request, { params }) {
  try {
    const { token } = await params;
    const origin = getPublicOrigin(request);
    const result = await getSharePageData(token, origin);
    if (!result.ok) {
      const message = NOT_FOUND_MESSAGES[result.code] || "This share link is unavailable.";
      return NextResponse.json({ error: message }, { status: 404, headers: { "Cache-Control": "no-store" } });
    }
    return NextResponse.json(result.data, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.log("Error loading share link:", error);
    return NextResponse.json({ error: "Share link could not be loaded." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
