"use client";

import { useEffect, useMemo, useState } from "react";
import PropTypes from "prop-types";
import {
  Button,
  Input,
  Textarea,
  Select,
  ConfirmModal,
  LoadFailedState,
} from "@/shared/components";
import { useNotificationStore } from "@/store/notificationStore";
import { useOnDemandKey } from "@/shared/hooks/useOnDemandKey";
import { prefillToolFields, buildToolPayload } from "../toolConfig";

function initialValues(tool, statusData) {
  const values = {};
  for (const field of tool.fields) {
    values[field.key] = "";
  }
  return { ...values, ...prefillToolFields(tool.id, statusData) };
}

export default function ToolSettingsForm({ tool, statusData, apiKeys = [], onSaved }) {
  const [values, setValues] = useState(() => initialValues(tool, statusData));
  const [keyId, setKeyId] = useState("");
  const [customKey, setCustomKey] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [resetOpen, setResetOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState("");

  const successToast = useNotificationStore((s) => s.success);
  const errorToast = useNotificationStore((s) => s.error);
  const onDemandKey = useOnDemandKey();

  // Reset the form baseline whenever a fresh server read arrives.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setValues(initialValues(tool, statusData));
    setSaveError("");
  }, [tool, statusData]);

  const keyOptions = useMemo(
    () => apiKeys.map((key) => ({
      value: key.id,
      label: `${key.name || key.id} (${key.maskedKey || "masked"})`,
    })),
    [apiKeys]
  );

  const setField = (key, value) => {
    setValues((prev) => ({ ...prev, [key]: value }));
  };

  const validate = () => {
    if (tool.submitMode === "claude-env") {
      const baseUrlField = tool.fields.find((field) => field.key === "ANTHROPIC_BASE_URL");
      if (!String(values[baseUrlField.key] || "").trim()) {
        return `Enter a value for ${baseUrlField.label}.`;
      }
      return "";
    }
    for (const field of tool.fields) {
      if (!field.required) continue;
      if (field.type === "apiKey") {
        if (field.required && !keyId && !customKey.trim()) return "Choose a stored API key or enter a key.";
        continue;
      }
      if (!String(values[field.key] || "").trim()) {
        return `Enter a value for ${field.label}.`;
      }
    }
    return "";
  };

  const submitWithKey = async (resolvedKey) => {
    setSaving(true);
    setSaveError("");
    try {
      const payload = buildToolPayload(tool, values, resolvedKey);
      const res = await fetch(tool.settingsEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const message = data.error || data.message || `Save failed (HTTP ${res.status}).`;
        setSaveError(message);
        errorToast(message, `${tool.name} settings not saved`);
        return;
      }
      successToast(data.message || `${tool.name} settings saved.`, "Settings saved");
      setCustomKey("");
      onSaved?.();
    } catch (error) {
      const message = `Save failed: ${error?.message || "network error"}.`;
      setSaveError(message);
      errorToast(message, `${tool.name} settings not saved`);
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const validation = validate();
    if (validation) {
      setSaveError(validation);
      return;
    }
    if (keyId) {
      const ok = await onDemandKey.withKey(keyId, async (rawKey) => {
        await submitWithKey(rawKey);
      }, "apply");
      if (!ok && onDemandKey.error) {
        setSaveError(onDemandKey.error);
      }
      return;
    }
    await submitWithKey(customKey.trim());
  };

  const handleReset = async () => {
    setResetting(true);
    setResetError("");
    try {
      const res = await fetch(tool.settingsEndpoint, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const message = data.error || `Reset failed (HTTP ${res.status}).`;
        setResetError(message);
        errorToast(message, `${tool.name} settings not cleared`);
        return;
      }
      successToast(data.message || `${tool.name} settings removed.`, "Settings cleared");
      setResetOpen(false);
      onSaved?.();
    } catch (error) {
      const message = `Reset failed: ${error?.message || "network error"}.`;
      setResetError(message);
      errorToast(message, `${tool.name} settings not cleared`);
    } finally {
      setResetting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4" aria-label={`${tool.name} settings`}>
      {statusData?.installed === false ? (
        <p className="m-0 rounded-[var(--radius-control)] border border-[var(--warning)] bg-[var(--warning-wash)] px-3 py-2 text-sm leading-5 text-[var(--text)]">
          {tool.name} was not detected on this host. Saving still writes its configuration file.
        </p>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        {tool.fields.map((field) => {
          if (field.type === "apiKey") {
            return (
              <div key={field.key} className="flex flex-col gap-3 sm:col-span-2">
                <Select
                  label="Stored gateway key"
                  value={keyId}
                  onChange={(event) => {
                    setKeyId(event.target.value);
                    onDemandKey.reset();
                    if (event.target.value) setCustomKey("");
                  }}
                  helper={
                    keyOptions.length === 0
                      ? "No gateway keys are stored. Enter a key below."
                      : "The raw key is revealed only when you apply these settings."
                  }
                >
                  <option value="">None selected</option>
                  {keyOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
                <Input
                  label="Or paste an API key"
                  type="password"
                  autoComplete="off"
                  value={customKey}
                  onChange={(event) => {
                    setCustomKey(event.target.value);
                    if (event.target.value) {
                      setKeyId("");
                      onDemandKey.reset();
                    }
                  }}
                  placeholder="Paste a gateway key"
                  helper={field.required ? undefined : "Optional. Leave blank to use the first active gateway key."}
                />
                {onDemandKey.error ? (
                  <p role="alert" className="m-0 text-sm text-[var(--danger)]">
                    {onDemandKey.error}{" "}
                    <button
                      type="button"
                      onClick={() => onDemandKey.retry()}
                      className="hit-target inline-flex min-h-11 items-center font-medium text-[var(--accent)] underline"
                    >
                      Retry
                    </button>
                  </p>
                ) : null}
              </div>
            );
          }

          if (field.type === "textarea") {
            return (
              <Textarea
                key={field.key}
                label={field.label}
                helper={field.helper}
                placeholder={field.placeholder}
                value={values[field.key] || ""}
                onChange={(event) => setField(field.key, event.target.value)}
                wrapperClassName="sm:col-span-2"
                className="data-text text-[13px]"
              />
            );
          }

          return (
            <Input
              key={field.key}
              label={field.label}
              type={field.type === "password" ? "password" : "text"}
              autoComplete="off"
              helper={field.helper}
              placeholder={field.placeholder}
              value={values[field.key] || ""}
              onChange={(event) => setField(field.key, event.target.value)}
              wrapperClassName={tool.submitMode === "claude-env" && field.key === "ANTHROPIC_BASE_URL" ? "sm:col-span-2" : undefined}
            />
          );
        })}
      </div>

      {saveError ? (
        <p role="alert" className="m-0 rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-wash)] px-3 py-2 text-sm text-[var(--danger)]">
          {saveError}
        </p>
      ) : null}
      {resetError ? (
        <LoadFailedState title="Could not clear settings" message={resetError} />
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={saving || Boolean(onDemandKey.pending)}>
          {saving || onDemandKey.pending ? "Saving..." : "Apply settings"}
        </Button>
        <Button type="button" variant="secondary" onClick={() => setResetOpen(true)} disabled={resetting || saving}>
          {resetting ? "Clearing..." : "Clear KRouter9 settings"}
        </Button>
      </div>

      <ConfirmModal
        open={resetOpen}
        onClose={() => {
          if (!resetting) setResetOpen(false);
        }}
        onConfirm={handleReset}
        title={`Clear KRouter9 settings from ${tool.name}`}
        message="This removes only the KRouter9 entries from the tool's configuration file. Other settings stay in place. This cannot be undone from the dashboard."
        confirmLabel="Clear settings"
        danger
        confirming={resetting}
      />
    </form>
  );
}

ToolSettingsForm.propTypes = {
  tool: PropTypes.object.isRequired,
  statusData: PropTypes.object,
  apiKeys: PropTypes.array,
  onSaved: PropTypes.func,
};
