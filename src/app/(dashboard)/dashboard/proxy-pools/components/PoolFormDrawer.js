"use client";

import { useEffect, useState } from "react";
import PropTypes from "prop-types";
import {
  Drawer,
  Button,
  Input,
  Select,
  Toggle,
} from "@/shared/components";
import { useNotificationStore } from "@/store/notificationStore";

function createInitialState(pool) {
  return {
    name: pool?.name || "",
    type: pool?.type || "http",
    proxyUrl: "",
    noProxy: "",
    isActive: pool ? pool.isActive !== false : true,
    strictProxy: pool?.strictProxy === true,
  };
}

export default function PoolFormDrawer({ open, onClose, pool, onSaved }) {
  const editing = Boolean(pool);
  const [form, setForm] = useState(() => createInitialState(pool));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const successToast = useNotificationStore((s) => s.success);
  const errorToast = useNotificationStore((s) => s.error);

  useEffect(() => {
    if (!open) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setForm(createInitialState(pool));
    setError("");
    setSaving(false);
  }, [open, pool]);

  const setField = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));

  const typeOptions = ["http", "vercel", "cloudflare", "deno"].filter((type) => (
    type !== "deno" || !editing || pool?.type === "deno"
  ));

  const handleSave = async (event) => {
    event?.preventDefault?.();
    if (saving) return;
    if (!form.name.trim()) {
      setError("Name is required.");
      return;
    }
    if (!editing && !form.proxyUrl.trim()) {
      setError("Proxy URL is required.");
      return;
    }
    setSaving(true);
    setError("");
    const payload = {
      name: form.name.trim(),
      isActive: form.isActive === true,
      strictProxy: form.strictProxy === true,
    };
    if (!editing || form.type !== pool?.type) payload.type = form.type;
    if (form.proxyUrl.trim()) payload.proxyUrl = form.proxyUrl.trim();
    if (!editing || form.noProxy.trim() !== "") payload.noProxy = form.noProxy.trim();

    try {
      const url = editing ? `/api/proxy-pools/${pool.id}` : "/api/proxy-pools";
      const method = editing ? "PUT" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const message = data.error || `Save failed (HTTP ${res.status}).`;
        setError(message);
        errorToast(message, `${editing ? "Pool update" : "Pool creation"} failed`);
        return;
      }
      successToast(editing ? `${payload.name} was updated.` : `${payload.name} was created.`, editing ? "Proxy pool saved" : "Proxy pool added");
      onSaved?.(data.proxyPool);
      onClose?.();
    } catch (err) {
      const message = `Save failed: ${err?.message || "network error"}.`;
      setError(message);
      errorToast(message, `${editing ? "Pool update" : "Pool creation"} failed`);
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
      title={editing ? `Edit ${pool?.name || "proxy pool"}` : "Add proxy pool"}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="proxy-pool-form" disabled={saving}>
            {saving ? "Saving..." : editing ? "Save changes" : "Create pool"}
          </Button>
        </>
      }
    >
      <form id="proxy-pool-form" onSubmit={handleSave} className="flex flex-col gap-4">
        <Input
          label="Name"
          value={form.name}
          onChange={(event) => setField("name", event.target.value)}
          placeholder="Primary egress"
          required
        />
        <Select
          label="Type"
          value={form.type}
          onChange={(event) => setField("type", event.target.value)}
          helper={
            editing && pool?.type !== "deno"
              ? "Deno relay cannot be selected when editing an existing pool. Create a new pool for Deno."
              : undefined
          }
        >
          <option value="http">HTTP proxy</option>
          <option value="vercel">Vercel relay</option>
          <option value="cloudflare">Cloudflare relay</option>
          {typeOptions.includes("deno") ? <option value="deno">Deno relay</option> : null}
        </Select>
        <Input
          label={editing ? "Proxy URL (optional)" : "Proxy URL"}
          type="password"
          autoComplete="off"
          value={form.proxyUrl}
          onChange={(event) => setField("proxyUrl", event.target.value)}
          placeholder={editing ? "Leave blank to keep the current URL" : "http://user:pass@host:8080"}
          helper={editing ? "The current URL is hidden. Enter a new URL only to replace it." : "Credentials in the URL stay on the server and are masked everywhere in the dashboard."}
          required={!editing}
        />
        <Input
          label="No-proxy list"
          value={form.noProxy}
          onChange={(event) => setField("noProxy", event.target.value)}
          placeholder={editing && pool?.noProxy ? "Leave blank to keep the current list" : "localhost,127.0.0.1,.internal"}
          helper={editing && pool?.noProxy ? "The current no-proxy list is hidden." : "Comma separated hosts that bypass the pool."}
        />
        <Toggle
          id="pool-active"
          checked={form.isActive}
          onChange={(value) => setField("isActive", value)}
          label="Pool is active"
        />
        <Toggle
          id="pool-strict"
          checked={form.strictProxy}
          onChange={(value) => setField("strictProxy", value)}
          label="Strict pool binding"
        />
        <p className="m-0 text-xs leading-5 text-[var(--text-muted)]">
          Strict binding blocks direct fallback when the proxy fails. Requests bound to this pool fail instead of bypassing it.
        </p>
        {error ? (
          <p role="alert" className="m-0 rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-wash)] px-3 py-2 text-sm text-[var(--danger)]">
            {error}
          </p>
        ) : null}
      </form>
    </Drawer>
  );
}

PoolFormDrawer.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func,
  pool: PropTypes.object,
  onSaved: PropTypes.func,
};
