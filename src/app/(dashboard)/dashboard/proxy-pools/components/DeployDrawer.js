"use client";

import { useEffect, useState } from "react";
import PropTypes from "prop-types";
import {
  Drawer,
  Button,
  Input,
  SegmentedControl,
  CopyButton,
  Icon,
} from "@/shared/components";
import { useNotificationStore } from "@/store/notificationStore";

const KIND_OPTIONS = [
  { value: "vercel", label: "Vercel" },
  { value: "cloudflare", label: "Cloudflare" },
  { value: "deno", label: "Deno Deploy" },
];

function emptyFields() {
  return {
    vercelToken: "",
    accountId: "",
    apiToken: "",
    denoToken: "",
    orgDomain: "",
    projectName: "",
  };
}

function requiredGaps(kind, fields) {
  if (kind === "vercel" && !fields.vercelToken.trim()) return "Vercel API token is required.";
  if (kind === "cloudflare") {
    if (!fields.accountId.trim()) return "Cloudflare account ID is required.";
    if (!fields.apiToken.trim()) return "Cloudflare API token is required.";
  }
  if (kind === "deno") {
    if (!fields.denoToken.trim()) return "Deno Deploy API token is required.";
    if (!fields.orgDomain.trim()) return "Organization domain is required.";
  }
  return "";
}

export default function DeployDrawer({ open, onClose, onDeployed }) {
  const [kind, setKind] = useState("vercel");
  const [fields, setFields] = useState(emptyFields);
  const [deploying, setDeploying] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);

  const successToast = useNotificationStore((s) => s.success);
  const errorToast = useNotificationStore((s) => s.error);

  useEffect(() => {
    if (!open) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setKind("vercel");
    setFields(emptyFields());
    setDeploying(false);
    setError("");
    setResult(null);
  }, [open]);

  const setField = (key, value) => setFields((prev) => ({ ...prev, [key]: value }));

  const handleDeploy = async (event) => {
    event?.preventDefault?.();
    if (deploying) return;
    const gap = requiredGaps(kind, fields);
    if (gap) {
      setError(gap);
      return;
    }
    setDeploying(true);
    setError("");
    const payload = {};
    if (kind === "vercel") {
      payload.vercelToken = fields.vercelToken.trim();
    } else if (kind === "cloudflare") {
      payload.accountId = fields.accountId.trim();
      payload.apiToken = fields.apiToken.trim();
    } else {
      payload.denoToken = fields.denoToken.trim();
      payload.orgDomain = fields.orgDomain.trim();
    }
    if (fields.projectName.trim()) payload.projectName = fields.projectName.trim();

    try {
      const res = await fetch(`/api/proxy-pools/${kind}-deploy`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const message = data.error || `Deploy failed (HTTP ${res.status}).`;
        setError(message);
        errorToast(message, "Relay deploy failed");
        return;
      }
      setResult({ deployUrl: data.deployUrl || "", proxyPool: data.proxyPool || null });
      successToast(data.deployUrl ? `Relay deployed at ${data.deployUrl}.` : "Relay deployed.", "Deploy complete");
      onDeployed?.(data.proxyPool);
    } catch (err) {
      const message = `Deploy failed: ${err?.message || "network error"}.`;
      setError(message);
      errorToast(message, "Relay deploy failed");
    } finally {
      setDeploying(false);
    }
  };

  const changedKind = (nextKind) => {
    setKind(nextKind);
    setError("");
    setResult(null);
  };

  return (
    <Drawer
      open={open}
      onClose={() => {
        if (!deploying) onClose?.();
      }}
      title="Deploy relay"
      footer={
        result ? (
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose} disabled={deploying}>
              Cancel
            </Button>
            <Button type="submit" form="deploy-relay-form" disabled={deploying}>
              {deploying ? "Deploying..." : `Deploy to ${KIND_OPTIONS.find((item) => item.value === kind)?.label || kind}`}
            </Button>
          </>
        )
      }
    >
      <div className="flex flex-col gap-4">
        <SegmentedControl options={KIND_OPTIONS} value={kind} onChange={changedKind} aria-label="Relay platform" />

        {result ? (
          <div className="flex flex-col gap-3 rounded-[var(--radius-control)] border border-[var(--success)] bg-[var(--success-wash)] p-4" role="status">
            <div className="flex items-center gap-2 text-[var(--success)]">
              <Icon name="check_circle" size={20} />
              <span className="text-sm font-semibold">Relay deployed</span>
            </div>
            <p className="m-0 text-sm text-[var(--text)]">
              {result.proxyPool?.name ? `${result.proxyPool.name} was added to the pool list.` : "The relay was added to the pool list."}
            </p>
            {result.deployUrl ? (
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <code className="data-text min-w-0 break-all rounded-[var(--radius-compact)] bg-[var(--surface)] px-2 py-1 text-[13px] text-[var(--text)]">
                  {result.deployUrl}
                </code>
                <CopyButton value={result.deployUrl} label="Copy URL" ariaLabel="Copy deploy URL" />
              </div>
            ) : null}
          </div>
        ) : (
          <form id="deploy-relay-form" onSubmit={handleDeploy} className="flex flex-col gap-4">
            {kind === "vercel" ? (
              <>
                <Input
                  label="Vercel API token"
                  type="password"
                  autoComplete="off"
                  value={fields.vercelToken}
                  onChange={(event) => setField("vercelToken", event.target.value)}
                  required
                  helper="Used once to deploy the relay. It is not stored by the dashboard."
                />
              </>
            ) : null}
            {kind === "cloudflare" ? (
              <>
                <Input
                  label="Cloudflare account ID"
                  value={fields.accountId}
                  onChange={(event) => setField("accountId", event.target.value)}
                  required
                />
                <Input
                  label="Cloudflare API token"
                  type="password"
                  autoComplete="off"
                  value={fields.apiToken}
                  onChange={(event) => setField("apiToken", event.target.value)}
                  required
                  helper="Used once to deploy the relay. It is not stored by the dashboard."
                />
              </>
            ) : null}
            {kind === "deno" ? (
              <>
                <Input
                  label="Deno Deploy API token"
                  type="password"
                  autoComplete="off"
                  value={fields.denoToken}
                  onChange={(event) => setField("denoToken", event.target.value)}
                  required
                  helper="Used once to deploy the relay. It is not stored by the dashboard."
                />
                <Input
                  label="Organization domain"
                  value={fields.orgDomain}
                  onChange={(event) => setField("orgDomain", event.target.value)}
                  placeholder="your-org.deno.dev"
                  required
                />
              </>
            ) : null}
            <Input
              label="Project name (optional)"
              value={fields.projectName}
              onChange={(event) => setField("projectName", event.target.value)}
              placeholder="relay"
              helper="Defaults to a generated relay name."
            />
            {error ? (
              <p role="alert" className="m-0 rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-wash)] px-3 py-2 text-sm text-[var(--danger)]">
                {error}
              </p>
            ) : null}
          </form>
        )}
      </div>
    </Drawer>
  );
}

DeployDrawer.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func,
  onDeployed: PropTypes.func,
};
