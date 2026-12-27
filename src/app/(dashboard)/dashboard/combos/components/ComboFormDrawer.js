"use client";

import { useState } from "react";
import { Button, Drawer, Input, Select } from "@/shared/components";
import ComboMemberList from "./ComboMemberList";

const VALID_NAME = /^[a-zA-Z0-9_.-]+$/;

const STRATEGY_OPTIONS = [
  { value: "fallback", label: "Fallback" },
  { value: "round-robin", label: "Round robin" },
  { value: "fusion", label: "Fusion" },
];

const STRATEGY_HELPERS = {
  fallback: "Tries each member in order and moves to the next when one fails.",
  "round-robin": "Rotates the starting member across requests.",
  fusion: "Sends the prompt to every member in parallel and combines the answers with a judge model.",
};

/**
 * Create or edit a combo (name, ordered members, routing strategy). Saves the
 * combo through POST or PUT /api/combos and the strategy through
 * PATCH /api/settings ({ comboStrategies }).
 */
export default function ComboFormDrawer({ open, mode, combo, strategy, modelGroups, onClose, onSaved }) {
  const isEdit = mode === "edit";
  const [name, setName] = useState(combo?.name || "");
  const [members, setMembers] = useState(Array.isArray(combo?.models) ? combo.models : []);
  const [strategyValue, setStrategyValue] = useState(strategy?.fallbackStrategy || "fallback");
  const [judgeModel, setJudgeModel] = useState(strategy?.judgeModel || "");

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});

  const saveStrategy = async (nextName, previousName) => {
    const settingsRes = await fetch("/api/settings", { cache: "no-store" });
    const settingsData = settingsRes.ok ? await settingsRes.json().catch(() => ({})) : null;
    if (!settingsData) throw new Error("Could not read settings to save the routing strategy.");
    const next = { ...(settingsData.comboStrategies || {}) };
    if (previousName && previousName !== nextName && next[previousName]) {
      next[nextName] = next[previousName];
      delete next[previousName];
    }
    if (!strategyValue || strategyValue === "fallback") {
      delete next[nextName];
    } else {
      next[nextName] = {
        fallbackStrategy: strategyValue,
        ...(strategyValue === "fusion" && judgeModel.trim() ? { judgeModel: judgeModel.trim() } : {}),
      };
    }
    const patchRes = await fetch("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ comboStrategies: next }),
    });
    if (!patchRes.ok) {
      const payload = await patchRes.json().catch(() => ({}));
      throw new Error(payload.error || `Settings update failed with status ${patchRes.status}.`);
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (saving) return;
    const trimmedName = name.trim();
    const nextErrors = {};
    if (!trimmedName) nextErrors.name = "Name is required.";
    else if (!VALID_NAME.test(trimmedName)) {
      nextErrors.name = "Use letters, numbers, dot, dash, or underscore only.";
    }
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSaving(true);
    setError("");
    try {
      const url = isEdit ? `/api/combos/${encodeURIComponent(combo.id)}` : "/api/combos";
      const res = await fetch(url, {
        method: isEdit ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmedName, models: members }),
      });
      const saved = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(saved.error || "Could not save the combo.");
        setSaving(false);
        return;
      }

      let warning = "";
      try {
        await saveStrategy(saved.name || trimmedName, isEdit ? combo.name : null);
      } catch (strategyError) {
        warning = `Combo saved, but the routing strategy could not be saved: ${strategyError.message || "settings update failed"}.`;
      }
      onSaved({ warning });
    } catch {
      setError("Could not save the combo. Check the gateway and try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Drawer
      open={open}
      onClose={() => !saving && onClose()}
      title={isEdit ? `Edit combo${combo?.name ? `: ${combo.name}` : ""}` : "Create combo"}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="combo-form" disabled={saving}>
            {saving ? "Saving..." : isEdit ? "Save changes" : "Create combo"}
          </Button>
        </>
      }
    >
      <form id="combo-form" onSubmit={handleSubmit} className="flex min-w-0 flex-col gap-4">
        {error ? (
          <div role="alert" className="rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-wash)] px-3 py-2 text-sm text-[var(--text)]">
            {error}
          </div>
        ) : null}

        <Input
          label="Combo name"
          placeholder="fast-coding"
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            if (fieldErrors.name) setFieldErrors((prev) => ({ ...prev, name: "" }));
          }}
          helper="Use this name as the model id in client requests."
          error={fieldErrors.name}
          disabled={saving}
          required
        />

        <Select
          label="Routing strategy"
          value={strategyValue}
          onChange={(event) => setStrategyValue(event.target.value)}
          helper={STRATEGY_HELPERS[strategyValue]}
          disabled={saving}
        >
          {STRATEGY_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </Select>

        {strategyValue === "fusion" ? (
          <Input
            label="Judge model"
            placeholder="provider/model"
            value={judgeModel}
            onChange={(event) => setJudgeModel(event.target.value)}
            helper="Optional. Defaults to the first member when blank."
            disabled={saving}
          />
        ) : null}

        <section className="flex min-w-0 flex-col gap-3 border-t border-[var(--border-subtle)] pt-4" aria-label="Combo members">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h3 className="m-0 text-sm font-semibold text-[var(--text)]">Members</h3>
            <span className="data-text rounded-[var(--radius-compact)] bg-[var(--surface-muted)] px-2 py-0.5 text-micro text-[var(--text-muted)]">
              {members.length}
            </span>
          </div>
          <ComboMemberList
            members={members}
            onChange={setMembers}
            modelGroups={modelGroups}
            disabled={saving}
          />
        </section>
      </form>
    </Drawer>
  );
}
