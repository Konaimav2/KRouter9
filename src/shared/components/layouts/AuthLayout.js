"use client";

import ThemeToggle from "@/shared/components/ThemeToggle";

/** Minimal centered shell for login/callback. DESIGN.md 9.3. */
export default function AuthLayout({ children }) {
  return (
    <div className="flex min-h-dvh flex-col bg-[var(--bg)]">
      <div className="flex justify-end p-4">
        <ThemeToggle />
      </div>
      <main className="flex flex-1 items-center justify-center px-4 pb-16">{children}</main>
    </div>
  );
}
