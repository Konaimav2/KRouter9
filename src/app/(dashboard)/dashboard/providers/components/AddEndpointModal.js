"use client";

import { useState } from "react";
import { Button, Input, Modal, SegmentedControl, Select } from "@/shared/components";
import { MODEL_PREFIX_PATTERN } from "@/shared/constants/providers";
import LinkButton from "./LinkButton";

const NODE_TYPES = [
  { value: "openai-compatible", label: "OpenAI compatible" },
  { value: "anthropic-compatible", label: "Anthropic compatible" },
];

const DEFAULT_BASE_URLS = {
  "openai-compatible": "https://api.openai.com/v1",
  "anthropic-compatible": "https://api.anthropic.com/v1",
};

/**
 * Single "Add endpoint" entry: either walk to the provider-connection form or
 * create a custom provider node (POST /api/provider-nodes) after an optional
 * validation probe (POST /api/provider-nodes/validate).
 */
export default function AddEndpointModal({ onClose, onCreated }) {
  const [tab, setTab] = useState("provider");

  const [type, setType] = useState("openai-compatible");
  const [name, setName] = useState("");
  const [prefix, setPrefix] = useState("");
  const [apiType, setApiType] = useState("chat");
  const [baseUrl, setBaseUrl] = useState(DEFAULT_BASE_URLS["openai-compatible"]);
  const [apiKey, setApiKey] = useState("");
  const [modelId, setModelId] = useState("");

  const [validating, setValidating] = useState(false);
  const [validateResult, setValidateResult] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});

  const handleTypeChange = (nextType) => {
    setValidateResult(null);
    setType(nextType);
    setBaseUrl((current) => {
      const knownDefaults = Object.values(DEFAULT_BASE_URLS);
      if (!current || knownDefaults.includes(current)) return DEFAULT_BASE_URLS[nextType];
      return current;
    });
  };

  const handleValidate = async () => {
    const trimmedBaseUrl = baseUrl.trim();
    const trimmedKey = apiKey.trim();
    if (!trimmedBaseUrl) {
      setValidateResult({ ok: false, message: "Base URL is required to run a test." });
      return;
    }
    if (!trimmedKey) {
      setValidateResult({ ok: false, message: "API key is required to run a test." });
      return;
    }
    setValidating(true);
    setValidateResult(null);
    try {
      const res = await fetch("/api/provider-nodes/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          baseUrl: trimmedBaseUrl,
          apiKey: trimmedKey,
          type,
          ...(modelId.trim() ? { modelId: modelId.trim() } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setValidateResult({ ok: false, message: data.error || `Validation request failed with status ${res.status}.` });
      } else if (data.valid) {
        setValidateResult({ ok: true, message: "Connection test passed." });
      } else {
        setValidateResult({ ok: false, message: data.error || "Connection test failed." });
      }
    } catch {
      setValidateResult({ ok: false, message: "Connection test failed. Check the gateway and try again." });
    } finally {
      setValidating(false);
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (saving) return;
    const nextErrors = {};
    if (!name.trim()) nextErrors.name = "Name is required.";
    if (!prefix.trim()) nextErrors.prefix = "Prefix is required.";
    else if (!MODEL_PREFIX_PATTERN.test(prefix.trim())) {
      nextErrors.prefix = "Use letters, numbers, dot, dash, or underscore only (for example myapi).";
    }
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/provider-nodes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          prefix: prefix.trim(),
          type,
          ...(type === "openai-compatible" ? { apiType } : {}),
          baseUrl: baseUrl.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Could not add the custom endpoint.");
        setSaving(false);
        return;
      }
      onCreated(data.node);
    } catch {
      setError("Could not add the custom endpoint. Check the gateway and try again.");
      setSaving(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={() => !saving && onClose()}
      title="Add endpoint"
      width="md"
      footer={
        tab === "provider" ? (
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" form="add-endpoint-form" disabled={saving}>
              {saving ? "Adding..." : "Add custom endpoint"}
            </Button>
          </>
        )
      }
    >
      <div className="flex min-w-0 flex-col gap-4">
        <SegmentedControl
          aria-label="Endpoint type"
          options={[
            { value: "provider", label: "Provider connection" },
            { value: "custom", label: "Custom endpoint" },
          ]}
          value={tab}
          onChange={setTab}
        />

        {tab === "provider" ? (
          <div className="flex min-w-0 flex-col gap-3">
            <p className="m-0 text-sm leading-6 text-[var(--text-muted)]">
              Connect a built-in provider with an API key, cookie, or an OAuth account. The provider
              form lists every supported provider and validates the key before saving.
            </p>
            <div>
              <LinkButton href="/dashboard/providers/new" variant="primary" icon="add" onClick={onClose}>
                Continue to add provider
              </LinkButton>
            </div>
          </div>
        ) : (
          <form id="add-endpoint-form" onSubmit={handleSubmit} className="flex min-w-0 flex-col gap-4">
            {error ? (
              <div role="alert" className="rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-wash)] px-3 py-2 text-sm text-[var(--text)]">
                {error}
              </div>
            ) : null}

            <Select label="Type" value={type} onChange={(event) => handleTypeChange(event.target.value)} disabled={saving}>
              {NODE_TYPES.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </Select>

            <Input
              label="Name"
              placeholder="My gateway"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                if (fieldErrors.name) setFieldErrors((prev) => ({ ...prev, name: "" }));
              }}
              error={fieldErrors.name}
              disabled={saving}
              required
            />

            <Input
              label="Model prefix"
              placeholder="myapi"
              value={prefix}
              onChange={(event) => {
                setPrefix(event.target.value);
                if (fieldErrors.prefix) setFieldErrors((prev) => ({ ...prev, prefix: "" }));
              }}
              helper="First segment of routed model ids, for example myapi/model-name."
              error={fieldErrors.prefix}
              disabled={saving}
              required
            />

            {type === "openai-compatible" ? (
              <Select label="API type" value={apiType} onChange={(event) => setApiType(event.target.value)} disabled={saving}>
                <option value="chat">Chat completions</option>
                <option value="responses">Responses API</option>
              </Select>
            ) : null}

            <Input
              label="Base URL"
              placeholder={DEFAULT_BASE_URLS[type]}
              value={baseUrl}
              onChange={(event) => setBaseUrl(event.target.value)}
              helper="Root URL used for upstream requests."
              disabled={saving}
            />

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Input
                label="API key (test only)"
                type="password"
                placeholder="Paste a key to test"
                value={apiKey}
                onChange={(event) => setApiKey(event.target.value)}
                helper="Not stored on the endpoint. Connections carry their own keys."
                disabled={saving || validating}
                autoComplete="off"
              />
              <Input
                label="Model id (optional test)"
                placeholder="provider/model"
                value={modelId}
                onChange={(event) => setModelId(event.target.value)}
                helper="Used only if the models endpoint is unavailable."
                disabled={saving || validating}
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                icon="science"
                onClick={handleValidate}
                disabled={saving || validating}
              >
                {validating ? "Testing..." : "Test connection"}
              </Button>
              {validateResult ? (
                <p
                  role={validateResult.ok ? "status" : "alert"}
                  className={`m-0 min-w-0 text-sm ${validateResult.ok ? "text-[var(--success)]" : "text-[var(--danger)]"}`}
                >
                  {validateResult.message}
                </p>
              ) : null}
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
}
