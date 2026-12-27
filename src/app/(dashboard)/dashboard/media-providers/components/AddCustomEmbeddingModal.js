"use client";

import { useState } from "react";
import { Button, Input, Modal } from "@/shared/components";
import { MODEL_PREFIX_PATTERN } from "@/shared/constants/providers";

/**
 * Create a custom embedding provider node (POST /api/provider-nodes with
 * type custom-embedding). The node then appears on the Embedding page and has
 * its own detail page at /dashboard/media-providers/embedding/[nodeId].
 */
export default function AddCustomEmbeddingModal({ onClose, onCreated }) {
  const [name, setName] = useState("");
  const [prefix, setPrefix] = useState("");
  const [baseUrl, setBaseUrl] = useState("");

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});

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
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/provider-nodes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "custom-embedding",
          name: name.trim(),
          prefix: prefix.trim(),
          baseUrl: baseUrl.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Could not add the custom embedding endpoint.");
        setSaving(false);
        return;
      }
      onCreated(data.node || null);
    } catch {
      setError("Could not add the custom embedding endpoint. Check the gateway and try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={() => !saving && onClose()}
      title="Add custom embedding"
      width="md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="custom-embedding-form" disabled={saving}>
            {saving ? "Adding..." : "Add endpoint"}
          </Button>
        </>
      }
    >
      <form id="custom-embedding-form" onSubmit={handleSubmit} className="flex min-w-0 flex-col gap-4">
        {error ? (
          <div role="alert" className="rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-wash)] px-3 py-2 text-sm text-[var(--text)]">
            {error}
          </div>
        ) : null}

        <Input
          label="Name"
          placeholder="Local embeddings"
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
          placeholder="local-embed"
          value={prefix}
          onChange={(event) => {
            setPrefix(event.target.value);
            if (fieldErrors.prefix) setFieldErrors((prev) => ({ ...prev, prefix: "" }));
          }}
          helper="First segment of routed model ids, for example local-embed/text-embedding-3-small."
          error={fieldErrors.prefix}
          disabled={saving}
          required
        />
        <Input
          label="Base URL"
          placeholder="https://api.example.com/v1"
          value={baseUrl}
          onChange={(event) => {
            setBaseUrl(event.target.value);
            if (fieldErrors.baseUrl) setFieldErrors((prev) => ({ ...prev, baseUrl: "" }));
          }}
          helper="OpenAI compatible base URL. A trailing /embeddings is trimmed automatically."
          error={fieldErrors.baseUrl}
          disabled={saving}
          required
        />
        <p className="m-0 text-xs leading-5 text-[var(--text-muted)]">
          After creating the endpoint, open its page to add an API key connection and run a test
          embedding request.
        </p>
      </form>
    </Modal>
  );
}
