import { getSettings } from "@/lib/localDb.js";
import { getAmmailClientFromSettings, extractOtp } from "@/lib/automation/ammailClient.js";
import { insertAmmailOtp } from "@/lib/db/index.js";
import { getClientIp } from "@/lib/auth/loginLimiter.js";
import crypto from "crypto";
export const dynamic = "force-dynamic";

// Small per-IP failure limiter so a public webhook endpoint cannot be used to
// hammer HMAC verification indefinitely.
const webhookAttempts = new Map();
const WEBHOOK_MAX_FAILS = 20;
const WEBHOOK_WINDOW_MS = 60_000;

function checkWebhookRateLimit(ip) {
  const entry = webhookAttempts.get(ip);
  if (!entry) return false;
  if (Date.now() > entry.resetAt) {
    webhookAttempts.delete(ip);
    return false;
  }
  return entry.fails >= WEBHOOK_MAX_FAILS;
}
function recordWebhookFailure(ip) {
  if (webhookAttempts.size > 2000) {
    for (const [key, entry] of webhookAttempts) {
      if (Date.now() > entry.resetAt) webhookAttempts.delete(key);
    }
  }
  const entry = webhookAttempts.get(ip);
  if (!entry || Date.now() > entry.resetAt) {
    webhookAttempts.set(ip, { fails: 1, resetAt: Date.now() + WEBHOOK_WINDOW_MS });
    return;
  }
  entry.fails += 1;
}
function clearWebhookFailures(ip) {
  webhookAttempts.delete(ip);
}

export async function POST(req) {
  // Read the raw body once: HMAC verification must cover the exact bytes sent,
  // not a JSON re-serialization (which changes whitespace/key order).
  let rawBody = "";
  try { rawBody = await req.text(); } catch {}
  let body = {};
  try { body = rawBody ? JSON.parse(rawBody) : {}; } catch {}
  const res = {
    _status: 200,
    status(code) { this._status = code; return this; },
    json(obj) { return new Response(JSON.stringify(obj), { status: this._status, headers: { "Content-Type": "application/json" } }); },
  };
  return POST_handler({ body, rawBody, headers: req.headers }, res);
}
function verifyAmmailSignature(secret, bodyText, signatureHeader) {
    if (!secret)
        return false;
    if (!signatureHeader)
        return false;
    let sig = signatureHeader.trim();
    if (sig.toLowerCase().startsWith("sha256=")) {
        sig = sig.substring(7);
    }
    const expected = crypto.createHmac("sha256", secret).update(bodyText).digest("hex");
    try {
        const expectedBuf = Buffer.from(expected);
        const sigBuf = Buffer.from(sig);
        if (expectedBuf.length !== sigBuf.length)
            return false;
        return crypto.timingSafeEqual(expectedBuf, sigBuf);
    }
    catch (e) {
        return false;
    }
}
export async function POST_handler(req, res) {
    try {
        const headers = req.headers;
        const ip = headers && typeof headers.get === "function"
            ? getClientIp({ headers })
            : (headers?.["x-9r-real-ip"] || "unknown");
        if (checkWebhookRateLimit(ip)) {
            return res.status(429).json({ ok: false, error: "rate_limited" });
        }
        const rawBody = typeof req.rawBody === "string" ? req.rawBody : JSON.stringify(req.body || {});
        const settings = await getSettings();
        const secret = (settings.ammail_webhook_secret || "").trim();
        if (!secret) {
            return res.status(401).json({ ok: false, error: "webhook_not_configured" });
        }
        const sig = (req.headers.get ? req.headers.get("x-tempmail-signature") : req.headers["x-tempmail-signature"]) || "";
        if (!verifyAmmailSignature(secret, rawBody, sig)) {
            recordWebhookFailure(ip);
            return res.status(401).json({ ok: false, error: "invalid_signature" });
        }
        clearWebhookFailures(ip);
        let payload = req.body || {};
        const event = String(payload.event || "");
        const data = payload.data || {};
        const inbox = data.inbox || {};
        const rawMessage = data.message;
        const messageMeta = (rawMessage && typeof rawMessage === "object") ? rawMessage : {};
        let address = (inbox.address || messageMeta.delivered_to || messageMeta.to_address || "").trim().toLowerCase();
        const alias = (inbox.alias || "").trim().toLowerCase();
        const domain = address.includes("@") ? address.split("@")[1] : "";
        if (event === "webhook.test") {
            await insertAmmailOtp({
                address: address || "test@example.com",
                alias: alias || "test",
                domain,
                sender: "ammail-worker",
                subject: "Webhook test",
                otpCode: "000000",
                verifyUrl: "",
                bodyText: "Webhook test from ammail worker.",
                bodyHtml: "",
                messageShortId: "test",
                rawEventJson: JSON.stringify(payload).substring(0, 32000),
            });
            return res.json({ ok: true, stored: "test" });
        }
        if (event !== "email.received") {
            return res.json({ ok: true, ignored: event || "unknown" });
        }
        const shortId = String(messageMeta.id || "");
        const sender = String(messageMeta.from_address || messageMeta.from_name || "");
        const subject = String(messageMeta.subject || "");
        const snippet = String(messageMeta.snippet || "");
        let textBody = snippet;
        let htmlBody = "";
        // Pull full body via REST Client
        if (shortId) {
            const client = await getAmmailClientFromSettings();
            if (client.configured) {
                try {
                    const full = await client.getMessage(shortId);
                    textBody = String(full.text || textBody || "");
                    htmlBody = String(full.html || "");
                }
                catch (e) {
                    console.warn(`Failed to pull full Ammail message ${shortId}:`, e);
                }
            }
        }
        const { code, verifyUrl } = extractOtp(textBody, htmlBody, subject);
        await insertAmmailOtp({
            address,
            alias,
            domain,
            sender,
            subject,
            otpCode: code,
            verifyUrl,
            bodyText: textBody,
            bodyHtml: htmlBody,
            messageShortId: shortId,
            rawEventJson: JSON.stringify(payload).substring(0, 32000),
        });
        console.log(`Ammail OTP stored for ${address} code=${code || "-"} url=${verifyUrl ? "yes" : "-"}`);
        return res.json({ ok: true, otp: !!code, verify_url: !!verifyUrl });
    }
    catch (error) {
        console.error("Error in POST /api/automation/ammail/webhook:", error);
        return res.status(500).json({ error: error.message });
    }
}

export const runtime = "nodejs";
