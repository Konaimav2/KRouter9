"use client";

import { useCallback, useEffect, useState } from "react";
import PropTypes from "prop-types";
import {
  Drawer,
  Button,
  Input,
  Select,
  Toggle,
  LoadFailedState,
  Loading,
} from "@/shared/components";
import { useNotificationStore } from "@/store/notificationStore";
import { connectionLabel } from "../quotaUtils";

export default function EditAccountDrawer({ open, connection, proxyPools = [], poolsError = "", onClose, onSaved }) {
  const [form, setForm] = useState({ name: "", isActive: true, proxyPoolId: "" });
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [reloadTick, setReloadTick] = useState(0);

  const successToast = useNotificationStore((s) => s.success);
  const errorToast = useNotificationStore((s) => s.error);

  const connectionId = connection?.id || "";

  const loadFresh = useCallback(async () => {
    if (!open || !connectionId) return;
    setLoading(true);
    setLoadError("");
    setError("");
    try {
      const res = await fetch(`/api/providers/${connectionId}`, { cache: "no-store" });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
      const fresh = data?.connection || connection;
      setForm({
        name: fresh?.name || fresh?.displayName || "",
        isActive: fresh ? fresh.isActive !== false : true,
        proxyPoolId: fresh?.providerSpecificData?.proxyPoolId || fresh?.proxyPoolId || "",
      });
    } catch (err) {
      setLoadError(err?.message || "network error");
    } finally {
      setLoading(false);
    }
  }, [open, connectionId, connection]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadFresh();
  }, [loadFresh, reloadTick]);

  const handleSave = async (event) => {
    event?.preventDefault?.();
    if (saving) return;
    if (!form.name.trim()) {
      setError("Name is required.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const payload = {
        name: form.name.trim(),
        isActive: form.isActive === true,
      };
      if (!poolsError) payload.proxyPoolId = form.proxyPoolId || "__none__";
      const res = await fetch(`/api/providers/${connectionId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const message = data?.error || `Save failed (HTTP ${res.status}).`;
        setError(message);
        errorToast(message, "Account not updated");
        return;
      }
      successToast(`${form.name.trim()} was updated.`, "Account saved");
      onSaved?.(data?.connection || null);
      onClose?.();
    } catch (err) {
      const message = `Save failed: ${err?.message || "network error"}.`;
      setError(message);
      errorToast(message, "Account not updated");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Drawer
      open={open}
      onClose={() => {
        if (!saving) onClose?.();
      }}
      title={connection ? `Edit ${connectionLabel(connection)}` : "Edit account"}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="edit-account-form" disabled={saving || loading || Boolean(loadError)}>
            {saving ? "Saving..." : "Save changes"}
          </Button>
        </>
      }
    >
      {loading ? <Loading label="Loading account" rows={3} /> : null}
      {!loading && loadError ? (
        <LoadFailedState
          title="Account could not be loaded"
          message={`${loadError}. Retry before editing so existing values are not overwritten.`}
          onRetry={() => setReloadTick((tick) => tick + 1)}
          retrying={loading}
        />
      ) : null}
      {!loading && !loadError ? (
        <form id="edit-account-form" onSubmit={handleSave} className="flex flex-col gap-4">
          <Input
            label="Name"
            value={form.name}
            onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))}
            required
          />
          <Select
            label="Proxy pool"
            value={form.proxyPoolId}
            onChange={(event) => setForm((prev) => ({ ...prev, proxyPoolId: event.target.value }))}
            disabled={Boolean(poolsError)}
            helper={
              poolsError
                ? `Proxy pools could not be loaded (${poolsError}). The current binding is kept unchanged.`
                : "Requests from this account route through the selected pool when bound."
            }
          >
            <option value="">None</option>
            {proxyPools.map((pool) => (
              <option key={pool.id} value={pool.id}>
                {pool.name || pool.id}
              </option>
            ))}
          </Select>
          <Toggle
            id="edit-account-active"
            checked={form.isActive}
            onChange={(next) => setForm((prev) => ({ ...prev, isActive: next }))}
            label="Account is active"
          />
          {error ? (
            <p role="alert" className="m-0 rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-wash)] px-3 py-2 text-sm text-[var(--danger)]">
              {error}
            </p>
          ) : null}
        </form>
      ) : null}
    </Drawer>
  );
}

EditAccountDrawer.propTypes = {
  open: PropTypes.bool.isRequired,
  connection: PropTypes.object,
  proxyPools: PropTypes.array,
  poolsError: PropTypes.string,
  onClose: PropTypes.func,
  onSaved: PropTypes.func,
};
