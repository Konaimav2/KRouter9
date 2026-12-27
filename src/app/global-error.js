"use client";

import { useEffect } from "react";
import "@fontsource-variable/geist";
import "@fontsource/commit-mono/400.css";
import "@fontsource/commit-mono/500.css";
import "@fontsource/commit-mono/600.css";
import "./globals.css";

const themeBootScript = `(function(){try{var s=localStorage.getItem('theme');var t=s?(JSON.parse(s).state||{}).theme:'system';t=t||'system';var m=window.matchMedia('(prefers-color-scheme: dark)').matches;if(t==='dark'||(t==='system'&&m)){document.documentElement.classList.add('dark')}}catch(e){}})();`;

function readPersistedTheme() {
  try {
    const stored = localStorage.getItem("theme");
    const theme = stored ? JSON.parse(stored)?.state?.theme : "system";
    return theme === "dark" || theme === "light" ? theme : "system";
  } catch {
    return "system";
  }
}

export default function GlobalError({ reset }) {
  useEffect(() => {
    const theme = readPersistedTheme();
    const systemDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    const isDark = theme === "dark" || (theme === "system" && systemDark);
    document.documentElement.classList.toggle("dark", isDark);
  }, []);

  return (
    <html lang="en" className="font-sans" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootScript }} />
      </head>
      <body className="font-sans antialiased">
        <main className="warm-error-shell">
          <section className="warm-error warm-error--global" role="alert">
            <div className="warm-error__top">
              <span className="warm-error__mark" aria-hidden="true">
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
                  <path d="M12 9v4" />
                  <path d="M12 17h.01" />
                </svg>
              </span>
              <p className="warm-error__code data-text">Interface error</p>
            </div>
            <div className="warm-error__body">
              <h1>This section could not render.</h1>
              <p>An unexpected interface error interrupted this view. Retry the view or return to the dashboard.</p>
            </div>
            <div className="warm-error__actions">
              <button type="button" className="btn-primary" onClick={() => reset()}>Retry</button>
              <a className="btn-secondary" href="/dashboard">Dashboard</a>
            </div>
          </section>
        </main>
      </body>
    </html>
  );
}
