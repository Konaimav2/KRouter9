"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Badge,
  Button,
  DashboardPage,
  Icon,
  Input,
  PageHeader,
  Panel,
  PanelBody,
  PanelHeader,
  Select,
} from "@/shared/components";
import {
  AI_PROVIDERS,
  APIKEY_PROVIDERS,
  OAUTH_PROVIDERS,
  WEB_COOKIE_PROVIDERS,
  FREE_TIER_PROVIDERS,
} from "@/shared/constants/providers";
import { useNotificationStore } from "@/store/notificationStore";
import LinkButton from "../components/LinkButton";
import ProviderIcon from "../components/ProviderIcon";

const AUTH_LABELS = {
  apikey: "API Key",
  cookie: "Cookie",
  oauth: "OAuth",
};

function authMethodsFor(providerId) {
  if (!providerId) return ["apikey"];
  if (WEB_COOKIE_PROVIDERS?.[providerId]) return ["cookie"];
  const provider = AI_PROVIDERS[providerId];
  const supportsApiKey =
    Boolean(APIKEY_PROVIDERS?.[providerId]) ||
    Boolean(FREE_TIER_PROVIDERS?.[providerId]) ||
    Boolean(provider?.authModes?.includes("apikey"));
  const isOAuthOnly = Boolean(OAUTH_PROVIDERS?.[providerId]) && !supportsApiKey;
  if (isOAuthOnly) return ["oauth"];
  if (OAUTH_PROVIDERS?.[providerId] && supportsApiKey) return ["apikey", "oauth"];
  return ["apikey"];
}

function buildProviderGroups() {
  const buckets = [
    {
      label: "OAuth",
      ids: Object.keys(OAUTH_PROVIDERS || {}),
    },
    {
      label: "Free and free tier",
      ids: [
        ...Object.keys(AI_PROVIDERS || {}).filter(
          (id) => !APIKEY_PROVIDERS?.[id] && !OAUTH_PROVIDERS?.[id] && !WEB_COOKIE_PROVIDERS?.[id]
        ),
      ],
    },
    {
      label: "API key",
      ids: Object.keys(APIKEY_PROVIDERS || {}),
    },
    {
      label: "Web cookie",
      ids: Object.keys(WEB_COOKIE_PROVIDERS || {}),
    },
  ];
  const placed = new Set();
  const groups = [];
  for (const bucket of buckets) {
    const entries = bucket.ids
      .filter((id) => {
        if (placed.has(id)) return false;
        const info = AI_PROVIDERS?.[id];
        if (!info || info.hidden) return false;
        placed.add(id);
        return true;
      })
      .map((id) => ({ id, name: AI_PROVIDERS[id].name || id }))
      .sort((a, b) => a.name.localeCompare(b.name));
    if (entries.length > 0) groups.push({ label: bucket.label, entries });
  }
  return groups;
}

export default function NewProviderPage() {
  const router = useRouter();
  const notify = useNotificationStore.getState();

  const providerGroups = useMemo(() => buildProviderGroups(), []);

  const [provider, setProvider] = useState("");
  const [authMethod, setAuthMethod] = useState("apikey");
  const [apiKey, setApiKey] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [priority, setPriority] = useState("");
  const [defaultModel, setDefaultModel] = useState("");

  const [fieldErrors, setFieldErrors] = useState({});
  const [submitError, setSubmitError] = useState("");
  const [saving, setSaving] = useState(false);
  const [validating, setValidating] = useState(false);
  const [validateResult, setValidateResult] = useState(null);

  const selectedProvider = provider ? AI_PROVIDERS[provider] : null;
  const methodIds = authMethodsFor(provider);
  const isOAuth = authMethod === "oauth";
  const isCookie = authMethod === "cookie";

  const handleProviderChange = (nextProvider) => {
    setProvider(nextProvider);
    setValidateResult(null);
    setSubmitError("");
    setFieldErrors((prev) => ({ ...prev, provider: "", apiKey: "" }));
    const methods = authMethodsFor(nextProvider);
    setAuthMethod(methods[0] || "apikey");
  };

  const credentialOptional =
    Boolean(selectedProvider?.noAuth) ||
    provider === "ollama-local" ||
    Boolean(selectedProvider?.apiKeyOptionalWith);

  const handleValidate = async () => {
    if (!provider) {
      setValidateResult({ ok: false, message: "Select a provider first." });
      return;
    }
    if (!apiKey.trim() && !credentialOptional) {
      setValidateResult({ ok: false, message: "Enter a credential to test." });
      return;
    }
    setValidating(true);
    setValidateResult(null);
    try {
      const res = await fetch("/api/providers/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider, apiKey: apiKey.trim() }),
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
    if (!provider) nextErrors.provider = "Select a provider.";
    if (isOAuth) {
      setSubmitError("OAuth accounts are connected from the provider page.");
      return;
    }
    if (!apiKey.trim() && !credentialOptional) {
      nextErrors.apiKey = isCookie ? "Cookie value is required." : "API Key is required.";
    }
    if (priority.trim()) {
      const parsed = Number(priority);
      if (!Number.isFinite(parsed) || parsed < 1) nextErrors.priority = "Priority must be 1 or higher.";
    }
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSaving(true);
    setSubmitError("");
    try {
      const res = await fetch("/api/providers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider,
          apiKey: apiKey.trim(),
          displayName: displayName.trim() || undefined,
          priority: priority.trim() ? Number(priority) : undefined,
          defaultModel: defaultModel.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSubmitError(data.error || "Could not create the provider connection.");
        setSaving(false);
        return;
      }
      notify.success(`${displayName.trim() || selectedProvider?.name || provider} connection created.`);
      router.push("/dashboard/providers");
    } catch {
      setSubmitError("Could not create the provider connection. Check the gateway and try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <DashboardPage>
      <nav aria-label="Breadcrumb" className="mb-2">
        <Link
          href="/dashboard/providers"
          className="hit-target inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-[var(--text-muted)] hover:text-[var(--accent)]"
        >
          <Icon name="arrow_back" size={18} />
          Back to Providers
        </Link>
      </nav>

      <PageHeader
        eyebrow="Providers"
        title="Add New Provider"
        description="Create a provider connection with an API key or a browser session cookie."
      />

      <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <Panel className="min-w-0 overflow-hidden">
          <PanelHeader title="Connection details" />
          <PanelBody>
            <form onSubmit={handleSubmit} className="flex min-w-0 flex-col gap-5">
              {submitError ? (
                <div role="alert" className="rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-wash)] px-3 py-2 text-sm text-[var(--text)]">
                  {submitError}
                </div>
              ) : null}

              <section className="flex min-w-0 flex-col gap-3" aria-label="Provider">
                <Select
                  label="Provider"
                  value={provider}
                  onChange={(event) => handleProviderChange(event.target.value)}
                  error={fieldErrors.provider}
                  disabled={saving}
                  required
                >
                  <option value="">Select a provider</option>
                  {providerGroups.map((group) => (
                    <optgroup key={group.label} label={group.label}>
                      {group.entries.map((entry) => (
                        <option key={entry.id} value={entry.id}>{entry.name}</option>
                      ))}
                    </optgroup>
                  ))}
                </Select>
                {methodIds.length > 1 ? (
                  <div role="group" aria-label="Authentication method" className="flex flex-wrap gap-2">
                    {methodIds.map((methodId) => {
                      const selected = authMethod === methodId;
                      return (
                        <button
                          key={methodId}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => {
                            setAuthMethod(methodId);
                            setValidateResult(null);
                            setSubmitError("");
                          }}
                          disabled={saving}
                          className={`hit-target inline-flex min-h-11 items-center gap-1.5 rounded-[var(--radius-control)] border px-3 text-sm font-medium transition-colors ${
                            selected
                              ? "border-[var(--accent)] bg-[var(--accent-pill-bg)] text-[var(--accent)]"
                              : "border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-hover)]"
                          }`}
                        >
                          <Icon name={methodId === "apikey" ? "key" : "lock"} size={16} />
                          {AUTH_LABELS[methodId] || methodId}
                        </button>
                      );
                    })}
                  </div>
                ) : null}
              </section>

              <section className="flex min-w-0 flex-col gap-3 border-t border-[var(--border-subtle)] pt-4" aria-label="Authentication">
                {isOAuth ? (
                  <div className="flex min-w-0 flex-col gap-3 rounded-[var(--radius-control)] border border-[var(--info)] bg-[var(--info-wash)] p-3">
                    <p className="m-0 text-sm leading-5 text-[var(--text-muted)]">
                      OAuth accounts are connected from the provider page, which starts the sign-in flow.
                    </p>
                    {provider ? (
                      <div>
                        <LinkButton href={`/dashboard/providers/${encodeURIComponent(provider)}`} variant="secondary" icon="link">
                          Open {selectedProvider?.name || "provider"} page
                        </LinkButton>
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <>
                    <Input
                      label={isCookie ? "Cookie value" : "API Key"}
                      type="password"
                      placeholder={isCookie ? "Paste the session cookie" : "Enter the provider API key"}
                      value={apiKey}
                      onChange={(event) => {
                        setApiKey(event.target.value);
                        setValidateResult(null);
                        if (fieldErrors.apiKey) setFieldErrors((prev) => ({ ...prev, apiKey: "" }));
                      }}
                      error={fieldErrors.apiKey}
                      helper={
                        credentialOptional
                          ? "Optional for this provider. Stored server-side and masked on read."
                          : "Stored server-side and masked after saving."
                      }
                      disabled={saving}
                      autoComplete="off"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        variant="secondary"
                        icon="science"
                        onClick={handleValidate}
                        disabled={saving || validating || !provider}
                      >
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
                  </>
                )}
              </section>

              {!isOAuth ? (
                <section className="flex min-w-0 flex-col gap-3 border-t border-[var(--border-subtle)] pt-4" aria-label="Connection options">
                  <Input
                    label="Display name"
                    placeholder="Production key"
                    value={displayName}
                    onChange={(event) => setDisplayName(event.target.value)}
                    helper="Optional. Shown in the provider lane to tell accounts apart."
                    disabled={saving}
                  />
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Input
                      label="Priority"
                      type="number"
                      min="1"
                      step="1"
                      placeholder="Automatic"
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
                  <p className="m-0 text-xs leading-5 text-[var(--text-muted)]">
                    New connections are active immediately. Pause or edit them from the provider lane.
                  </p>
                </section>
              ) : null}

              <div className="flex flex-col-reverse gap-2 border-t border-[var(--border-subtle)] pt-4 sm:flex-row sm:justify-end">
                <LinkButton href="/dashboard/providers" variant="secondary">
                  Cancel
                </LinkButton>
                <Button type="submit" icon="check" disabled={saving || isOAuth}>
                  {saving ? "Creating..." : "Create provider"}
                </Button>
              </div>
            </form>
          </PanelBody>
        </Panel>

        <aside className="flex min-w-0 flex-col gap-3" aria-label="Provider summary">
          <Panel className="min-w-0 overflow-hidden">
            <PanelHeader title="Selected provider" />
            <PanelBody className="flex min-w-0 flex-col gap-3">
              {selectedProvider ? (
                <>
                  <div className="flex min-w-0 items-center gap-3">
                    <ProviderIcon providerId={provider} name={selectedProvider.name} size={24} />
                    <div className="min-w-0">
                      <p className="m-0 truncate text-sm font-semibold text-[var(--text)]">{selectedProvider.name}</p>
                      <p className="data-text m-0 truncate text-xs text-[var(--text-muted)]">{provider}</p>
                    </div>
                  </div>
                  <dl className="m-0 flex min-w-0 flex-col gap-2 border-t border-[var(--border-subtle)] pt-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-[var(--text-muted)]">Method</dt>
                      <dd className="m-0 font-medium text-[var(--text)]">{AUTH_LABELS[authMethod] || authMethod}</dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-[var(--text-muted)]">Kind</dt>
                      <dd className="m-0 flex flex-wrap justify-end gap-1">
                        {(selectedProvider.serviceKinds || ["llm"]).map((kind) => (
                          <Badge key={kind} compact tone="neutral">{kind}</Badge>
                        ))}
                      </dd>
                    </div>
                  </dl>
                  {selectedProvider.notice?.apiKeyUrl ? (
                    <a
                      href={selectedProvider.notice.apiKeyUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hit-target inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-[var(--accent)] hover:text-[var(--accent-hover)] hover:underline"
                    >
                      Get an API key
                      <Icon name="open_in_new" size={14} />
                    </a>
                  ) : null}
                  {selectedProvider.notice?.deprecationNotice ? (
                    <p className="m-0 rounded-[var(--radius-control)] border border-[var(--warning)] bg-[var(--warning-wash)] p-2 text-xs leading-5 text-[var(--text-muted)]">
                      {selectedProvider.notice.deprecationNotice}
                    </p>
                  ) : null}
                </>
              ) : (
                <p className="m-0 text-sm leading-5 text-[var(--text-muted)]">
                  Pick a provider to see its authentication method and details.
                </p>
              )}
            </PanelBody>
          </Panel>
          <p className="m-0 text-xs leading-5 text-[var(--text-muted)]">
            Saving returns to the Providers page, where the new connection appears in its provider lane.
          </p>
        </aside>
      </div>
    </DashboardPage>
  );
}
