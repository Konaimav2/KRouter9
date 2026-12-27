"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import Button from "@/shared/components/Button";
import Input from "@/shared/components/Input";
import Icon from "@/shared/components/Icon";
import Badge from "@/shared/components/Badge";
import { AuthLayout } from "@/shared/components/layouts";
import { cn } from "@/shared/utils/cn";

/** DESIGN.md 9.3 /login. Preserves the exact auth API contract. */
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
        } else {
          setHasPassword(true);
        }
      } catch {
        setHasPassword(true);
      } finally {
        clearTimeout(timeoutId);
      }
    }
    checkAuth();
  }, []);

  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  const handleLogin = async (event) => {
    event.preventDefault();
    setLoading(true);
    setError("");
    setResetHint("");
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (response.ok) {
        const data = await response.json();
        if (data.mustChangePassword) {
          setMustChange(true);
          return;
        }
        window.location.assign("/dashboard");
      } else {
        const data = await response.json();
        setError(data.error || "Invalid password");
        if (data.resetHint) setResetHint(data.resetHint);
        if (data.retryAfter) setRetryAfter(Number(data.retryAfter));
      }
    } catch {
      setError("Network error. Try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleSetNewPassword = async (event) => {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword: password, newPassword }),
      });
      if (response.ok) window.location.assign("/dashboard");
      else {
        const data = await response.json();
        setError(data.error || "Failed to set password");
      }
    } catch {
      setError("Network error. Try again.");
    } finally {
      setLoading(false);
    }
  };

  const isSsoEnabled = ["sso", "oidc", "saml", "both"].includes(authMode);
  const activeSsoType = ssoType || (authMode === "saml" ? "saml" : "oidc");
  const samlAvailable = isSsoEnabled && activeSsoType === "saml" && samlConfigured;
  const oidcAvailable = isSsoEnabled && activeSsoType === "oidc" && oidcConfigured;
  const ssoAvailable = samlAvailable || oidcAvailable;
  const passwordAvailable = authMode === "password" || authMode === "both" || !ssoAvailable;
  const networkError = error === "Network error. Try again.";

  const accessState = hasPassword === null
    ? { tone: "neutral", label: "Checking access" }
    : error
      ? { tone: "danger", label: networkError ? "Connection error" : "Access denied" }
      : mustChange
        ? { tone: "warning", label: "Password change required" }
        : retryAfter > 0
          ? { tone: "warning", label: `Locked - ${retryAfter}s` }
          : isSsoEnabled && !ssoAvailable
            ? { tone: "warning", label: "Fallback available" }
            : { tone: "success", label: "Access ready" };

  return (
    <AuthLayout>
      <section aria-labelledby="login-title" className="panel w-full max-w-[480px] p-0">
        <header className="flex items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-4">
          <Link href="/landing" aria-label="KRouter9 overview" className="flex items-center gap-2">
            <Image src="/krouter9.png" alt="" width={32} height={32} className="rounded-[var(--radius-compact)]" />
            <span className="leading-tight">
              <span className="block text-sm font-semibold text-[var(--text)]">KRouter9</span>
              <span className="block text-micro text-[var(--text-subtle)]">Local gateway</span>
            </span>
          </Link>
          <Badge tone={accessState.tone} dot>{accessState.label}</Badge>
        </header>

        <div className="px-5 py-6">
          <p className="m-0 flex items-center gap-1.5 text-micro font-semibold uppercase tracking-[0.04em] text-[var(--accent)]">
            <Icon name="shield" size={16} />
            Operator access
          </p>
          <h1 id="login-title" className="page-title mt-1">Secure access</h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">Sign in to open the dashboard on this host.</p>

          {hasPassword === null ? (
            <div role="status" aria-live="polite" className="mt-5 flex items-center gap-2 text-sm text-[var(--text-muted)]">
              <span aria-hidden="true" className="size-2 rounded-full border border-[var(--border-strong)]" />
              Checking access...
            </div>
          ) : (
            <div className="mt-5 flex flex-col gap-4">
              {error ? (
                <div id="login-error" ref={errorRef} tabIndex={-1} role="alert" className="flex items-center gap-2 rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-wash)] px-3 py-2.5 text-sm text-[var(--danger)]">
                  <Icon name="error" size={18} />
                  <span>{error}</span>
                </div>
              ) : null}

              {mustChange ? (
                <form onSubmit={handleSetNewPassword} className="flex flex-col gap-3">
                  <div>
                    <p className="m-0 text-micro font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">Password change required</p>
                    <h2 className="m-0 mt-1 text-lg font-semibold text-[var(--text)]">Set a new password</h2>
                    <p className="mt-1 text-sm text-[var(--text-muted)]">Choose a replacement before accessing the dashboard remotely.</p>
                  </div>
                  <Input
                    label="New password"
                    type="password"
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                    required
                    autoFocus
                    helper="Use a password appropriate for access to this gateway."
                  />
                  <Button type="submit" fullWidth disabled={!newPassword || loading}>{loading ? "Working..." : "Set password"}</Button>
                </form>
              ) : (
                <>
                  {ssoAvailable ? (
                    <div className="flex flex-col gap-2">
                      <p className="m-0 text-xs font-medium text-[var(--text-muted)]">Single sign-on</p>
                      {samlAvailable ? (
                        <Button type="button" fullWidth variant={passwordAvailable ? "secondary" : "primary"} onClick={() => { window.location.href = "/api/auth/saml/start"; }}>
                          {samlLoginLabel}
                        </Button>
                      ) : null}
                      {oidcAvailable ? (
                        <Button type="button" fullWidth variant={passwordAvailable ? "secondary" : "primary"} onClick={() => { window.location.href = "/api/auth/oidc/start"; }}>
                          {oidcLoginLabel}
                        </Button>
                      ) : null}
                    </div>
                  ) : null}

                  {ssoAvailable && passwordAvailable ? (
                    <div className="flex items-center gap-3 text-xs text-[var(--text-muted)]">
                      <span className="h-px flex-1 bg-[var(--border)]" aria-hidden="true" />
                      <span>or use password</span>
                      <span className="h-px flex-1 bg-[var(--border)]" aria-hidden="true" />
                    </div>
                  ) : null}

                  {passwordAvailable ? (
                    <form onSubmit={handleLogin} className="flex flex-col gap-3">
                      {isSsoEnabled && !ssoAvailable ? (
                        <div className="flex items-center gap-2 rounded-[var(--radius-control)] border border-[var(--warning)] bg-[var(--warning-wash)] px-3 py-2.5 text-sm text-[var(--text)]">
                          <Icon name="warning" size={18} className="text-[var(--warning)]" />
                          <span>{activeSsoType === "saml" ? "SAML SSO" : "OIDC"} configuration is incomplete. Password recovery remains available.</span>
                        </div>
                      ) : null}

                      <div className="relative">
                        <Input
                          label="Password"
                          type={showPassword ? "text" : "password"}
                          value={password}
                          onChange={(event) => setPassword(event.target.value)}
                          required
                          autoFocus={!ssoAvailable}
                          aria-describedby={error ? "login-error" : undefined}
                          className="pe-12"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((value) => !value)}
                          aria-label={showPassword ? "Hide password" : "Show password"}
                          aria-pressed={showPassword}
                          className={cn("hit-target absolute end-1 top-6 grid size-11 place-items-center text-[var(--text-muted)] hover:text-[var(--text)]")}
                        >
                          <Icon name={showPassword ? "visibility_off" : "visibility"} size={18} />
                        </button>
                      </div>

                      {retryAfter > 0 ? <p className="data-text m-0 text-xs text-[var(--text-muted)]">Locked - retry in {retryAfter}s</p> : null}
                      {resetHint ? <p className="m-0 text-xs text-[var(--text-muted)]">Open the local KRouter9 CLI, then use Settings, Reset password.</p> : null}
                      <Button type="submit" fullWidth disabled={retryAfter > 0 || loading}>
                        {retryAfter > 0 ? "Locked" : loading ? "Working..." : "Login"}
                      </Button>
                      {hasPassword === false ? (
                        <div className="flex items-center gap-2 rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-wash)] px-3 py-2.5 text-sm text-[var(--danger)]">
                          <Icon name="error" size={18} />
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

        <footer className="border-t border-[var(--border)] px-5 py-4">
          <p className="m-0 text-xs text-[var(--text-muted)]">Access is verified on this host. Client setup steps live in the documentation.</p>
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
            <li><Link href="/docs" className="text-[var(--accent)] underline underline-offset-2">Read the docs</Link></li>
            <li><Link href="/landing" className="text-[var(--accent)] underline underline-offset-2">Back to overview</Link></li>
          </ul>
        </footer>
      </section>
    </AuthLayout>
  );
}
