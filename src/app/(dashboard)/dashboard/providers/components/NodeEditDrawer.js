"use client";

import { useRef, useState } from "react";
import { Button, Drawer, Input, Select } from "@/shared/components";
import { MODEL_PREFIX_PATTERN } from "@/shared/constants/providers";

const TYPE_LABELS = {
  "openai-compatible": "OpenAI compatible",
  "anthropic-compatible": "Anthropic compatible",
  "custom-embedding": "Custom embedding",
};

/**
 * Edit a custom provider node (PUT /api/provider-nodes/[id]). Used for custom
 * LLM endpoints and custom embedding nodes.
 */
export default function NodeEditDrawer({ open, node, onClose, onSaved }) {
  const counterRef = useRef(0);
  const [name, setName] = useState(node?.name || "");
  const [prefix, setPrefix] = useState(node?.prefix || "");
  const [baseUrl, setBaseUrl] = useState(node?.baseUrl || "");
  const [apiType, setApiType] = useState(node?.apiType || "chat");
  const [userAgent, setUserAgent] = useState(node?.userAgent || "");
  const [timeoutMs, setTimeoutMs] = useState(node?.timeoutMs != null ? String(node.timeoutMs) : "");
  const [headerRows, setHeaderRows] = useState(() =>
    Object.entries(node?.customHeaders || {}).map(([headerName, headerValue], index) => ({
      key: `hdr-init-${index}`,
      name: headerName,
      value: String(headerValue ?? ""),
    }))
  );

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});

  const updateHeader = (key, field, value) => {
    setHeaderRows((prev) => prev.map((row) => (row.key === key ? { ...row, [field]: value } : row)));
  };

  const addHeader = () => {
    setHeaderRows((prev) => [...prev, { key: `hdr-new-${counterRef.current++}`, name: "", value: "" }]);
  };

  const removeHeader = (key) => {
    setHeaderRows((prev) => prev.filter((row) => row.key !== key));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (saving) return;
    const nextErrors = {};
    if (!name.trim()) nextErrors.name = "Name is required.";
    if (!prefix.trim()) nextErrors.prefix = "Prefix is required.";
    else if (!MODEL_PREFIX_PATTERN.test(prefix.trim())) {
      nextErrors.prefix = "Use letters, numbers, dot, dash, or underscore only.";
    }
    if (!baseUrl.trim()) nextErrors.baseUrl = "Base URL is required.";
    if (timeoutMs.trim()) {
      const parsed = Number(timeoutMs);
      if (!Number.isFinite(parsed) || parsed <= 0) nextErrors.timeoutMs = "Enter a timeout in milliseconds, or leave it blank.";
    }
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const customHeaders = {};
    for (const row of headerRows) {
      const headerName = row.name.trim();
      if (headerName) customHeaders[headerName] = row.value;
    }

    setSaving(true);
    setError("");
    try {
      const res = await fetch(`/api/provider-nodes/${encodeURIComponent(node.id)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          prefix: prefix.trim(),
          baseUrl: baseUrl.trim(),
          ...(node.type === "openai-compatible" ? { apiType } : {}),
          userAgent: userAgent.trim(),
          timeoutMs: timeoutMs.trim() ? Number(timeoutMs) : null,
          customHeaders,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Could not save the endpoint.");
        setSaving(false);
        return;
      }
      onSaved(data.node || null);
    } catch {
      setError("Could not save the endpoint. Check the gateway and try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Drawer
      open={open}
      onClose={() => !saving && onClose()}
      title={`Edit endpoint${node?.name ? `: ${node.name}` : ""}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="node-edit-form" disabled={saving}>
            {saving ? "Saving..." : "Save changes"}
          </Button>
        </>
      }
    >
      <form id="node-edit-form" onSubmit={handleSubmit} className="flex min-w-0 flex-col gap-4">
        {error ? (
          <div role="alert" className="rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-wash)] px-3 py-2 text-sm text-[var(--text)]">
            {error}
          </div>
        ) : null}

        <p className="m-0 text-xs font-medium text-[var(--text-muted)]">
          Type: {TYPE_LABELS[node?.type] || node?.type || "Custom"}
        </p>

        <Input
          label="Name"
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
          value={prefix}
          onChange={(event) => {
            setPrefix(event.target.value);
            if (fieldErrors.prefix) setFieldErrors((prev) => ({ ...prev, prefix: "" }));
          }}
          helper="First segment of routed model ids."
          error={fieldErrors.prefix}
          disabled={saving}
          required
        />

        {node?.type === "openai-compatible" ? (
          <Select label="API type" value={apiType} onChange={(event) => setApiType(event.target.value)} disabled={saving}>
            <option value="chat">Chat completions</option>
            <option value="responses">Responses API</option>
          </Select>
        ) : null}

        <Input
          label="Base URL"
          value={baseUrl}
          onChange={(event) => {
            setBaseUrl(event.target.value);
            if (fieldErrors.baseUrl) setFieldErrors((prev) => ({ ...prev, baseUrl: "" }));
          }}
          error={fieldErrors.baseUrl}
          disabled={saving}
          required
        />

        {node?.type !== "custom-embedding" ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="User-Agent"
              placeholder="Optional"
              value={userAgent}
              onChange={(event) => setUserAgent(event.target.value)}
              helper="Blank inherits the gateway default."
              disabled={saving}
            />
            <Input
              label="Timeout (ms)"
              type="number"
              min="1"
              step="1"
              placeholder="Optional"
              value={timeoutMs}
              onChange={(event) => setTimeoutMs(event.target.value)}
              error={fieldErrors.timeoutMs}
              disabled={saving}
            />
          </div>
        ) : null}

        {node?.type !== "custom-embedding" ? (
          <section className="flex min-w-0 flex-col gap-2">
            <div className="flex min-w-0 items-center justify-between gap-2">
              <h3 className="m-0 text-xs font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                Custom headers
              </h3>
              <Button size="sm" variant="secondary" icon="add" onClick={addHeader} disabled={saving}>
                Add header
              </Button>
            </div>
            {headerRows.length === 0 ? (
              <p className="m-0 text-xs leading-5 text-[var(--text-muted)]">
                No custom headers on this endpoint. Masked values keep the stored secret when saved.
              </p>
            ) : (
              <ul className="m-0 flex list-none flex-col gap-2 p-0">
                {headerRows.map((row) => (
                  <li key={row.key} className="flex min-w-0 flex-col gap-2 rounded-[var(--radius-control)] border border-[var(--border)] p-2 sm:flex-row sm:items-end">
                    <Input
                      label="Header name"
                      placeholder="x-custom-header"
                      value={row.name}
                      onChange={(event) => updateHeader(row.key, "name", event.target.value)}
                      wrapperClassName="min-w-0 flex-1"
                      disabled={saving}
                    />
                    <Input
                      label="Header value"
                      placeholder="value"
                      value={row.value}
                      onChange={(event) => updateHeader(row.key, "value", event.target.value)}
                      wrapperClassName="min-w-0 flex-1"
                      disabled={saving}
                    />
                    <Button
                      size="sm"
                      variant="danger-ghost"
                      icon="delete"
                      className="w-11 shrink-0 px-0"
                      aria-label={`Remove header ${row.name || "row"}`}
                      title="Remove header"
                      onClick={() => removeHeader(row.key)}
                      disabled={saving}
                    />
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : null}
      </form>
    </Drawer>
  );
}
