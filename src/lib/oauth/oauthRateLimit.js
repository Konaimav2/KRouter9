// Per-IP rate limits for the OAuth login-start/poll endpoints.
// Key derivation is the same trusted-peer IP logic as login/reveal
// (getClientIp), and buckets use the fixed-window store shared with the
// reveal endpoints. Separate keyspaces + generous poll limits keep an
// interactive sign-in flow working while bounding state churn and load.
import { getClientIp } from "@/lib/auth/loginLimiter.js";
import { checkWindowRateLimit } from "@/lib/revealRateLimit.js";

export const OAUTH_START_RATE_LIMIT = 20;
export const OAUTH_POLL_RATE_LIMIT = 120;
export const OAUTH_RATE_WINDOW_MS = 60_000;

export function checkOAuthRateLimit(request, scope, kind = "start") {
  const ip = getClientIp(request);
  const limit = kind === "poll" ? OAUTH_POLL_RATE_LIMIT : OAUTH_START_RATE_LIMIT;
  return checkWindowRateLimit(`oauth:${scope}:${ip}`, {
    limit,
    windowMs: OAUTH_RATE_WINDOW_MS,
  });
}
