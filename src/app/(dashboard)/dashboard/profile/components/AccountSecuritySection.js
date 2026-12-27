"use client";

import { useState } from "react";
import {
  Button,
  Icon,
  Input,
  Panel,
  PanelBody,
  PanelHeader,
  cn,
} from "@/shared/components";
import useSettingsStore from "@/store/settingsStore";
import { useNotificationStore } from "@/store/notificationStore";

const LOCKOUT_ROWS = [
  { label: "Lockout threshold", value: "5 failed attempts" },
  { label: "Lockout steps", value: "30 seconds, 2 minutes, 10 minutes, then 30 minutes" },
  { label: "Attempt window", value: "Resets after 1 hour without a failed attempt" },
  { label: "Storage", value: "In memory; locks clear when the gateway restarts" },
];

export default function AccountSecuritySection({ settings }) {
  const patchSettings = useSettingsStore((s) => s.patchSettings);
  const fetchSettings = useSettingsStore((s) => s.fetchSettings);
  const successToast = useNotificationStore((s) => s.success);
  const hasPassword = settings?.hasPassword === true;

  const [form, setForm] = useState({ current: "", next: "", confirm: "" });
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState(null);

  const updateField = (key) => (event) => {
    setForm((prev) => ({ ...prev, [key]: event.target.value }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (saving) return;
    if (hasPassword && !form.current) {
      setStatus({ tone: "error", message: "Enter the current password." });
      return;
    }
    if (!form.next) {
      setStatus({ tone: "error", message: "Enter a new password." });
      return;
    }
    if (form.next !== form.confirm) {
      setStatus({ tone: "error", message: "The new passwords do not match." });
      return;
    }
    setSaving(true);
    setStatus(null);
    const patch = { newPassword: form.next };
    if (hasPassword) patch.currentPassword = form.current;
    const updated = await patchSettings(patch);
    if (!updated) {
      setSaving(false);
      setStatus({
        tone: "error",
        message: "Password could not be saved. Check the current password and try again.",
      });
      return;
    }
    const message = hasPassword ? "Password updated." : "Password set.";
    setForm({ current: "", next: "", confirm: "" });
    setStatus({ tone: "success", message });
    successToast(message, "Account security");
    await fetchSettings({ force: true });
    setSaving(false);
  };

  return (
    <Panel
      id="account-security"
      tabIndex={-1}
      className="min-w-0 scroll-mt-4"
    >
      <PanelHeader title="Account & security" />
      <PanelBody className="flex flex-col gap-5">
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div>
            <h3 className="m-0 text-sm font-semibold text-[var(--text)]">
              {hasPassword ? "Change dashboard password" : "Set dashboard password"}
            </h3>
            <p className="mt-1 text-sm leading-5 text-[var(--text-muted)]">
              {hasPassword
                ? "Update the password used to sign in to this dashboard."
                : "No custom password is stored yet. The default password stays active until you set one."}
            </p>
          </div>

          {hasPassword ? (
            <Input
              label="Current password"
              type="password"
              autoComplete="current-password"
              value={form.current}
              onChange={updateField("current")}
              disabled={saving}
            />
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="New password"
              type="password"
              autoComplete="new-password"
              value={form.next}
              onChange={updateField("next")}
              disabled={saving}
            />
            <Input
              label="Confirm new password"
              type="password"
              autoComplete="new-password"
              value={form.confirm}
              onChange={updateField("confirm")}
              disabled={saving}
            />
          </div>

          {status ? (
            <div
              role={status.tone === "error" ? "alert" : "status"}
              className={cn(
                "flex items-start gap-2 text-sm leading-5",
                status.tone === "error" ? "text-[var(--danger)]" : "text-[var(--success)]"
              )}
            >
              <Icon
                name={status.tone === "error" ? "error" : "check_circle"}
                size={18}
                className="mt-0.5 shrink-0"
              />
              <span className="min-w-0 break-words">{status.message}</span>
            </div>
          ) : null}

          <div className="flex justify-end">
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : hasPassword ? "Update password" : "Set password"}
            </Button>
          </div>
        </form>

        <div className="border-t border-[var(--border-subtle)] pt-4">
          <h3 className="m-0 text-sm font-semibold text-[var(--text)]">Login lockout</h3>
          <p className="mt-1 text-sm leading-5 text-[var(--text-muted)]">
            Failed dashboard logins are throttled, then locked with a progressive delay.
          </p>
          <dl className="m-0 mt-3 flex flex-col gap-2">
            {LOCKOUT_ROWS.map((row) => (
              <div
                key={row.label}
                className="grid gap-1 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-4"
              >
                <dt className="m-0 text-xs font-medium text-[var(--text-muted)]">{row.label}</dt>
                <dd className="m-0 text-sm leading-5 text-[var(--text)]">{row.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </PanelBody>
    </Panel>
  );
}
