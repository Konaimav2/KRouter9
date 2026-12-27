"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button, Drawer, Input, LoadFailedState, Loading } from "@/shared/components";
import { useNotificationStore } from "@/store/notificationStore";

/**
 * Per-provider header overrides side sheet. Reads GET and saves PUT
 * /api/providers/[id]/overrides with { headers }.
 */
export default function OverridesDrawer({ open, providerId, providerName, onClose }) {
  const notify = useNotificationStore.getState();
  const counterRef = useRef(0);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [retrying, setRetrying] = useState(false);
  const [builtinHeaders, setBuiltinHeaders] = useState({});
  const [rows, setRows] = useState([]);

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  const fetchOverrides = useCallback(async () => {
    const res = await fetch(`/api/providers/${encodeURIComponent(providerId)}/overrides`, {
      cache: "no-store",
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Could not load header overrides.");
    return {
      headers: data.headers && typeof data.headers === "object" ? data.headers : {},
      builtinHeaders: data.builtinHeaders && typeof data.builtinHeaders === "object" ? data.builtinHeaders : {},
    };
  }, [providerId]);

  useEffect(() => {
    let alive = true;
    fetchOverrides()
      .then((data) => {
        if (!alive) return;
        setBuiltinHeaders(data.builtinHeaders);
        setRows(
          Object.entries(data.headers).map(([name, value]) => ({
            key: `row-${counterRef.current++}`,
            name,
            value: String(value ?? ""),
          }))
        );
        setLoadError("");
        setLoading(false);
      })
      .catch((error) => {
        if (!alive) return;
        setLoadError(error.message || "Could not load header overrides.");
        setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [fetchOverrides]);

  const retryLoad = async () => {
    setRetrying(true);
    setLoading(true);
    setLoadError("");
    try {
      const data = await fetchOverrides();
      setBuiltinHeaders(data.builtinHeaders);
      setRows(
        Object.entries(data.headers).map(([name, value]) => ({
          key: `row-${counterRef.current++}`,
          name,
          value: String(value ?? ""),
        }))
      );
    } catch (error) {
      setLoadError(error.message || "Could not load header overrides.");
    } finally {
      setLoading(false);
      setRetrying(false);
    }
  };

  const updateRow = (key, field, value) => {
    setRows((prev) => prev.map((row) => (row.key === key ? { ...row, [field]: value } : row)));
  };

  const addRow = () => {
    setRows((prev) => [...prev, { key: `row-${counterRef.current++}`, name: "", value: "" }]);
  };

  const removeRow = (key) => {
    setRows((prev) => prev.filter((row) => row.key !== key));
  };

  const handleSave = async (event) => {
    event.preventDefault();
    if (saving) return;
    const headers = {};
    for (const row of rows) {
      const name = row.name.trim();
      if (!name) continue;
      headers[name] = row.value;
    }
    setSaving(true);
    setSaveError("");
    try {
      const res = await fetch(`/api/providers/${encodeURIComponent(providerId)}/overrides`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ headers }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSaveError(data.error || "Could not save header overrides.");
        setSaving(false);
        return;
      }
      notify.success(
        Object.keys(headers).length > 0
          ? `Header overrides saved for ${providerName}.`
          : `Header overrides cleared for ${providerName}.`
      );
      onClose();
    } catch {
      setSaveError("Could not save header overrides. Check the gateway and try again.");
    } finally {
      setSaving(false);
    }
  };

  const builtinEntries = Object.entries(builtinHeaders);

  return (
    <Drawer
      open={open}
      onClose={() => !saving && onClose()}
      title={`Header overrides: ${providerName}`}
      footer={
        loading || loadError ? (
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" form="overrides-form" disabled={saving}>
              {saving ? "Saving..." : "Save headers"}
            </Button>
          </>
        )
      }
    >
      {loading ? (
        <Loading label="Loading header overrides" rows={4} />
      ) : loadError ? (
        <LoadFailedState
          title="Could not load header overrides"
          message={loadError}
          onRetry={retryLoad}
          retrying={retrying}
        />
      ) : (
        <form id="overrides-form" onSubmit={handleSave} className="flex min-w-0 flex-col gap-5">
          {saveError ? (
            <div role="alert" className="rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-wash)] px-3 py-2 text-sm text-[var(--text)]">
              {saveError}
            </div>
          ) : null}

          <section className="flex min-w-0 flex-col gap-2">
            <h3 className="m-0 text-xs font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
              Built-in headers
            </h3>
            {builtinEntries.length === 0 ? (
              <p className="m-0 text-sm text-[var(--text-muted)]">
                This provider sends no built-in custom headers.
              </p>
            ) : (
              <ul className="m-0 flex list-none flex-col divide-y divide-[var(--border-subtle)] rounded-[var(--radius-control)] border border-[var(--border)] p-0">
                {builtinEntries.map(([name, value]) => (
                  <li key={name} className="flex min-w-0 flex-wrap items-baseline gap-x-2 px-3 py-2">
                    <span className="data-text break-all text-xs font-medium text-[var(--text)]">{name}</span>
                    <span className="data-text min-w-0 flex-1 break-all text-xs text-[var(--text-muted)]">
                      {String(value ?? "")}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="flex min-w-0 flex-col gap-3">
            <div className="flex min-w-0 items-center justify-between gap-2">
              <h3 className="m-0 text-xs font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                Override headers
              </h3>
              <Button size="sm" variant="secondary" icon="add" onClick={addRow} disabled={saving}>
                Add header
              </Button>
            </div>
            <p className="m-0 text-xs leading-5 text-[var(--text-muted)]">
              Headers listed here replace the built-in values at request time. Reserved request headers
              such as authorization and host cannot be overridden.
            </p>
            {rows.length === 0 ? (
              <p className="m-0 rounded-[var(--radius-control)] border border-dashed border-[var(--border-strong)] px-3 py-4 text-sm text-[var(--text-muted)]">
                No overrides configured. Add a header to send a different value for this provider.
              </p>
            ) : (
              <ul className="m-0 flex list-none flex-col gap-2 p-0">
                {rows.map((row) => (
                  <li key={row.key} className="flex min-w-0 flex-col gap-2 rounded-[var(--radius-control)] border border-[var(--border)] p-2 sm:flex-row sm:items-end">
                    <Input
                      label="Header name"
                      placeholder="x-custom-header"
                      value={row.name}
                      onChange={(event) => updateRow(row.key, "name", event.target.value)}
                      wrapperClassName="min-w-0 flex-1"
                      disabled={saving}
                    />
                    <Input
                      label="Header value"
                      placeholder="value"
                      value={row.value}
                      onChange={(event) => updateRow(row.key, "value", event.target.value)}
                      wrapperClassName="min-w-0 flex-1"
                      disabled={saving}
                    />
                    <Button
                      size="sm"
                      variant="danger-ghost"
                      icon="delete"
                      className="w-11 shrink-0 px-0"
                      aria-label={`Remove override header ${row.name || "row"}`}
                      title="Remove header"
                      onClick={() => removeRow(row.key)}
                      disabled={saving}
                    />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </form>
      )}
    </Drawer>
  );
}
