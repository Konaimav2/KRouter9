// Secret handling for the free-form settings blob and related management GETs.
// Settings are stored as untyped JSON, so each feature that adds a secret key
// has to be listed here to be masked on read and preserved on masked echo.

import { maskSecretValue, isMaskedSecret } from "./secretMask.js";

export const SENSITIVE_SETTING_KEYS = [
  "ammail_api_key",
  "ammail_webhook_secret",
  "codebuddy_2captcha_api_key",
];

export function parseWebhookDispatcher(raw) {
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw || "{}");
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  if (raw && typeof raw === "object" && !Array.isArray(raw)) return raw;
  return {};
}

export function maskWebhookDispatcher(raw) {
  const cfg = parseWebhookDispatcher(raw);
  const hasSecret = !!cfg.secret;
  const masked = { ...cfg, secret: hasSecret ? maskSecretValue(cfg.secret) : "" };
  return {
    value: typeof raw === "string" ? JSON.stringify(masked) : masked,
    hasSecret,
  };
}

// Mask secret settings in place on a copy and expose has* presence flags.
export function maskSettingsForResponse(settings = {}) {
  const out = { ...(settings || {}) };
  const flags = {
    hasAmmailApiKey: !!out.ammail_api_key,
    hasAmmailWebhookSecret: !!out.ammail_webhook_secret,
    hasCodebuddy2captchaApiKey: !!out.codebuddy_2captcha_api_key,
    hasWebhookDispatcherSecret: false,
  };

  for (const key of SENSITIVE_SETTING_KEYS) {
    if (Object.prototype.hasOwnProperty.call(out, key)) {
      out[key] = out[key] ? maskSecretValue(out[key]) : "";
    }
  }

  if (Object.prototype.hasOwnProperty.call(out, "webhookDispatcher")) {
    const { value, hasSecret } = maskWebhookDispatcher(out.webhookDispatcher);
    out.webhookDispatcher = value;
    flags.hasWebhookDispatcherSecret = hasSecret;
  }

  return { settings: out, flags };
}

// Strip masked-echo secret fields from an incoming settings PATCH so the stored
// value is kept. webhookDispatcher may arrive as a JSON string or an object.
export function stripMaskedSecretsFromPatch(body, existingSettings = {}) {
  for (const key of SENSITIVE_SETTING_KEYS) {
    if (Object.prototype.hasOwnProperty.call(body, key) && isMaskedSecret(body[key])) {
      delete body[key];
    }
  }

  if (Object.prototype.hasOwnProperty.call(body, "webhookDispatcher")) {
    const rawIncoming = body.webhookDispatcher;
    const incoming = parseWebhookDispatcher(rawIncoming);
    if (isMaskedSecret(incoming.secret)) {
      const existing = parseWebhookDispatcher(existingSettings.webhookDispatcher);
      incoming.secret = existing.secret || "";
      body.webhookDispatcher = typeof rawIncoming === "string" ? JSON.stringify(incoming) : incoming;
    }
  }

  return body;
}
