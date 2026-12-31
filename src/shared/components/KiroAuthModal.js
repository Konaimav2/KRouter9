"use client";

import Icon from "@/shared/components/Icon";
import { useState, useEffect, useId } from "react";
import PropTypes from "prop-types";
import { Modal, Button, Input } from "@/shared/components";

function KiroMethodOption({ icon, title, description, onClick, hidden = false }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`${hidden ? "hidden " : ""}wr-auth-option min-h-11 w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] p-4 text-start text-[var(--text)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring-color)] motion-reduce:transition-none`}
    >
      <div className="flex items-start gap-3">
        <Icon name={icon} className="mt-0.5 shrink-0 text-[var(--accent)]" />
        <div className="min-w-0 flex-1">
          <h3 className="mb-1 font-semibold text-[var(--text)]">{title}</h3>
          <p className="text-sm text-[var(--text-muted)]">{description}</p>
        </div>
      </div>
    </button>
  );
}

KiroMethodOption.propTypes = {
  icon: PropTypes.string.isRequired,
  title: PropTypes.string.isRequired,
  description: PropTypes.string.isRequired,
  onClick: PropTypes.func.isRequired,
  hidden: PropTypes.bool,
};

/**
 * Kiro Auth Method Selection Modal
 * Auto-detects token from AWS SSO cache or allows manual import
 */
export default function KiroAuthModal({ isOpen, onMethodSelect, onClose }) {
  const fieldId = useId();
  const [selectedMethod, setSelectedMethod] = useState(null);
  const [idcStartUrl, setIdcStartUrl] = useState("");
  const [idcRegion, setIdcRegion] = useState("us-east-1");
  const [refreshToken, setRefreshToken] = useState("");
  const [cliProxyJson, setCliProxyJson] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [apiKeyRegion, setApiKeyRegion] = useState("us-east-1");
  const [error, setError] = useState(null);
  const [importing, setImporting] = useState(false);
  const [autoDetecting, setAutoDetecting] = useState(false);
  const [autoDetected, setAutoDetected] = useState(false);
  const [idcCredentials, setIdcCredentials] = useState(null);

  // Auto-detect token when import method is selected
  useEffect(() => {
    if (selectedMethod !== "import" || !isOpen) return;

    const autoDetect = async () => {
      setAutoDetecting(true);
      setError(null);
      setAutoDetected(false);
      setIdcCredentials(null);

      try {
        const res = await fetch("/api/oauth/kiro/auto-import");
        const data = await res.json();

        if (data.found) {
          setRefreshToken(data.refreshToken);
          setAutoDetected(true);
          // Store IDC/organization credentials if present
          if (data.clientId && data.clientSecret) {
            setIdcCredentials({
              clientId: data.clientId,
              clientSecret: data.clientSecret,
              region: data.region,
              authMethod: data.authMethod,
              profileArn: data.profileArn,
            });
          }
        } else {
          setError(data.error || "Could not auto-detect token");
        }
      } catch (err) {
        setError("Failed to auto-detect token");
      } finally {
        setAutoDetecting(false);
      }
    };

    autoDetect();
  }, [selectedMethod, isOpen]);

  const handleMethodSelect = (method) => {
    setSelectedMethod(method);
    setError(null);
  };

  const handleBack = () => {
    setSelectedMethod(null);
    setError(null);
  };

  const handleImportToken = async () => {
    if (!refreshToken.trim()) {
      setError("Please enter a refresh token");
      return;
    }

    setImporting(true);
    setError(null);

    try {
      const res = await fetch("/api/oauth/kiro/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          refreshToken: refreshToken.trim(),
          ...(idcCredentials || {}),
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Import failed");
      }

      // Success - notify parent to refresh connections
      onMethodSelect("import");
    } catch (err) {
      setError(err.message);
    } finally {
      setImporting(false);
    }
  };

  const handleImportCliProxyJson = async () => {
    if (!cliProxyJson.trim()) {
      setError("Please paste CLIProxyAPI auth JSON");
      return;
    }

    setImporting(true);
    setError(null);

    try {
      const res = await fetch("/api/oauth/kiro/import-cli-proxy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ json: cliProxyJson.trim() }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "CLIProxyAPI import failed");
      }

      onMethodSelect("import-cli-proxy");
    } catch (err) {
      setError(err.message);
    } finally {
      setImporting(false);
    }
  };

  const handleIdcContinue = () => {
    if (!idcStartUrl.trim()) {
      setError("Please enter your IDC start URL");
      return;
    }
    onMethodSelect("idc", { startUrl: idcStartUrl.trim(), region: idcRegion });
  };

  const handleApiKeyImport = async () => {
    if (!apiKey.trim()) {
      setError("Please enter an API key");
      return;
    }

    setImporting(true);
    setError(null);

    try {
      const res = await fetch("/api/oauth/kiro/api-key", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          apiKey: apiKey.trim(),
          region: apiKeyRegion.trim() || "us-east-1",
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Import failed");
      }

      // Success - notify parent to refresh connections
      onMethodSelect("api-key");
    } catch (err) {
      setError(err.message);
    } finally {
      setImporting(false);
    }
  };

  const handleSocialLogin = (provider) => {
    onMethodSelect("social", { provider });
  };

  return (
    <Modal isOpen={isOpen} title="Connect Kiro" onClose={onClose} size="lg">
      <div className="flex flex-col gap-4">
        {/* Method Selection */}
        {!selectedMethod && (
          <div className="space-y-3">
            <p className="mb-4 text-sm text-[var(--text-muted)]">
              Choose your authentication method:
            </p>

            {/* AWS Builder ID */}
            <KiroMethodOption
              icon="shield"
              title="AWS Builder ID"
              description="Recommended for most users. Free AWS account required."
              onClick={() => onMethodSelect("builder-id")}
            />

            {/* AWS IAM Identity Center (IDC) */}
            <KiroMethodOption
              icon="business"
              title="AWS IAM Identity Center"
              description="For enterprise users with custom AWS IAM Identity Center."
              onClick={() => handleMethodSelect("idc")}
            />

            {/* AWS API Key */}
            <KiroMethodOption
              icon="key"
              title="API Key"
              description="Use a long-lived Kiro/CodeWhisperer API key (headless auth)."
              onClick={() => handleMethodSelect("api-key")}
            />

            {/* Google Social Login - HIDDEN */}
            <KiroMethodOption
              icon="account_circle"
              title="Google Account"
              description="Login with your Google account (manual callback)."
              onClick={() => handleMethodSelect("social-google")}
              hidden
            />

            {/* GitHub Social Login - HIDDEN */}
            <KiroMethodOption
              icon="code"
              title="GitHub Account"
              description="Login with your GitHub account (manual callback)."
              onClick={() => handleMethodSelect("social-github")}
              hidden
            />

            {/* Import Token */}
            <KiroMethodOption
              icon="file_upload"
              title="Import Token"
              description="Paste refresh token from Kiro IDE."
              onClick={() => handleMethodSelect("import")}
            />

            {/* Import CLIProxyAPI JSON */}
            <KiroMethodOption
              icon="data_object"
              title="Import CLIProxyAPI JSON"
              description="Paste external_idp auth JSON from CLIProxyAPI/Kiro Microsoft login."
              onClick={() => handleMethodSelect("import-cli-proxy")}
            />
          </div>
        )}

        {/* IDC Configuration */}
        {selectedMethod === "idc" && (
          <div className="space-y-4">
            <Input
              label="IDC Start URL"
              required
              value={idcStartUrl}
              onChange={(e) => setIdcStartUrl(e.target.value)}
              placeholder="https://your-org.awsapps.com/start"
              hint="Your organization's AWS IAM Identity Center URL"
              inputClassName="font-mono"
            />

            <Input
              label="AWS Region"
              value={idcRegion}
              onChange={(e) => setIdcRegion(e.target.value)}
              placeholder="us-east-1"
              hint="AWS region for your Identity Center (default: us-east-1)"
              inputClassName="font-mono"
            />

            {error && (
              <div
                role="alert"
                className="wr-auth-callout wr-auth-callout--danger flex items-start gap-2 rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-wash)] p-3"
              >
                <Icon name="error" className="mt-0.5 shrink-0 text-[var(--danger)]" />
                <p className="min-w-0 flex-1 text-sm break-words text-[var(--danger)]">{error}</p>
              </div>
            )}

            <div className="flex gap-2">
              <Button onClick={handleIdcContinue} fullWidth>
                Continue
              </Button>
              <Button onClick={handleBack} variant="ghost" fullWidth>
                Back
              </Button>
            </div>
          </div>
        )}

        {/* API Key */}
        {selectedMethod === "api-key" && (
          <div className="space-y-4">
            <div className="wr-auth-callout wr-auth-callout--info flex items-start gap-2 rounded-[var(--radius-control)] border border-[var(--info)] bg-[var(--info-wash)] p-3">
              <Icon name="info" className="mt-0.5 shrink-0 text-[var(--info)]" />
              <p className="min-w-0 flex-1 text-sm text-[var(--text)]">
                Paste a long-lived Kiro/CodeWhisperer API key. It is validated
                against AWS and stored directly as a bearer credential (no refresh).
              </p>
            </div>

            <Input
              label="API Key"
              required
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="Paste your Kiro API key..."
              inputClassName="font-mono"
            />

            <Input
              label="AWS Region"
              value={apiKeyRegion}
              onChange={(e) => setApiKeyRegion(e.target.value)}
              placeholder="us-east-1"
              hint="AWS region for the key (default: us-east-1)"
              inputClassName="font-mono"
            />

            {error && (
              <div
                role="alert"
                className="wr-auth-callout wr-auth-callout--danger flex items-start gap-2 rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-wash)] p-3"
              >
                <Icon name="error" className="mt-0.5 shrink-0 text-[var(--danger)]" />
                <p className="min-w-0 flex-1 text-sm break-words text-[var(--danger)]">{error}</p>
              </div>
            )}

            <div className="flex gap-2">
              <Button onClick={handleApiKeyImport} fullWidth disabled={importing || !apiKey.trim()}>
                {importing ? "Validating..." : "Add API Key"}
              </Button>
              <Button onClick={handleBack} variant="ghost" fullWidth>
                Back
              </Button>
            </div>
          </div>
        )}

        {/* Social Login Info (Google) */}
        {selectedMethod === "social-google" && (
          <div className="space-y-4">
            <div className="wr-auth-callout wr-auth-callout--warning flex items-start gap-2 rounded-[var(--radius-control)] border border-[var(--warning)] bg-[var(--warning-wash)] p-4">
              <Icon name="warning" className="mt-0.5 shrink-0 text-[var(--warning)]" />
              <div className="min-w-0 flex-1 text-sm">
                <p className="mb-1 font-medium text-[var(--text)]">
                  Manual Callback Required
                </p>
                <p className="text-[var(--text-muted)]">
                  After login, you&apos;ll need to copy the callback URL from your browser and paste it back here.
                </p>
              </div>
            </div>

            <div className="flex gap-2">
              <Button onClick={() => handleSocialLogin("google")} fullWidth>
                Continue with Google
              </Button>
              <Button onClick={handleBack} variant="ghost" fullWidth>
                Back
              </Button>
            </div>
          </div>
        )}

        {/* Social Login Info (GitHub) */}
        {selectedMethod === "social-github" && (
          <div className="space-y-4">
            <div className="wr-auth-callout wr-auth-callout--warning flex items-start gap-2 rounded-[var(--radius-control)] border border-[var(--warning)] bg-[var(--warning-wash)] p-4">
              <Icon name="warning" className="mt-0.5 shrink-0 text-[var(--warning)]" />
              <div className="min-w-0 flex-1 text-sm">
                <p className="mb-1 font-medium text-[var(--text)]">
                  Manual Callback Required
                </p>
                <p className="text-[var(--text-muted)]">
                  After login, you&apos;ll need to copy the callback URL from your browser and paste it back here.
                </p>
              </div>
            </div>

            <div className="flex gap-2">
              <Button onClick={() => handleSocialLogin("github")} fullWidth>
                Continue with GitHub
              </Button>
              <Button onClick={handleBack} variant="ghost" fullWidth>
                Back
              </Button>
            </div>
          </div>
        )}

        {/* Import Token */}
        {selectedMethod === "import" && (
          <div className="space-y-4">
            {/* Auto-detecting state */}
            {autoDetecting && (
              <div role="status" className="py-6 text-center">
                <div className="wr-auth-icon-well mx-auto mb-4 grid size-16 place-items-center rounded-full bg-[var(--accent-pill-bg)]">
                  <Icon
                    name="progress_activity"
                    size={28}
                    className="text-[var(--accent)] motion-safe:animate-spin motion-reduce:animate-none"
                  />
                </div>
                <h3 className="mb-2 text-lg font-semibold text-[var(--text)]">Auto-detecting token...</h3>
                <p className="text-sm text-[var(--text-muted)]">
                  Reading from AWS SSO cache
                </p>
              </div>
            )}

            {/* Form (shown after auto-detect completes) */}
            {!autoDetecting && (
              <>
                {/* Success message if auto-detected */}
                {autoDetected && (
                  <div
                    role="status"
                    className="wr-auth-callout wr-auth-callout--success flex items-start gap-2 rounded-[var(--radius-control)] border border-[var(--success)] bg-[var(--success-wash)] p-3"
                  >
                    <Icon name="check_circle" className="mt-0.5 shrink-0 text-[var(--success)]" />
                    <p className="min-w-0 flex-1 text-sm text-[var(--text)]">
                      Token auto-detected from Kiro IDE successfully!
                    </p>
                  </div>
                )}

                {/* Info message if not auto-detected */}
                {!autoDetected && !error && (
                  <div className="wr-auth-callout wr-auth-callout--info flex items-start gap-2 rounded-[var(--radius-control)] border border-[var(--info)] bg-[var(--info-wash)] p-3">
                    <Icon name="info" className="mt-0.5 shrink-0 text-[var(--info)]" />
                    <p className="min-w-0 flex-1 text-sm text-[var(--text)]">
                      Kiro IDE not detected. Please paste your refresh token manually.
                    </p>
                  </div>
                )}

                <Input
                  label="Refresh Token"
                  required
                  value={refreshToken}
                  onChange={(e) => setRefreshToken(e.target.value)}
                  placeholder="Token will be auto-filled..."
                  inputClassName="font-mono"
                />

                {error && (
                  <div
                    role="alert"
                    className="wr-auth-callout wr-auth-callout--danger flex items-start gap-2 rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-wash)] p-3"
                  >
                    <Icon name="error" className="mt-0.5 shrink-0 text-[var(--danger)]" />
                    <p className="min-w-0 flex-1 text-sm break-words text-[var(--danger)]">{error}</p>
                  </div>
                )}

                <div className="flex gap-2">
                  <Button onClick={handleImportToken} fullWidth disabled={importing || !refreshToken.trim()}>
                    {importing ? "Importing..." : "Import Token"}
                  </Button>
                  <Button onClick={handleBack} variant="ghost" fullWidth>
                    Back
                  </Button>
                </div>
              </>
            )}
          </div>
        )}

        {/* Import CLIProxyAPI JSON */}
        {selectedMethod === "import-cli-proxy" && (
          <div className="space-y-4">
            <div className="wr-auth-callout wr-auth-callout--info flex items-start gap-2 rounded-[var(--radius-control)] border border-[var(--info)] bg-[var(--info-wash)] p-3">
              <Icon name="info" className="mt-0.5 shrink-0 text-[var(--info)]" />
              <p className="min-w-0 flex-1 text-sm text-[var(--text)]">
                Paste the Kiro CLIProxyAPI auth JSON containing auth_method=external_idp. Only Microsoft login token endpoints are accepted.
              </p>
            </div>

            <div>
              <label
                htmlFor={`${fieldId}-cliproxy-json`}
                className="mb-2 block text-sm font-medium text-[var(--text)]"
              >
                CLIProxyAPI Auth JSON <span aria-hidden="true" className="text-[var(--danger)]">*</span>
              </label>
              <textarea
                id={`${fieldId}-cliproxy-json`}
                value={cliProxyJson}
                onChange={(e) => setCliProxyJson(e.target.value)}
                aria-required="true"
                placeholder={'{"auth_method":"external_idp","access_token":"...","refresh_token":"...","client_id":"...","token_endpoint":"https://login.microsoftonline.com/.../oauth2/v2.0/token","profile_arn":"...","scopes":"..."}'}
                className="wr-auth-textarea min-h-40 w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] p-3 font-mono text-[16px] text-[var(--text)] placeholder:text-[var(--input-placeholder)] focus:border-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring-color)] sm:text-sm"
              />
            </div>

            {error && (
              <div
                role="alert"
                className="wr-auth-callout wr-auth-callout--danger flex items-start gap-2 rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-wash)] p-3"
              >
                <Icon name="error" className="mt-0.5 shrink-0 text-[var(--danger)]" />
                <p className="min-w-0 flex-1 text-sm break-words text-[var(--danger)]">{error}</p>
              </div>
            )}

            <div className="flex gap-2">
              <Button onClick={handleImportCliProxyJson} fullWidth disabled={importing || !cliProxyJson.trim()}>
                {importing ? "Importing..." : "Import CLIProxyAPI JSON"}
              </Button>
              <Button onClick={handleBack} variant="ghost" fullWidth>
                Back
              </Button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

KiroAuthModal.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  onMethodSelect: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired,
};
