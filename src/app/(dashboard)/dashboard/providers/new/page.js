"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Card, Button, Input, Select, Toggle } from "@/shared/components";
import Icon from "@/shared/components/Icon";
import { AI_PROVIDERS, AUTH_METHODS, OAUTH_PROVIDERS, WEB_COOKIE_PROVIDERS } from "@/shared/constants/config";

const providerOptions = Object.values(AI_PROVIDERS).map((p) => ({
  value: p.id,
  label: p.name,
}));

const ALL_AUTH_METHOD_IDS = Object.values(AUTH_METHODS).map((m) => m.id);
const AUTH_METHOD_ICONS = {
  [AUTH_METHODS.apikey.id]: "key",
  [AUTH_METHODS.oauth.id]: "lock",
  [AUTH_METHODS.cookie.id]: "cookie",
};

// Which auth methods a provider supports, derived from the registry category.
// No provider selected: every method is offered.
function getAuthMethodIds(providerId) {
  if (!providerId) return ALL_AUTH_METHOD_IDS;
  if (WEB_COOKIE_PROVIDERS?.[providerId]) return [AUTH_METHODS.cookie.id];
  if (OAUTH_PROVIDERS?.[providerId]) {
    const supportsApiKey = AI_PROVIDERS[providerId]?.authModes?.includes(AUTH_METHODS.apikey.id);
    return supportsApiKey ? [AUTH_METHODS.oauth.id, AUTH_METHODS.apikey.id] : [AUTH_METHODS.oauth.id];
  }
  return [AUTH_METHODS.apikey.id];
}

export default function NewProviderPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    provider: "",
    authMethod: AUTH_METHODS.apikey.id,
    apiKey: "",
    displayName: "",
    isActive: true,
  });
  const [errors, setErrors] = useState({});

  const handleChange = (field, value) => {
    setFormData((prev) => {
      const next = { ...prev, [field]: value };
      // Keep the auth method valid for the chosen provider.
      if (field === "provider") {
        const allowed = getAuthMethodIds(value);
        if (!allowed.includes(next.authMethod)) next.authMethod = allowed[0];
      }
      return next;
    });
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: null }));
    }
  };

  const selectedProvider = AI_PROVIDERS[formData.provider];
  const authMethodIds = getAuthMethodIds(formData.provider);
  const isCookie = formData.authMethod === AUTH_METHODS.cookie.id;
  const isOAuth = formData.authMethod === AUTH_METHODS.oauth.id;

  const validate = () => {
    const newErrors = {};
    if (!formData.provider) newErrors.provider = "Please select a provider";
    if (formData.authMethod === AUTH_METHODS.oauth.id) {
      newErrors.submit = "OAuth accounts are connected from the provider page.";
    } else if (!formData.apiKey) {
      newErrors.apiKey = isCookie ? "Cookie value is required" : "API Key is required";
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;

    setLoading(true);
    try {
      const response = await fetch("/api/providers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // The POST route reads provider, apiKey (also the cookie value),
        // displayName and isActive; the auth method is UI-only.
        body: JSON.stringify({
          provider: formData.provider,
          apiKey: formData.apiKey,
          displayName: formData.displayName,
          isActive: formData.isActive,
        }),
      });

      if (response.ok) {
        router.push("/dashboard/providers");
      } else {
        const data = await response.json();
        setErrors({ submit: data.error || "Failed to create provider" });
      }
    } catch {
      setErrors({ submit: "An error occurred. Please try again." });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto flex min-w-0 max-w-5xl flex-col">
      <header className="mb-5 min-w-0">
        <Link
          href="/dashboard/providers"
          className="mb-2 inline-flex min-h-11 items-center gap-1 text-sm text-[var(--text-muted)] transition-colors hover:text-[var(--accent)]"
        >
          <Icon name="arrow_back" size={18} />
          Back to Providers
        </Link>
        <h1 className="page-title text-title font-semibold tracking-[-0.02em]">Add New Provider</h1>
        <p className="mt-2 text-sm text-[var(--text-muted)]">
          Configure a new AI provider to use with your applications.
        </p>
      </header>

      <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <Card className="overflow-hidden p-0">
          <form onSubmit={handleSubmit} className="flex flex-col">
            <section className="flex flex-col gap-4 border-b border-[var(--border-subtle)] p-4 sm:p-5" aria-label="Provider">
              <div className="flex min-w-0 items-center justify-between gap-3">
                <h2 className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">01 Provider</h2>
              </div>
              <Select
                label="Provider"
                options={providerOptions}
                value={formData.provider}
                onChange={(e) => handleChange("provider", e.target.value)}
                placeholder="Select a provider"
                aria-label="Provider"
                error={errors.provider}
                required
              />
            </section>

            <section className="flex flex-col gap-4 border-b border-[var(--border-subtle)] p-4 sm:p-5" aria-label="Authentication">
              <h2 className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">02 Authentication</h2>
              <div className="flex flex-col gap-3">
                <p id="auth-method-label" className="text-sm font-medium text-[var(--text)]">
                  Authentication Method <span className="text-[var(--danger)]" aria-hidden="true">*</span>
                </p>
                <div role="group" aria-labelledby="auth-method-label" className="flex flex-col gap-3 sm:flex-row">
                  {authMethodIds.map((id) => {
                    const method = AUTH_METHODS[id];
                    const selected = formData.authMethod === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => handleChange("authMethod", id)}
                        className={`flex min-h-11 flex-1 items-center justify-center gap-2 rounded-[var(--radius-control)] border p-4 transition-colors ${
                          selected
                            ? "border-[var(--accent)] bg-[var(--accent-pill-bg)] text-[var(--accent)]"
                            : "border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-hover)]"
                        }`}
                      >
                        <Icon name={AUTH_METHOD_ICONS[id] || "lock"} aria-hidden="true" />
                        <span className="font-medium">{method.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {!isOAuth && (
                <Input
                  label={isCookie ? "Cookie value" : "API Key"}
                  type="password"
                  placeholder={isCookie ? "Paste the session cookie" : "Enter your API key"}
                  value={formData.apiKey}
                  onChange={(e) => handleChange("apiKey", e.target.value)}
                  error={errors.apiKey}
                  hint={isCookie ? "The cookie is encrypted and stored securely." : "Your API key will be encrypted and stored securely."}
                  autoComplete="off"
                  required
                />
              )}

              {isOAuth && (
                <div data-testid="oauth-section" className="provider-notice flex-col gap-3">
                  <p className="text-sm text-[var(--text-muted)]">
                    OAuth accounts are connected from the provider page, which opens the sign-in flow.
                  </p>
                  {selectedProvider ? (
                    <Link
                      href={`/dashboard/providers/${selectedProvider.id}`}
                      className="provider-action-secondary self-start"
                    >
                      <Icon name="link" size={18} aria-hidden="true" />
                      Connect {selectedProvider.name} with OAuth
                    </Link>
                  ) : (
                    <p className="text-sm text-[var(--text-muted)]">Select a provider first.</p>
                  )}
                </div>
              )}
            </section>

            <section className="flex flex-col gap-4 border-b border-[var(--border-subtle)] p-4 sm:p-5" aria-label="Access">
              <h2 className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">03 Access</h2>
              <Input
                label="Display Name"
                placeholder="e.g., Production API, Dev Environment"
                value={formData.displayName}
                onChange={(e) => handleChange("displayName", e.target.value)}
                hint="Optional. A friendly name to identify this configuration."
              />
              <Toggle
                checked={formData.isActive}
                onChange={(checked) => handleChange("isActive", checked)}
                label="Active"
                description="Enable this provider for use in your applications"
              />
            </section>

            <div className="flex flex-col gap-3 p-4 sm:p-5">
              {errors.submit && (
                <div role="alert" className="provider-notice provider-notice--danger text-sm font-medium text-[var(--danger)]">
                  {errors.submit}
                </div>
              )}
              <div className="flex flex-col gap-3 sm:flex-row sm:justify-end">
                <Link href="/dashboard/providers" className="sm:w-auto">
                  <Button type="button" variant="secondary" fullWidth>
                    Cancel
                  </Button>
                </Link>
                <Button type="submit" loading={loading} disabled={isOAuth} fullWidth className="sm:w-auto">
                  Create Provider
                </Button>
              </div>
            </div>
          </form>
        </Card>

        <aside className="flex min-w-0 flex-col gap-3" aria-label="Provider summary">
          <section className="overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-panel)]">
            <h2 className="text-sm font-semibold text-[var(--text)]">{selectedProvider ? selectedProvider.name : "No provider selected"}</h2>
            {selectedProvider ? (
              <div className="mt-3 flex items-center gap-3">
                <div className="provider-icon-tile">
                  <Icon name={selectedProvider.icon} size={20} style={{ color: selectedProvider.color }} />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[var(--text)]">{selectedProvider.name}</p>
                  <p className="text-sm text-[var(--text-muted)]">Selected provider</p>
                </div>
              </div>
            ) : (
              <p className="mt-2 text-sm text-[var(--text-muted)]">Pick a provider to see the supported authentication method.</p>
            )}
            <dl className="mt-4 flex flex-col gap-2 border-t border-[var(--border-subtle)] pt-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[var(--text-muted)]">Method</dt>
                <dd className="m-0 font-medium text-[var(--text)]">{AUTH_METHODS[formData.authMethod]?.name || "API key"}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[var(--text-muted)]">State</dt>
                <dd className="m-0 font-medium text-[var(--text)]">{formData.isActive ? "Active" : "Inactive"}</dd>
              </div>
            </dl>
          </section>
          <p className="text-xs leading-5 text-[var(--text-muted)]">
            Saving returns to the Providers page, where the new connection appears in its provider lane.
          </p>
        </aside>
      </div>
    </div>
  );
}
