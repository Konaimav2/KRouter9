import { COMMANDCODE_RELAY_SCRIPT } from "@/lib/oauth/commandcodeRelayScript.js";

export async function GET() {
  return new Response(COMMANDCODE_RELAY_SCRIPT, {
    status: 200,
    headers: {
      "Content-Type": "text/javascript; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
