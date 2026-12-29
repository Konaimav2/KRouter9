// Per-key rolling-window limits, admission activity and in-flight concurrency.
//
// Windows are rolling from "now": keyActivity rows for request counts and
// usageHistory token sums for the daily token cap. All limits are opt-in
// (0 = unlimited) so existing keys keep their behaviour.
import { getAdapter } from "@/lib/db/driver.js";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const ACTIVITY_RETENTION_MS = 35 * DAY_MS;

function concurrencyMap() {
  if (!globalThis.__kr9KeyConcurrency) globalThis.__kr9KeyConcurrency = new Map();
  return globalThis.__kr9KeyConcurrency;
}

export async function checkKeyAdmissionLimits(keyRow) {
  if (!keyRow?.id) return { ok: true };
  const db = await getAdapter();
  const now = Date.now();

  const perHourLimit = Number(keyRow.perHourLimit) || 0;
  if (perHourLimit > 0) {
    const since = new Date(now - HOUR_MS).toISOString();
    const row = db.get(
      `SELECT COUNT(*) AS c FROM keyActivity WHERE keyId = ? AND ts >= ?`,
      [keyRow.id, since]
    );
    if ((Number(row?.c) || 0) >= perHourLimit) {
      return {
        ok: false,
        message: `API key hourly request limit exceeded (${perHourLimit}/hour)`,
        retryAfterSec: Math.ceil(HOUR_MS / 1000),
      };
    }
  }

  const perDayLimit = Number(keyRow.perDayLimit) || 0;
  if (perDayLimit > 0) {
    const since = new Date(now - DAY_MS).toISOString();
    const row = db.get(
      `SELECT COUNT(*) AS c FROM keyActivity WHERE keyId = ? AND ts >= ?`,
      [keyRow.id, since]
    );
    if ((Number(row?.c) || 0) >= perDayLimit) {
      return {
        ok: false,
        message: `API key daily request limit exceeded (${perDayLimit}/day)`,
        retryAfterSec: Math.ceil(DAY_MS / 1000),
      };
    }
  }

  const perDayTokenLimit = Number(keyRow.perDayTokenLimit) || 0;
  if (perDayTokenLimit > 0 && keyRow.key) {
    const since = new Date(now - DAY_MS).toISOString();
    const row = db.get(
      `SELECT COALESCE(SUM(COALESCE(promptTokens, 0) + COALESCE(completionTokens, 0)), 0) AS total
       FROM usageHistory WHERE apiKey = ? AND timestamp >= ?`,
      [keyRow.key, since]
    );
    if ((Number(row?.total) || 0) >= perDayTokenLimit) {
      return {
        ok: false,
        message: `API key daily token limit exceeded (${perDayTokenLimit}/day)`,
        retryAfterSec: Math.ceil(DAY_MS / 1000),
      };
    }
  }

  return { ok: true };
}

export async function recordKeyAdmission(keyId) {
  if (!keyId) return;
  try {
    const db = await getAdapter();
    const nowIso = new Date().toISOString();
    db.run(`INSERT INTO keyActivity(keyId, ts) VALUES(?, ?)`, [keyId, nowIso]);
    const cutoff = new Date(Date.now() - ACTIVITY_RETENTION_MS).toISOString();
    db.run(`DELETE FROM keyActivity WHERE ts < ?`, [cutoff]);
  } catch {
    // Activity bookkeeping is best-effort; it must never break chat traffic.
  }
}

export function acquireConcurrencySlot(keyId, limit) {
  const max = Number(limit) || 0;
  if (!keyId || max <= 0) return { ok: true, release: () => {} };
  const map = concurrencyMap();
  const current = map.get(keyId) || 0;
  if (current >= max) return { ok: false, current, max };
  map.set(keyId, current + 1);
  let released = false;
  return {
    ok: true,
    release: () => {
      if (released) return;
      released = true;
      const next = (map.get(keyId) || 1) - 1;
      if (next <= 0) map.delete(keyId);
      else map.set(keyId, next);
    },
  };
}

export function resetConcurrencySlots(keyId = null) {
  const map = concurrencyMap();
  if (keyId) map.delete(keyId);
  else map.clear();
}

// Hold the concurrency slot until the response body closes, errors or cancels.
// Non-body responses release immediately before returning.
export function attachReleaseToResponse(response, release) {
  if (typeof release !== "function" || !response) return response;
  if (!response.body) {
    release();
    return response;
  }
  const reader = response.body.getReader();
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    release();
  };
  const stream = new ReadableStream({
    async pull(controller) {
      try {
        const { value, done } = await reader.read();
        if (done) {
          finish();
          controller.close();
          return;
        }
        controller.enqueue(value);
      } catch (error) {
        finish();
        controller.error(error);
      }
    },
    cancel(reason) {
      finish();
      try {
        return reader.cancel(reason);
      } catch {
        return undefined;
      }
    },
  });
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  return new Response(stream, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
