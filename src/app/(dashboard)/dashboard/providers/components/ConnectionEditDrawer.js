"use client";

import { useState } from "react";
import { Button, Drawer, Input, Toggle } from "@/shared/components";

/**
 * Add or edit a provider connection. Add posts to /api/providers (with optional
 * validation via /api/providers/validate); edit saves PUT /api/providers/[id].
 */
export default function ConnectionEditDrawer({
  open,
  mode,
  connection,
  providerId,
  providerName,
  credentialLabel = "API Key",
  apiKeyRequired = true,
  onClose,
  onSaved,
}) {
  const isEdit = mode === "edit";
  const [name, setName] = useState(connection?.name || "");
  const [apiKey, setApiKey] = useState("");
  const [priority, setPriority] = useState(connection?.priority != null ? String(connection.priority) : "");
  const [defaultModel, setDefaultModel] = useState(connection?.defaultModel || "");
  const [isActive, setIsActive] = useState(connection?.isActive !== false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [validating, setValidating] = useState(false);
  const [validateResult, setValidateResult] = useState(null);

  const handleValidate = async () => {
    if (!apiKey.trim()) {
      setValidateResult({ ok: false, message: `${credentialLabel} is required to run a test.` });
      return;
    }
    setValidating(true);
    setValidateResult(null);
    try {
      const res = await fetch("/api/providers/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: providerId, apiKey: apiKey.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setValidateResult({ ok: false, message: data.error || "Validation failed." });
      } else if (data.valid) {
        setValidateResult({ ok: true, message: "Credential accepted by the provider." });
      } else {
        setValidateResult({ ok: false, message: data.error || "The provider rejected this credential." });
      }
    } catch {
      setValidateResult({ ok: false, message: "Validation failed. Check the gateway and try again." });
    } finally {
      setValidating(false);
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (saving) return;
    const nextErrors = {};
    if (!isEdit && apiKeyRequired && !apiKey.trim()) nextErrors.apiKey = `${credentialLabel} is required.`;
    if (priority.trim()) {
      const parsed = Number(priority);
      if (!Number.isFinite(parsed) || parsed < 1) nextErrors.priority = "Priority must be 1 or higher.";
    }
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSaving(true);
    setError("");
    const priorityValue = priority.trim() ? Number(priority) : undefined;
    try {
      let res;
      if (isEdit) {
        res = await fetch(`/api/providers/${encodeURIComponent(connection.id)}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: name.trim(),
            priority: priorityValue,
            defaultModel: defaultModel.trim(),
            isActive,
            ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
          }),
        });
      } else {
        res = await fetch("/api/providers", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            provider: providerId,
            apiKey: apiKey.trim(),
            displayName: name.trim() || undefined,
            priority: priorityValue,
            defaultModel: defaultModel.trim() || undefined,
          }),
        });
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Could not save the connection.");
        setSaving(false);
        return;
      }
      onSaved(data.connection || null);
    } catch {
      setError("Could not save the connection. Check the gateway and try again.");
    } finally {
      setSaving(false);
    }
  };

  const title = isEdit
    ? `Edit connection${connection?.name ? `: ${connection.name}` : ""}`
    : `Add connection to ${providerName}`;

  return (
    <Drawer
      open={open}
      onClose={() => !saving && onClose()}
      title={title}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="connection-edit-form" disabled={saving}>
            {saving ? "Saving..." : isEdit ? "Save changes" : "Add connection"}
          </Button>
        </>
      }
    >
      <form id="connection-edit-form" onSubmit={handleSubmit} className="flex min-w-0 flex-col gap-4">
        {error ? (
          <div role="alert" className="rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-wash)] px-3 py-2 text-sm text-[var(--text)]">
            {error}
          </div>
        ) : null}

        <Input
          label="Connection name"
          placeholder={isEdit ? "Connection name" : "Optional display name"}
          value={name}
          onChange={(event) => setName(event.target.value)}
          helper="Optional. A short label helps tell accounts apart."
          disabled={saving}
        />

        <Input
          label={isEdit ? `${credentialLabel} (leave blank to keep the current value)` : credentialLabel}
          type="password"
          placeholder={isEdit ? "Unchanged" : `Enter ${credentialLabel.toLowerCase()}`}
          value={apiKey}
          onChange={(event) => {
            setApiKey(event.target.value);
            setValidateResult(null);
            if (fieldErrors.apiKey) setFieldErrors((prev) => ({ ...prev, apiKey: "" }));
          }}
          error={fieldErrors.apiKey}
          helper={isEdit ? "Only a new value replaces the stored credential." : "Stored server-side and masked on read."}
          disabled={saving}
          autoComplete="off"
        />

        {!isEdit ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" icon="science" onClick={handleValidate} disabled={saving || validating}>
              {validating ? "Testing..." : "Test credential"}
            </Button>
            {validateResult ? (
              <p
                role={validateResult.ok ? "status" : "alert"}
                className={`m-0 min-w-0 break-words text-sm ${validateResult.ok ? "text-[var(--success)]" : "text-[var(--danger)]"}`}
              >
                {validateResult.message}
              </p>
            ) : null}
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Input
            label="Priority"
            type="number"
            min="1"
            step="1"
            placeholder="1"
            value={priority}
            onChange={(event) => setPriority(event.target.value)}
            error={fieldErrors.priority}
            helper="Lower numbers are tried first."
            disabled={saving}
          />
          <Input
            label="Default model"
            placeholder="Optional model id"
            value={defaultModel}
            onChange={(event) => setDefaultModel(event.target.value)}
            helper="Used when a request omits a model."
            disabled={saving}
          />
        </div>

        {isEdit ? (
          <Toggle
            checked={isActive}
            onChange={setIsActive}
            label={isActive ? "Active" : "Paused"}
            disabled={saving}
          />
        ) : null}
      </form>
    </Drawer>
  );
}
