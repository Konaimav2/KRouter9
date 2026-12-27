"use client";

import Icon from "@/shared/components/Icon";
import { useState, useEffect, useRef, useId } from "react";
import PropTypes from "prop-types";
import { Modal, Button, Input } from "@/shared/components";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";

/**
 * Kiro Social OAuth Modal (Google/GitHub)
 * Handles manual callback URL flow for social login
 */
export default function KiroSocialOAuthModal({ isOpen, provider, onSuccess, onClose }) {
  const fieldId = useId();
  const [step, setStep] = useState("loading"); // loading | input | success | error
  const [authUrl, setAuthUrl] = useState("");
  const [authData, setAuthData] = useState(null);
  const [callbackUrl, setCallbackUrl] = useState("");
  const [error, setError] = useState(null);
  const { copied, copy } = useCopyToClipboard();
  const openedRef = useRef(false);

  // Reset auto-open guard when modal closes so it can re-open next session.
  useEffect(() => {
    if (!isOpen) openedRef.current = false;
  }, [isOpen]);

  // Initialize auth flow
  useEffect(() => {
    if (!isOpen || !provider) return;

    const initAuth = async () => {
      try {
        setError(null);
        setStep("loading");

        const res = await fetch(`/api/oauth/kiro/social-authorize?provider=${provider}`);
        const data = await res.json();

        if (!res.ok) {
          throw new Error(data.error);
        }

        setAuthData(data);
        setAuthUrl(data.authUrl);
        setStep("input");

        // Auto-open browser once per modal session.
        if (!openedRef.current) {
          openedRef.current = true;
          window.open(data.authUrl, "_blank");
        }
      } catch (err) {
        setError(err.message);
        setStep("error");
      }
    };

    initAuth();
  }, [isOpen, provider]);

  const handleManualSubmit = async () => {
    try {
      setError(null);
      
      // Parse callback URL - can be either kiro:// or http://localhost format
      let url;
      try {
        url = new URL(callbackUrl);
      } catch (e) {
        // If URL parsing fails, might be malformed
        throw new Error("Invalid callback URL format");
      }

      const code = url.searchParams.get("code");
      const state = url.searchParams.get("state");
      const errorParam = url.searchParams.get("error");

      if (errorParam) {
        throw new Error(url.searchParams.get("error_description") || errorParam);
      }

      if (!code) {
        throw new Error("No authorization code found in URL");
      }

      // Exchange code for tokens
      const res = await fetch("/api/oauth/kiro/social-exchange", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code,
          codeVerifier: authData.codeVerifier,
          provider,
          state,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      setStep("success");
      onSuccess?.();
    } catch (err) {
      setError(err.message);
      setStep("error");
    }
  };

  const providerName = provider === "google" ? "Google" : "GitHub";

  return (
    <Modal isOpen={isOpen} title={`Connect Kiro via ${providerName}`} onClose={onClose} size="lg">
      <div className="flex flex-col gap-4">
        {/* Loading */}
        {step === "loading" && (
          <div role="status" className="py-6 text-center">
            <div className="wr-auth-icon-well mx-auto mb-4 grid size-16 place-items-center rounded-full bg-[var(--accent-pill-bg)]">
              <Icon
                name="progress_activity"
                size={28}
                className="text-[var(--accent)] motion-safe:animate-spin motion-reduce:animate-none"
              />
            </div>
            <h3 className="mb-2 text-lg font-semibold text-[var(--text)]">Initializing...</h3>
            <p className="text-sm text-[var(--text-muted)]">
              Setting up {providerName} authentication
            </p>
          </div>
        )}

        {/* Manual Input Step */}
        {step === "input" && (
          <>
            <div className="space-y-4">
              <div>
                <label
                  htmlFor={`${fieldId}-auth-url`}
                  className="mb-2 block text-sm font-medium text-[var(--text)]"
                >
                  Step 1: Open this URL in your browser
                </label>
                <div className="flex items-center gap-2">
                  <Input
                    id={`${fieldId}-auth-url`}
                    value={authUrl}
                    readOnly
                    className="min-w-0 flex-1"
                    inputClassName="font-mono"
                  />
                  <Button
                    variant="secondary"
                    icon={copied === "auth_url" ? "check" : "content_copy"}
                    onClick={() => copy(authUrl, "auth_url")}
                    className="shrink-0"
                  >
                    Copy
                  </Button>
                </div>
              </div>

              <div>
                <label
                  htmlFor={`${fieldId}-callback-url`}
                  className="mb-2 block text-sm font-medium text-[var(--text)]"
                >
                  Step 2: Paste the callback URL here
                </label>
                <p className="mb-2 text-xs text-[var(--text-muted)]">
                  After authorization, copy the full URL from your browser address bar.
                </p>
                <Input
                  id={`${fieldId}-callback-url`}
                  value={callbackUrl}
                  onChange={(e) => setCallbackUrl(e.target.value)}
                  placeholder="kiro://kiro.kiroAgent/authenticate-success?code=..."
                  inputClassName="font-mono"
                />
              </div>
            </div>

            <div className="flex gap-2">
              <Button onClick={handleManualSubmit} fullWidth disabled={!callbackUrl}>
                Connect
              </Button>
              <Button onClick={onClose} variant="ghost" fullWidth>
                Cancel
              </Button>
            </div>
          </>
        )}

        {/* Success */}
        {step === "success" && (
          <div role="status" className="py-6 text-center">
            <div className="wr-auth-icon-well mx-auto mb-4 grid size-16 place-items-center rounded-full bg-[var(--success-wash)]">
              <Icon name="check_circle" size={28} className="text-[var(--success)]" />
            </div>
            <h3 className="mb-2 text-lg font-semibold text-[var(--text)]">Connected Successfully!</h3>
            <p className="mb-4 text-sm text-[var(--text-muted)]">
              Your Kiro account via {providerName} has been connected.
            </p>
            <Button onClick={onClose} fullWidth>
              Done
            </Button>
          </div>
        )}

        {/* Error */}
        {step === "error" && (
          <div role="alert" className="py-6 text-center">
            <div className="wr-auth-icon-well mx-auto mb-4 grid size-16 place-items-center rounded-full bg-[var(--danger-wash)]">
              <Icon name="error" size={28} className="text-[var(--danger)]" />
            </div>
            <h3 className="mb-2 text-lg font-semibold text-[var(--text)]">Connection Failed</h3>
            <p className="mb-4 text-sm break-words text-[var(--danger)]">{error}</p>
            <div className="flex gap-2">
              <Button onClick={() => setStep("input")} variant="secondary" fullWidth>
                Try Again
              </Button>
              <Button onClick={onClose} variant="ghost" fullWidth>
                Cancel
              </Button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

KiroSocialOAuthModal.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  provider: PropTypes.oneOf(["google", "github"]).isRequired,
  onSuccess: PropTypes.func,
  onClose: PropTypes.func.isRequired,
};
