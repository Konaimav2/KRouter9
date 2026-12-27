// Formatting helpers for the Usage screens. Pure functions, client safe.

export function formatNumber(value) {
  if (value === null || value === undefined || value === "") return "N/A";
  const n = Number(value);
  if (!Number.isFinite(n)) return "N/A";
  return new Intl.NumberFormat().format(n);
}

// Chart Y-axis tick labels use the same compact-token formatter as usage
// tables. Covers billions/trillions and boundary rounding (issue #5670: a
// value whose rounded form reaches "1000.0M" promotes into "1.0B" instead
// of printing a 4+ digit mantissa that clips on the axis).
const COMPACT_UNITS = [
  { value: 1e12, suffix: "T" },
  { value: 1e9, suffix: "B" },
  { value: 1e6, suffix: "M" },
  { value: 1e3, suffix: "k" },
];

export function formatCompact(value) {
  if (value === null || value === undefined || value === "") return "N/A";
  const n = Number(value);
  if (!Number.isFinite(n)) return "N/A";
  if (n === 0) return "0";
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";

  for (let i = 0; i < COMPACT_UNITS.length; i++) {
    const { value: unitValue, suffix } = COMPACT_UNITS[i];
    if (abs >= unitValue) {
      const scaled = abs / unitValue;
      if (Number(scaled.toFixed(1)) >= 1000 && i > 0) {
        const upper = COMPACT_UNITS[i - 1];
        return `${sign}${(abs / upper.value).toFixed(1)}${upper.suffix}`;
      }
      return `${sign}${scaled.toFixed(1)}${suffix}`;
    }
  }

  return String(Math.round(n));
}

export function formatCost(value) {
  if (value === null || value === undefined || value === "") return "N/A";
  const n = Number(value);
  if (!Number.isFinite(n)) return "N/A";
  if (n !== 0 && Math.abs(n) < 0.01) return `$${n.toFixed(4)}`;
  return `$${n.toFixed(2)}`;
}

export function formatTimestamp(value) {
  if (!value) return "Not recorded";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "Not recorded";
  return date.toLocaleString();
}

export function formatClock(value) {
  if (!value) return "N/A";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "N/A";
  return date.toLocaleTimeString();
}

export function formatDurationMs(ms) {
  if (ms === null || ms === undefined || ms === "") return "N/A";
  const n = Number(ms);
  if (!Number.isFinite(n)) return "N/A";
  if (n < 1000) return `${Math.round(n)} ms`;
  return `${(n / 1000).toFixed(2)} s`;
}

export function formatAgo(ms) {
  if (ms === null || ms === undefined) return "Not recorded";
  const seconds = Math.max(0, Math.floor(ms / 1000));
  if (seconds < 5) return "just now";
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export function toLocalDateTimeInput(value) {
  if (!value) return "";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export function tokenTotalsOf(tokens) {
  const t = tokens && typeof tokens === "object" ? tokens : {};
  const prompt = Number(t.prompt_tokens ?? t.input_tokens ?? 0) || 0;
  const completion = Number(t.completion_tokens ?? t.output_tokens ?? 0) || 0;
  const cached = Number(t.cached_tokens ?? t.cache_read_input_tokens ?? 0) || 0;
  const cacheCreation = Number(t.cache_creation_input_tokens ?? 0) || 0;
  return { prompt, completion, cached, cacheCreation };
}

export function latencyTextOf(detail) {
  const latency = detail?.latency;
  if (!latency || typeof latency !== "object") return "N/A";
  const candidate =
    latency.total ??
    latency.totalMs ??
    latency.duration ??
    latency.durationMs ??
    latency.ttft ??
    latency.ttftMs;
  if (candidate === null || candidate === undefined) return "N/A";
  return formatDurationMs(candidate);
}
