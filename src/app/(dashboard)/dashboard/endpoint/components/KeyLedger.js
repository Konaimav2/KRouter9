"use client";

import { Badge, Button, Icon, LoadFailedState, Loading } from "@/shared/components";

function formatCount(value) {
  const num = Number(value);
  return Number.isFinite(num) ? num.toLocaleString("en-US") : "N/A";
}

function formatMoney(value) {
  const num = Number(value);
  return Number.isFinite(num) ? `$${num.toFixed(4)}` : "N/A";
}

function formatTimestamp(value) {
  if (!value) return "Not recorded";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not recorded";
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function keyStatus(key) {
  if (key.isActive === false) return { tone: "warning", label: "Paused" };
  if (key.expiresAt) {
    const expiry = Date.parse(key.expiresAt);
    if (Number.isFinite(expiry) && expiry <= Date.now()) return { tone: "danger", label: "Expired" };
  }
  return { tone: "success", label: "Active" };
}

function policyInfo(key) {
  if (key.modelPolicy === "whitelist") {
    const count = Array.isArray(key.allowedModels) ? key.allowedModels.length : 0;
    return { tone: "info", label: `Allowlist (${count})` };
  }
  if (key.modelPolicy === "blacklist") {
    const count = Array.isArray(key.blockedModels) ? key.blockedModels.length : 0;
    return { tone: "warning", label: `Blocklist (${count})` };
  }
  return { tone: "neutral", label: "All models" };
}

function usageInfo(key) {
  const tokens = Number(key.usageTokens || 0);
  const quota = Number(key.quotaLimit || 0);
  const cost = Number(key.usageCost || 0);
  const credit = Number(key.creditLimit || 0);
  const rpm = Number(key.rpmLimit || 0);
  const tpm = Number(key.tpmLimit || 0);
  return {
    tokens: quota > 0 ? `${formatCount(tokens)} / ${formatCount(quota)}` : formatCount(tokens),
    tokensLabel: quota > 0 ? "tokens" : "tokens, no limit",
    cost: credit > 0 ? `${formatMoney(cost)} / ${formatMoney(credit)}` : formatMoney(cost),
    rates: `RPM ${rpm > 0 ? formatCount(rpm) : "none"} · TPM ${tpm > 0 ? formatCount(tpm) : "none"}`,
  };
}

function KeyActions({ apiKey, onReveal, onEdit, onRotate, onDelete, withLabels = false }) {
  const label = apiKey.name || "key";
  if (withLabels) {
    return (
      <>
        <Button size="sm" variant="secondary" icon="visibility" onClick={() => onReveal(apiKey)}>
          Reveal
        </Button>
        <Button size="sm" variant="secondary" icon="edit" onClick={() => onEdit(apiKey)}>
          Edit
        </Button>
        <Button size="sm" variant="secondary" icon="autorenew" onClick={() => onRotate(apiKey)}>
          Rotate
        </Button>
        <Button size="sm" variant="danger-ghost" icon="delete" onClick={() => onDelete(apiKey)}>
          Delete
        </Button>
      </>
    );
  }
  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        icon="visibility"
        className="w-11 px-0"
        title={`Reveal ${label}`}
        aria-label={`Reveal key ${label}`}
        onClick={() => onReveal(apiKey)}
      />
      <Button
        size="sm"
        variant="ghost"
        icon="edit"
        className="w-11 px-0"
        title={`Edit ${label}`}
        aria-label={`Edit key ${label}`}
        onClick={() => onEdit(apiKey)}
      />
      <Button
        size="sm"
        variant="ghost"
        icon="autorenew"
        className="w-11 px-0"
        title={`Rotate ${label}`}
        aria-label={`Rotate key ${label}`}
        onClick={() => onRotate(apiKey)}
      />
      <Button
        size="sm"
        variant="ghost"
        icon="delete"
        className="w-11 px-0 text-[var(--danger)] hover:bg-[var(--danger-wash)]"
        title={`Delete ${label}`}
        aria-label={`Delete key ${label}`}
        onClick={() => onDelete(apiKey)}
      />
    </>
  );
}

export default function KeyLedger({
  keys,
  loading,
  error,
  retrying,
  onRetry,
  onCreate,
  onReveal,
  onEdit,
  onRotate,
  onDelete,
}) {
  if (loading) {
    return <Loading label="Loading API keys" rows={4} />;
  }

  if (error) {
    return (
      <LoadFailedState
        title="Could not load API keys"
        message={`${error} The ledger stays empty until this read succeeds.`}
        onRetry={onRetry}
        retrying={retrying}
      />
    );
  }

  if (!keys || keys.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-[var(--radius-control)] border border-dashed border-[var(--border-strong)] px-4 py-10 text-center">
        <span className="grid size-12 place-items-center rounded-full border border-[var(--border)] bg-[var(--surface-muted)] text-[var(--accent)]">
          <Icon name="key" size={24} />
        </span>
        <p className="m-0 text-sm font-semibold text-[var(--text)]">No API keys yet</p>
        <p className="m-0 max-w-md text-sm leading-5 text-[var(--text-muted)]">
          Create a key before sending requests to /v1. Keys can be limited, paused, rotated, and
          deleted from this ledger.
        </p>
        <Button icon="add" onClick={onCreate}>
          Create key
        </Button>
      </div>
    );
  }

  return (
    <div className="min-w-0">
      {/* Table at md and above; labelled cards below md. DESIGN.md 7.3 / 12.1 */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[860px] border-collapse text-start text-[13px] leading-5">
          <thead>
            <tr className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-xs text-[var(--text-muted)]">
              <th scope="col" className="sticky start-0 z-[1] bg-[var(--surface-muted)] px-3 py-2.5 text-start font-medium">
                Name
              </th>
              <th scope="col" className="px-3 py-2.5 text-start font-medium">Key</th>
              <th scope="col" className="px-3 py-2.5 text-start font-medium">Scopes</th>
              <th scope="col" className="px-3 py-2.5 text-start font-medium">Usage / limit</th>
              <th scope="col" className="px-3 py-2.5 text-start font-medium">Status</th>
              <th scope="col" className="px-3 py-2.5 text-end font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {keys.map((key) => {
              const status = keyStatus(key);
              const policy = policyInfo(key);
              const usage = usageInfo(key);
              return (
                <tr
                  key={key.id}
                  className="group border-b border-[var(--border-subtle)] last:border-b-0 hover:bg-[var(--surface-hover)]"
                >
                  <td className="sticky start-0 z-[1] bg-[var(--surface)] px-3 py-3 align-top group-hover:bg-[var(--surface-hover)]">
                    <p className="m-0 max-w-[14rem] truncate text-sm font-medium text-[var(--text)]" title={key.name || "N/A"}>
                      {key.name || "N/A"}
                    </p>
                    <p className="m-0 mt-0.5 text-xs text-[var(--text-muted)]">
                      Created {formatTimestamp(key.createdAt)}
                    </p>
                  </td>
                  <td className="px-3 py-3 align-top">
                    <code className="data-text block max-w-[13rem] truncate text-[13px] text-[var(--text)]" title={key.maskedKey || "N/A"}>
                      {key.maskedKey || "N/A"}
                    </code>
                    {key.expiresAt ? (
                      <p className="m-0 mt-0.5 text-xs text-[var(--text-muted)]">
                        Expires {formatTimestamp(key.expiresAt)}
                      </p>
                    ) : (
                      <p className="m-0 mt-0.5 text-xs text-[var(--text-muted)]">No expiry</p>
                    )}
                  </td>
                  <td className="px-3 py-3 align-top">
                    <Badge tone={policy.tone}>{policy.label}</Badge>
                  </td>
                  <td className="data-text px-3 py-3 align-top text-[13px] text-[var(--text)]">
                    <p className="m-0">{usage.tokens}</p>
                    <p className="m-0 text-xs text-[var(--text-muted)]">{usage.tokensLabel}</p>
                    <p className="m-0 mt-1">{usage.cost}</p>
                    <p className="m-0 text-xs text-[var(--text-muted)]">{usage.rates}</p>
                  </td>
                  <td className="px-3 py-3 align-top">
                    <Badge tone={status.tone} dot>{status.label}</Badge>
                  </td>
                  <td className="px-3 py-3 align-top">
                    <div className="flex items-center justify-end gap-2">
                      <KeyActions apiKey={key} onReveal={onReveal} onEdit={onEdit} onRotate={onRotate} onDelete={onDelete} />
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <ul className="m-0 flex list-none flex-col divide-y divide-[var(--border-subtle)] p-0 md:hidden">
        {keys.map((key) => {
          const status = keyStatus(key);
          const policy = policyInfo(key);
          const usage = usageInfo(key);
          return (
            <li key={key.id} className="flex min-w-0 flex-col gap-3 py-4 first:pt-0 last:pb-0">
              <div className="flex min-w-0 items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="m-0 truncate text-sm font-semibold text-[var(--text)]">{key.name || "N/A"}</p>
                  <p className="m-0 mt-0.5 text-xs text-[var(--text-muted)]">
                    Created {formatTimestamp(key.createdAt)}
                  </p>
                </div>
                <Badge tone={status.tone} dot>{status.label}</Badge>
              </div>
              <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-xs">
                <dt className="text-[var(--text-muted)]">Key</dt>
                <dd className="m-0 min-w-0">
                  <code className="data-text break-all text-[13px] text-[var(--text)]">{key.maskedKey || "N/A"}</code>
                </dd>
                <dt className="text-[var(--text-muted)]">Scopes</dt>
                <dd className="m-0 min-w-0">
                  <Badge tone={policy.tone}>{policy.label}</Badge>
                </dd>
                <dt className="text-[var(--text-muted)]">Expiry</dt>
                <dd className="m-0 text-[var(--text)]">
                  {key.expiresAt ? formatTimestamp(key.expiresAt) : "No expiry"}
                </dd>
                <dt className="text-[var(--text-muted)]">Usage</dt>
                <dd className="data-text m-0 min-w-0 break-words text-[13px] text-[var(--text)]">
                  {usage.tokens} {usage.tokensLabel}
                </dd>
                <dt className="text-[var(--text-muted)]">Cost</dt>
                <dd className="data-text m-0 min-w-0 break-words text-[13px] text-[var(--text)]">{usage.cost}</dd>
                <dt className="text-[var(--text-muted)]">Limits</dt>
                <dd className="data-text m-0 min-w-0 break-words text-[13px] text-[var(--text)]">{usage.rates}</dd>
              </dl>
              <div className="flex flex-wrap items-center gap-2">
                <KeyActions withLabels apiKey={key} onReveal={onReveal} onEdit={onEdit} onRotate={onRotate} onDelete={onDelete} />
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
