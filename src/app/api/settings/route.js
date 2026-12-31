import { NextResponse } from "next/server";
import { getSettings, updateSettings } from "@/lib/localDb";
import { applyOutboundProxyEnv } from "@/lib/network/outboundProxy";
import { resetComboRotation } from "open-sse/services/combo.js";
import { maskProxyUrl, hasProxyAuth } from "@/lib/proxyMask.js";
import {
  maskSettingsForResponse,
  stripMaskedSecretsFromPatch,
} from "@/lib/settingsSecrets.js";
import { isMaskedSecret } from "@/lib/secretMask.js";
import { isDashboardRequestAuthorized } from "@/lib/auth/dashboardSession";
import bcrypt from "bcryptjs";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const SETTINGS_RESPONSE_HEADERS = {
  "Cache-Control": "no-store"
};

// Secrets must never be mass-assigned from request body (CWE-915)
const PROTECTED_SETTING_KEYS = ["password", "mitmSudoEncrypted"];

export async function GET(request) {
  if (!(await isDashboardRequestAuthorized(request))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: SETTINGS_RESPONSE_HEADERS });
  }
  try {
    const settings = await getSettings();
    const { settings: maskedSettings, flags } = maskSettingsForResponse(settings);
    const { password, oidcClientSecret, outboundProxyUrl, mitmSudoEncrypted, ...safeSettings } = maskedSettings;
    safeSettings.oidcConfigured = !!(safeSettings.oidcIssuerUrl && safeSettings.oidcClientId && oidcClientSecret);
    if (outboundProxyUrl !== undefined) {
      safeSettings.outboundProxyUrlMasked = maskProxyUrl(outboundProxyUrl);
      safeSettings.hasOutboundProxyAuth = hasProxyAuth(outboundProxyUrl);
    }
    
    const enableRequestLogs = process.env.ENABLE_REQUEST_LOGS === "true";
    const enableTranslator = process.env.ENABLE_TRANSLATOR === "true";
    
    return NextResponse.json({ 
      ...safeSettings,
      ...flags,
      enableRequestLogs,
      enableTranslator,
      hasPassword: !!password
    }, { headers: SETTINGS_RESPONSE_HEADERS });
  } catch (error) {
    console.log("Error getting settings:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function PATCH(request) {
  if (!(await isDashboardRequestAuthorized(request))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: SETTINGS_RESPONSE_HEADERS });
  }
  try {
    const body = await request.json();

    // Strip protected secrets before any internal handling sets them
    for (const key of PROTECTED_SETTING_KEYS) delete body[key];

    const existingSettings = await getSettings();
    // Masked echoes from the GET response must never overwrite stored secrets.
    stripMaskedSecretsFromPatch(body, existingSettings);
    if (Object.prototype.hasOwnProperty.call(body, "oidcClientSecret") && isMaskedSecret(body.oidcClientSecret)) {
      delete body.oidcClientSecret;
    }

    // If updating password, hash it
    if (body.newPassword) {
      const currentHash = existingSettings.password;

      // Verify current password if it exists
      if (currentHash) {
        if (!body.currentPassword) {
          return NextResponse.json({ error: "Current password required" }, { status: 400 });
        }
        const isValid = await bcrypt.compare(body.currentPassword, currentHash);
        if (!isValid) {
          return NextResponse.json({ error: "Invalid current password" }, { status: 401 });
        }
      } else {
        // First time setting password, no current password needed
        // Allow empty currentPassword or default "123456"
        if (body.currentPassword && body.currentPassword !== "123456") {
           return NextResponse.json({ error: "Invalid current password" }, { status: 401 });
        }
      }

      const salt = await bcrypt.genSalt(10);
      body.password = await bcrypt.hash(body.newPassword, salt);
      delete body.newPassword;
      delete body.currentPassword;
    }

    if (Object.prototype.hasOwnProperty.call(body, "oidcClientSecret")) {
      if (!body.oidcClientSecret || !String(body.oidcClientSecret).trim()) {
        delete body.oidcClientSecret;
      }
    }

    // Empty/masked outbound proxy URL = keep existing secret (the GET response
    // only exposes the masked form; never persist it over the real URL).
    if (Object.prototype.hasOwnProperty.call(body, "outboundProxyUrl")) {
      const v = typeof body.outboundProxyUrl === "string" ? body.outboundProxyUrl.trim() : "";
      if (!v || v.includes("***")) delete body.outboundProxyUrl;
    }

    const settings = await updateSettings(body);

    // P3: mirror memory-cap settings to env so runtime modules (which read env
    // at use time) pick them up without a restart.
    const CAP_ENV_MAP = {
      observabilityBodyCapBytes: "OBSERVABILITY_BODY_CAP_BYTES",
      observabilityBufferBytes: "OBSERVABILITY_BUFFER_BYTES",
      streamAccumulateCapBytes: "STREAM_ACCUMULATE_CAP_BYTES",
      circuitBreakerTtlMs: "CIRCUIT_BREAKER_TTL_MS",
      circuitBreakerMaxEntries: "CIRCUIT_BREAKER_MAX_ENTRIES",
      antigravityCacheTtlMs: "ANTIGRAVITY_CACHE_TTL_MS",
      antigravityCacheMaxEntries: "ANTIGRAVITY_CACHE_MAX_ENTRIES",
      rateLimitMapCap: "RATE_LIMIT_MAP_CAP",
    };
    let memoryCapChanged = false;
    for (const [key, envName] of Object.entries(CAP_ENV_MAP)) {
      if (Object.prototype.hasOwnProperty.call(body, key)) {
        const n = Math.floor(Number(settings[key]));
        if (Number.isFinite(n) && n > 0) process.env[envName] = String(n);
        memoryCapChanged = true;
      }
    }
    if (memoryCapChanged) {
      try {
        const { resetObservabilityConfig } = await import("@/lib/db/repos/requestDetailsRepo.js");
        resetObservabilityConfig?.();
      } catch { /* noop */ }
    }

    // Apply outbound proxy settings immediately (no restart required)
    if (
      Object.prototype.hasOwnProperty.call(body, "outboundProxyEnabled") ||
      Object.prototype.hasOwnProperty.call(body, "outboundProxyUrl") ||
      Object.prototype.hasOwnProperty.call(body, "outboundNoProxy")
    ) {
      applyOutboundProxyEnv(settings);
    }

    // Invalidate combo rotation state when strategy settings change
    if (
      Object.prototype.hasOwnProperty.call(body, "comboStrategy") ||
      Object.prototype.hasOwnProperty.call(body, "comboStickyRoundRobinLimit") ||
      Object.prototype.hasOwnProperty.call(body, "comboStrategies")
    ) {
      resetComboRotation();
    }

    if (
      Object.prototype.hasOwnProperty.call(body, "claudeAutoPing") ||
      Object.prototype.hasOwnProperty.call(body, "codexAutoPing")
    ) {
      // Keep the scheduler absent when no account opted in; load its provider graph only on demand.
      import("@/shared/services/quotaAutoPing")
        .then(({ configureQuotaAutoPing }) => {
          configureQuotaAutoPing(settings);
        })
        .catch((error) => console.warn("[AutoPing] settings update failed:", error.message));
    }

    const { settings: maskedSettings, flags } = maskSettingsForResponse(settings);
    const { password, oidcClientSecret, outboundProxyUrl, mitmSudoEncrypted, ...safeSettings } = maskedSettings;
    safeSettings.oidcConfigured = !!(safeSettings.oidcIssuerUrl && safeSettings.oidcClientId && oidcClientSecret);
    if (outboundProxyUrl !== undefined) {
      safeSettings.outboundProxyUrlMasked = maskProxyUrl(outboundProxyUrl);
      safeSettings.hasOutboundProxyAuth = hasProxyAuth(outboundProxyUrl);
    }
    return NextResponse.json({ ...safeSettings, ...flags }, { headers: SETTINGS_RESPONSE_HEADERS });
  } catch (error) {
    console.log("Error updating settings:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
