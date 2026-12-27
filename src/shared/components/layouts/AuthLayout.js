"use client";

import PropTypes from "prop-types";
import ThemeToggle from "../ThemeToggle";

export default function AuthLayout({ children }) {
  return (
    <div className="relative flex min-h-dvh flex-col overflow-x-hidden bg-[var(--bg)] text-[var(--text)] selection:bg-[var(--accent-pill-bg)] selection:text-[var(--accent)]">
      <div className="absolute top-6 end-6 z-20">
        <ThemeToggle variant="card" />
      </div>

      <main className="relative z-10 flex min-h-0 w-full flex-1 flex-col items-center justify-center p-4 sm:p-6">
        {children}
      </main>
    </div>
  );
}

AuthLayout.propTypes = {
  children: PropTypes.node.isRequired,
};
