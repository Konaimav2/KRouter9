import { providerCounts, getEffectiveStatus, isErrorStatus } from "@/app/(dashboard)/dashboard/providers/components/providerUtils";

/** Media kinds that expose route chains (combos) on their listing page. */
export const MEDIA_COMBO_KINDS = new Set([
  "embedding",
  "image",
  "imageToText",
  "tts",
  "stt",
  "video",
  "music",
]);

const COMBO_BASE_NAMES = {
  image: "image-combo",
  tts: "tts-combo",
  stt: "stt-combo",
  embedding: "embedding-combo",
  imageToText: "image-to-text-combo",
  video: "video-combo",
  music: "music-combo",
  webSearch: "search-combo",
  webFetch: "fetch-combo",
};

export function comboBaseName(kind) {
  return COMBO_BASE_NAMES[kind] || `${kind}-combo`;
}

export function uniqueComboName(existingNames, base) {
  const taken = new Set((existingNames || []).map((name) => String(name || "")));
  if (!taken.has(base)) return base;
  let index = 2;
  while (taken.has(`${base}-${index}`)) index += 1;
  return `${base}-${index}`;
}

export function mediaProviderStatus(provider, connections) {
  if (provider?.noAuth) return { tone: "info", label: "No key needed" };
  const stats = providerCounts(provider?.id, connections);
  if (stats.total === 0) return { tone: "neutral", label: "Needs API key" };
  if (stats.allDisabled) return { tone: "warning", label: "Disabled" };
  if (stats.error > 0 && stats.connected === 0) return { tone: "danger", label: "Error" };
  if (stats.connected > 0) return { tone: "success", label: "Connected" };
  const hasError = stats.rows.some((conn) => conn.isActive !== false && isErrorStatus(conn));
  if (hasError) return { tone: "danger", label: "Error" };
  const hasSuccess = stats.rows.some((conn) => {
    const status = getEffectiveStatus(conn);
    return conn.isActive !== false && (status === "active" || status === "success");
  });
  return hasSuccess ? { tone: "success", label: "Connected" } : { tone: "neutral", label: "Not tested" };
}

export function mediaComboListingHref(kind) {
  if (kind === "webSearch" || kind === "webFetch") return "/dashboard/media-providers/web";
  if (kind && MEDIA_COMBO_KINDS.has(kind)) return `/dashboard/media-providers/${kind}`;
  return "/dashboard/combos";
}
