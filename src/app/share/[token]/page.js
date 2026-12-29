"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import Icon from "@/shared/components/Icon";
import { Button } from "@/shared/components";

function formatDate(iso) {
  if (!iso) return "Never";
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "Never" : date.toLocaleString();
}

function limitRows(limits = {}) {
  const rows = [];
  if (Number(limits.rpmLimit) > 0) rows.push(["Requests per minute", `${limits.rpmLimit}`]);
  if (Number(limits.tpmLimit) > 0) rows.push(["Tokens per minute", `${limits.tpmLimit}`]);
  if (Number(limits.perHourLimit) > 0) rows.push(["Requests per hour", `${limits.perHourLimit}`]);
  if (Number(limits.perDayLimit) > 0) rows.push(["Requests per day", `${limits.perDayLimit}`]);
  if (Number(limits.concurrencyLimit) > 0) rows.push(["Concurrent requests", `${limits.concurrencyLimit}`]);
  if (Number(limits.perDayTokenLimit) > 0) rows.push(["Tokens per day", `${limits.perDayTokenLimit}`]);
  if (Number(limits.creditLimit) > 0) rows.push(["Credit limit", `$${limits.creditLimit}`]);
  if (Number(limits.quotaLimit) > 0) rows.push(["Token quota", `${limits.quotaLimit}`]);
  return rows;
}

export default function ShareKeyPage() {
  const params = useParams();
  const token = Array.isArray(params?.token) ? params.token[0] : params?.token;
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState("");
  const [showKey, setShowKey] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!token) return;
      setLoading(true);
      setError("");
      try {
        const res = await fetch(`/api/share/${encodeURIComponent(token)}`, { cache: "no-store" });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error || "This share link is unavailable.");
        if (!cancelled) setData(body);
      } catch (e) {
        if (!cancelled) setError(e.message || "This share link is unavailable.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [token]);

  const copy = useCallback(async (text, id) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(id);
      setTimeout(() => setCopied((current) => (current === id ? "" : current)), 2000);
    } catch {
      setError("Copy failed. Select the text and copy it manually.");
    }
  }, []);

  const limits = useMemo(() => limitRows(data?.limits), [data?.limits]);
  const maskedKey = data?.key ? `${data.key.slice(0, 6)}${"•".repeat(Math.max(8, data.key.length - 10))}${data.key.slice(-4)}` : "";

  return (
    <main className="min-h-dvh bg-[var(--bg)] px-4 py-8 text-[var(--text)] sm:py-12">
      <div className="mx-auto w-full max-w-2xl">
        <div className="mb-4 flex items-center gap-2">
          <span className="grid size-9 place-items-center rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-raised)] text-[var(--accent)]">
            <Icon name="key" className="text-[20px]" />
          </span>
          <div>
            <p className="m-0 text-micro font-semibold uppercase tracking-[0.04em] text-[var(--accent)]">KRouter9</p>
            <h1 className="page-title m-0 text-title font-semibold">Shared API key</h1>
          </div>
        </div>

        {loading ? (
          <section className="rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] p-6 text-sm text-[var(--text-muted)]">Loading share link…</section>
        ) : error ? (
          <section role="alert" className="rounded-[var(--radius-surface)] border border-[var(--danger)] bg-[var(--danger-wash)] p-6 text-[var(--danger)]">
            <p className="m-0 font-semibold">Link unavailable</p>
            <p className="mb-0 mt-1 text-sm">{error}</p>
          </section>
        ) : data ? (
          <div className="space-y-4">
            {data.note ? (
              <section className="rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] p-4 text-sm">
                <p className="m-0 text-micro font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">Note</p>
                <p className="mb-0 mt-1 whitespace-pre-wrap">{data.note}</p>
              </section>
            ) : null}

            <section className="rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-panel)]">
              <p className="m-0 text-xs font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">Gateway key</p>
              <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                <code className="min-h-11 min-w-0 flex-1 break-all rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface-muted)] px-3 py-3 font-[var(--font-data)] text-xs text-[var(--text)]">
                  {showKey ? data.key : maskedKey}
                </code>
                <Button variant="secondary" icon={showKey ? "visibility_off" : "visibility"} onClick={() => setShowKey((value) => !value)}>
                  {showKey ? "Hide" : "Show"}
                </Button>
                <Button variant="secondary" icon={copied === "key" ? "check" : "content_copy"} onClick={() => copy(data.key, "key")}>
                  {copied === "key" ? "Copied" : "Copy key"}
                </Button>
              </div>
              <p className="mb-0 mt-2 text-xs text-[var(--text-muted)]">Key name: {data.keyName}. This secret grants access to the gateway. Keep it private.</p>
            </section>

            <section className="rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] p-5">
              <p className="m-0 text-xs font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">Endpoint</p>
              <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
                <code className="min-h-11 min-w-0 flex-1 break-all rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface-muted)] px-3 py-3 font-[var(--font-data)] text-xs text-[var(--text)]">{data.baseUrl}</code>
                <Button variant="secondary" icon={copied === "url" ? "check" : "content_copy"} onClick={() => copy(data.baseUrl, "url")}>
                  {copied === "url" ? "Copied" : "Copy URL"}
                </Button>
              </div>
              <p className="mb-0 mt-2 text-xs text-[var(--text-muted)]">Use this as the base URL for OpenAI-compatible clients with the shared key as the bearer token.</p>
            </section>

            <section className="rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] p-5">
              <p className="m-0 text-xs font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">Access and limits</p>
              <dl className="m-0 mt-3 grid gap-2 text-sm">
                <div className="flex items-start justify-between gap-4 border-b border-[var(--border-subtle)] pb-2">
                  <dt className="text-[var(--text-muted)]">Model access</dt>
                  <dd className="m-0 break-words text-end text-[var(--text)]">
                    {data.modelPolicy === "whitelist"
                      ? `Allowlist: ${(data.allowedModels || []).join(", ") || "(empty)"}`
                      : data.modelPolicy === "blacklist"
                        ? `Blocked: ${(data.blockedModels || []).join(", ") || "(none)"}`
                        : "All models"}
                  </dd>
                </div>
                <div className="flex items-start justify-between gap-4 border-b border-[var(--border-subtle)] pb-2">
                  <dt className="text-[var(--text-muted)]">Link expires</dt>
                  <dd className="m-0 text-end text-[var(--text)]">{formatDate(data.expiresAt)}</dd>
                </div>
                <div className="flex items-start justify-between gap-4">
                  <dt className="text-[var(--text-muted)]">Created</dt>
                  <dd className="m-0 text-end text-[var(--text)]">{formatDate(data.createdAt)}</dd>
                </div>
              </dl>
              {limits.length > 0 ? (
                <dl className="m-0 mt-4 grid gap-2 border-t border-[var(--border-subtle)] pt-3 text-sm sm:grid-cols-2">
                  {limits.map(([label, value]) => (
                    <div key={label} className="flex items-center justify-between gap-3">
                      <dt className="text-[var(--text-muted)]">{label}</dt>
                      <dd className="m-0 font-mono text-xs text-[var(--text)]">{value}</dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p className="mb-0 mt-3 text-xs text-[var(--text-muted)]">No per-key usage limits configured.</p>
              )}
            </section>
            <p className="text-center text-xs text-[var(--text-muted)]">Shared securely by KRouter9. Contact the key owner if this link stops working.</p>
          </div>
        ) : null}
      </div>
    </main>
  );
}
