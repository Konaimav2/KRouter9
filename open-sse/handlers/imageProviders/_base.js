// Shared helpers for image provider adapters

import { fetchImageAsBase64 } from "../../translator/concerns/image.js";

export const POLL_INTERVAL_MS = 1500;
export const POLL_TIMEOUT_MS = 120000;

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Map OpenAI size to provider-specific aspect ratio
export function sizeToAspectRatio(size) {
  if (!size || typeof size !== "string") return "1:1";
  const map = {
    "1024x1024": "1:1",
    "1024x1792": "9:16",
    "1792x1024": "16:9",
    "1024x1536": "2:3",
    "1536x1024": "3:2",
  };
  return map[size] || "1:1";
}

// Fetch URL → base64 (for providers returning image URLs). Routed through the
// hardened image fetcher: DNS-pinned public-only lookup, manual redirect
// validation, image magic-byte check, byte cap and timeout. Returns null when
// the URL is rejected or the fetch fails.
export async function urlToBase64(url, options = {}) {
  const fetched = await fetchImageAsBase64(url, options);
  if (!fetched?.url) return null;
  const comma = fetched.url.indexOf(",");
  return comma >= 0 ? fetched.url.slice(comma + 1) : null;
}

export function nowSec() {
  return Math.floor(Date.now() / 1000);
}
