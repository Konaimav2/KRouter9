import { getAdapter } from "../driver.js";
import { parseJson, stringifyJson } from "../helpers/jsonCol.js";

const DEFAULT_MITM_ROUTER_BASE = "http://localhost:20128";
const DEFAULT_HEADROOM_URL = process.env.HEADROOM_URL || "http://localhost:8787";

function envInt(name, fallback) {
  const n = Number(process.env?.[name]);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

const DEFAULT_SETTINGS = {
  cloudEnabled: false,
  tunnelEnabled: false,
  tunnelUrl: "",
  tunnelProvider: "cloudflare",
  tailscaleEnabled: false,
  tailscaleUrl: "",
  stickyRoundRobinLimit: 3,
  // Sticky fallback TTL (ms): after a failover, stick to the working
  // connection for this long (fallback + round-robin). 0 disables.
  stickyFallbackTtlMs: (() => {
    const raw = Number(process.env?.STICKY_FALLBACK_TTL_MS);
    return Number.isFinite(raw) && raw >= 0 ? Math.floor(raw) : 5 * 60 * 1000;
  })(),
  providerStrategies: {},
  quotaAwareSelection: true,
  quotaCacheTtlMs: 45000,
  quotaAwareProviders: ["claude", "codex"],
  quotaVisibility: {},
  comboStrategy: "fallback",
  comboStickyRoundRobinLimit: 1,
  comboStrategies: {},
  capacityAdapter: {
    vision: { enabled: true, roundRobin: false, models: [] },
    pdf: { enabled: false, roundRobin: false, models: [] },
    audioInput: { enabled: true, roundRobin: false, models: [] },
    videoInput: { enabled: false, roundRobin: false, models: [] },
  },
  requireLogin: true,
  requireApiKey: true,
  tunnelDashboardAccess: true,
  authMode: "password",
  ssoType: "oidc",
  oidcIssuerUrl: "",
  oidcClientId: "",
  oidcClientSecret: "",
  oidcScopes: "openid profile email",
  oidcLoginLabel: "Sign in with OIDC",
  samlEntryPoint: "",
  samlIssuer: "urn:krouter9:sp",
  samlCert: "",
  samlLoginLabel: "Sign in with SAML SSO",
  samlAttributeEmail: "email",
  samlAttributeName: "name",
  enableObservability: true,
  observabilityMaxRecords: 1000,
  observabilityBatchSize: 20,
  observabilityFlushIntervalMs: 5000,
  observabilityMaxJsonSize: 5,
  // P3 memory caps (configurable; env override wins).
  observabilityBodyCapBytes: envInt("OBSERVABILITY_BODY_CAP_BYTES", 262144),
  observabilityBufferBytes: envInt("OBSERVABILITY_BUFFER_BYTES", 8 * 1024 * 1024),
  streamAccumulateCapBytes: envInt("STREAM_ACCUMULATE_CAP_BYTES", 65536),
  circuitBreakerTtlMs: envInt("CIRCUIT_BREAKER_TTL_MS", 30 * 60 * 1000),
  antigravityCacheTtlMs: envInt("ANTIGRAVITY_CACHE_TTL_MS", 10 * 60 * 1000),
  rateLimitMapCap: envInt("RATE_LIMIT_MAP_CAP", 10000),
  outboundProxyEnabled: false,
  outboundProxyUrl: "",
  outboundNoProxy: "",
  mitmRouterBaseUrl: DEFAULT_MITM_ROUTER_BASE,
  dnsToolEnabled: {},
  rtkEnabled: true,
  guardrailsEnabled: false,
  guardrailMaskCredentials: true,
  guardrailMaskPII: false,
  guardrailBlockInjection: false,
  headroomEnabled: false,
  headroomUrl: DEFAULT_HEADROOM_URL,
  headroomCompressUserMessages: false,
  headroomTimeoutMs: 3000,
  cavemanEnabled: false,
  cavemanLevel: "full",
  // Explicit opt-in for wenyan (classical Chinese) levels; without it the
  // gateway falls back to "ultra" so replies keep the user's language.
  cavemanWenyanOptIn: false,
  ponytailEnabled: false,
  ponytailLevel: "full",
  pxpipeEnabled: false,
  pxpipeAutoInstall: true,
  pxpipeMinChars: 25000,
  pxpipeTimeoutMs: 15000,
  // Per-provider user header overrides applied at dispatch: { [providerId]: { headers: {..} } }
  providerOverrides: {},
};

async function readRaw() {
  const db = await getAdapter();
  const row = db.get(`SELECT data FROM settings WHERE id = 1`);
  return row ? parseJson(row.data, {}) : {};
}

// Merge raw settings with defaults; backward-compat for missing keys
export function mergeWithDefaults(raw) {
  const merged = { ...DEFAULT_SETTINGS, ...(raw || {}) };
  for (const [key, defVal] of Object.entries(DEFAULT_SETTINGS)) {
    if (merged[key] === undefined) {
      if (
        key === "outboundProxyEnabled" &&
        typeof merged.outboundProxyUrl === "string" &&
        merged.outboundProxyUrl.trim()
      ) {
        merged[key] = true;
      } else {
        merged[key] = defVal;
      }
    }
  }
  return merged;
}

export async function getSettings() {
  const raw = await readRaw();
  return mergeWithDefaults(raw);
}

// In-process TTL cache for the hot path: getSettings() runs 2-4x per request
// (DB SELECT + JSON parse + full defaults spread each time). Stale reads are
// bounded by SETTINGS_CACHE_TTL_MS; writers must call invalidateSettingsCache().
const SETTINGS_CACHE_TTL_MS = 2000;
let cachedSettings = null;
let cachedSettingsAt = 0;

export async function getCachedSettings() {
  const now = Date.now();
  if (cachedSettings && now - cachedSettingsAt < SETTINGS_CACHE_TTL_MS) {
    return cachedSettings;
  }
  cachedSettings = await getSettings();
  cachedSettingsAt = now;
  return cachedSettings;
}

export function invalidateSettingsCache() {
  cachedSettings = null;
  cachedSettingsAt = 0;
}

// Atomic read-merge-write inside transaction (prevents losing concurrent updates)
export async function updateSettings(updates) {
  const db = await getAdapter();
  let next;
  db.transaction(function () {
    const row = db.get(`SELECT data FROM settings WHERE id = 1`);
    const current = row ? parseJson(row.data, {}) : {};
    next = { ...current, ...updates };
    db.run(
      `INSERT INTO settings(id, data) VALUES(1, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data`,
      [stringifyJson(next)],
    );
  });
  invalidateSettingsCache();
  return mergeWithDefaults(next);
}

export async function isCloudEnabled() {
  const settings = await getSettings();
  return settings.cloudEnabled === true;
}

export async function getCloudUrl() {
  const settings = await getSettings();
  return (
    settings.cloudUrl ||
    process.env.CLOUD_URL ||
    process.env.NEXT_PUBLIC_CLOUD_URL ||
    ""
  );
}

export async function exportSettings() {
  return await readRaw();
}
