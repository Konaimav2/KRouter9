"use client";

import "@fontsource-variable/geist";
import "@fontsource/commit-mono/400.css";
import "material-symbols/outlined.css";
import "./globals.css";

/**
 * Next.js App Router's global-error.js replaces the root <html>/<body>, so it
 * bypasses the normal root layout entirely. It must import globals.css and
 * the font CSS itself and apply the persisted theme so it renders with full
 * Warm Relay tokens in both themes. DESIGN.md 9.2.
 */
export default function GlobalError({ error, reset }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var raw=localStorage.getItem("theme");var theme="system";if(raw){try{theme=JSON.parse(raw).state.theme;}catch(e){}}var dark=theme==="dark"||(theme==="system"&&window.matchMedia("(prefers-color-scheme: dark)").matches);if(dark)document.documentElement.classList.add("dark");}catch(e){}})();`,
          }}
        />
      </head>
      <body className="font-sans antialiased">
        <div className="flex min-h-dvh items-center justify-center bg-[var(--bg)] p-4">
          <div className="panel w-full max-w-md p-8 text-center">
            <div
              aria-hidden="true"
              className="mx-auto mb-4 flex size-12 items-center justify-center rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-wash)] text-[var(--danger)]"
            >
              <span className="material-symbols-outlined" style={{ fontSize: 28 }}>
                error
              </span>
            </div>
            <h1 className="page-title">Something went wrong.</h1>
            {error?.digest ? <p className="data-text mt-2 text-xs text-[var(--text-subtle)]">Ref: {error.digest}</p> : null}
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={reset}
                className="inline-flex min-h-11 items-center justify-center rounded-[var(--radius-control)] bg-[var(--accent)] px-4 text-sm font-medium text-[var(--on-accent)] hover:bg-[var(--accent-hover)]"
              >
                Retry
              </button>
              <a
                href="/dashboard"
                className="inline-flex min-h-11 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-4 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-hover)]"
              >
                Dashboard
              </a>
            </div>
          </div>
        </div>
      </body>
    </html>
  );
}
