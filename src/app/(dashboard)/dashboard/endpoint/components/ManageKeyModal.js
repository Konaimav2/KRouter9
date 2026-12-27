"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Button,
  Icon,
  Input,
  Modal,
  Select,
  Skeleton,
  Toggle,
} from "@/shared/components";
import { getModelsByProviderId } from "@/shared/constants/models";

const POLICY_OPTIONS = [
  { value: "off", label: "All models" },
  { value: "whitelist", label: "Allowlist" },
  { value: "blacklist", label: "Blocklist" },
];

function buildOptionGroups(connections, aliases) {
  const map = new Map();
  const ensure = (alias) => {
    if (!map.has(alias)) map.set(alias, new Set());
    return map.get(alias);
  };

  for (const [, fullModel] of Object.entries(aliases || {})) {
    const value = typeof fullModel === "string" ? fullModel : "";
    const slash = value.indexOf("/");
    if (slash <= 0) continue;
    ensure(value.slice(0, slash)).add(value);
  }

  for (const connection of connections || []) {
    if (!connection || connection.isActive === false) continue;
    const prefix = connection.providerSpecificData?.prefix;
    const alias = prefix || connection.provider || "provider";
    const bucket = ensure(alias);
    let models = [];
    try {
      models = getModelsByProviderId(connection.provider || "") || [];
    } catch {
      models = [];
    }
    for (const model of models) {
      const id = model?.id || model?.name;
      if (id) bucket.add(`${alias}/${id}`);
    }
  }

  return [...map.entries()]
    .map(([alias, set]) => ({ alias, values: [...set].sort((a, b) => a.localeCompare(b)) }))
    .filter((group) => group.values.length > 0)
    .sort((a, b) => a.alias.localeCompare(b.alias));
}

function ModelPicker({ options, optionsLoading, optionsError, onRetryOptions, retryingOptions, selected, onToggle, disabled }) {
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const filtered = useMemo(
    () =>
      options
        .map((group) => ({
          ...group,
          values: needle ? group.values.filter((value) => value.toLowerCase().includes(needle)) : group.values,
        }))
        .filter((group) => group.values.length > 0),
    [options, needle]
  );

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <p className="m-0 text-xs font-medium text-[var(--text-muted)]">Selected models ({selected.length})</p>
        {selected.length > 0 ? (
          <button
            type="button"
            onClick={() => selected.forEach((id) => onToggle(id))}
            disabled={disabled}
            className="hit-target inline-flex min-h-11 items-center rounded-[var(--radius-control)] px-2 text-xs font-medium text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)] disabled:opacity-50"
          >
            Clear all
          </button>
        ) : null}
      </div>
      {selected.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {selected.map((id) => (
            <span
              key={id}
              className="data-text inline-flex max-w-full items-center gap-1 rounded-[var(--radius-compact)] bg-[var(--accent-pill-bg)] px-2 py-1 text-xs text-[var(--accent)]"
            >
              <span className="min-w-0 max-w-[14rem] truncate" title={id}>{id}</span>
              <button
                type="button"
                onClick={() => onToggle(id)}
                disabled={disabled}
                aria-label={`Remove ${id}`}
                className="hit-target grid size-5 shrink-0 place-items-center rounded-full hover:bg-[var(--accent-wash)] disabled:opacity-50"
              >
                <Icon name="close" size={12} />
              </button>
            </span>
          ))}
        </div>
      ) : null}
      {optionsLoading ? (
        <div role="status" aria-busy="true" className="flex flex-col gap-2">
          <span className="sr-only">Loading model options</span>
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : optionsError ? (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-wash)] px-3 py-2 text-xs text-[var(--text)]">
          <span className="min-w-0 flex-1">Model options could not be loaded: {optionsError}. Selected models can still be removed above.</span>
          <Button size="sm" variant="secondary" onClick={onRetryOptions} disabled={retryingOptions}>
            {retryingOptions ? "Retrying..." : "Retry"}
          </Button>
        </div>
      ) : (
        <>
          <Input
            label="Filter models"
            placeholder="Type a model or provider"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            disabled={disabled}
          />
          <div className="max-h-56 overflow-y-auto rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)]">
            {filtered.length === 0 ? (
              <p className="m-0 px-3 py-3 text-xs text-[var(--text-muted)]">No models match this filter.</p>
            ) : (
              filtered.map((group) => (
                <div key={group.alias} className="border-b border-[var(--border-subtle)] last:border-b-0">
                  <p className="m-0 bg-[var(--surface-muted)] px-3 py-1.5 text-micro font-medium uppercase tracking-[0.04em] text-[var(--text-muted)]">
                    {group.alias}
                  </p>
                  {group.values.map((value) => {
                    const checked = selected.includes(value);
                    return (
                      <label
                        key={value}
                        className="flex min-h-11 cursor-pointer items-center gap-2 px-3 py-1.5 text-sm text-[var(--text)] hover:bg-[var(--surface-hover)]"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => onToggle(value)}
                          disabled={disabled}
                          className="size-4 shrink-0 accent-[var(--accent)]"
                        />
                        <span className="data-text min-w-0 truncate text-[13px]" title={value}>{value}</span>
                      </label>
                    );
                  })}
                </div>
              ))
            )}
          </div>
        </>
      )}
    </div>
  );
}

/**
 * Create or edit an API key. Create returns the raw key once through onCreated;
 * edit sends PUT /api/keys/[id] and returns the sanitized row through onSave.
 */
export default function ManageKeyModal({ mode, apiKey, onClose, onCreated, onSave }) {
  const isEdit = mode === "edit";
  const [name, setName] = useState(apiKey?.name || "");
  const [expiresAt, setExpiresAt] = useState("");
  const [isActive, setIsActive] = useState(apiKey?.isActive !== false);
  const [rpmLimit, setRpmLimit] = useState(String(apiKey?.rpmLimit ?? 0));
  const [tpmLimit, setTpmLimit] = useState(String(apiKey?.tpmLimit ?? 0));
  const [creditLimit, setCreditLimit] = useState(String(apiKey?.creditLimit ?? 0));
  const [quotaLimit, setQuotaLimit] = useState(String(apiKey?.quotaLimit ?? 0));
  const [modelPolicy, setModelPolicy] = useState(apiKey?.modelPolicy || "off");
  const [allowedModels, setAllowedModels] = useState(
    Array.isArray(apiKey?.allowedModels) ? apiKey.allowedModels : []
  );
  const [blockedModels, setBlockedModels] = useState(
    Array.isArray(apiKey?.blockedModels) ? apiKey.blockedModels : []
  );

  const [options, setOptions] = useState([]);
  const [optionsLoading, setOptionsLoading] = useState(isEdit);
  const [optionsError, setOptionsError] = useState("");
  const [retryingOptions, setRetryingOptions] = useState(false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});

  const loadOptions = async () => {
    const responses = await Promise.all([
      fetch("/api/providers?mode=full", { cache: "no-store" }),
      fetch("/api/models/alias", { cache: "no-store" }),
    ]);
    const [providersRes, aliasesRes] = responses;
    const providersData = await providersRes.json().catch(() => ({}));
    const aliasesData = await aliasesRes.json().catch(() => ({}));
    if (!providersRes.ok) throw new Error(providersData.error || "Failed to load providers");
    if (!aliasesRes.ok) throw new Error(aliasesData.error || "Failed to load model aliases");
    return buildOptionGroups(providersData.connections || [], aliasesData.aliases || {});
  };

  useEffect(() => {
    if (!isEdit) return undefined;
    let alive = true;
    loadOptions()
      .then((groups) => {
        if (!alive) return;
        setOptions(groups);
        setOptionsError("");
        setOptionsLoading(false);
      })
      .catch((err) => {
        if (!alive) return;
        setOptionsError(err.message || "Failed to load model options");
        setOptionsLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [isEdit]);

  const retryOptions = () => {
    setRetryingOptions(true);
    setOptionsLoading(true);
    setOptionsError("");
    loadOptions()
      .then((groups) => {
        setOptions(groups);
        setOptionsLoading(false);
      })
      .catch((err) => {
        setOptionsError(err.message || "Failed to load model options");
        setOptionsLoading(false);
      })
      .finally(() => setRetryingOptions(false));
  };

  const toggleModel = (list, setList, value) => {
    setList(list.includes(value) ? list.filter((item) => item !== value) : [...list, value]);
  };

  const parseNumberField = (raw, label) => {
    const trimmed = String(raw).trim();
    if (trimmed === "") return { value: 0 };
    const num = Number(trimmed);
    if (!Number.isFinite(num) || num < 0) {
      return { error: `${label} must be a number of 0 or more.` };
    }
    return { value: num };
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (saving) return;
    const nextErrors = {};
    const trimmedName = name.trim();
    if (!trimmedName) nextErrors.name = "Name is required.";

    if (!isEdit) {
      let isoExpiry = null;
      if (expiresAt) {
        const parsed = new Date(expiresAt);
        if (!Number.isFinite(parsed.getTime())) {
          nextErrors.expiresAt = "Enter a valid date and time.";
        } else if (parsed.getTime() <= Date.now()) {
          nextErrors.expiresAt = "Choose an expiry in the future, or leave it blank.";
        } else {
          isoExpiry = parsed.toISOString();
        }
      }
      setFieldErrors(nextErrors);
      if (Object.keys(nextErrors).length > 0) return;

      setSaving(true);
      setError("");
      try {
        const res = await fetch("/api/keys", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: trimmedName, expiresAt: isoExpiry }),
          cache: "no-store",
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setError(data.error || "Could not create the API key.");
          setSaving(false);
          return;
        }
        if (typeof data.key !== "string" || !data.key) {
          setError("The key was created, but the server did not return its value. Refresh the list.");
          setSaving(false);
          return;
        }
        onCreated({ name: data.name || trimmedName, key: data.key });
      } catch {
        setError("Could not create the API key. Check the gateway and try again.");
      } finally {
        setSaving(false);
      }
      return;
    }

    const rpm = parseNumberField(rpmLimit, "RPM limit");
    const tpm = parseNumberField(tpmLimit, "TPM limit");
    const credit = parseNumberField(creditLimit, "Credit limit");
    const quota = parseNumberField(quotaLimit, "Quota limit");
    for (const [field, result] of [["rpmLimit", rpm], ["tpmLimit", tpm], ["creditLimit", credit], ["quotaLimit", quota]]) {
      if (result.error) nextErrors[field] = result.error;
    }
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSaving(true);
    setError("");
    try {
      const res = await fetch(`/api/keys/${apiKey.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmedName,
          isActive,
          rpmLimit: rpm.value,
          tpmLimit: tpm.value,
          creditLimit: credit.value,
          quotaLimit: quota.value,
          modelPolicy,
          allowedModels: allowedModels.length > 0 ? allowedModels : null,
          blockedModels: blockedModels.length > 0 ? blockedModels : null,
        }),
        cache: "no-store",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Could not save the API key.");
        setSaving(false);
        return;
      }
      onSave(data.key || null);
    } catch {
      setError("Could not save the API key. Check the gateway and try again.");
    } finally {
      setSaving(false);
    }
  };

  const title = isEdit ? `Manage key ${apiKey?.name ? `"${apiKey.name}"` : ""}`.trim() : "Create API key";

  return (
    <Modal
      open
      onClose={() => !saving && onClose()}
      title={title}
      width="md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="manage-key-form" disabled={saving}>
            {saving ? "Saving..." : isEdit ? "Save changes" : "Create key"}
          </Button>
        </>
      }
    >
      <form id="manage-key-form" onSubmit={handleSubmit} className="flex flex-col gap-4">
        {error ? (
          <div role="alert" className="rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-wash)] px-3 py-2 text-sm text-[var(--text)]">
            {error}
          </div>
        ) : null}

        <Input
          label="Key name"
          placeholder="Production key"
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            if (fieldErrors.name) setFieldErrors((prev) => ({ ...prev, name: "" }));
          }}
          error={fieldErrors.name}
          disabled={saving}
          required
        />

        {!isEdit ? (
          <Input
            label="Expires at"
            type="datetime-local"
            value={expiresAt}
            onChange={(event) => {
              setExpiresAt(event.target.value);
              if (fieldErrors.expiresAt) setFieldErrors((prev) => ({ ...prev, expiresAt: "" }));
            }}
            helper="Optional. Leave blank for a key that does not expire."
            error={fieldErrors.expiresAt}
            disabled={saving}
          />
        ) : (
          <>
            <Toggle
              checked={isActive}
              onChange={setIsActive}
              label={isActive ? "Active" : "Paused"}
              disabled={saving}
            />

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Input
                label="RPM limit"
                type="number"
                min="0"
                step="1"
                value={rpmLimit}
                onChange={(event) => setRpmLimit(event.target.value)}
                helper="Requests per minute. 0 means no limit."
                error={fieldErrors.rpmLimit}
                disabled={saving}
              />
              <Input
                label="TPM limit"
                type="number"
                min="0"
                step="1"
                value={tpmLimit}
                onChange={(event) => setTpmLimit(event.target.value)}
                helper="Tokens per minute. 0 means no limit."
                error={fieldErrors.tpmLimit}
                disabled={saving}
              />
              <Input
                label="Quota limit"
                type="number"
                min="0"
                step="1"
                value={quotaLimit}
                onChange={(event) => setQuotaLimit(event.target.value)}
                helper="Total token allowance. 0 means no limit."
                error={fieldErrors.quotaLimit}
                disabled={saving}
              />
              <Input
                label="Credit limit"
                type="number"
                min="0"
                step="0.01"
                value={creditLimit}
                onChange={(event) => setCreditLimit(event.target.value)}
                helper="Spend cap in USD. 0 means no limit."
                error={fieldErrors.creditLimit}
                disabled={saving}
              />
            </div>

            <Select
              label="Model policy"
              value={modelPolicy}
              onChange={(event) => setModelPolicy(event.target.value)}
              disabled={saving}
            >
              {POLICY_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </Select>

            {modelPolicy === "whitelist" ? (
              <ModelPicker
                options={options}
                optionsLoading={optionsLoading}
                optionsError={optionsError}
                onRetryOptions={retryOptions}
                retryingOptions={retryingOptions}
                selected={allowedModels}
                onToggle={(value) => toggleModel(allowedModels, setAllowedModels, value)}
                disabled={saving}
              />
            ) : null}
            {modelPolicy === "blacklist" ? (
              <ModelPicker
                options={options}
                optionsLoading={optionsLoading}
                optionsError={optionsError}
                onRetryOptions={retryOptions}
                retryingOptions={retryingOptions}
                selected={blockedModels}
                onToggle={(value) => toggleModel(blockedModels, setBlockedModels, value)}
                disabled={saving}
              />
            ) : null}
          </>
        )}
      </form>
    </Modal>
  );
}
