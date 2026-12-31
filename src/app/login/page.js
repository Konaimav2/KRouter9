"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Button, Input } from "@/shared/components";
import Icon from "@/shared/components/Icon";

export default function LoginPage() {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [resetHint, setResetHint] = useState("");
  const [retryAfter, setRetryAfter] = useState(0);
  const [loading, setLoading] = useState(false);
  const [hasPassword, setHasPassword] = useState(null);
  const [authMode, setAuthMode] = useState("password");
  const [ssoType, setSsoType] = useState("oidc");
  const [oidcConfigured, setOidcConfigured] = useState(false);
  const [oidcLoginLabel, setOidcLoginLabel] = useState("Sign in with OIDC");
  const [samlConfigured, setSamlConfigured] = useState(false);
  const [samlLoginLabel, setSamlLoginLabel] = useState("Sign in with SAML SSO");
  const [mustChange, setMustChange] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const errorRef = useRef(null);

  useEffect(() => {
    if (retryAfter <= 0) return;
    const id = setInterval(() => setRetryAfter((value) => Math.max(0, value - 1)), 1000);
    return () => clearInterval(id);
  }, [retryAfter]);

  useEffect(() => {
    async function checkAuth() {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);
      try {
        const response = await fetch("/api/auth/status", { signal: controller.signal });
        if (response.ok) {
          const data = await response.json();
          if (data.authenticated === true || data.requireLogin === false) {
            window.location.assign("/dashboard");
            return;
          }
          setHasPassword(!!data.hasPassword);
          setAuthMode(data.authMode || "password");
          setSsoType(data.ssoType || "oidc");
          setOidcConfigured(data.oidcConfigured === true);
          setOidcLoginLabel(data.oidcLoginLabel || "Sign in with OIDC");
          setSamlConfigured(data.samlConfigured === true);
          setSamlLoginLabel(data.samlLoginLabel || "Sign in with SAML SSO");
        } else setHasPassword(true);
      } catch {
        setHasPassword(true);
      } finally {
        clearTimeout(timeoutId);
      }
    }
    checkAuth();
  }, []);

  useEffect(() => { if (error) errorRef.current?.focus(); }, [error]);

  const handleLogin = async (event) => {
    event.preventDefault(); setLoading(true); setError(""); setResetHint("");
    try {
      const response = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password }) });
      if (response.ok) {
        const data = await response.json();
        if (data.mustChangePassword) { setMustChange(true); return; }
        window.location.assign("/dashboard");
      } else {
        const data = await response.json();
        setError(data.error || "Invalid password");
        if (data.resetHint) setResetHint(data.resetHint);
        if (data.retryAfter) setRetryAfter(Number(data.retryAfter));
      }
    } catch { setError("Network error. Try again."); }
    finally { setLoading(false); }
  };

  const handleSetNewPassword = async (event) => {
    event.preventDefault(); setLoading(true); setError("");
    try {
      const response = await fetch("/api/settings", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ currentPassword: password, newPassword }) });
      if (response.ok) window.location.assign("/dashboard");
      else { const data = await response.json(); setError(data.error || "Failed to set password"); }
    } catch { setError("Network error. Try again."); }
    finally { setLoading(false); }
  };

  const isSsoEnabled = ["sso", "oidc", "saml", "both"].includes(authMode);
  const activeSsoType = ssoType || (authMode === "saml" ? "saml" : "oidc");
  const samlAvailable = isSsoEnabled && activeSsoType === "saml" && samlConfigured;
  const oidcAvailable = isSsoEnabled && activeSsoType === "oidc" && oidcConfigured;
  const ssoAvailable = samlAvailable || oidcAvailable;
  const passwordAvailable = authMode === "password" || authMode === "both" || !ssoAvailable;

  const networkError = error === "Network error. Try again.";
  const accessState = hasPassword === null
    ? { shape: "hollow", label: "Checking access", tone: "neutral" }
    : error
      ? { shape: "square", label: networkError ? "Connection error" : "Access denied", tone: "danger" }
      : mustChange
        ? { shape: "square", label: "Password change required", tone: "warning" }
        : retryAfter > 0
          ? { shape: "diamond", label: `Locked · ${retryAfter}s`, tone: "warning" }
          : isSsoEnabled && !ssoAvailable
            ? { shape: "diamond", label: "Fallback available", tone: "warning" }
            : { shape: "circle", label: "Access ready", tone: "success" };

  const toneClasses = {
    neutral: "bg-[var(--surface-muted)] text-[var(--text-muted)]",
    success: "bg-[var(--success-pill-bg)] text-[var(--success)]",
    warning: "bg-[var(--warning-pill-bg)] text-[var(--warning)]",
    danger: "bg-[var(--danger-pill-bg)] text-[var(--danger)]",
  };

  const markerShapeClass = accessState.shape === "diamond"
    ? "auth-state__marker--diamond"
    : accessState.shape === "square"
      ? "auth-state__marker--square"
      : accessState.shape === "hollow"
        ? "auth-state__marker--hollow"
        : "auth-state__marker--circle";

  return (
    <main className="auth-shell">
      <section className="auth-panel" aria-labelledby="login-title">
        <header className="auth-panel__top">
          <Link href="/landing" className="auth-brand" aria-label="KRouter9 overview">
            <img src="/krouter9.png" alt="" width={32} height={32} className="auth-brand__mark" />
            <span className="auth-brand__text">
              <span className="auth-brand__name">KRouter9</span>
              <span className="auth-brand__sub">Local gateway</span>
            </span>
          </Link>
          <div className={`auth-state data-text ${toneClasses[accessState.tone]}`}>
            <span aria-hidden="true" className={`auth-state__marker ${markerShapeClass}`} />
            <span>{accessState.label}</span>
          </div>
        </header>

        <div className="auth-panel__body">
          <div className="auth-panel__heading">
            <p className="auth-panel__context">
              <Icon name="shield" size={16} className="auth-panel__context-icon" />
              <span>Operator access</span>
            </p>
            <h1 id="login-title" className="page-title text-title font-semibold tracking-[-0.02em]">Secure access</h1>
            <p className="auth-panel__lead">Sign in to open the dashboard on this host.</p>
          </div>

          {hasPassword === null ? (
            <div className="auth-checking" role="status" aria-live="polite">
              <span aria-hidden="true" className="auth-state__marker auth-state__marker--hollow" />
              <span>Checking access...</span>
            </div>
          ) : (
            <div className="auth-panel__modes">
              {error ? (
                <div id="login-error" ref={errorRef} tabIndex={-1} role="alert" className="auth-callout auth-callout--danger">
                  <Icon name="error" size={18} className="auth-callout__icon" />
                  <span>{error}</span>
                </div>
              ) : null}

              {mustChange ? (
                <form onSubmit={handleSetNewPassword} className="auth-form">
                  <div className="auth-form__intro">
                    <p className="auth-form__eyebrow">Password change required</p>
                    <h2 className="auth-form__title">Set a new password</h2>
                    <p className="auth-form__hint">Choose a replacement before accessing the dashboard remotely.</p>
                  </div>
                  <Input label="New password" type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} required autoFocus hint="Use a password appropriate for access to this gateway." />
                  <Button type="submit" fullWidth loading={loading} disabled={!newPassword}>Set password</Button>
                </form>
              ) : (
                <>
                  {ssoAvailable ? (
                    <div className="auth-sso">
                      <p className="auth-modes__label">Single sign-on</p>
                      <div className="auth-actions">
                        {samlAvailable ? <Button type="button" fullWidth variant={passwordAvailable ? "secondary" : "primary"} onClick={() => { window.location.href = "/api/auth/saml/start"; }}>{samlLoginLabel}</Button> : null}
                        {oidcAvailable ? <Button type="button" fullWidth variant={passwordAvailable ? "secondary" : "primary"} onClick={() => { window.location.href = "/api/auth/oidc/start"; }}>{oidcLoginLabel}</Button> : null}
                      </div>
                    </div>
                  ) : null}
                  {ssoAvailable && passwordAvailable ? (
                    <div className="auth-divider">
                      <span className="auth-divider__rule" aria-hidden="true" />
                      <span>or use password</span>
                      <span className="auth-divider__rule" aria-hidden="true" />
                    </div>
                  ) : null}
                  {passwordAvailable ? (
                    <form onSubmit={handleLogin} className="auth-form">
                      {isSsoEnabled && !ssoAvailable ? (
                        <div className="auth-callout auth-callout--warning">
                          <Icon name="warning" size={18} className="auth-callout__icon" />
                          <span>{activeSsoType === "saml" ? "SAML SSO" : "OIDC"} configuration is incomplete. Password recovery remains available.</span>
                        </div>
                      ) : null}
                      <Input
                        label="Password"
                        type={showPassword ? "text" : "password"}
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        required
                        autoFocus={!ssoAvailable}
                        aria-describedby={error ? "login-error" : undefined}
                        inputClassName="pe-12"
                        button={
                          <button
                            type="button"
                            onClick={() => setShowPassword((value) => !value)}
                            aria-label={showPassword ? "Hide password" : "Show password"}
                            aria-pressed={showPassword}
                            className="auth-password-toggle"
                          >
                            <Icon name={showPassword ? "visibility_off" : "visibility"} />
                          </button>
                        }
                      />
                      {retryAfter > 0 ? <p className="auth-form__hint data-text" aria-live="off">Locked · retry in {retryAfter}s</p> : null}
                      {resetHint ? <p className="auth-callout">Open the local KRouter9 CLI, then use Settings → Reset password.</p> : null}
                      <Button type="submit" fullWidth loading={loading} disabled={retryAfter > 0}>{retryAfter > 0 ? "Locked" : "Login"}</Button>
                      {hasPassword === false ? (
                        <div className="auth-callout auth-callout--danger">
                          <Icon name="error" size={18} className="auth-callout__icon" />
                          <span className="font-medium">Default password in use. Set a real password in Settings before exposing this dashboard.</span>
                        </div>
                      ) : null}
                    </form>
                  ) : null}
                </>
              )}
            </div>
          )}
        </div>

        <footer className="auth-panel__footer">
          <p className="auth-panel__help">Access is verified on this host. Client setup steps live in the documentation.</p>
          <ul className="auth-panel__links">
            <li><Link href="/docs" className="auth-helper__link">Read the docs</Link></li>
            <li><Link href="/landing" className="auth-helper__link">Back to overview</Link></li>
          </ul>
        </footer>
      </section>
    </main>
  );
}
