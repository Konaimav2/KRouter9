import { NextResponse } from "next/server";
import { getSettings, updateSettings } from "@/lib/localDb.js";
import { recentWebhookEvents, dispatchWebhook } from "@/lib/webhookDispatcher.js";
import { isMaskedSecret, maskSecretValue } from "@/lib/secretMask.js";
import { parseWebhookDispatcher } from "@/lib/settingsSecrets.js";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

// GET /api/webhooks — dispatcher config (secret masked) + recent delivery log
export async function GET() {
  const settings = await getSettings();
  const cfg = parseWebhookDispatcher(settings.webhookDispatcher);
  const safeCfg = {
    ...cfg,
    secret: cfg.secret ? maskSecretValue(cfg.secret) : "",
  };
  return NextResponse.json(
    { config: safeCfg, hasSecret: !!cfg.secret, recent: recentWebhookEvents() },
    { headers: NO_STORE_HEADERS }
  );
}

// POST /api/webhooks — set config {url, secret?, events[]} | {test: true}
export async function POST(req) {
  const b = await req.json();
  if (b.test) {
    await dispatchWebhook("test", { message: "KRouter9 webhook test" });
    return NextResponse.json({ ok: true, tested: true }, { headers: NO_STORE_HEADERS });
  }
  if (!b.url) return NextResponse.json({ error: "url required" }, { status: 400 });
  const existing = parseWebhookDispatcher((await getSettings()).webhookDispatcher);
  const secret = isMaskedSecret(b.secret)
    ? (existing.secret || "")
    : (b.secret || "");
  await updateSettings({
    webhookDispatcher: JSON.stringify({
      url: b.url,
      secret,
      events: b.events || ["account_error", "quota", "credit_low", "fallback"],
    }),
  });
  return NextResponse.json({ ok: true }, { headers: NO_STORE_HEADERS });
}

// DELETE /api/webhooks — clear config
export async function DELETE() {
  await updateSettings({ webhookDispatcher: JSON.stringify({ url: "", events: [] }) });
  return NextResponse.json({ ok: true }, { headers: NO_STORE_HEADERS });
}
