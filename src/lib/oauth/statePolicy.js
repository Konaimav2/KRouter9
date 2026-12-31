// Providers whose callbacks never carry a state we issued.
//
// cline/clinepass: the browser callback cannot echo `state`; the client posts
//   `state: null` and the exchange has always worked without it.
// kimchi: bare-token exchange, no PKCE and no state round-trip.
//
// These keep the pre-W3 behaviour (no attempt to consume). The gate protects the
// authorize → exchange flows that do round-trip a state; it must not turn a
// working connect into a 400.
export const STATE_EXEMPT_PROVIDERS = new Set(["cline", "clinepass", "kimchi"]);

export function isStateGatedProvider(provider) {
  return !STATE_EXEMPT_PROVIDERS.has(provider);
}
