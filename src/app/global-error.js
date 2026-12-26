"use client";

import { useEffect } from "react";
import "@fontsource-variable/geist";
import "@fontsource/commit-mono/400.css";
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
      <body className="antialiased">
        <main className="warm-error-shell">
          <div className="warm-error" role="alert">
            <span className="warm-error__mark" aria-hidden="true">!</span>
            <h1>This section could not render.</h1>
            <p>An unexpected interface error interrupted this view. Retry or return to the dashboard.</p>
            <div className="warm-error__actions">
              <button type="button" className="btn-primary" onClick={() => reset()}>Retry</button>
              <a className="btn-secondary" href="/dashboard">Dashboard</a>
            </div>
          </div>
        </main>
      </body>
    </html>
  );
}
