"use client";

import Icon from "@/shared/components/Icon";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";

/**
 * OAuth Callback Page Content
 */
function CallbackContent() {
  const searchParams = useSearchParams();
  const [status, setStatus] = useState("processing");

  useEffect(() => {
    const code = searchParams.get("code");
    const token = searchParams.get("token");
    const state = searchParams.get("state");
    const error = searchParams.get("error");
    const errorDescription = searchParams.get("error_description");

    const callbackData = {
      code,
      token,
      state,
      error,
      errorDescription,
      fullUrl: window.location.href,
    };

    let relayed = false;

    // Trusted origins that may receive this callback. The OAuth code/state
    // must only be relayed to the dashboard window we expect to be the opener
    // (same origin) or the Codex helper that listens on a fixed loopback port.
    // Any other origin is treated as hostile (drive-by attacker that opened
    // the popup against the well-known redirect_uri to phish the code).
    const expectedOrigins = [
      window.location.origin, // Same origin (for most providers)
      "http://localhost:1455", // Codex specific port
    ];

    // Method 1: postMessage to opener (popup mode)
    // Send once per expected origin. The browser delivers the message only
    // when the opener's origin matches the targetOrigin we pass. Using "*"
    // here would leak the code/state to any opener (e.g. an attacker page
    // that opened this URL in a popup), so iterate over the allowlist.
    if (window.opener) {
      for (const origin of expectedOrigins) {
        try {
          window.opener.postMessage({ type: "oauth_callback", data: callbackData }, origin);
          relayed = true;
        } catch (e) {
          console.log("postMessage failed:", e);
        }
      }
    }

    // Method 2: BroadcastChannel (same origin tabs)
    try {
      const channel = new BroadcastChannel("oauth_callback");
      channel.postMessage(callbackData);
      channel.close();
      relayed = true;
    } catch (e) {
      console.log("BroadcastChannel failed:", e);
    }

    // Method 3: localStorage event (fallback)
    try {
      localStorage.setItem("oauth_callback", JSON.stringify({ ...callbackData, timestamp: Date.now() }));
      relayed = true;
    } catch (e) {
      console.log("localStorage failed:", e);
    }

    if (!(code || token || error)) {
      setTimeout(() => setStatus("manual"), 0);
      return;
    }

    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStatus("success");
    setTimeout(() => {
      window.close();
      setTimeout(() => setStatus("done"), 500);
    }, 1500);
  }, [searchParams]);

  return (
    <main className="min-h-dvh flex items-center justify-center bg-[var(--color-canvas)] p-[clamp(1rem,4vw,2rem)] text-[var(--color-text)]">
      <div className="w-full max-w-md border border-[var(--color-border)] bg-[var(--color-surface)] p-6 text-center sm:p-8">
        {status === "processing" && (
          <>
            <div className="mx-auto mb-4 flex size-16 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-primary-wash)]">
              <Icon name="progress_activity" size={30} className="text-[var(--color-primary)]" />
            </div>
            <h1 className="mb-2 text-title font-semibold tracking-[-0.02em]">Processing...</h1>
            <p className="text-[var(--color-text-muted)]">Please wait while we complete the authorization.</p>
          </>
        )}

        {(status === "success" || status === "done") && (
          <>
            <div className="mx-auto mb-4 flex size-16 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-success-wash)]">
              <Icon name="check_circle" size={30} className="text-[var(--color-success)]" />
            </div>
            <h1 className="mb-2 text-title font-semibold tracking-[-0.02em]">Authorization Successful!</h1>
            <p className="text-[var(--color-text-muted)]">
              {status === "success" ? "This window will close automatically..." : "You can close this tab now."}
            </p>
          </>
        )}

        {status === "manual" && (
          <>
            <div className="mx-auto mb-4 flex size-16 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-warning-wash)]">
              <Icon name="info" size={30} className="text-[var(--color-warning)]" />
            </div>
            <h1 className="mb-2 text-title font-semibold tracking-[-0.02em]">Copy This URL</h1>
            <p className="mb-4 text-[var(--color-text-muted)]">
              Please copy the URL from the address bar and paste it in the application.
            </p>
            <div className="rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface-raised)] p-3 text-left">
              <code className="break-all text-xs">{typeof window !== "undefined" ? window.location.href : ""}</code>
            </div>
          </>
        )}
      </div>
    </main>
  );
}

/**
 * OAuth Callback Page
 * Receives callback from OAuth providers and sends data back via multiple methods
 */
export default function CallbackPage() {
  return (
    <Suspense fallback={
      <main className="min-h-dvh flex items-center justify-center bg-[var(--color-canvas)] p-[clamp(1rem,4vw,2rem)] text-[var(--color-text)]">
        <div className="text-center">
          <div className="mx-auto mb-4 flex size-16 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-primary-wash)]">
            <Icon name="progress_activity" size={30} className="text-[var(--color-primary)]" />
          </div>
          <p className="text-[var(--color-text-muted)]">Loading...</p>
        </div>
      </main>
    }>
      <CallbackContent />
    </Suspense>
  );
}
