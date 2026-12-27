// Pure helpers shared by the Providers list and detail pages: status-filter
// vocabulary (list filter chips + the Add Endpoint confirmation), and
// readable `custom-<slug>` URLs for custom OpenAI/Anthropic-compatible
// endpoints (F16-routes) so bookmarks survive a rename and stay more
// readable than a raw node id.

export const STATUS_FILTER_OPTIONS = [
  { value: "all", label: "All" },
  { value: "active", label: "Active" },
  { value: "inactive", label: "Inactive" },
  { value: "none", label: "No connection" },
];

// noAuth providers (e.g. free proxies) are always usable even though they
// never have a stored connection record, so they never fall into "none".
export function getConnectionStatus(stats, isNoAuth = false) {
  if (isNoAuth) return "active";
  if (!stats || stats.total === 0) return "none";
  return stats.allDisabled ? "inactive" : "active";
}

// Health-tile ids ("connected"/"disabled") predate the select vocabulary
// ("active"/"inactive"/"none"); alias them so both controls filter identically.
const STATUS_FILTER_ALIASES = { connected: "active", disabled: "inactive" };

export function matchesStatusFilter(statusFilter, stats, isNoAuth = false) {
  if (statusFilter === "all") return true;
  const normalized = STATUS_FILTER_ALIASES[statusFilter] || statusFilter;
  return getConnectionStatus(stats, isNoAuth) === normalized;
}

export function buildCustomProviderDisplaySlugs(nodes = []) {
  const seen = new Map();
  return new Map(nodes.map((node) => {
    const dashedName = String(node?.name || node?.id || "custom")
      .trim()
      .replace(/\s+/g, "-");
    const base = `provider/${dashedName || "custom"}`;
    const dedupeKey = base.toLocaleLowerCase();
    const occurrence = (seen.get(dedupeKey) || 0) + 1;
    seen.set(dedupeKey, occurrence);
    return [node.id, occurrence === 1 ? base : `${base}-${occurrence}`];
  }));
}

// F16-routes: URL slugs for custom provider pages (`providers/custom-<slug>`).
// Lowercase, spaces→dashes, existing dashes preserved. No DB changes — derived
// at read time; collisions resolved deterministically in list order.
// Any character that cannot live in a single URL path segment becomes a dash, so
// a prefix pasted as a URL (`https://api.logos.com/v1`) still yields one segment
// instead of an unroutable `custom-https:/api.logos.com/v1` link.
export function sanitizeRouteSlugSegment(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "");
}

export function slugifyCustomProviderName(name) {
  return sanitizeRouteSlugSegment(name) || "custom";
}

export function buildCustomProviderRouteSlugs(nodes = []) {
  const seen = new Map();
  return new Map(nodes.map((node) => {
    const prefix = sanitizeRouteSlugSegment(node?.prefix);
    const slug = prefix || slugifyCustomProviderName(node?.name || node?.id);
    const base = `custom-${slug}`;
    const dedupeKey = base.toLowerCase();
    const occurrence = (seen.get(dedupeKey) || 0) + 1;
    seen.set(dedupeKey, occurrence);
    return [node.id, occurrence === 1 ? base : `${base}-${occurrence}`];
  }));
}

// Dual-resolve a `[id]` route param: legacy node ids match directly (existing
// bookmarks keep working), `custom-<slug>` params resolve via the route map.
// Returns the node id, or null when the param matches nothing.
export function resolveCustomProviderId(nodes = [], param) {
  if (!param) return null;
  const list = Array.isArray(nodes) ? nodes : [];
  if (list.some((node) => node?.id === param)) return param;
  const slugs = buildCustomProviderRouteSlugs(list);
  for (const [id, slug] of slugs) {
    if (slug === param) return id;
  }
  return null;
}
